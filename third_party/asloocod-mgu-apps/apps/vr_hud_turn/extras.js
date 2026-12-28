'use strict';
/*
 * extras.js - the group of up to three items at a place of its own on the HUD (the tab "Extra"): what stands in it, how large and
 * where. The service draws it (extradraw.js), the app's preview draws the same (apps/vr_hud_turn has the same file).
 * Each of the three places takes any of ITEMS; one without a value is left out and the others close up. Only Auto Hold's
 * sign keeps its room while the car is not held, so that the others do not jump at every stop.
 *
 *   on(app)              -> the items chosen (ids), in their order
 *   viewOf(app, data)    -> { S, parts, box, pad, cx, cy, w, h } or null: nothing to show; px. parts: { id, x (the left edge), mid (its
 *                           middle), iw, ih (the icon's room), tx (the text's left edge), text, ... } and box { x0, y0, x1, y1 }
 *                           from the group's middle, which is at (cx, cy) of the 800 x 480 canvas; w, h: a picture that holds it
 * data: as layout.js, and cabin (°C), soc and aux (the two batteries, %); null: not known.
 */
const layout = require('./layout');
const fuel = require('./fuel');

const ITEMS = ['off', 'cabin', 'temp', 'time', 'range', 'petrol', 'electric', 'average', 'gauge', 'litres', 'soc', 'aux', 'frost', 'hold'];
const PLACES = ['extra_1', 'extra_2', 'extra_3'];
/* the digits' size at 100 %, px; between an icon and its digits, between two items, from one line to the next, round the
 * group where the map is cleared, all as shares of the size */
const SIZE = 26, GAP = 0.3, BETWEEN = 0.8, LINE = 1.35, PAD = 0.4;
const W = 800, H = 480, EDGE = 6;

/* extra_marks 'words': the value and a small word under it instead of an icon; [word, its width at the size 1] */
const WORD = 0.62, UNDER = 0.3, STACK = 0.75;
const WORDS = {
    cabin: { ru: ['Салон', 2.594], en: ['Cabin', 2.363] },
    temp: { ru: ['Снаружи', 3.704], en: ['Outside', 3.308] },
    time: { ru: ['Время', 2.736], en: ['Time', 2.059] },
    range: { ru: ['Запас', 2.373], en: ['Range', 2.629] },
    petrol: { ru: ['Бензин', 3.086], en: ['Petrol', 2.630] },
    electric: { ru: ['Электро', 3.493], en: ['Electric', 3.183] },
    average: { ru: ['Средний', 3.719], en: ['Average', 3.446] },
    gauge: { ru: ['Топливо', 3.640], en: ['Fuel', 1.808] },
    litres: { ru: ['В баке', 2.708], en: ['In tank', 2.896] },
    soc: { ru: ['Батарея', 3.414], en: ['Battery', 3.177] },
    aux: { ru: ['12 В', 1.713], en: ['12 V', 1.725] },
    frost: { ru: ['Лёд', 1.674], en: ['Ice', 1.215] },
    hold: { ru: ['Auto Hold', 4.204], en: ['Auto Hold', 4.204] },
};

const share = (v) => (Number.isInteger(v) ? v : 100) / 100;
const num = (v) => (Number.isInteger(v) ? v : 0);
const on = (app) => PLACES.map((k) => app && app[k]).filter((id) => ITEMS.indexOf(id) > 0);

/* ---- the icons: in a box 1 high and `w` wide, on(x, y): lit there ---- */
/* the driver's car from the side (BMW 5 Series G30, traced from its brochure), its nose to the right: its line and the sill's, the
 * wheels [x, y], the thermometer in the cabin: x, the tube's top, half width and end, the bulb's y and radius */
