'use strict';
/*
 * extradraw.js - the picture of the group of extra items (extras.js says what stands where), RGBA, w x h, drawn with middle.js's own
 * strokes. With extra_clear the ground behind the group is solid black instead of see-through: black is nothing on the glass, so
 * whatever lies under this picture on the HUD (a map of another app) is not seen there.
 */
const { palette, paint } = require('./middle');
const { CAP, ICONS: SIGNS, tankPump, flakeR, ringR, clamp01 } = require('./layout');
const { CABIN, ICONS, paleOf, iconPaleOf } = require('./extras');
const fuel = require('./fuel');
const lane = require('./lane');
const doors = require('./doors');

function putRing(px, cx, cy, r0, r1, rgb) {
    for (let y = Math.floor(cy - r1 - 1); y <= cy + r1 + 1; y++) {
        for (let x = Math.floor(cx - r1 - 1); x <= cx + r1 + 1; x++) {
            const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
            paint.put(px, x, y, rgb, clamp01(r1 + 0.5 - d) * (r0 > 0 ? clamp01(d - r0 + 0.5) : 1));
        }
    }
}
function putCabin(px, x, y, h, rgb) {
    const bar = (a, b, t) => paint.putBar(px, x + a[0] * h, y + a[1] * h, x + b[0] * h, y + b[1] * h, t * h, rgb), T = CABIN.tube, B = CABIN.bulb;
    CABIN.paths.forEach((p) => p.slice(1).forEach((q, i) => bar(p[i], q, CABIN.line)));
    CABIN.wheels.forEach((w) => putRing(px, x + w[0] * h, y + w[1] * h, CABIN.wheel[0] * h, CABIN.wheel[1] * h, rgb));
    bar([T[0], T[1] + T[2]], [T[0], T[3]], 2 * T[2]);
    putRing(px, x + T[0] * h, y + B[0] * h, 0, B[1] * h, rgb);
}

/* the icons of the last picture: a value that changes does not change its icon, and that is most of the work. paint draws it at (x, y) of
 * a small picture of its own; what is kept is how much of each pixel it covers */
let kept = {};
function stamp(px, next, id, x, y, w, h, rgb, paint1) {
    const x0 = Math.floor(x) - 1, y0 = Math.floor(y) - 1, fx = x - x0, fy = y - y0, key = [id, fx.toFixed(2), fy.toFixed(2), w.toFixed(2), h.toFixed(2)].join(' ');
    let q = kept[key];
    if (!q) {
        const s = Buffer.alloc((Math.ceil(w) + 4) * (Math.ceil(h) + 4) * 4), W = s.w = Math.ceil(w) + 4;
        s.h = Math.ceil(h) + 4;
        paint1(s, fx, fy);
        q = { w: W, a: Buffer.alloc(s.length / 4) };
        for (let i = 0; i < q.a.length; i++) q.a[i] = s[i * 4 + 3];
    }
    next[key] = q;
    for (let i = 0; i < q.a.length; i++) if (q.a[i]) paint.put(px, x0 + i % q.w, y0 + Math.floor(i / q.w), rgb, q.a[i] / 255);
}

/* one picture at a time, its memory used again (the client copies it) */
let sheet = null;
function blank(w, h) {
    if (sheet && sheet.w === w && sheet.h === h) return sheet.fill(0);
    sheet = Buffer.alloc(w * h * 4);
    sheet.w = w; sheet.h = h;
    return sheet;
}

/* black under the picture inside b, its corners rounded */
function clear(px, b, r) {
    for (let y = Math.max(0, Math.floor(b.y0)); y < Math.min(px.h, b.y1); y++) {
        for (let x = Math.max(0, Math.floor(b.x0)); x < Math.min(px.w, b.x1); x++) {
            const dx = Math.max(b.x0 + r - x - 0.5, x + 0.5 - b.x1 + r, 0), dy = Math.max(b.y0 + r - y - 0.5, y + 0.5 - b.y1 + r, 0);
            const under = clamp01(r + 0.5 - Math.hypot(dx, dy)), i = (y * px.w + x) * 4, a = px[i + 3] / 255, all = a + under * (1 - a);
            if (all <= a) continue;
            for (let c = 0; c < 3; c++) px[i + c] = Math.round(px[i + c] * a / all);
            px[i + 3] = Math.round(all * 255);
        }
    }
}

