'use strict';
/*
 * middle.js - what stands between the arrows: a top and a bottom row, each the time, the outside temperature, a
 * range (petrol and electricity together, or one of them), the average or the present consumption, or
 * nothing. The top row is level with the arrows, the bottom one under it, smaller and thinner; or both side by side; a row alone is level with the arrows. When it is cold a snowflake stands before the temperature (in ice blue), or
 * at the bottom row where no temperature is shown. Before a range stands its sign: a pump, a plug, or both for the total. While Auto Hold holds the car an "A" in a ring takes the bottom row.
 * The fuel level (fuel.js) stands between the two rows, under the only one, or alone level with the arrows; with no petrol
 * range beside it a small pump stands before it. Its look 'pump' is the sign before the range itself, filled.
 * It is a picture of its own (an image layer, hud.js); the arrows stay the shader's. Black is see-through on the glass,
 * so a lower brightness is a darker colour.
 *
 *   viewOf(app, data)     -> what to show: { layout, rows: [top, bottom] (the text, null: not known, false: nothing
 *                            chosen), what: [top, bottom], flake: [top, bottom], hold, icons, fuel (0-1 or null), look }, or null: nothing
 *   widthOf(app, data)    -> the room it takes between the arrows, px (0: the middle is off); the same for every time of
 *                            day and for Auto Hold, so the arrows do not move with them
 *   draw(app, view, at)   -> the picture, RGBA, IW x IH, the middle at.dx px right of and at.dy px below the picture's own
 * The writing is glyphs.json (out of the kit's fonts), scaled to the size asked for.
 */
const zlib = require('zlib');
const FONT = require('./glyphs.json');
const fuel = require('./fuel');

const IW = 400, IH = 256;
const RANGES = ['range', 'petrol', 'electric'], USES = ['average', 'current'];
const ROWS = ['time', 'temp'].concat(RANGES, USES, 'off');
const FROST_C = 3;
const ICE = [0.7, 0.89, 1], HOLD = [0, 0.85, 0.3];
const RED = [1, 0.23, 0.15];
const COLORS = { white: [1, 1, 1], gray: [0.45, 0.47, 0.48] };
const TEXT_COLORS = Object.assign({}, require('./config').COLORS, COLORS, { green: [0, 0.85, 0.3] });
/* px at 100 %: the letters' size (the top row; the bottom one under it; both in one line; the temperature or the
 * snowflake alone), how far the second line's middle is under the first's; a digit's height as a share of its size.
 * Each row is scaled by its own setting (scalesOf). */
const TOP = 38, UNDER = 26, ONE = 32, ALONE = 35, LINE_STEP = 36, CAP = 45 / 64;
/* a line is made smaller to stay this narrow: with the arrows it then fills what the HUD shows of the canvas */
const LINE_MAX = 290;
const SEP = ' · ', SPACE = 0.25;

const alpha = {};

function textWidth(s, size, font) {
    const f = FONT[font];
    let w = 0;
    for (const ch of s) w += ch === ' ' ? SPACE * f.size : f.glyphs[ch][5];
    return w * size / f.size;
}

/* '+15°', '–7°' (always signed), or null */
function tempText(c) {
    if (typeof c !== 'number' || !isFinite(c)) return null;
    const t = Math.abs(c).toFixed(1);
    return (c < 0 && t !== '0.0' ? '–' : '+') + t + '°';
}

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

/* data: { clock: 'HH:MM' | null, outside: °C | null, range, petrol, electric: { n, unit } | null, hold: true while Auto Hold holds the car,
 * litres: in the tank | null, average, current: { n, litres: true for l/100 km } | null } */
