'use strict';
/*
 * hand.js - fingers on the car's display. A finger is sent the way the display itself sends it: a touch PDU to the HMI's port
 * 30567 on this unit. Made and measured in NAV Probe (apps/nav_probe/hand.js, docs/MAINTAINING.md); used here for
 *   - a drag: one finger over the screen, in even steps, gliding on after the finger left the pad (lists, pages, the maps);
 *   - two fingers moved apart or together over BMW's screens: BMW's own map zooms by them;
 *   - a press of a CarPlay map's own + and -: CarPlay in this car hands the iPhone one finger, so a pinch cannot zoom there.
 *
 * The PDU's fields are from Vizualyse's notes (idrive-apps tools/mgu-emu: 12 words of 8 bytes, the HMI reads the second half
 * of each; 6 bytes a finger, so the second one lies across two words), IterioDev's and the kit's renderd/src/touch.c.
 * Every finger that goes down comes up again: at the end, on a stop, when the pad goes quiet.
 */
const dgram = require('dgram');
const PORT = 30567, W = 1920, H = 720;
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

/** one press: a finger down at the centre for 80 ms; null = over */
const tap = (ms) => (ms >= 120 ? null : ms < 80 ? [[0, 0]] : []);
/**
 * Where the maps have their buttons, screen px, measured on the owner's photos of 2026-12-30. Waze and Google Maps: pan (four arrows,
 * on the normal screen) opens the mode with + / - / Done, which stays until Done; Apple Maps has + and - on its normal screen. Waze's pan
 * is on CarPlay's top bar, which hides itself when nothing is touched: the first touch only brings it back (Apple, CPMapTemplate). So it is
 * pressed twice (bar), at its right edge: with the mode open there is only the map there (Overview ends at 325, pan at 374). In the car
 * (2026-12-31, 0.1.1) one press left the mode closed, and + / - / Done met the search, the report and the microphone: the same places. CarPlay does not tell
 * which map is in front: the person chooses it in the settings.
 * here = back to the car's place. Waze (photo of 2026-12-31) shows it only when the map was moved, over the house; else, and with the mode open,
 * there is only the map. Apple Maps: the arrow at the top, always there. Google Maps has "Where am I" in
 * the place of its search field, so not that: back = "Reset", there only in the mode and with a moved map, else the map (photos of 2026-12-31).
 */
const PLUS = { x: 1864, y: 560 }, MINUS = { x: 1864, y: 664 }, DONE = { x: 1812, y: 56 };
const MAPS = {
    waze: { name: 'Waze', bar: true, pan: { x: 348, y: 52 }, here: { x: 1867, y: 334 }, plus: PLUS, minus: MINUS, done: DONE },
    google: { name: 'Google Maps', pan: { x: 1864, y: 668 }, back: { x: 1582, y: 53 }, plus: PLUS, minus: MINUS, done: DONE },
    apple: { name: 'Apple Maps', plus: { x: 1864, y: 580 }, minus: { x: 1864, y: 668 }, here: { x: 1864, y: 57 } },
};
/** BMW's own map, "Back to current location": there only while the map is moved or zoomed, wide (about 750-1390) and always in the same place (photo and video of 2026-12-31) */
const BMW_HERE = { x: 1040, y: 656 };
/** Does anybody listen on the HMI's touch port? /proc/net/udp's text -> true / false (the app's log) */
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

/** o: { now(), send(buf), log(line), setTimeout, gain() -> 1 = as measured, coast() -> glide on after the finger?, middle() -> the x where drags start: right of the panels CarPlay's maps have on the left } */
function createHand(o) {
    let f = null, held = {}, sentAt = 0, run = 0;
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
        stop() { drop(); },
        /**
         * The finger's place on the pad; -> true when a drag starts. A finger or a hand that only rests touches nothing.
         * back [sideways, up and down] = -1: the drag goes against the finger, so the view goes with it; 0: a drag
         * that begins this way is none. Kept for the whole stroke.
         */
        finger(x, y, back) {
            const now = o.now();
            if (f && f.gone) drop();                             // the next stroke takes over from a glide
            if (f && (f.pair || f.mute)) return false;
            if (!f) { f = { x, y, back: back || [1, 1], from: null, gain: GAIN * (o.gain ? o.gain() : 1), pts: [[now, x, y]], gap: 0 }; return false; }
            const last = f.pts[f.pts.length - 1];
            if (last[1] === x && last[2] === y) return false;    // each sample comes twice
            f.gap = Math.max(f.gap, now - last[0]); f.pts.push([now, x, y]); if (f.pts.length > 100) f.pts.shift();
            const dx = (x - f.x) * f.back[0], dy = (f.y - y) * f.back[1];      // the pad's Y grows upwards
            let began = false;
            if (!f.from) {
                const ax = Math.abs(x - f.x), ay = Math.abs(y - f.y), d = Math.hypot(ax, ay);
                if (d < SURE || (d < START && Math.max(ax, ay) < CLEAR * Math.min(ax, ay))) return false;
                const side = Math.abs(x - f.x) > Math.abs(y - f.y), mid = o.middle ? o.middle() : W / 2;
                if (!f.back[side ? 0 : 1]) { f.mute = true; return false; }
                f.from = side ? [mid - Math.sign(dx) * AWAY_X, H / 2] : [mid, H / 2 - Math.sign(dy) * AWAY_Y];
                f.mid = f.out = f.from;
                put([f.from]); began = true; glide();
                o.log('HAND drag ' + (side ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up') + ' from ' + f.from.join(','));
            }
            f.to = inside([f.from[0] + dx * f.gain, f.from[1] + dy * f.gain]);
            return began;
        },
        /**
         * Two fingers d apart on the pad, a = the angle between them when they came: two on the screen, for BMW's own map, which zooms by
         * them (CarPlay gets one finger only). They stay around the middle and only their distance follows: no turn, no drag.
         */
        pinch(d, a) {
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
            const v = o.coast && !o.coast() ? null : speed(f.pts, o.now());
            f.gone = true; f.v = v && [v[0] * f.gain * f.back[0], -v[1] * f.gain * f.back[1]];
            o.log('HAND lift, ' + (f.v ? 'glide ' + f.v.map((q) => q.toFixed(1)).join(',') + ' px/ms' : 'no glide') + ', longest wait for a place ' + Math.round(f.gap) + ' ms');
        },
        /** the display repeats a finger that rests */
        tick() { if (f && (f.from || f.pair) && held[0] && o.now() - sentAt >= KEEP_MS) put(Object.keys(held).map((id) => held[id])); },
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

module.exports = { createHand, speed, tap, MAPS, BMW_HERE, sender, pdu, listening, PORT };