const CABIN = {
    w: 3.22, line: 0.105,
    paths: [[
        [2.88, 0.82], [2.97, 0.81], [3.06, 0.8], [3.1, 0.74], [3.1, 0.65], [3.08, 0.56], [3.02, 0.5], [2.94, 0.46], [2.85, 0.44], [2.76, 0.42], [2.67, 0.41], [2.58, 0.41],
        [2.48, 0.4], [2.39, 0.39], [2.3, 0.38], [2.21, 0.38], [2.13, 0.34], [2.05, 0.3], [1.97, 0.25], [1.89, 0.21], [1.81, 0.16], [1.73, 0.14], [1.64, 0.12], [1.55, 0.1],
        [1.46, 0.1], [1.36, 0.09], [1.27, 0.09], [1.18, 0.1], [1.09, 0.1], [1.0, 0.12], [0.91, 0.13], [0.82, 0.15], [0.74, 0.19], [0.65, 0.22], [0.57, 0.26], [0.48, 0.29],
        [0.4, 0.32], [0.31, 0.34], [0.22, 0.35], [0.15, 0.38], [0.16, 0.47], [0.14, 0.56], [0.12, 0.65], [0.13, 0.74], [0.21, 0.76], [0.3, 0.78], [0.39, 0.79], [0.48, 0.8],
    ], [[2.34, 0.83], [1.02, 0.83]]],
    wheels: [[2.612, 0.763], [0.751, 0.763]], wheel: [0.124, 0.23],
    tube: [1.52, 0.19, 0.058, 0.61], bulb: [0.625, 0.115],
};
const inCircle = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) <= r;
const outside = (x, y) => (layout.inBox(x, y, 0.13, 0, 0.39, 0.8, 0.13) || inCircle(x, y, 0.26, 0.77, 0.23)) && !layout.inBox(x, y, 0.21, 0.1, 0.31, 0.6, 0.05);
/* the bolt on the high-voltage battery, two convex quads; g: larger by so much (the dark room round it) */
const bolt = (g) => [[[0.93 + g, 0.08 - g], [1 + g, 0.08 - g], [0.86 + g, 0.58 + g], [0.5 - g * 1.6, 0.58 + g]],
    [[0.84 - g, 0.42 - g], [1.2 + g * 1.6, 0.42 - g], [0.77 - g, 0.92 + g], [0.7 - g, 0.92 + g]]];
function inQuad(x, y, q) {
    let neg = false, pos = false;
    q.forEach((a, i) => { const b = q[(i + 1) % 4], d = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); neg = neg || d < 0; pos = pos || d > 0; });
    return !(neg && pos);
}
const BOLT = bolt(0), ROOM = bolt(0.1);
const battery = (level) => (x, y) => BOLT.some((q) => inQuad(x, y, q)) || (!ROOM.some((q) => inQuad(x, y, q)) &&
    ((layout.inBox(x, y, 0, 0, 1.7, 1, 0.2) && !layout.inBox(x, y, 0.11, 0.11, 1.59, 0.89, 0.1)) || layout.inBox(x, y, 1.73, 0.32, 1.86, 0.68, 0.05) ||
    layout.inBox(x, y, 0.2, 0.2, 0.2 + 1.3 * level, 0.8, 0)));
/* the 12 V battery: a box with two poles, minus and plus */
const aux = (x, y) => (layout.inBox(x, y, 0, 0.17, 1.35, 1, 0.12) && !layout.inBox(x, y, 0.11, 0.28, 1.24, 0.89, 0.05)) ||
    layout.inBox(x, y, 0.2, 0.03, 0.46, 0.2, 0) || layout.inBox(x, y, 0.89, 0.03, 1.15, 0.2, 0) ||
    layout.inBox(x, y, 0.2, 0.54, 0.5, 0.63, 0) || layout.inBox(x, y, 0.85, 0.54, 1.15, 0.63, 0) || layout.inBox(x, y, 0.955, 0.435, 1.045, 0.735, 0);

const ICONS = { cabin: { w: CABIN.w, h: 0.8 }, temp: { w: 0.52, h: 0.95, on: outside }, soc: { w: 1.86, h: 0.78, on: battery }, aux: { w: 1.35, h: 0.85, on: aux } };
const SIGN = layout.CAP * 1.3;      // the signs before a range, as in the rows

