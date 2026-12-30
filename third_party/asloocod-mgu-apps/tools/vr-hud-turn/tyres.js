'use strict';
/*
 * tyres.js - the tyre pressures (the section "Tyres" of the tab "Tachometer"): a car from above with the pressure and the temperature at each wheel, by itself anywhere
 * on the HUD, there while a tyre is low, or always. The same file in the service (tyrerun.js) and in the app (its picture of the HUD).
 *
 *   wanted(app)            -> is it chosen at all
 *   shows(app, data, was)  -> is it there now; was: it was there before (a tyre at the limit does not flicker)
 *   view(app, data)        -> { data, cx, cy, w, h, k, dim, box }: its middle and size on the 800 x 480 canvas
 *   draw(cv, app, data)    -> drawn round (0, 0) in px of 100 %, on a surface of tachodraw.js scaled()
 *   data: { p: { FL, FR, RL, RR } bar, tgt: the same (what the car wants), t: °C, unit: 'bar' or 'psi' }, null where the car sends nothing
 *
 * The look, the sizes and the limits are those of Redline's tyre widget (apps/redline/hud-tyres.js and tyres.js of cauliflowermossgrape's idrive7-apps, MIT License,
 * Copyright (c) 2026 cauliflowermossgrape, see LICENSE.idrive7-apps).
 */
const layout = require('./layout');
const { CLEAR } = require('./config');

const CORNERS = ['FL', 'FR', 'RL', 'RR'];
const LOW = 0.85, FINE = 0.88, SOFT = 0.93, HIGH = 1.15;        // of the target
const COL = { low: '#ff2a2a', warm: '#ff8a2e', fine: '#2fd27a', text: '#ffffff', none: '#808080', car: '#8f8f8f', glass: '#555555' };
const isNum = (v) => typeof v === 'number' && isFinite(v);
const num = (v, usual) => (Number.isInteger(v) ? v : usual);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const of = (d, c) => (isNum(d.p[c]) && isNum(d.tgt[c]) && d.tgt[c] > 0 ? d.p[c] / d.tgt[c] : null);

const wanted = (app) => app.tyres_show === 'low' || app.tyres_show === 'always';
function shows(app, data, was) {
    if (!wanted(app) || !data || !CORNERS.some((c) => isNum(data.p[c]))) return false;
    return app.tyres_show === 'always' || CORNERS.some((c) => { const r = of(data, c); return r !== null && r < (was ? FINE : LOW); });
}
function toneOf(d, c) {
    if (!isNum(d.p[c])) return COL.none;
    const r = of(d, c);
    return r === null ? COL.text : r < LOW ? COL.low : r < SOFT || r > HIGH ? COL.warm : COL.fine;
}
const textOf = (bar, unit) => (!isNum(bar) ? '–' : unit === 'psi' ? String(Math.round(bar * 14.5038)) : bar.toFixed(1));

/* px at 100 %: the car, its tyres, the numbers beside them */
const BODY = [26, 72, 10], TYRE = [6, 17], GAP = BODY[0] / 2 + 2 + TYRE[0] + 5, SUB = 13;
const width = (s, size) => layout.textWidth(s, size, 'bold');
function cells(app, data) {
    const temp = app.tyres_temp !== false, big = temp ? 24 : 30, target = app.tyres_target === true;
    return CORNERS.map((c) => {
        const text = textOf(data.p[c], data.unit), norm = target && isNum(data.tgt[c]) ? textOf(data.tgt[c], data.unit) : null, t = temp && isNum(data.t[c]) ? (data.t[c] < 0 ? '–' : '') + Math.abs(Math.round(data.t[c])) + '°' : null;
        const pw = width(text, big), nw = norm === null ? 0 : 9 + width(norm, SUB);
        return { c, left: c[1] === 'L', text, norm, t, big, pw, w: Math.max(pw + nw, t === null ? 0 : width(t, SUB)), y: (c[0] === 'F' ? (temp ? 21 : 30) : temp ? 59 : 68) - 38, ty: (c[0] === 'F' ? 37 : 75) - 38 };
    });
}
function view(app, data) {
    const k = num(app.tyres_scale, 100) / 100, half = GAP + Math.max.apply(null, cells(app, data).map((q) => q.w)), pad = CLEAR / 2 + 2;
    const w = Math.min(800, 2 * Math.ceil(half * k + pad)), h = Math.min(480, 2 * Math.ceil(39 * k + pad));
    const cx = Math.round(clamp(400 + num(app.tyres_shift, 250), w / 2, 800 - w / 2)), cy = Math.round(clamp(240 - num(app.tyres_up, -120), h / 2, 480 - h / 2));
    return { data, cx, cy, w, h, k, dim: num(app.tyres_brightness, 100) / 100, box: { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 } };
}
function round(cv, x, y, w, h, r, c) {
    cv.fillRect(x + r, y, w - 2 * r, h, c); cv.fillRect(x, y + r, w, h - 2 * r, c);
    [[x + r, y + r], [x + w - r, y + r], [x + r, y + h - r], [x + w - r, y + h - r]].forEach((p) => cv.circle(p[0], p[1], r, c));
}
function draw(cv, app, data) {
    const W = BODY[0], H = BODY[1], r = BODY[2], x = -W / 2, y = -H / 2, l = 1.5, list = cells(app, data);
    [[x + r, y, W - 2 * r, l], [x + r, y + H - l, W - 2 * r, l], [x, y + r, l, H - 2 * r], [x + W - l, y + r, l, H - 2 * r]].forEach((q) => cv.fillRect(q[0], q[1], q[2], q[3], COL.car));
    [[1, -1, 0], [1, 1, 90], [-1, 1, 180], [-1, -1, 270]].forEach((q) => cv.arc(q[0] * (W / 2 - r), q[1] * (H / 2 - r), r - l, r, q[2], q[2] + 90, COL.car));
    round(cv, x + 4, y + 14, W - 8, 7, 2.5, COL.glass); round(cv, x + 5, y + H - 18, W - 10, 5, 2, COL.glass);
    cv.text(data.unit === 'psi' ? 'PSI' : app.lang === 'ru' ? 'бар' : 'bar', 0, 5, 11, COL.text, 'center', 'regular');
    list.forEach((q) => {
        const edge = q.left ? -GAP : GAP, tone = toneOf(data, q.c), nw = q.norm === null ? 0 : 9 + width(q.norm, SUB), px = q.left ? edge - nw - q.pw : edge;
        round(cv, q.left ? x - 2 - TYRE[0] : -x + 2, (q.c[0] === 'F' ? 6 : 53) - 38, TYRE[0], TYRE[1], 2, tone);
        cv.text(q.text, px, q.y, q.big, tone, 'left', 'bold');
        if (q.norm !== null) { const sx = px + q.pw + 2; cv.line(sx, q.y + 1, sx + 5, q.y - 11, 1.4, COL.car); cv.text(q.norm, sx + 7, q.y, SUB, COL.text, 'left', 'bold'); }
        const t = data.t[q.c];
        if (q.t !== null) cv.text(q.t, q.left ? edge - width(q.t, SUB) : edge, q.ty, SUB, t > 105 ? COL.low : t > 90 ? COL.warm : COL.text, 'left', 'bold');
    });
}

module.exports = { CORNERS, wanted, shows, view, draw, round };
