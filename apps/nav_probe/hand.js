'use strict';
/*
 * hand.js - fingers on the car's display, for the Sensor page of NAV Probe (since 0.5.6). Each finger is sent the way the display
 * itself sends it: a touch PDU to the HMI's port 30567 on this unit. Two uses:
 *   - Scroll: a finger that moves on the knob becomes a finger dragged over the screen (BMW's menus, CarPlay's lists, its map);
 *     Since 0.6.1 it moves in even steps, glides on after the finger and is surer of the direction; since 0.6.2 two fingers
 *     moved apart or together over BMW's screens are two on the display (BMW's own map zooms by them);
 *   - Waze, Google Maps, Apple Maps (0.6.1; Start test before): presses of that map's own + and - in CarPlay, each with its number
 *     over the screen, then the same by two fingers moved apart or together on the knob: CarPlay in this car hands the iPhone
 *     one finger, so a pinch cannot zoom.
 *
 * The PDU's fields are from Vizualyse's notes (idrive-apps tools/mgu-emu: 12 words of 8 bytes, the HMI reads the second half
 * of each; 6 bytes a finger, so the second one lies across two words), IterioDev's and the kit's renderd/src/touch.c.
 * Whether the HMI takes one from an app, and hands it to CarPlay, is what the test finds out.
 * Every finger that goes down comes up again: at the end, on a stop, when the pad goes quiet.
 */
const dgram = require('dgram');
const PORT = 30567, W = 1920, H = 720, SIZE = 96;
const DOWN = 1, MOVE = 2, UP = 3, FRAME_MS = 20, KEEP_MS = 60, GAIN = 1.4;
const MARGIN = 30, AWAY_X = 340, AWAY_Y = 250;       // a drag starts on the side it comes from
// which way a drag goes: known after SURE units when clearly one way, else after START (0.6.0 went by 14: 6 of 27 drags up or down went sideways)
const SURE = 40, CLEAR = 1.6, START = 80;
// the car hands over the finger's places in clumps (the screen moved 15 times a second in 0.6.0): two low-pass filters in a row, a step a frame
const EASE = 0.4;
// a finger slows down and stops for about 0.1 s before it leaves the pad (the car's log), so 0.6.0's drags ended at rest: lists stood still and
// CarPlay's home pages sprang back. The drag goes on at its speed of the last RECENT_MS, FLING_MS long, and lifts moving, so lists glide
const RECENT_MS = 350, SPAN_MS = 60, REST_MS = 220, REST = 10, FLING_MS = 100, FLING_MIN = 0.3, FLING_MAX = 3;
const PAIR_AT = { x: 960, y: 360 };  // a zoom's two fingers stand around the middle of BMW's screen
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** One frame of the display. fingers = [{ x, y, ev, id }] in screen px, [] = none. 16 bytes of header, 96 of payload. */
function pdu(fingers) {
    const d = Buffer.alloc(48), b = Buffer.alloc(112);
    d[4] = 0x80; d[17] = fingers.length;
    fingers.forEach((f, i) => {
        const o = 18 + 6 * i;
        d.writeUInt16BE(clamp(Math.round(f.x), 0, W - 1), o); d.writeUInt16BE(clamp(Math.round(f.y), 0, H - 1), o + 2);
        d[o + 4] = 50; d[o + 5] = f.ev << 4 | (f.id || 0);
    });
    b.writeUInt32BE(0xB0048002, 0); b.writeUInt32BE(96, 4);
    for (let w = 0; w < 12; w++) d.copy(b, 20 + 8 * w, 4 * w, 4 * w + 4);
    return b;
}

/** The sender: a UDP socket to the HMI on this unit, made at the first touch. */
function sender(log) {
    let s = null;
    return {
        send(buf) {
            if (!s) { s = dgram.createSocket('udp4'); s.on('error', (e) => { log('HAND socket error ' + e.message); s = null; }); if (s.unref) s.unref(); }
            s.send(buf, 0, buf.length, PORT, '127.0.0.1', (e) => { if (e) log('HAND send error ' + e.message); });
        },
        close() { if (s) { try { s.close(); } catch (e) { /* closed */ } s = null; } },
    };
}

