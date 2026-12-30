'use strict';
/*
 * layout.js - what stands between the arrows and where: the rows, their parts and sizes, the fuel level's place and the arrows'
 * level against them. Drawn by middle.js as a picture for the HUD, and by the app's own preview (apps/vr_hud_turn has the
 * same file, with fuel.js and config.js: the preview is laid out as the HUD is).
 *
 *   viewOf, widthOf, linesOf   see middle.js
 *   place(app, view)    -> { lines: [{ x, mid, parts }], bar: { x, mid, w, h, gauge, pump } | null, lift }, px: x from the
 *                          pair's centre, mid (a line's middle) from the top row's; lift: how far the arrows are under it
 */
const fuel = require('./fuel');

/* the picture, px */
const IW = 400, IH = 256;
const RANGES = ['range', 'petrol', 'electric'], USES = ['average'];
const ROWS = ['time', 'date', 'temp'].concat(RANGES, USES, 'off');
const FROST_C = 3;
/* px at 100 %: the letters' size (the top row; the bottom one under it; both in one line; the temperature or the
 * snowflake alone), how far the second line's middle is under the first's; a digit's height as a share of its size.
 * Each row is scaled by its own setting (scalesOf). */
const TOP = 38, UNDER = 26, ONE = 32, ALONE = 35, LINE_STEP = 36, CAP = 45 / 64;
/* a line is made smaller to stay this narrow: with the arrows it then fills what the HUD shows of the canvas */
const LINE_MAX = 290;
const SEP = ' · ', SPACE = 0.25;

/* how wide the signs of glyphs.json are (a test compares), so that whoever only lays the lines out does not load the glyphs */
const WIDE = {
    bold: { size: 64, w: { '0': 30.59, '1': 30.59, '2': 30.59, '3': 30.59, '4': 30.59, '5': 30.59, '6': 30.59, '7': 30.59, '8': 30.59, '9': 30.59, ':': 15.61, '+': 30.59, '–': 27.64, '°': 20.48, '·': 15.61, 'A': 37.56, 'k': 31.3, 'm': 49.59, 'i': 17.22, '.': 15.61, 'l': 18.17, 'л': 37.04, 'к': 32.51, 'м': 45.04, 'C': 34.94, '%': 49.22,
        'П': 42.48, 'н': 36.77, 'В': 39.27, 'т': 29.11, 'С': 36.77, 'р': 36.08, 'Ч': 38.63, 'б': 35.93, 'с': 28.97, 'S': 30.66, 'u': 34.05, 'n': 34.05, 'M': 50.94, 'o': 33.8, 'T': 32.77, 'e': 32.19, 'W': 51.78, 'd': 34.05, 'h': 34.05, 'F': 31.3, 'r': 24, 'a': 30.97, 't': 24.45,
        'P': 35.72, 'R': 37.25, 'N': 42.11, 'D': 41.16, 'O': 43.58, 'I': 18.56, 'L': 31.11, 'E': 33.66, 'G': 38.72, '-': 18.56, 'М': 50.94, 'А': 37.56, 'О': 43.58, 'Л': 50.5, 'Ж': 62.91 } },
    regular: { size: 44, w: { '0': 21.03, '1': 21.03, '2': 21.03, '3': 21.03, '4': 21.03, '5': 21.03, '6': 21.03, '7': 21.03, '8': 21.03, '9': 21.03, '+': 21.03, '–': 18.7, '°': 12.89, ':': 9.91, 'k': 19.23, 'm': 33.12, 'i': 10.2, '.': 9.91, 'l': 10.69, 'л': 23.63, 'к': 20.51, 'м': 29.13,
        'С': 23.44, 'а': 20.72, 'о': 22.87, 'н': 23.44, 'р': 22.97, 'у': 19.45, 'ж': 28.94, 'и': 23.97, 'В': 25.16, 'е': 21.74, 'я': 21.38, 'З': 21.87, 'п': 23.01, 'с': 18.08, 'Б': 24.46, 'з': 18.7, 'Э': 23.75, 'т': 18.17, 'д': 24.06, 'й': 23.97, 'Т': 21.59, 'в': 22.17, 'б': 22.87, 'Л': 28.06, 'ё': 21.51, 'C': 23.06, 'a': 20.23, 'b': 22.36, 'n': 22.48, 'O': 29.27, 'u': 22.44, 't': 15, 's': 16.55, 'd': 22.36, 'e': 21.03, 'T': 20.91, 'R': 24.2, 'g': 22.17, 'P': 23.06, 'r': 14.92, 'o': 22.36, 'E': 21.64, 'c': 17.52, 'A': 24.16, 'v': 18.78, 'F': 20.11, 'I': 10.83, 'B': 24.69, 'y': 18.66, 'H': 27.19, 'V': 23.77,
        'П': 27.36, 'Ч': 24.72, 'Д': 28.77, 'М': 34.58, 'О': 29.56, 'Ж': 34.18, 'S': 19.53, 'M': 34.23, 'W': 35.42, 'h': 22.48, 'D': 27.41 } },
};

