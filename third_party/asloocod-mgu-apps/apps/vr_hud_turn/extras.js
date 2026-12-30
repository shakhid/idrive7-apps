'use strict';
/*
 * extras.js - the group of up to three items at a place of its own on the HUD (the tab "Extra"): what stands in it, how large and
 * where. The service draws it (extradraw.js), the app's preview draws the same (apps/vr_hud_turn has the same file).
 * Each of the three places takes any of ITEMS; one without a value is left out and the others close up. Only Auto Hold's
 * sign keeps its room while the car is not held, so that the others do not jump at every stop.
 *
 *   on(app)              -> the items chosen (ids), in their order
 *   viewOf(app, data)    -> { S, M, parts, box, pad, round, cx, cy, w, h } or null: nothing to show; px. parts: { id, word (under it, with its left edge wx, its line wy and its size ws), x (the left edge), mid (its
 *                           middle), iw, ih (the icon's room), tx (the text's left edge), text, ... } and box { x0, y0, x1, y1 }
 *                           from the group's middle, which is at (cx, cy) of the 800 x 480 canvas; w, h: a picture that holds it
 * data: as layout.js, and cabin (°C), soc and aux (the two batteries, %); null: not known.
 */
const layout = require('./layout');
const fuel = require('./fuel');

const ITEMS = ['off', 'cabin', 'temp', 'oil', 'coolant', 'time', 'date', 'range', 'petrol', 'electric', 'average', 'gauge', 'litres', 'soc', 'aux', 'frost', 'hold'];
const PLACES = ['extra_1', 'extra_2', 'extra_3', 'extra_4'];
/* the digits' size at 100 %, px; between an icon and its digits, round the group where the map is cleared (as little as keeps a street
 * off the digits), how round its corners are, how far a ° stands over the digits, all as shares of the size */
const SIZE = 26, GAP = 0.3, PAD = 0.15, ROUND = 0.46, DEGREE = 0.08;
/* extra_room, the distance between the items. row, words: from one to the next in a row, with words under them; line: from one line to
 * the next in a column, over: at least so much between two tall signs there; under: from a value to its word, stack: from a word to the
 * next value, always more than twice as much, so that a word stays with its own value */
const ROOMS = {
    touch: { row: 0.45, words: 0.3, line: 1, over: 0.12, under: 0.18, stack: 0.4 },
    near: { row: 0.55, words: 0.45, line: 1.1, over: 0.18, under: 0.2, stack: 0.48 },
    middle: { row: 0.67, words: 0.6, line: 1.22, over: 0.24, under: 0.25, stack: 0.6 },
    far: { row: 0.8, words: 0.8, line: 1.35, over: 0.3, under: 0.3, stack: 0.75 },
};
const roomOf = (app) => ROOMS[app.extra_room] || ROOMS.near;
const W = 800, H = 480, EDGE = 6;

/* extra_marks 'words': a small word under the value instead of an icon: its size as a share of the digits'; how far р, у and the like reach under the line, as a share of the word's size; its brightness */
const WORD = 0.62, TAIL = 0.23;
/* the words' and the icons' share of the values' brightness; a sign that stands alone without icons is a value itself */
const part = (v, usual) => (Number.isInteger(v) ? v : usual) / 100;
const paleOf = (app) => part(app.extra_word_brightness, 75);
const iconPaleOf = (app) => (app.extra_marks === 'words' || app.extra_marks === 'none' ? 1 : part(app.extra_icon_brightness, 100));
const WORDS = {
    cabin: ['Cabin', 'Салон'], temp: ['Outside', 'Снаружи'], oil: ['Oil', 'Масло'], coolant: ['Coolant', 'ОЖ'], time: ['Time', 'Время'], date: ['Date', 'Дата'], range: ['Range', 'Запас'], petrol: ['Petrol', 'Бензин'],
    electric: ['Electric', 'Электро'], average: ['Average', 'Средний'], gauge: ['Fuel', 'Топливо'], litres: ['In tank', 'В баке'], soc: ['Battery', 'Батарея'],
    aux: ['12 V', '12 В'], frost: ['Ice', 'Лёд'], hold: ['Auto Hold', 'Auto Hold'],
};

