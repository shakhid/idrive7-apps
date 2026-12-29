'use strict';
/*
 * mouse.js - the Mouse test of NAV Probe (0.5.6): the pad on the knob as a mouse over any screen. A round pointer drawn
 * by mgu-renderd in a small window of its own, and a finger sent the way the car's display sends it: a touch PDU to the
 * HMI's port 30567 on this unit. One finger moves the pointer, a short tap presses there, two fingers drag there (scroll).
 *
 * The PDU's fields are from IterioDev's and Vizualyse's notes (Vizualyse/idrive-apps knowledge/input.md) and the kit's
 * renderd/src/touch.c. Whether the HMI takes one from an app, and hands it to CarPlay, is what the test finds out.
 * Every finger that goes down comes up again: at the end, on a stop, when the pad goes quiet.
 */
const dgram = require('dgram');
const PORT = 30567, W = 1920, H = 720, SIZE = 56;
const DOWN = 1, MOVE = 2, UP = 3, STEP_MS = 20, TAP_STEPS = 3, KEEP_MS = 60;
const TAP_MS = 250, TAP_MOVE = 14, GAIN = 1.8, FAST = 5, DRAG = 1.6;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** One touch of the display: x, y in screen px, ev DOWN / MOVE / UP. 16 bytes of header, 96 of payload. */
function pdu(x, y, ev) {
    const b = Buffer.alloc(112);
    b.writeUInt32BE(0xB0048002, 0); b.writeUInt32BE(96, 4);
    b[28] = 0x80; b[53] = 1;
    b.writeUInt16BE(clamp(Math.round(x), 0, W - 1), 54); b.writeUInt16BE(clamp(Math.round(y), 0, H - 1), 60);
    b[62] = 50; b[63] = ev << 4;
    return b;
}

/** The sender: a UDP socket to the HMI on this unit, made at the first touch. */
function sender(log) {
    let s = null;
    return {
        send(buf) {
            if (!s) { s = dgram.createSocket('udp4'); s.on('error', (e) => { log('MOUSE socket error ' + e.message); s = null; }); if (s.unref) s.unref(); }
            s.send(buf, 0, buf.length, PORT, '127.0.0.1', (e) => { if (e) log('MOUSE send error ' + e.message); });
        },
        close() { if (s) { try { s.close(); } catch (e) { /* closed */ } s = null; } },
    };
}

/** The pointer over the screen. make() -> the kit's RenderClient, frame() -> a recording SIZE x SIZE. */
function pointer(make, frame) {
    let gpu = null, at = 0, x = 0, y = 0;
    const place = () => gpu.place({ x: Math.round(x - SIZE / 2), y: Math.round(y - SIZE / 2), w: SIZE, h: SIZE, scale: 1, ox: 0, oy: 0 });
    return {
        ready: () => !!(gpu && gpu.ready),
        show(px, py) { x = px; y = py; if (gpu) return; gpu = make(); gpu.on('ready', () => { place(); gpu.frame(frame()); }); place(); gpu.show(true); gpu.connect(); },
        /** the renderer hides an app that says nothing for 3 s: a frame a second when nothing moves */
        move(px, py, now) { if (!gpu || (px === x && py === y && now - at < 1000)) return; x = px; y = py; at = now; place(); gpu.frame(frame()); },
        hide() { if (!gpu) return; gpu.show(false); gpu.close(); gpu = null; },
    };
}

/** o: { now(), send(buf), pointer, log(line), setTimeout } */
function createMouse(o) {
    let on = false, x = W / 2, y = H / 2, f = null, down = false, downAt = 0, tapping = false, presses = 0, drags = 0, dx0 = 0, dy0 = 0;
    const put = (ev, px, py) => { o.send(pdu(px, py, ev)); downAt = o.now(); };
    const up = () => { if (!down) return; down = false; put(UP, dx0, dy0); };
    const press = () => {
        if (tapping || down) return;
        tapping = true; presses++;
        const px = x, py = y;
        dx0 = px; dy0 = py;
        o.log('MOUSE press ' + Math.round(px) + ',' + Math.round(py));
        down = true; put(DOWN, px, py);
        let n = 0;
        const step = () => { if (!down) { tapping = false; return; } if (n++ < TAP_STEPS) { put(MOVE, px, py); o.setTimeout(step, STEP_MS); } else { up(); tapping = false; } };
        o.setTimeout(step, STEP_MS);
    };
    return {
        start() { on = true; f = null; x = W / 2; y = H / 2; presses = drags = 0; o.pointer.show(x, y); o.log('MOUSE on'); },
        stop() { if (!on) return; on = false; f = null; up(); o.pointer.hide(); o.log('MOUSE off: ' + presses + ' presses, ' + drags + ' drags'); },
        on: () => on,
        /** the finger's place, pad units; the second finger's when there are two */
        finger(x1, y1, two) {
            if (!on) return;
            const now = o.now();
            if (!f) { f = { t: now, x: x1, y: y1, lx: x1, ly: y1, lt: now, far: 0, two: false }; }
            if (two && !f.two) { f.two = true; f.lx = x1; f.ly = y1; }
            const mx = x1 - f.lx, my = y1 - f.ly;
            f.far = Math.max(f.far, Math.hypot(x1 - f.x, y1 - f.y));
            if (f.far <= TAP_MOVE) return;                       // still a possible tap: the pointer holds still
            const dt = clamp(now - f.lt, 10, 100);
            f.lx = x1; f.ly = y1; f.lt = now;
            if (f.two) {                                         // a finger on the screen from the pointer on: scroll
                if (tapping) return;
                if (!down) { down = true; drags++; dx0 = x; dy0 = y; put(DOWN, x, y); o.log('MOUSE drag from ' + Math.round(x) + ',' + Math.round(y)); }
                dx0 = clamp(dx0 + mx * DRAG, 0, W - 1); dy0 = clamp(dy0 - my * DRAG, 0, H - 1);
                put(MOVE, dx0, dy0);
                return;
            }
            const g = GAIN + (FAST - GAIN) * clamp(Math.hypot(mx, my) / dt - 0.1, 0, 1);
            x = clamp(x + mx * g, 0, W - 1); y = clamp(y - my * g, 0, H - 1);   // the pad's Y grows upwards
            o.pointer.move(x, y, now);
        },
        lift() {
            const g = f; f = null;
            if (!on || !g) return;
            if (g.two) { up(); return; }
            if (g.far <= TAP_MOVE && o.now() - g.t <= TAP_MS) press();
        },
        tick() {
            if (!on) return;
            const now = o.now();
            o.pointer.move(x, y, now);
            if (down && !tapping && now - downAt >= KEEP_MS) put(MOVE, dx0, dy0);       // the display repeats a finger that rests
        },
        at: () => [x, y],
        counts: () => ({ presses, drags }),
    };
}

module.exports = { createMouse, pointer, sender, pdu, SIZE, PORT };