function textWidth(s, size, font) {
    const f = WIDE[font];
    let w = 0;
    for (const ch of s) w += ch === ' ' ? SPACE * f.size : f.w[ch];
    return w * size / f.size;
}

/* '+15°', '–7°' (always signed), or null */
function tempText(c) {
    if (typeof c !== 'number' || !isFinite(c)) return null;
    const t = Math.abs(c).toFixed(1);
    return (c < 0 && t !== '0.0' ? '–' : '+') + t + '°';
}

/* { wd: 0-6 from Sunday, d, m } -> 'Tue 29.12', in Russian 'Вт 29.12', or null */
const DAYS = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], ru: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'] };
const daysOf = (app) => DAYS[app && app.lang === 'ru' ? 'ru' : 'en'], two = (n) => (n < 10 ? '0' : '') + n;
const dateText = (v, app) => (v ? daysOf(app)[v.wd] + ' ' + two(v.d) + '.' + two(v.m) : null);
/* the date that takes the most room */
const wideDate = (app) => ({ wd: daysOf(app).reduce((best, day, i, all) => (textWidth(day, 1, 'bold') > textWidth(all[best], 1, 'bold') ? i : best), 0), d: 28, m: 12 });

/* { n, unit: 'km' | 'mi' } -> '480 km', or null */
const rangeText = (r, app) => (r && Number.isInteger(r.n) ? r.n + ' ' + (r.unit === 'km' && app && app.lang === 'ru' ? 'км' : r.unit) : null);

/* { n, litres } -> '7.2 l', in Russian '7.2 л' (no '/100': the owner's wish); other units: the number alone; or null */
const useText = (u, app) => (u && typeof u.n === 'number' ? u.n.toFixed(1) + (u.litres ? (app && app.lang === 'ru' ? ' л' : ' l') : '') : null);

const rowOf = (v) => (ROWS.indexOf(v) >= 0 ? v : 'off');
const rowsOf = (app) => [rowOf(app && app.top), rowOf(app && app.bottom)];
const share = (v) => (Number.isInteger(v) ? v : 100) / 100;
/* [top, bottom]: the driver's sizes, 1 = 100 %; Auto Hold's sign goes with the bottom row */
const scalesOf = (app) => [share(app && app.top_scale), share(app && app.bottom_scale)];
/* from the first line's middle to the second's: half a digit of each and the room between them, which grows with both */
const stepOf = (k) => (TOP * k[0] + UNDER * k[1]) * CAP / 2 + (LINE_STEP - (TOP + UNDER) * CAP / 2) * (k[0] + k[1]) / 2;

/* data: { clock: 'HH:MM' | null, date: { wd, d, m } | null, outside: °C | null, range, petrol, electric: { n, unit } | null, hold: true while Auto Hold holds the car,
 * litres: in the tank | null, average: { n, litres: true for l/100 km } | null } */
