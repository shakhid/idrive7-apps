'use strict';
/*
 * pageparts.js - what the pages "Scrolling", "Maps" and "Signs" are drawn with: the knob from above with the fingers on its touchpad, and the
 * rows of settings at the right.
 */
const D = require('./draw');

const C = D.C, RING = '#ff7350';
const LEFT = { x: 24, w: 560 }, RIGHT = { x: 600, w: 976 }, Y = 44, H = 468;
const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));

/* the knob from above, R = its touchpad */
function knob(cv, cx, cy, R) {
    cv.circle(cx, cy, R + 18, '#07090c');
    cv.arc(cx, cy, R + 7, R + 16, 0, 360, '#4a515d');
    const at = (r, t) => [cx + r * Math.sin(t), cy - r * Math.cos(t)];
    for (let i = 0; i < 72; i++) {
        const a = i * Math.PI / 36, b = a + Math.PI / 36 + 0.012, u = Math.cos(a + Math.PI / 72);
        cv.quad([at(R + 8, a), at(R + 15, a), at(R + 15, b), at(R + 8, b)], mix([60, 66, 78], u > 0 ? [213, 219, 228] : [118, 126, 140], u * u));
    }
    for (let i = 5; i > 0; i--) cv.arc(cx, cy, R + 2 - i * 2.2, R + 3 + i * 2.2, 0, 360, [255, 115, 80, 20]);
    cv.arc(cx, cy, R, R + 4.5, 0, 360, RING);
    cv.circle(cx, cy, R - 2, '#14171d');
    for (let r = R - 8, i = 0; r > 6; r -= 5, i++) cv.circle(cx, cy - i * 1.2, r, mix([17, 20, 27], [40, 46, 57], i * 5 / (R - 8)));
}
function finger(cv, x, y) { cv.circle(x, y, 17, [129, 196, 255, 70]); cv.circle(x, y, 11, C.light); }
function arrow(cv, x0, y0, x1, y1) {
    const a = Math.atan2(y1 - y0, x1 - x0), s = 13;
    cv.line(x0, y0, x1, y1, 4, C.light);
    [2.5, -2.5].forEach((k) => cv.line(x1, y1, x1 + s * Math.cos(a + k), y1 + s * Math.sin(a + k), 4, C.light));
}
function caption(cv, x, y, a, b, max) {
    D.text(cv, a, x, y, 22, C.text, { a: 'center', bold: true, max });
    D.text(cv, b, x, y + 26, 19, C.dim, { a: 'center', max });
}

/* the two panels of a page. own (the tab "Touchpad" of Auto Drive Mode X, pagepad.js): what stands in place of the left one's title, and at the right end
 * of the other title; plain: the title alone */
const own = { left: null, right: null };
function left(cv, title, plain) { D.panel(cv, LEFT.x, Y, LEFT.w, H, own.left && !plain ? '' : title); if (own.left && !plain) own.left(cv); }
function right(cv, title, plain) { D.panel(cv, RIGHT.x, Y, RIGHT.w, H, title); if (own.right && !plain) own.right(cv); }

/* rows: [{ key, sub (a second, small line), by (of a switch: a number of its own beside it) }], dy apart from y0 on, h: the fields' height */
function rows(cv, p, list, y0, dy, h) {
    const x = RIGHT.x, w = RIGHT.w, fw = 330, fh = h || 46, text = 31 - (46 - fh) / 2, tall = Math.min(50, dy - 1);
    const stepper = (key, bx, y) => {
        D.stepper(cv, bx, y, 200, fh, p.number(key), p.unit(key), p.on(key + '-1') ? -1 : p.on(key + '1') ? 1 : 0);
        [-1, 1].forEach((d) => cv.target(d < 0 ? bx : bx + 148, y, 52, fh, () => p.step(key, d), key + d, 6));
        p.tap(bx + 60, y, 80, fh, () => p.choose(key));      // the number itself opens the list (touch only)
    };
    list.forEach((r, i) => {
        const y = y0 + i * dy, s = p.item(r.key), by = r.by, max = s.type === 'bool' ? w - (by ? 348 : 118) : w - fw - 50;
        if (i) cv.fillRect(x + 18, y - (h ? (dy - h + 1) / 2 : 6.5), w - 36, 1, C.line);
        D.text(cv, p.label(r.key), x + 18, y + (r.sub ? 21 : text), 23, C.text, { max });
        if (r.sub) D.text(cv, r.sub, x + 18, y + 43, 18, C.dim, { max });
        if (s.type === 'bool') {
            if (by) stepper(by, x + w - 318, y);
            D.toggle(cv, x + w - 82, y + (fh - 34) / 2, !!p.get(r.key));
            if (by) cv.target(x + w - 100, y - 2, 92, Math.min(tall, fh + 4), () => p.flip(r.key), r.key, 6); else cv.target(x + 8, y - 2, w - 16, Math.min(tall, fh + 4), () => p.flip(r.key), r.key, 6);
        } else if (p.numeric(r.key)) stepper(r.key, x + w - 218, y);
        else {
            const bx = x + w - fw - 18;
            D.field(cv, { x: bx, y, w: fw, h: fh, value: p.name(r.key), on: p.on(r.key) });
            cv.target(bx, y, fw, fh, () => p.choose(r.key), r.key, 6);
        }
    });
}

module.exports = { own, left, right, knob, finger, arrow, caption, rows, LEFT, RIGHT, Y, H };