/** The number as a frame: sign = the kit's Recorder, SIZE x SIZE. Recorder.text() gives the width, not the recorder (0.5.7 crashed on that). */
function stepFrame(sign, n) {
    const c = SIZE / 2;
    sign.reset().clear([0, 0, 0, 0]).circle(c, c, c - 2, '#0b0d13').circle(c, c, c - 6, '#1c69d4').text(n, c, c + 21, 60, '#ffffff', { font: 'bold', align: 'center', literal: true });
    return sign;
}

/**
 * The step's number over the screen, top right. make() -> the kit's RenderClient, frame(text) -> a recording SIZE x SIZE.
 * Nothing here may end the app: the test goes on without its number, and log says why.
 */
function label(make, frame, log) {
    let gpu = null, text = '', at = 0, failed = false;
    const draw = () => { try { gpu.frame(frame(text)); } catch (e) { if (!failed) log('HAND number error ' + (e && e.message || e)); failed = true; } };
    const place = () => gpu.place({ x: W - SIZE - 40, y: 100, w: SIZE, h: SIZE, scale: 1, ox: 0, oy: 0 });
    return {
        /** the renderer hides an app that says nothing for 3 s: a frame a second */
        show(s, now) {
            if (gpu && s === text && now - at < 1000) return;
            text = s; at = now;
            if (gpu) { draw(); return; }
            gpu = make(); gpu.on('ready', () => { if (!gpu) return; place(); draw(); log('HAND number on the renderer'); }); place(); gpu.show(true); gpu.connect();
        },
        hide() { if (!gpu) return; gpu.show(false); gpu.close(); gpu = null; text = ''; },
    };
}

/** one press: a finger down at the centre for 80 ms; null = over */
const tap = (ms) => (ms >= 120 ? null : ms < 80 ? [[0, 0]] : []);
/**
 * Where the maps have their buttons, screen px, measured on the owner's photos of 2026-12-30. Waze and Google Maps: pan (four arrows,
 * on the normal screen) opens the mode with + / - / Done, which stays until Done; Apple Maps has + and - on its normal screen. Waze's pan
 * is pressed at its right edge: with the mode already open the middle would meet the end of its Overview button. In the other
 * two maps that place is the search, and CarPlay does not tell which map is in front: the person says it by the button they press.
 */
const PLUS = { x: 1864, y: 560 }, MINUS = { x: 1864, y: 664 }, DONE = { x: 1812, y: 56 };
const MAPS = {
    waze: { pan: { x: 322, y: 52 }, plus: PLUS, minus: MINUS, done: DONE },
    google: { pan: { x: 1864, y: 668 }, plus: PLUS, minus: MINUS, done: DONE },
    apple: { plus: { x: 1864, y: 580 }, minus: { x: 1864, y: 668 } },
};
/**
 * A map's test, in this order. go: a screen to open (main.js), then settle ms once it is in front; at: a press at c, only while
 * where is in front; live: ms in which the person's own two fingers on the knob press + and -, one finger drags the map (pad.js).
 */
const auto = (m) => [{ go: 'map', where: 'carplay', settle: 4000 }]
    .concat(['pan', 'plus', 'minus', 'done'].filter((k) => m[k]).map((k) => ({ name: k, where: 'carplay', c: m[k], at: tap })), { live: 90000, where: 'carplay' });

/** Does anybody listen on the HMI's touch port? /proc/net/udp's text -> true / false (the test's log) */
const listening = (text) => String(text || '').split('\n').some((l) => new RegExp('^\\s*\\d+: [0-9A-F]{8}:' + PORT.toString(16).toUpperCase() + ' ').test(l));