const share = (v) => (Number.isInteger(v) ? v : 100) / 100;
const num = (v) => (Number.isInteger(v) ? v : 0);
const on = (app) => (app && app.extra_on === false ? [] : PLACES).map((k) => app && app[k]).filter((id) => ITEMS.indexOf(id) > 0);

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

/* an oil can, a thermometer in water and a leaf of a calendar, out of simple shapes (the app's hudview.js draws the same list):
 * box: x0, y0, x1, y1, round; hole: the same, dark; quad: four points; line: its points, thick; dot: x, y, r */
const wave = (y, x0, n) => { const p = []; for (let i = 0; i <= n; i++) p.push(x0 + i * 0.055, y + Math.sin((x0 + i * 0.055) * Math.PI * 4) * 0.045); return p; };
const SHAPES = {
    oil: [['quad', [[0.34, 0.4], [1.08, 0.4], [1.08, 0.88], [0.46, 0.88]]], ['quad', [[1.06, 0.62], [1.58, 0.22], [1.64, 0.32], [1.06, 0.88]]], ['line', [1.52, 0.27, 1.72, 0.27], 0.1],
        ['line', [0.38, 0.44, 0.06, 0.3, 0.04, 0.5, 0.42, 0.74], 0.09], ['line', [0.72, 0.42, 0.72, 0.24], 0.1], ['line', [0.54, 0.22, 0.9, 0.22], 0.1],
        ['dot', 1.72, 0.72, 0.1], ['quad', [[1.72, 0.42], [1.814, 0.687], [1.72, 0.72], [1.626, 0.687]]]],
    coolant: [['box', 0.42, 0, 0.58, 0.62, 0.06], ['dot', 0.5, 0.66, 0.17], ['box', 0.56, 0.06, 0.78, 0.14, 0], ['box', 0.56, 0.22, 0.78, 0.3, 0], ['box', 0.56, 0.38, 0.78, 0.46, 0],
        ['line', wave(0.74, 0, 5), 0.08], ['line', wave(0.74, 0.76, 6), 0.08], ['line', wave(0.94, 0, 20), 0.08]],
    date: [['box', 0, 0.1, 0.9, 0.95, 0.12], ['hole', 0.1, 0.38, 0.8, 0.85, 0.02], ['box', 0.2, 0, 0.3, 0.2, 0], ['box', 0.6, 0, 0.7, 0.2, 0]]
        .concat([[0.19, 0.47], [0.39, 0.47], [0.59, 0.47], [0.19, 0.67], [0.39, 0.67]].map((q) => ['box', q[0], q[1], q[0] + 0.12, q[1] + 0.12, 0])),
};
const HIT = {
    box: (x, y, s) => layout.inBox(x, y, s[1], s[2], s[3], s[4], s[5]), quad: (x, y, s) => inQuad(x, y, s[1]),
    line: (x, y, s) => layout.onLine(x, y, s[1], s[2]), dot: (x, y, s) => inCircle(x, y, s[1], s[2], s[3]),
};
/* the last shape at a point counts: what stands in a hole is lit again */
const drawn = (shapes) => (x, y) => { for (let i = shapes.length - 1; i >= 0; i--) { if (shapes[i][0] === 'hole') { if (HIT.box(x, y, shapes[i])) return false; } else if (HIT[shapes[i][0]](x, y, shapes[i])) return true; } return false; };

const ICONS = { oil: { w: 1.83, h: 0.92, on: drawn(SHAPES.oil) }, coolant: { w: 1.1, h: 1, on: drawn(SHAPES.coolant) }, date: { w: 0.9, h: 0.88, on: drawn(SHAPES.date) }, cabin: { w: CABIN.w, h: 0.8 }, temp: { w: 0.52, h: 0.95, on: outside }, soc: { w: 1.86, h: 0.78, on: battery }, aux: { w: 1.35, h: 0.85, on: aux } };
const SIGN = layout.CAP * 1.3;      // the signs before a range, as in the rows

const percent = (v) => (typeof v === 'number' && v >= 0 && v <= 100 ? Math.round(v) + ' %' : null);
const degrees = (v) => (typeof v === 'number' ? (v < 0 ? '–' : '') + Math.abs(v) + '°C' : null);
const levelOf = (app, litres) => fuel.levelOf(Object.assign({}, app, { fuel: true }), litres);