/* at: { dx, dy } as middle.js draw(); arrows: the arrows' colour */
function draw(app, view, w, h, at, arrows) {
    const px = blank(w, h), next = {}, col = palette(app.extra_color, app.extra_brightness, arrows), S = view.S, cx = w / 2 + at.dx, cy = h / 2 + at.dy;
    const pale = iconPaleOf(app), sign = {};
    Object.keys(col).forEach((c) => { sign[c] = col[c].map((v) => v * pale); });
    view.parts.forEach((p) => {
        const x = cx + p.x, mid = cy + p.mid, y = mid - p.ih / 2, main = p.cold ? col.ice : col.text, low = p.level <= fuel.LOW ? sign.red : sign.text;
        const icon = (name, rgb, draw1) => stamp(px, next, name, x, y, p.iw, p.ih, rgb, draw1), W1 = [1, 1, 1];
        if (p.text) paint.putText(px, p.text, cx + p.tx, Math.round(mid + S * CAP / 2), S, main, 'bold');
        if (p.word) paint.putText(px, p.word, cx + p.wx, Math.round(cy + p.wy), p.ws, col.text.map((v) => v * paleOf(app)), 'regular');
        if (p.text && !p.iw) return;
        if (p.gauge) {
            const g = p.gauge, k = p.k;
            paint.putGauge(px, { w: g.w * k, h: g.h * k, label: g.label * k, labels: (g.labels || []).map((l) => [l[0], l[1] * k, l[2] * k]), at: (a, b) => g.at(a / k, b / k) }, x, y, col);
        } else if (p.id === 'hold') paint.putHold(px, x + p.iw / 2, mid, ringR(p.u), sign.hold);
        else if (p.cold) paint.putFlake(px, x + p.iw / 2, mid, flakeR(p.u), sign.ice);
        else if (p.id === 'average') paint.putAvg(px, x + p.iw / 2, mid, p.u, sign.text);
        else if (p.id === 'cabin') icon('cabin', sign.text, (s, a, b) => putCabin(s, a, b, p.ih, W1));
        else if (p.id === 'gauge' || p.id === 'litres') icon('pump' + p.level, low, (s, a, b) => paint.putIcon(s, { w: SIGNS.petrol.w, on: tankPump(p.level) }, a, b + p.ih / 2, p.ih, W1));
        else if (SIGNS[p.id]) icon(p.id, sign.text, (s, a, b) => paint.putIcon(s, SIGNS[p.id], a, b + p.ih / 2, p.ih, W1));
        else if (ICONS[p.id]) icon(p.id === 'soc' ? 'soc' + p.level : p.id, sign.text, (s, a, b) => paint.putIcon(s, { w: ICONS[p.id].w, on: p.id === 'soc' ? ICONS.soc.on(p.level) : ICONS[p.id].on }, a, b + p.ih / 2, p.ih, W1));
    });
    kept = next;
    const b = view.box, pad = view.pad;
    if (app.extra_clear !== false) clear(px, { x0: cx + b.x0 - pad, y0: cy + b.y0 - pad, x1: cx + b.x1 + pad, y1: cy + b.y1 + pad }, view.round);
    return px;
}

/* the oil and coolant temperatures beside the rev scale (tacho.js tempsView), over black with ground: true */
function drawTemps(view, w, h, at, ground) {
    const px = Buffer.alloc(w * h * 4), cx = w / 2 + at.dx, cy = h / 2 + at.dy, b = view.box, pad = view.pad;
    px.w = w; px.h = h;
    view.parts.forEach((p) => {
        const mid = cy + p.mid, m = p.mark;
        paint.putText(px, p.text, cx + p.tx, Math.round(mid + p.S * CAP / 2), p.S, p.color, 'bold');
        if (m && m.icon) paint.putIcon(px, { w: ICONS[m.icon].w / ICONS[m.icon].h, on: (x, y) => ICONS[m.icon].on(x * ICONS[m.icon].h, y * ICONS[m.icon].h) }, cx + m.x, mid, m.h, p.markColor);
        else if (m) paint.putText(px, m.word, cx + m.x, Math.round(mid + m.size * CAP / 2), m.size, p.markColor, 'bold');
    });
    if (ground) clear(px, { x0: cx + b.x0 - pad, y0: cy + b.y0 - pad, x1: cx + b.x1 + pad, y1: cy + b.y1 + pad }, view.round);
    return px;
}

/* the lane sign (lane.js), size px large, k: its brightness; dark: the dark half of a flash, only what is behind it; pad: black that far round it, null: none */
function drawLane(size, k, dark, pad, w, h, at) {
    const px = Buffer.alloc(w * h * 4), x0 = Math.round(w / 2 + at.dx - size / 2), y0 = Math.round(h / 2 + at.dy - size / 2), rgb = lane.GREEN.map((v) => v * k);
    px.w = w; px.h = h;
    if (!dark) { const a = lane.cover(size); for (let i = 0; i < a.length; i++) if (a[i]) paint.put(px, x0 + i % size, y0 + Math.floor(i / size), rgb, a[i] / 255); }
    if (pad !== null) clear(px, { x0: x0 - pad, y0: y0 - pad, x1: x0 + size + pad, y1: y0 + size + pad }, 6);
    return px;
}

/* a picture of doors.js: list in its box, p: where it stands (place()), k: the brightness; pad as above */
function drawDoors(list, box, p, k, pad, w, h, at) {
    const px = Buffer.alloc(w * h * 4), a = doors.cover(list, box, p.k, p.w, p.h), x0 = Math.round(w / 2 + at.dx - p.w / 2), y0 = Math.round(h / 2 + at.dy - p.h / 2);
    px.w = w; px.h = h;
    for (let i = 0; i < p.w * p.h; i++) if (a[i * 4 + 3]) paint.put(px, x0 + i % p.w, y0 + Math.floor(i / p.w), [a[i * 4], a[i * 4 + 1], a[i * 4 + 2]].map((v) => v / 255 * k), a[i * 4 + 3] / 255);
    if (pad !== null) clear(px, { x0: x0 - pad, y0: y0 - pad, x1: x0 + p.w + pad, y1: y0 + p.h + pad }, 6);
    return px;
}

module.exports = { draw, drawTemps, drawLane, drawDoors };