function viewOf(app, data) {
    const what = rowsOf(app), text = { time: data.clock || null, temp: tempText(data.outside), off: false };
    RANGES.forEach((r) => { text[r] = rangeText(data[r], app); });
    USES.forEach((u) => { text[u] = useText(data[u], app); });
    const cold = !!app && app.frost !== false && typeof data.outside === 'number' && data.outside <= FROST_C;
    const rows = what.map((w) => text[w]), temp = what.indexOf('temp') >= 0;
    const view = { layout: app && app.layout === 'one' && what.indexOf('off') < 0 ? 'one' : 'two', what, rows,
        flake: [cold && what[0] === 'temp', cold && (what[1] === 'temp' || !temp)], hold: !!app && app.hold !== false && !!data.hold, icons: !!app && app.range_icon !== false,
        fuel: fuel.levelOf(app, data.litres), look: fuel.lookOf(app) };
    return rows.some(Boolean) || view.fuel !== null || view.flake[1] || view.hold ? view : null;
}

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
/* the sign before a range; with the look 'pump' its pump shows the level */
function iconOf(view, name) {
    if (view.look !== 'pump' || view.fuel === null || name === 'electric') return ICONS[name];
    const on = tankPump(view.fuel);
    return { w: ICONS[name].w, on: name === 'petrol' ? on : (x, y) => plug(x, y) || on(x - 0.86, y) };
}
/* a petrol pump stands before one of the rows (Auto Hold's sign takes the bottom one's place) */
const hasPump = (view) => !!view.icons && view.what.some((w, n) => (w === 'petrol' || w === 'range') && !!view.rows[n] && !(n === 1 && view.hold));

/* the fuel level's own line: { w, h, gauge (none for the look 'pump'), pump: the small pump's height before it }, or
 * null: none (off, not known, or shown by the pump before the range) */
const PUMP_GAP = 6;
function fuelOf(view, app) {
    if (view.fuel === null || view.fuel === undefined) return null;
    if (view.look === 'pump') {
        const h = 30 * share(app && app.fuel_scale);
        return hasPump(view) ? null : { w: h * 0.86, h, gauge: null, pump: h };
    }
    const g = fuel.gauge(app, view.fuel), pump = hasPump(view) ? 0 : 20 * (1 + share(app.fuel_thick)) / 2;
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
    return n === 1 && view.hold ? [{ kind: 'hold', size, w: Math.max(2 * ringR(size), sum(out)) }] : out;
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
        const full = Object.assign({}, data, { clock: '00:00', litres: 30 }, ranges);
        views.push(viewOf(app, Object.assign({}, full, { hold: false })) || viewOf(app, Object.assign({ clock: '00:00', outside: 10, litres: 30 }, some, { average: ranges.average, current: ranges.current })));
        // the sign alone in the bottom row can be wider than the row above it
        if (what[1] === 'off' && hold) views.push(viewOf(app, Object.assign({}, full, { hold: true })));
        // (what is shown now too: Auto Hold beside the time with no temperature known is wider)
        views.push(viewOf(app, Object.assign({}, full, { clock: data.clock ? '00:00' : null })));
    }
    return Math.ceil(Math.max.apply(null, views.filter(Boolean).map((v) => widest(v, app))) - 1e-6);
}

/* ---- drawing ---- */
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

function put(px, x, y, rgb, a) {
    if (x < 0 || y < 0 || x >= IW || y >= IH || a <= 0) return;
    const i = (y * IW + x) * 4, v = Math.round(a * 255);
    if (v <= px[i + 3]) return;
    for (let c = 0; c < 3; c++) px[i + c] = Math.round(rgb[c] * 255);
    px[i + 3] = v;
}

/* the glyph's coverage of the pixel [x, x + 1) x [y, y + 1), averaged over the atlas area under it */
function putGlyph(px, ch, penX, baseY, size, rgb, font) {
    const f = FONT[font], cover = alpha[font], g = f.glyphs[ch], k = size / f.size;
    const x0 = penX + g[3] * k, y0 = baseY + g[4] * k, w = g[1] * k, h = g[2] * k;
    for (let y = Math.floor(y0); y < y0 + h; y++) {
        for (let x = Math.floor(x0); x < x0 + w; x++) {
            const sx0 = Math.max(0, (x - x0) / k), sx1 = Math.min(g[1], (x + 1 - x0) / k);
            const sy0 = Math.max(0, (y - y0) / k), sy1 = Math.min(g[2], (y + 1 - y0) / k);
            let a = 0;
            for (let sy = Math.floor(sy0); sy < sy1; sy++) {
                const hy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
                for (let sx = Math.floor(sx0); sx < sx1; sx++) {
                    a += cover[sy * f.w + g[0] + sx] * hy * (Math.min(sx + 1, sx1) - Math.max(sx, sx0));
                }
            }
            put(px, x, y, rgb, clamp01(a * k * k / 255));
        }
    }
}