const percent = (v) => (typeof v === 'number' && v >= 0 && v <= 100 ? Math.round(v) + ' %' : null);
const levelOf = (app, litres) => fuel.levelOf(Object.assign({}, app, { fuel: true }), litres);

/* one item at the digits' size S, or null: no value now */
function partOf(id, app, data, S) {
    const p = { id, iw: 0, ih: 0, text: null, cold: false, ghost: false };
    const icon = (w, h) => { p.ih = h * S; p.iw = w * h * S; };
    const cold = typeof data.outside === 'number' && data.outside <= layout.FROST_C;
    if (id === 'hold') { icon(1, 1.04); p.ghost = !data.hold; return p; }
    if (id === 'frost') { icon(1, layout.CAP); p.cold = true; return cold ? p : null; }
    if (id === 'gauge' || id === 'litres') {
        p.level = levelOf(app, data.litres);
        if (p.level === null) return null;
        if (id === 'litres') { icon(layout.ICONS.petrol.w, SIGN); p.text = Math.round(data.litres) + (app.lang === 'ru' ? ' л' : ' l'); return p; }
        if (app.fuel_look === 'pump') { icon(layout.ICONS.petrol.w, SIGN); return p; }
        p.gauge = fuel.gauge(Object.assign({}, app, { fuel: true }), p.level);
        p.k = S / SIZE; p.iw = p.gauge.w * p.k; p.ih = p.gauge.h * p.k;
        return p;
    }
    if (id === 'cabin') { icon(ICONS.cabin.w, ICONS.cabin.h); p.text = typeof data.cabin === 'number' ? data.cabin.toFixed(1) + '°C' : null; }
    if (id === 'temp') {
        p.cold = cold && app.frost !== false;
        if (p.cold) icon(1, layout.CAP); else icon(ICONS.temp.w, ICONS.temp.h);
        p.text = layout.tempText(data.outside);
        if (p.text) p.text += 'C';
    }
    if (id === 'time') p.text = data.clock || null;
    if (layout.ICONS[id]) { icon(layout.ICONS[id].w, SIGN); p.text = layout.rangeText(data[id], app); }
    if (id === 'average') { icon(1, 0.54); p.text = layout.useText(data.average, app); }
    if (id === 'soc' || id === 'aux') { icon(ICONS[id].w, ICONS[id].h); p.text = percent(data[id]); p.level = data[id] / 100; }
    return p.text ? p : null;
}

/* with words: every item a stack, the value over its word, both on the item's middle line; tx, x: the value's or the sign's left edge */
function stack(parts, app, S, column) {
    parts.forEach((p) => {
        const sign = p.gauge || p.id === 'hold' || p.id === 'frost' || (p.id === 'gauge');
        if (!sign) { p.iw = 0; p.ih = 0; p.gap = 0; p.cold = p.cold && 'text'; }
        const q = WORDS[p.id][app.lang === 'ru' ? 'ru' : 'en'];
        p.word = q[0]; p.ws = S * WORD; p.ww = q[1] * p.ws; p.vw = p.iw + p.tw; p.vh = Math.max(p.ih, p.text ? layout.CAP * S : 0); p.w = Math.max(p.vw, p.ww);
    });
    const low = layout.CAP * S * WORD + UNDER * S, tall = Math.max.apply(null, parts.map((p) => p.vh));
    let x = -(parts.reduce((a, p) => a + p.w, 0) + (parts.length - 1) * BETWEEN * S) / 2;
    let y = -(parts.reduce((a, p) => a + p.vh + low, 0) + (parts.length - 1) * STACK * S) / 2;
    parts.forEach((p) => {
        const c = column ? 0 : x + p.w / 2, top = column ? y : -(tall + low) / 2, room = column ? p.vh : tall;
        p.tx = p.x = c - p.vw / 2; p.wx = c - p.ww / 2;
        p.mid = top + room / 2; p.wy = top + room + low;
        p.box = { x0: c - p.w / 2, x1: c + p.w / 2, y0: p.mid - p.vh / 2, y1: p.wy };
        x += p.w + BETWEEN * S; y += p.vh + low + STACK * S;
    });
    return parts;
}

