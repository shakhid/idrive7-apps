'use strict';
/*
 * hand.js - fingers on the car's display, for the Sensor page of NAV Probe (since 0.5.6). Each finger is sent the way the display
 * itself sends it: a touch PDU to the HMI's port 30567 on this unit. Two uses:
 *   - Scroll: a finger that moves on the knob becomes a finger dragged over the screen (BMW's menus, CarPlay's lists, its map);
 *   - Start test (0.6.0): presses of the map's own + and - in CarPlay, each with its number over the screen, then the same by two
 *     fingers moved apart or together on the knob: CarPlay in this car hands the iPhone one finger, so a pinch cannot zoom.
 *
 * The PDU's fields are from Vizualyse's notes (idrive-apps tools/mgu-emu: 12 words of 8 bytes, the HMI reads the second half
 * of each; 6 bytes a finger, so the second one lies across two words), IterioDev's and the kit's renderd/src/touch.c.
 * Whether the HMI takes one from an app, and hands it to CarPlay, is what the test finds out.
 * Every finger that goes down comes up again: at the end, on a stop, when the pad goes quiet.
 */
const dgram = require('dgram');
const PORT = 30567, W = 1920, H = 720, SIZE = 96;
const DOWN = 1, MOVE = 2, UP = 3, FRAME_MS = 20, KEEP_MS = 60, START = 14, GAIN = 1.8;
const MARGIN = 30, AWAY = 170;       // AWAY: a drag starts on the side it comes from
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
 * Where the maps have their buttons, screen px, measured on the owner's photos of 2026-12-30. PAN (four arrows) is Waze's, on its
 * normal screen; it opens the mode with + / - / Done, which has them within 12 px of the same places in Waze, Google Maps
 * and Apple Maps, and stays until Done is pressed. PAN is pressed at its right edge: with the mode already open the middle
 * would meet the end of Waze's Overview button.
 */
const PAN = { x: 322, y: 52 }, PLUS = { x: 1864, y: 560 }, MINUS = { x: 1864, y: 664 }, DONE = { x: 1812, y: 56 };
/**
 * Start test's steps, in this order (0.6.0; 0.5.8's found that drags scroll CarPlay and BMW, and no gesture zooms). go: a screen
 * to open (main.js), then settle ms once it is in front; at: a press at c, only while where is in front; live: ms in which the
 * person's own two fingers on the knob open the mode, press + and - and then Done (pad.js).
 */
const AUTO = [
    { go: 'map', where: 'carplay', settle: 6000 },
    { name: 'arrows', where: 'carplay', c: PAN, at: tap },
    { name: 'plus', where: 'carplay', c: PLUS, at: tap }, { name: 'plus', where: 'carplay', c: PLUS, at: tap },
    { name: 'done', where: 'carplay', c: DONE, at: tap },         // does the map keep its size?
    { name: 'arrows again', where: 'carplay', c: PAN, at: tap },
    { name: 'minus', where: 'carplay', c: MINUS, at: tap }, { name: 'minus', where: 'carplay', c: MINUS, at: tap },
    { name: 'done again', where: 'carplay', c: DONE, at: tap },
    { live: 90000, where: 'carplay' },
];
const STEPS = AUTO.filter((x) => x.at).length;

/** Does anybody listen on the HMI's touch port? /proc/net/udp's text -> true / false (the test's log) */
const listening = (text) => String(text || '').split('\n').some((l) => new RegExp('^\\s*\\d+: [0-9A-F]{8}:' + PORT.toString(16).toUpperCase() + ' ').test(l));

/** o: { now(), send(buf), log(line), setTimeout } */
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
    return {
        start() { on = true; f = null; },
        stop() { on = false; f = null; run++; put([]); },
        /** the finger's place on the pad; -> true when a drag starts. A finger or a hand that only rests touches nothing. */
        finger(x, y) {
            if (!on) return false;
            if (!f) { f = { x, y, from: null }; return false; }
            const dx = x - f.x, dy = f.y - y;                    // the pad's Y grows upwards
            let began = false;
            if (!f.from) {
                if (Math.hypot(dx, dy) < START) return false;
                const side = Math.abs(dx) > Math.abs(dy);
                f.from = side ? [W / 2 - Math.sign(dx) * 2 * AWAY, H / 2] : [W / 2, H / 2 - Math.sign(dy) * AWAY];
                put([f.from]); began = true;
                o.log('HAND drag ' + (side ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up') + ' from ' + f.from.join(','));
            }
            put([[clamp(f.from[0] + dx * GAIN, MARGIN, W - MARGIN), clamp(f.from[1] + dy * GAIN, MARGIN, H - MARGIN)]]);
            return began;
        },
        lift() { const dragged = f && f.from; f = null; if (on && dragged) put([]); },
        /** the display repeats a finger that rests */
        tick() { if (on && f && held[0] && o.now() - sentAt >= KEEP_MS) put([held[0]]); },
        /** one made-up gesture; at(ms) counts frames, so a late timer makes it slower but never loses a lift */
        play(at, c) {
            const mine = ++run; let n = 0;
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

module.exports = { createHand, tap, PAN, PLUS, MINUS, DONE, label, stepFrame, sender, pdu, listening, AUTO, STEPS, SIZE, PORT };