/** The finger's speed when it left the pad, [x, y] units a ms: the fastest SPAN_MS of the last RECENT_MS; null = it rested or was slow. pts = [[t, x, y], ...] */
function speed(pts, now) {
    const p = pts.filter((q) => now - q[0] <= RECENT_MS), n = p.length - 1;
    if (n < 1) return null;
    const rest = p.filter((q) => now - q[0] <= REST_MS), z = p[n];
    if (pts[0] !== rest[0] && rest.every((q) => Math.hypot(q[1] - z[1], q[2] - z[2]) < REST)) return null;
    let best = null, most = FLING_MIN;
    for (let i = 0; i < n; i++) {
        const k = p.findIndex((q, j) => j > i && q[0] - p[i][0] >= SPAN_MS);
        if (k < 0) break;
        const ms = p[k][0] - p[i][0], v = [(p[k][1] - p[i][1]) / ms, (p[k][2] - p[i][2]) / ms], a = Math.hypot(v[0], v[1]);
        // the way the finger went in the end: a turn back is no fling
        if (a > most && v[0] * (z[1] - p[i][1]) + v[1] * (z[2] - p[i][2]) > 0) { most = a; best = v; }
    }
    return best && most > FLING_MAX ? best.map((v) => v * FLING_MAX / most) : best;
}