/* the parts with their places at the size S, from the group's middle */
function lay(ids, app, data, S, column) {
    const parts = ids.map((id) => partOf(id, app, data, S)).filter(Boolean);
    parts.forEach((p) => { p.tw = p.text ? layout.textWidth(p.text, S, 'bold') : 0; p.gap = p.iw && p.text ? GAP * S : 0; p.w = p.iw + p.gap + p.tw; p.h = Math.max(p.ih, p.text ? layout.CAP * S : 0); });
    if (app.extra_marks === 'words') return stack(parts, app, S, column);
    if (column) {
        // the icons in the middle of their own column, the digits in line; the fuel level across both
        const some = parts.filter((p) => !p.gauge), iw = Math.max.apply(null, some.map((p) => p.iw).concat(0)), tw = Math.max.apply(null, some.map((p) => p.tw).concat(0));
        const gap = iw && tw ? GAP * S : 0, full = iw + gap + tw;
        let mid = 0;
        parts.forEach((p, i) => {
            if (i) mid += Math.max(LINE * S, (parts[i - 1].h + p.h) / 2 + GAP * S);
            p.mid = mid;
            p.x = p.gauge ? -p.iw / 2 : -full / 2 + (iw - p.iw) / 2;
            p.tx = -full / 2 + iw + gap;
        });
        parts.forEach((p) => { p.mid -= mid / 2; });
        return parts;
    }
    let x = -(parts.reduce((a, p) => a + p.w, 0) + (parts.length - 1) * BETWEEN * S) / 2;
    parts.forEach((p) => { p.x = x; p.tx = x + p.iw + p.gap; p.mid = 0; x += p.w + BETWEEN * S; });
    return parts;
}
function boxOf(parts) {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    parts.forEach((p) => {
        if (p.box) { b.x0 = Math.min(b.x0, p.box.x0); b.x1 = Math.max(b.x1, p.box.x1); b.y0 = Math.min(b.y0, p.box.y0); b.y1 = Math.max(b.y1, p.box.y1); return; }
        b.x0 = Math.min(b.x0, p.iw ? p.x : p.tx); b.x1 = Math.max(b.x1, p.text ? p.tx + p.tw : p.x + p.iw);
        b.y0 = Math.min(b.y0, p.mid - p.h / 2); b.y1 = Math.max(b.y1, p.mid + p.h / 2);
    });
    return b;
}

function viewOf(app, data) {
    const ids = on(app), column = !!app && app.extra_layout === 'column';
    if (!ids.length) return null;
    let S = SIZE * share(app.extra_scale), parts = lay(ids, app, data, S, column);
    if (!parts.some((p) => !p.ghost)) return null;
    // three wide items at a large size: as large as the canvas holds
    const all = boxOf(parts), room = 2 * (PAD * S + EDGE), f = Math.min(1, W / (all.x1 - all.x0 + room), H / (all.y1 - all.y0 + room));
    if (f < 1) { S *= f; parts = lay(ids, app, data, S, column); }
    parts = parts.filter((p) => !p.ghost);
    const box = boxOf(parts), pad = PAD * S;
    const keep = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const half = Math.max(-box.x0, box.x1) + pad + 2, high = Math.max(-box.y0, box.y1) + pad + 2;
    return { S, parts, box, pad, cx: Math.round(keep(W / 2 + num(app.extra_shift), pad - box.x0, W - pad - box.x1)), cy: Math.round(keep(H / 2 - num(app.extra_up), pad - box.y0, H - pad - box.y1)),
        w: Math.min(W, 2 * Math.ceil(half)), h: Math.min(H, 2 * Math.ceil(high)) };
}

module.exports = { ITEMS, PLACES, SIZE, CABIN, ICONS, bolt, on, viewOf };