function putText(px, s, x, baseY, size, rgb, font) {
    if (!alpha[font]) alpha[font] = zlib.inflateSync(Buffer.from(FONT[font].alpha, 'base64'));
    for (const ch of s) {
        if (ch !== ' ') putGlyph(px, ch, x, baseY, size, rgb, font);
        x += textWidth(ch, size, font);
    }
}

/* a round-ended bar */
function putBar(px, x0, y0, x1, y1, width, rgb) {
    const r = width / 2, dx = x1 - x0, dy = y1 - y0, len2 = dx * dx + dy * dy;
    for (let y = Math.floor(Math.min(y0, y1) - r - 1); y <= Math.max(y0, y1) + r + 1; y++) {
        for (let x = Math.floor(Math.min(x0, x1) - r - 1); x <= Math.max(x0, x1) + r + 1; x++) {
            const t = clamp01(((x + 0.5 - x0) * dx + (y + 0.5 - y0) * dy) / len2);
            put(px, x, y, rgb, clamp01(r + 0.5 - Math.hypot(x + 0.5 - x0 - t * dx, y + 0.5 - y0 - t * dy)));
        }
    }
}

function putFlake(px, cx, cy, r, rgb) {
    const thick = Math.max(1.6, r * 0.19), b = r * 0.36;
    for (let i = 0; i < 6; i++) {
        const a = Math.PI / 2 + i * Math.PI / 3, ux = Math.cos(a), uy = Math.sin(a), ex = cx + ux * r * 0.58, ey = cy + uy * r * 0.58;
        putBar(px, cx, cy, cx + ux * (r - thick / 2), cy + uy * (r - thick / 2), thick, rgb);
        [a + Math.PI / 4, a - Math.PI / 4].forEach((q) => putBar(px, ex, ey, ex + Math.cos(q) * b, ey + Math.sin(q) * b, thick, rgb));
    }
}

/* the average's sign, a ring with a slanted bar */
function putAvg(px, cx, cy, size, rgb) {
    const r = size * 0.27, t = Math.max(1.6, size * 0.075), d = size * 0.27;
    for (let y = Math.floor(cy - r - 2); y <= cy + r + 2; y++) {
        for (let x = Math.floor(cx - r - 2); x <= cx + r + 2; x++) {
            put(px, x, y, rgb, clamp01(t / 2 + 0.5 - Math.abs(Math.hypot(x + 0.5 - cx, y + 0.5 - cy) - r + t / 2)));
        }
    }
    putBar(px, cx - d, cy + d, cx + d, cy - d, t, rgb);
}

function putHold(px, cx, cy, r, rgb) {
    const t = Math.max(1.8, r * 0.17), size = r * 1.3;
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) {
        for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
            const d = Math.abs(Math.hypot(x + 0.5 - cx, y + 0.5 - cy) - (r - t / 2));
            put(px, x, y, rgb, clamp01(t / 2 + 0.5 - d));
        }
    }
    putText(px, 'A', cx - textWidth('A', size, 'bold') / 2, cy + size * CAP / 2, size, rgb, 'bold');
}

/* 6 x 6 samples a pixel */
function putIcon(px, icon, x0, cy, h, rgb) {
    const y0 = cy - h / 2, S = 6;
    for (let y = Math.floor(y0); y < y0 + h; y++) {
        for (let x = Math.floor(x0); x < x0 + icon.w * h; x++) {
            let n = 0;
            for (let i = 0; i < S * S; i++) {
                if (icon.on((x + (i % S + 0.5) / S - x0) / h, (y + (Math.floor(i / S) + 0.5) / S - y0) / h)) n++;
            }
            put(px, x, y, rgb, n / S / S);
        }
    }
}