function viewOf(app, data) {
    const what = rowsOf(app), text = { time: data.clock || null, date: dateText(data.date, app), temp: tempText(data.outside), off: false };
    RANGES.forEach((r) => { text[r] = rangeText(data[r], app); });
    USES.forEach((u) => { text[u] = useText(data[u], app); });
    const cold = !!app && app.frost !== false && typeof data.outside === 'number' && data.outside <= FROST_C;
    const rows = what.map((w) => text[w]), temp = what.indexOf('temp') >= 0;
    const view = { layout: app && app.layout === 'one' && what.indexOf('off') < 0 ? 'one' : 'two', what, rows,
        flake: [cold && what[0] === 'temp', cold && (what[1] === 'temp' || !temp)], hold: !!app && app.hold !== false && !!data.hold, icons: !!app && app.range_icon !== false,
        fuel: fuel.levelOf(app, data.litres) };
    return rows.some(Boolean) || view.fuel !== null || view.flake[1] || view.hold ? view : null;
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/* the ranges' signs in a box 1 high and w wide: on(x, y) is true where they are lit; iconH: their height, px */
const ICON = 1.3, iconH = (size) => size * CAP * ICON;
function inBox(x, y, x0, y0, x1, y1, r) {
    const dx = Math.max(x0 + r - x, x - x1 + r, 0), dy = Math.max(y0 + r - y, y - y1 + r, 0);
    return x >= x0 && x <= x1 && y >= y0 && y <= y1 && Math.hypot(dx, dy) <= r;
}
/* a line through the points [x, y, x, y, ...], t thick */
function onLine(x, y, pts, t) {
    for (let i = 0; i + 3 < pts.length; i += 2) {
        const dx = pts[i + 2] - pts[i], dy = pts[i + 3] - pts[i + 1];
        const q = clamp01(((x - pts[i]) * dx + (y - pts[i + 1]) * dy) / (dx * dx + dy * dy));
        if (Math.hypot(x - pts[i] - q * dx, y - pts[i + 1] - q * dy) <= t / 2) return true;
    }
    return false;
}
const HOSE = [0.55, 0.52, 0.65, 0.55, 0.66, 0.8, 0.735, 0.87, 0.81, 0.8, 0.81, 0.38, 0.66, 0.16];
const pump = (x, y) => (inBox(x, y, 0, 0, 0.55, 1, 0.08) && !inBox(x, y, 0.11, 0.13, 0.44, 0.4, 0.03)) || onLine(x, y, HOSE, 0.095);
/* the pump as a tank: an outline, filled up to the level (0-1) */
const FILL = [0.115, 0.885];
const tankPump = (level) => (x, y) => (inBox(x, y, 0, 0, 0.55, 1, 0.08) && !inBox(x, y, 0.07, 0.07, 0.48, 0.93, 0.03)) || onLine(x, y, HOSE, 0.095) ||
    inBox(x, y, 0.115, FILL[1] - (FILL[1] - FILL[0]) * level, 0.435, FILL[1], 0);
const plug = (x, y) => inBox(x, y, 0.13, 0, 0.25, 0.34, 0.05) || inBox(x, y, 0.45, 0, 0.57, 0.34, 0.05) || inBox(x, y, 0, 0.27, 0.7, 0.42, 0.04) ||
    (y >= 0.4 && Math.hypot((x - 0.35) / 0.29, (y - 0.4) / 0.35) <= 1) || inBox(x, y, 0.29, 0.7, 0.41, 1, 0.04);
const ICONS = {
    petrol: { w: 0.86, on: pump },
    electric: { w: 0.7, on: plug },
    range: { w: 1.72, on: (x, y) => plug(x, y) || pump(x - 0.86, y) },
};
/* a petrol pump stands before one of the rows (Auto Hold's sign takes the bottom one's place) */
const hasPump = (view) => !!view.icons && view.what.some((w, n) => (w === 'petrol' || w === 'range') && !!view.rows[n] && !(n === 1 && view.hold));

/* the fuel level's own line: { w, h, gauge, pump: the small pump's height before it (0:
 * a range beside it has the sign, or the signs are switched off) }, or
 * null: none (off or not known) */
const PUMP_GAP = 6;
function fuelOf(view, app) {
    if (view.fuel === null || view.fuel === undefined) return null;
    const g = fuel.gauge(app, view.fuel), pump = !view.icons || hasPump(view) ? 0 : 20 * (1 + share(app.fuel_thick)) / 2;
    return { w: g.w + (pump ? pump * 0.86 + PUMP_GAP : 0), h: Math.max(g.h, pump), gauge: g, pump };
}

/* the pieces of a line, left to right: { w, size, kind, text, font, cold } */
const textPart = (text, size, font, cold) => ({ kind: 'text', size, text, font, cold: !!cold, w: textWidth(text, size, font) });
const flakeR = (size) => size * CAP * 0.5;
const ringR = (size) => size * 0.52;
const sum = (parts) => parts.reduce((w, p) => w + p.w, 0);

/* row n: its writing with the snowflake or the range's sign; at the bottom Auto Hold's sign in the room it takes, so nothing moves */
function rowParts(view, n, size, font) {
    const out = [], text = view.rows[n];
    if (view.icons && text && ICONS[view.what[n]]) out.push({ kind: 'icon', name: view.what[n], size, w: iconH(size) * ICONS[view.what[n]].w + size * 0.2 });
    if (text && view.what[n] === 'average') out.push({ kind: 'avg', size, w: size * 0.98 });
    if (view.flake[n]) out.push({ kind: 'flake', size, w: 2 * flakeR(size) + (text ? size * 0.25 : 0) });
    if (text) out.push(textPart(text, size, font, view.flake[n] && view.what[n] === 'temp'));
    const all = n === 1 && view.hold ? [{ kind: 'hold', size, w: Math.max(2 * ringR(size), sum(out)) }] : out;
    all.forEach((p) => { p.row = n; });       // whose brightness it has
    return all;
}

/* the view's lines: [{ size, parts }], one or two (size: of its digits); k: scalesOf */
function linesOf(view, k) {
    if (view.layout === 'one') {
        const line = (f) => {
            const a = rowParts(view, 0, ONE * k[0] * f, 'bold'), b = rowParts(view, 1, ONE * k[1] * f, 'bold');
            const size = ONE * f * (a.length && b.length ? Math.min(k[0], k[1]) : a.length ? k[0] : k[1]);
            return { size, parts: a.concat(a.length && b.length ? [textPart(SEP, size, 'bold')] : [], b) };
        };
        const full = line(1), w = sum(full.parts);
        return [w > LINE_MAX ? line(LINE_MAX / w) : full];
    }
    // a row by itself, smaller when it would be wider than LINE_MAX (a four-digit total with its signs at 160 %)
    const row = (n, size, font) => {
        const parts = rowParts(view, n, size, font), w = sum(parts), f = w > LINE_MAX ? LINE_MAX / w : 1;
        return { size: size * f, parts: f < 1 ? rowParts(view, n, size * f, font) : parts };
    };
    // the top row empty by choice: the bottom one stands level with the arrows
    if (view.what[0] === 'off') {
        const size = (view.what[1] === 'temp' || view.what[1] === 'off' ? ALONE : TOP) * k[1];
        return [row(1, size, 'bold')];
    }
    const size = (view.what[1] === 'off' && view.what[0] === 'temp' ? ALONE : TOP) * k[0], top = row(0, size, 'bold');
    return view.what[1] === 'off' && !view.flake[1] && !view.hold ? [top] : [top, row(1, UNDER * k[1], 'regular')];
}

const widest = (view, app) => Math.max.apply(null, linesOf(view, scalesOf(app)).map((l) => sum(l.parts)).concat((fuelOf(view, app) || { w: 0 }).w));

function widthOf(app, data) {
    const what = rowsOf(app), off = what[0] === 'off' && what[1] === 'off';
    const frost = !!app && app.frost !== false, hold = !!app && app.hold !== false;
    if (off && !frost && !hold && !fuel.lookOf(app)) return 0;
    // every digit is as wide as the next; a range under 100 takes the room of three
    const ranges = {}, some = {};
    RANGES.forEach((r) => {
        ranges[r] = data[r] ? { n: Math.max(100, data[r].n), unit: data[r].unit } : null;
        some[r] = { n: 100, unit: 'km' };
    });
    const views = [];
    if (off) {
        // nothing but the signs that come and go: the room for either, all the time
        if (frost) views.push({ layout: 'two', what, rows: [false, false], flake: [false, true], hold: false });
        if (hold) views.push({ layout: 'two', what, rows: [false, false], flake: [false, false], hold: true });
        if (fuel.lookOf(app)) views.push(viewOf(app, { litres: 30 }));
    } else {
        // (the consumption: room for two digits before the point, known or not)
        USES.forEach((u) => { ranges[u] = { n: Math.max(10, data[u] ? data[u].n : 0), litres: !data[u] || data[u].litres }; });
        const full = Object.assign({}, data, { clock: '00:00', date: wideDate(app), litres: 30 }, ranges);
        views.push(viewOf(app, Object.assign({}, full, { hold: false })) || viewOf(app, Object.assign({ clock: '00:00', date: wideDate(app), outside: 10, litres: 30 }, some, { average: ranges.average })));
        // the sign alone in the bottom row can be wider than the row above it
        if (what[1] === 'off' && hold) views.push(viewOf(app, Object.assign({}, full, { hold: true })));
        // (what is shown now too: Auto Hold beside the time with no temperature known is wider)
        views.push(viewOf(app, Object.assign({}, full, { clock: data.clock ? '00:00' : null, date: data.date ? wideDate(app) : null })));
    }
    return Math.ceil(Math.max.apply(null, views.filter(Boolean).map((v) => widest(v, app))) - 1e-6);
}

/* where the arrows stand against two rows: `lift` px under the top one's middle */
/* how much closer the row under the fuel level may stand: a level with bent ends leaves room between them. By the widest the row gets
 * (up to 999 km), so that it does not jump with the value */
const BESIDE = 3;
function riseOf(view, app, bar, size) {
    if (!bar || !bar.gauge.under || !view.rows[1]) return 0;
    const what = view.what[1], text = view.rows[1], wide = what === 'temp' ? text.replace(/^\D?\d+/, '–00') : what === 'average' ? text.replace(/^\d+/, '00') : text.replace(/^\d{1,2} /, '000 ');
    const row = Object.assign({}, view, { rows: [view.rows[0], wide], flake: [view.flake[0], what === 'temp' && !!app && app.frost !== false] });
    const half = sum(rowParts(row, 1, size, 'regular')) / 2 + BESIDE, g = bar.gauge;
    if (bar.pump && half > bar.w / 2 - bar.pump * 0.86) return 0;
    return (bar.h + g.h) / 2 - g.under(Math.min(bar.w / 2 - half, g.w - bar.w / 2 - half));
}

const LEVELS = ['above', 'time', 'below', 'both', 'bottom', 'under'];
// px between the fuel level and the rows above and under it (more with larger rows)
const FUEL_ROOM = 10;

function place(app, view) {
    const sizes = scalesOf(app), lines = linesOf(view, sizes), bar = fuelOf(view, app);
    if (lines.length === 1 && !lines[0].parts.length) lines.pop();
    // half of what a line takes above and under its middle: a sign is higher than the digits (and keeps its room while Auto Hold's
    // stands there, so that nothing moves)
    const signed = (l, n) => l.parts.some((p) => p.kind === 'icon') || (n === 1 && view.hold && view.icons && !!view.rows[1] && !!ICONS[view.what[1]]);
    const half = (l, n) => l.size * CAP / 2 * (signed(l, n) ? ICON : 1);
    const room = (stepOf(sizes) - (TOP * sizes[0] + UNDER * sizes[1]) * CAP / 2);
    // the middles of the lines and of the fuel level under the first one (level with the arrows when it is alone)
    const mids = [0];
    let low = lines.length ? half(lines[0], 0) : 0, fuelMid = 0;
    // (the largest rows and level: less room, so that the lower half of the picture holds them)
    const spare = bar && lines[1] ? (IH / 2 - 4 - low - bar.h - 2 * half(lines[1], 1)) / (Math.max(1, sizes[0]) + Math.max(1, sizes[1])) : Infinity;
    const space = Math.min(Number.isInteger(app.fuel_room) ? app.fuel_room : FUEL_ROOM, spare);
    if (bar && lines.length) {
        fuelMid = low + space * Math.max(1, sizes[0]) + bar.h / 2;
        low = fuelMid + bar.h / 2 - (lines[1] ? riseOf(view, app, bar, lines[1].size) : 0);
    }
    if (lines[1]) mids.push(low + (bar ? space * Math.max(1, sizes[1]) : room) + half(lines[1], 1));
    let lift = 0;
    if (view.what.indexOf('off') < 0 && lines.length === 2 && lines.every((l) => l.parts.length)) {
        const mid = (mids[1] + (lines[1].size - lines[0].size) * CAP / 2) / 2;
        lift = { above: -mid / 2, below: mid / 2, both: mid, bottom: mids[1], under: mids[1] + mid / 2 }[app.text_level] || 0;
    }
    return {
        lines: lines.map((l, n) => ({ x: -sum(l.parts) / 2, mid: mids[n], parts: l.parts })),
        bar: bar && Object.assign({ x: -bar.w / 2, mid: fuelMid }, bar),
        lift,
    };
}

module.exports = { inBox, rangeText, useText, IW, IH, ROWS, LEVELS, FROST_C, LINE_MAX, CAP, ICONS, WIDE, tempText, viewOf, widthOf, linesOf, place, textWidth, dateText, onLine, tankPump, iconH, flakeR, ringR, clamp01 };