/** o: { now(), send(buf), log(line), setTimeout, middle() -> the x where drags start: right of the panels CarPlay's maps have on the left } */
function createHand(o) {
    let on = false, f = null, held = {}, sentAt = 0, run = 0;
    /** pts: the fingers down now, by their number; what changed since the last frame makes down, move and up */
    const put = (pts) => {
        const out = [], next = {};
        pts.forEach((p, id) => { next[id] = p; out.push({ id, x: p[0], y: p[1], ev: held[id] ? MOVE : DOWN }); });
        Object.keys(held).forEach((id) => { if (!next[id]) out.push({ id: +id, x: held[id][0], y: held[id][1], ev: UP }); });
        held = next;
        if (!out.length) return;
        o.send(pdu(out)); sentAt = o.now();
        if (!pts.length) o.send(pdu([]));                        // as the display does: nobody there any more
    };
    /** ends a drag, wherever it is */
    const drop = () => { f = null; run++; put([]); };
    const inside = (p) => [clamp(p[0], MARGIN, W - MARGIN), clamp(p[1], MARGIN, H - MARGIN)];
    /** a drag's own frames, evenly in time whatever the pad's samples do: to the finger, and past it after a fling */
    const glide = () => {
        const mine = ++run, g = f;
        let at = o.now(), end = 0;
        const step = () => {
            if (mine !== run) return;
            const now = o.now(), n = Math.max(1, Math.min(4, Math.round((now - at) / FRAME_MS)));      // a late timer catches up
            at = now;
            if (g.gone && !end) end = now + FLING_MS;
            if (g.gone && now >= end) { drop(); return; }
            const was = g.out;
            if (g.v) g.out = inside([g.out[0] + g.v[0] * n * FRAME_MS, g.out[1] + g.v[1] * n * FRAME_MS]);
            else for (let i = 0; i < n; i++) { g.mid = g.mid.map((v, k) => v + (g.to[k] - v) * EASE); g.out = g.out.map((v, k) => v + (g.mid[k] - v) * EASE); }
            // against the edge: lift now, still moving
            if (g.v && Math.hypot(g.out[0] - was[0], g.out[1] - was[1]) < 1) { drop(); return; }
            if (Math.hypot(g.out[0] - held[0][0], g.out[1] - held[0][1]) >= 1) put([g.out]);
            o.setTimeout(step, FRAME_MS);
        };
        o.setTimeout(step, FRAME_MS);
    };
    return {
        start() { drop(); on = true; },
        stop() { on = false; drop(); },
        /**
         * The finger's place on the pad; -> true when a drag starts. A finger or a hand that only rests touches nothing.
         * back [sideways, up and down] = -1: the drag goes against the finger, so the view goes with it (0.6.3); kept for the whole stroke.
         */
        finger(x, y, back) {
            if (!on) return false;
            const now = o.now();
            if (f && f.gone) drop();                             // the next stroke takes over from a glide
            if (f && f.pair) return false;
            if (!f) { f = { x, y, back: back || [1, 1], from: null, pts: [[now, x, y]], gap: 0 }; return false; }
            const last = f.pts[f.pts.length - 1];
            if (last[1] === x && last[2] === y) return false;    // each sample comes twice
            f.gap = Math.max(f.gap, now - last[0]); f.pts.push([now, x, y]); if (f.pts.length > 100) f.pts.shift();
            const dx = (x - f.x) * f.back[0], dy = (f.y - y) * f.back[1];      // the pad's Y grows upwards
            let began = false;
            if (!f.from) {
                const ax = Math.abs(dx), ay = Math.abs(dy), d = Math.hypot(dx, dy);
                if (d < SURE || (d < START && Math.max(ax, ay) < CLEAR * Math.min(ax, ay))) return false;
                const side = ax > ay, mid = o.middle ? o.middle() : W / 2;
                f.from = side ? [mid - Math.sign(dx) * AWAY_X, H / 2] : [mid, H / 2 - Math.sign(dy) * AWAY_Y];
                f.mid = f.out = f.from;
                put([f.from]); began = true; glide();
                o.log('HAND drag ' + (side ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up') + ' from ' + f.from.join(','));
            }
            f.to = inside([f.from[0] + dx * GAIN, f.from[1] + dy * GAIN]);
            return began;
        },
        /**
         * Two fingers d apart on the pad, a = the angle between them when they came: two on the screen, for BMW's own map, which zooms by
         * them (0.6.2; CarPlay gets one finger only). They stay around the middle and only their distance follows: no turn, no drag.
         */
        pinch(d, a) {
            if (!on) return;
            if (f && f.pair && !f.gone) { f.to = d; return; }
            drop();
            const g = f = { pair: true, to: d, mid: d, out: d, end: 0 }, mine = run;
            const at = () => [-1, 1].map((s) => inside([PAIR_AT.x + s * Math.cos(a) * g.out * GAIN / 2, PAIR_AT.y - s * Math.sin(a) * g.out * GAIN / 2]));
            put([at()[0]]);                                      // one after the other, as fingers come
            const step = () => {
                if (mine !== run) return;
                if (g.gone && !g.end) g.end = o.now() + FLING_MS;
                if (g.gone && o.now() >= g.end) { drop(); return; }
                const was = g.out;
                g.mid += (g.to - g.mid) * EASE; g.out += (g.mid - g.out) * EASE;
                if (Object.keys(held).length < 2 || Math.abs(g.out - was) >= 0.5) put(at());
                o.setTimeout(step, FRAME_MS);
            };
            o.setTimeout(step, FRAME_MS);
            o.log('HAND two fingers, ' + Math.round(d) + ' apart');
        },
        /** a drag or a zoom has begun */
        busy: () => !!(f && !f.gone && (f.from || f.pair)),
        /** the finger left the pad; now: no glide (another finger came, a button is to be pressed) */
        lift(now) {
            if (!f || f.gone) { if (now) drop(); return; }
            if (!(f.from || f.pair) || now) { drop(); return; }
            if (f.pair) { f.gone = true; o.log('HAND two fingers up, ' + Math.round(f.to) + ' apart'); return; }
            const v = speed(f.pts, o.now());
            f.gone = true; f.v = v && [v[0] * GAIN * f.back[0], -v[1] * GAIN * f.back[1]];
            o.log('HAND lift, ' + (f.v ? 'glide ' + f.v.map((q) => q.toFixed(1)).join(',') + ' px/ms' : 'no glide') + ', longest wait for a place ' + Math.round(f.gap) + ' ms');
        },
        /** the display repeats a finger that rests */
        tick() { if (on && f && (f.from || f.pair) && held[0] && o.now() - sentAt >= KEEP_MS) put(Object.keys(held).map((id) => held[id])); },
        /** one made-up gesture; at(ms) counts frames, so a late timer makes it slower but never loses a lift */
        play(at, c) {
            drop();
            const mine = run; let n = 0;
            const step = () => {
                if (mine !== run) return;
                const pts = at(n++ * FRAME_MS);
                put((pts || []).map((p) => [c.x + p[0], c.y + p[1]]));
                if (pts) o.setTimeout(step, FRAME_MS);
            };
            step();
        },
        down: () => Object.keys(held).length,
    };
}

module.exports = { createHand, speed, tap, MAPS, auto, label, stepFrame, sender, pdu, listening, SIZE, PORT };