/* the fuel gauge (fuel.js), 4 x 4 samples a pixel; the labels in the rows' own digits, '/' a slanted bar */
const FUEL_ROOM = 8;
function putGauge(px, g, x0, y0, rgb) {
    const S = 4;
    for (let y = Math.floor(y0); y < y0 + g.h; y++) {
        for (let x = Math.floor(x0); x < x0 + g.w; x++) {
            const c = [0, 0, 0];
            let n = 0;
            for (let i = 0; i < S * S; i++) {
                const q = g.at(x + (i % S + 0.5) / S - x0, y + (Math.floor(i / S) + 0.5) / S - y0);
                if (!q) continue;
                n++;
                for (let j = 0; j < 3; j++) c[j] += rgb[q][j];
            }
            if (n) put(px, x, y, c.map((v) => v / n), n / S / S);
        }
    }
    const size = g.label, slash = size * 0.42;
    (g.labels || []).forEach(([s, cx, base]) => {
        const w = (ch) => (ch === '/' ? slash : textWidth(ch, size, 'bold')), y = y0 + base;
        let x = x0 + cx - s.split('').reduce((q, ch) => q + w(ch), 0) / 2;
        for (const ch of s) {
            if (ch === '/') putBar(px, x + slash * 0.2, y, x + slash * 0.8, y - size * CAP, Math.max(1, size * 0.1), rgb.text);
            else putText(px, ch, x, y, size, rgb.text, 'bold');
            x += w(ch);
        }
    });
}

/* arrows: the arrows' colour without their brightness, [r, g, b] 0-1 */
function draw(app, view, at, arrows) {
    const px = Buffer.alloc(IW * IH * 4);
    if (!view) return px;
    const k = (Number.isInteger(app.text_brightness) ? app.text_brightness : 100) / 100;
    const lit = (c) => c.map((v) => v * k);
    const text = lit(app.text_color === 'arrows' && arrows ? arrows : TEXT_COLORS[app.text_color] || COLORS.white);
    const red = lit(RED), dim = text.map((v) => v * 0.38);
    const sizes = scalesOf(app), lines = linesOf(view, sizes), bar = fuelOf(view, app);
    if (lines.length === 1 && !lines[0].parts.length) lines.pop();
    // half of what a line takes above and under its middle: a sign is higher than the digits
    const half = (l) => l.size * CAP / 2 * (l.parts.some((p) => p.kind === 'icon') ? ICON : 1);
    const room = (stepOf(sizes) - (TOP * sizes[0] + UNDER * sizes[1]) * CAP / 2);
    // the middles of the lines and of the fuel level under the first one (level with the arrows when it is alone)
    const mids = [0];
    let low = lines.length ? half(lines[0]) : 0, fuelMid = 0;
    if (bar && lines.length) {
        fuelMid = low + FUEL_ROOM * Math.max(1, sizes[0]) + bar.h / 2;
        low = fuelMid + bar.h / 2;
    }
    if (lines[1]) mids.push(low + (bar ? FUEL_ROOM * Math.max(1, sizes[1]) : room) + half(lines[1]));
    const up = app.text_level === 'both' && view.what.indexOf('off') < 0 && lines.length === 2 && lines.every((l) => l.parts.length)
        ? (mids[1] + (lines[1].size - lines[0].size) * CAP / 2) / 2 : 0;
    lines.forEach((l, n) => {
        const mid = IH / 2 + at.dy - up + mids[n];
        let x = IW / 2 + at.dx - sum(l.parts) / 2;
        l.parts.forEach((p) => {
            if (p.kind === 'text') putText(px, p.text, x, Math.round(mid + p.size * CAP / 2), p.size, p.cold ? lit(ICE) : text, p.font);
            else if (p.kind === 'flake') putFlake(px, x + flakeR(p.size), mid, flakeR(p.size), lit(ICE));
            else if (p.kind === 'icon') putIcon(px, iconOf(view, p.name), x, mid, iconH(p.size), view.look === 'pump' && view.fuel !== null && view.fuel <= fuel.LOW && p.name !== 'electric' ? red : text);
            else if (p.kind === 'avg') putAvg(px, x + p.size * 0.38, mid, p.size, text);
            else putHold(px, x + p.w / 2, mid, ringR(p.size), lit(HOLD));
            x += p.w;
        });
    });
    if (bar) {
        const mid = IH / 2 + at.dy - up + fuelMid, x = IW / 2 + at.dx - bar.w / 2, little = view.fuel <= fuel.LOW;
        if (bar.pump) putIcon(px, bar.gauge ? ICONS.petrol : iconOf(view, 'petrol'), x, mid, bar.pump, little ? red : text);
        if (bar.gauge) putGauge(px, bar.gauge, x + bar.w - bar.gauge.w, mid - bar.gauge.h / 2, { text, dim, red });
    }
    return px;
}

module.exports = { IW, IH, ROWS, FROST_C, LINE_MAX, tempText, viewOf, widthOf, linesOf, draw };