/* one item, the digits' size S, the icons' M, or null: no value now. Without icons a sign that stands alone is itself the value: S */
function partOf(id, app, data, S, M) {
    const p = { id, iw: 0, ih: 0, text: null, cold: false, ghost: false };
    p.u = app.extra_marks === 'words' || app.extra_marks === 'none' ? S : M;
    const icon = (w, h) => { p.ih = h * p.u; p.iw = w * h * p.u; };
    const cold = typeof data.outside === 'number' && data.outside <= layout.FROST_C;
    if (id === 'hold') { icon(1, 1.04); p.ghost = !data.hold; return p; }
    if (id === 'frost') { icon(1, layout.CAP); p.cold = true; return cold ? p : null; }
    if (id === 'gauge' || id === 'litres') {
        p.level = levelOf(app, data.litres);
        if (p.level === null) return null;
        if (id === 'litres') { icon(layout.ICONS.petrol.w, SIGN); p.text = Math.round(data.litres) + (app.lang === 'ru' ? ' л' : ' l'); return p; }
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
    if (id === 'oil' || id === 'coolant') { icon(ICONS[id].w, ICONS[id].h); p.text = degrees(data[id]); }
    if (id === 'date') { icon(ICONS.date.w, ICONS.date.h); p.text = layout.dateText(data.date, app); }
    if (id === 'time') p.text = data.clock || null;
    if (layout.ICONS[id]) { icon(layout.ICONS[id].w, SIGN); p.text = layout.rangeText(data[id], app); }
    if (id === 'average') { icon(1, 0.54); p.text = layout.useText(data.average, app); }
    if (id === 'soc' || id === 'aux') { icon(ICONS[id].w, ICONS[id].h); p.text = percent(data[id]); p.level = data[id] / 100; }
    return p.text ? p : null;
}

/* without icons (words or nothing): every item is a stack about its own middle line, the value over its word. What has no value of
 * its own keeps its sign: Auto Hold, the snowflake, the fuel level */
function stack(parts, app, S, M, column) {
    const words = app.extra_marks === 'words', room = roomOf(app), R = words ? Math.max(S, M) : S, beside = words ? room.words : room.row, low = words ? room.under * R + layout.CAP * WORD * M : 0;
    parts.forEach((p) => {
        if (p.text) { p.iw = 0; p.ih = 0; }
        p.top = Math.max(p.ih, p.text ? layout.CAP * S : 0);
        p.w = p.iw + p.tw; p.half = p.w / 2;
        if (!words) return;
        p.word = WORDS[p.id][app.lang === 'ru' ? 1 : 0]; p.ws = M * WORD; p.ww = layout.textWidth(p.word, p.ws, 'regular');
        p.w = Math.max(p.w, p.ww);
    });
    const tall = Math.max.apply(null, parts.map((p) => p.top).concat(0)), between = (words ? room.stack : room.line - layout.CAP) * R;
    let x = -(parts.reduce((a, p) => a + p.w, 0) + (parts.length - 1) * beside * R) / 2;
    let y = -(parts.reduce((a, p) => a + p.top + low, 0) + (parts.length - 1) * between) / 2;
    parts.forEach((p) => {
        const c = column ? 0 : x + p.w / 2, top = column ? y : -(tall + low) / 2, high = column ? p.top : tall;
        p.x = p.tx = c - p.half; p.mid = top + high / 2;
        if (words) { p.wx = c - p.ww / 2; p.wy = top + high + low; }
        p.box = { x0: c - p.w / 2, x1: c + p.w / 2, y0: p.mid - p.top / 2 - p.over, y1: words ? p.wy + (/[руgypД]/.test(p.word) ? TAIL : 0) * p.ws : p.mid + p.top / 2 };
        x += p.w + beside * R; y += p.top + low + between;
    });
    return parts;
}

/* the parts with their places, the digits' size S, the icons' and words' M (all distances go by the larger), from the group's middle */
function lay(ids, app, data, S, M, column) {
    const R = Math.max(S, M), room = roomOf(app);
    const parts = ids.map((id) => partOf(id, app, data, S, M)).filter(Boolean);
    parts.forEach((p) => { p.tw = p.text ? layout.textWidth(p.text, S, 'bold') : 0; p.gap = p.iw && p.text ? GAP * R : 0; p.w = p.iw + p.gap + p.tw; p.h = Math.max(p.ih, p.text ? layout.CAP * S : 0); p.over = /°/.test(p.text || '') ? DEGREE * S : 0; });
    if (app.extra_marks === 'words' || app.extra_marks === 'none') return stack(parts, app, S, M, column);
    if (column) {
        // the icons in the middle of their own column, the digits in line; the fuel level across both
        const some = parts.filter((p) => !p.gauge), iw = Math.max.apply(null, some.map((p) => p.iw).concat(0)), tw = Math.max.apply(null, some.map((p) => p.tw).concat(0));
        const gap = iw && tw ? GAP * R : 0, full = iw + gap + tw;
        let mid = 0;
        parts.forEach((p, i) => {
            if (i) mid += Math.max(room.line * S, (parts[i - 1].h + p.h) / 2 + room.over * R);
            p.mid = mid;
            p.x = p.gauge ? -p.iw / 2 : -full / 2 + (iw - p.iw) / 2;
            p.tx = -full / 2 + iw + gap;
        });
        parts.forEach((p) => { p.mid -= mid / 2; });
        return parts;
    }
    let x = -(parts.reduce((a, p) => a + p.w, 0) + (parts.length - 1) * room.row * R) / 2;
    parts.forEach((p) => { p.x = x; p.tx = x + p.iw + p.gap; p.mid = 0; x += p.w + room.row * R; });
    return parts;
}
function boxOf(parts, S) {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    parts.forEach((p) => {
        if (p.box) { b.x0 = Math.min(b.x0, p.box.x0); b.x1 = Math.max(b.x1, p.box.x1); b.y0 = Math.min(b.y0, p.box.y0); b.y1 = Math.max(b.y1, p.box.y1); return; }
        b.x0 = Math.min(b.x0, p.iw ? p.x : p.tx); b.x1 = Math.max(b.x1, p.text ? p.tx + p.tw : p.x + p.iw);
        b.y0 = Math.min(b.y0, p.mid - Math.max(p.h / 2, p.text ? layout.CAP * S / 2 + p.over : 0)); b.y1 = Math.max(b.y1, p.mid + p.h / 2);
    });
    return b;
}

const padOf = (S) => Math.max(3, PAD * S);
function viewOf(app, data) {
    const ids = on(app), column = !!app && app.extra_layout === 'column';
    if (!ids.length) return null;
    let S = SIZE * share(app.extra_scale), M = app.extra_marks === 'none' ? S : SIZE * share(app.extra_mark_scale), parts = lay(ids, app, data, S, M, column);
    if (!parts.some((p) => !p.ghost)) return null;
    // wide items at a large size: as large as the canvas holds
    const all = boxOf(parts, S), room = 2 * (padOf(Math.max(S, M)) + EDGE), f = Math.min(1, W / (all.x1 - all.x0 + room), H / (all.y1 - all.y0 + room));
    if (f < 1) { S *= f; M *= f; parts = lay(ids, app, data, S, M, column); }
    parts = parts.filter((p) => !p.ghost);
    const box = boxOf(parts, S), pad = padOf(Math.max(S, M)), round = Math.min(ROUND * Math.max(S, M), (box.y1 - box.y0) / 2 + pad);
    const keep = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const half = Math.max(-box.x0, box.x1) + pad + 2, high = Math.max(-box.y0, box.y1) + pad + 2;
    return { S, M, parts, box, pad, round, cx: Math.round(keep(W / 2 + num(app.extra_shift), pad - box.x0, W - pad - box.x1)), cy: Math.round(keep(H / 2 - num(app.extra_up), pad - box.y0, H - pad - box.y1)),
        w: Math.min(W, 2 * Math.ceil(half)), h: Math.min(H, 2 * Math.ceil(high)) };
}

module.exports = { ITEMS, PLACES, SIZE, paleOf, iconPaleOf, CABIN, SHAPES, ICONS, bolt, on, viewOf };
