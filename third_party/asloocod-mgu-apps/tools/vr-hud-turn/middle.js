'use strict';
/*
 * middle.js - what stands between the arrows: a top and a bottom row, each the time, the outside temperature, a
 * range (petrol and electricity together, or one of them) or nothing. The top row is level with the arrows, the bottom one under it, smaller and thinner; or both side by
 * side; a row alone is level with the arrows. When it is cold a snowflake stands before the temperature (in ice blue), or
 * at the bottom row where no temperature is shown. Before a range stands its sign: a pump, a plug, or both for the total. While Auto Hold holds the car an "A" in a ring takes the bottom row.
 * It is a picture of its own (an image layer, hud.js); the arrows stay the shader's. Black is see-through on the glass,
 * so a lower brightness is a darker colour.
 *
 *   viewOf(app, data)     -> what to show: { layout, rows: [top, bottom] (the text, null: not known, false: nothing
 *                            chosen), what: [top, bottom], flake: [top, bottom], hold, icons }, or null: nothing
 *   widthOf(app, data)    -> the room it takes between the arrows, px (0: the middle is off); the same for every time of
 *                            day and for Auto Hold, so the arrows do not move with them
 *   draw(app, view, at)   -> the picture, RGBA, IW x IH, the middle at.dx px right of and at.dy px below the picture's own
 * The writing is glyphs.json (out of the kit's fonts), scaled to the size asked for.
 */
const zlib = require('zlib');
const FONT = require('./glyphs.json');

const IW = 400, IH = 160;
const RANGES = ['range', 'petrol', 'electric'];
const ROWS = ['time', 'temp'].concat(RANGES, 'off');
const FROST_C = 3;
const ICE = [0.7, 0.89, 1], HOLD = [0, 0.85, 0.3];
const COLORS = { white: [1, 1, 1], gray: [0.45, 0.47, 0.48] };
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
const rangeText = (r) => (r && Number.isInteger(r.n) ? r.n + ' ' + r.unit : null);

const rowOf = (v) => (ROWS.indexOf(v) >= 0 ? v : 'off');
const rowsOf = (app) => [rowOf(app && app.top), rowOf(app && app.bottom)];
const share = (v) => (Number.isInteger(v) ? v : 100) / 100;
/* [top, bottom]: the driver's sizes, 1 = 100 %; Auto Hold's sign goes with the bottom row */
const scalesOf = (app) => [share(app && app.top_scale), share(app && app.bottom_scale)];
/* from the first line's middle to the second's: half a digit of each and the room between them, which grows with both */
const stepOf = (k) => (TOP * k[0] + UNDER * k[1]) * CAP / 2 + (LINE_STEP - (TOP + UNDER) * CAP / 2) * (k[0] + k[1]) / 2;

/* data: { clock: 'HH:MM' | null, outside: °C | null, range, petrol, electric: { n, unit } | null, hold: true while Auto Hold holds the car } */
function viewOf(app, data) {
    const what = rowsOf(app), text = { time: data.clock || null, temp: tempText(data.outside), off: false };
    RANGES.forEach((r) => { text[r] = rangeText(data[r]); });
    const cold = !!app && app.frost !== false && typeof data.outside === 'number' && data.outside <= FROST_C;
    const rows = what.map((w) => text[w]), temp = what.indexOf('temp') >= 0;
    const view = { layout: app && app.layout === 'one' && what.indexOf('off') < 0 ? 'one' : 'two', what, rows,
        flake: [cold && what[0] === 'temp', cold && (what[1] === 'temp' || !temp)], hold: !!app && app.hold !== false && !!data.hold, icons: !!app && app.range_icon !== false };
    return rows.some(Boolean) || view.flake[1] || view.hold ? view : null;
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
const plug = (x, y) => inBox(x, y, 0.13, 0, 0.25, 0.34, 0.05) || inBox(x, y, 0.45, 0, 0.57, 0.34, 0.05) || inBox(x, y, 0, 0.27, 0.7, 0.42, 0.04) ||
    (y >= 0.4 && Math.hypot((x - 0.35) / 0.29, (y - 0.4) / 0.35) <= 1) || inBox(x, y, 0.29, 0.7, 0.41, 1, 0.04);
const ICONS = {
    petrol: { w: 0.86, on: pump },
    electric: { w: 0.7, on: plug },
    range: { w: 1.72, on: (x, y) => plug(x, y) || pump(x - 0.86, y) },
};

/* the pieces of a line, left to right: { w, size, kind, text, font, cold } */
const textPart = (text, size, font, cold) => ({ kind: 'text', size, text, font, cold: !!cold, w: textWidth(text, size, font) });
const flakeR = (size) => size * CAP * 0.5;
const ringR = (size) => size * 0.52;
const sum = (parts) => parts.reduce((w, p) => w + p.w, 0);

/* row n: its writing with the snowflake or the range's sign; at the bottom Auto Hold's sign in the room it takes, so nothing moves */
function rowParts(view, n, size, font) {
    const out = [], text = view.rows[n];
    if (view.icons && text && ICONS[view.what[n]]) out.push({ kind: 'icon', name: view.what[n], size, w: iconH(size) * ICONS[view.what[n]].w + size * 0.2 });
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

const widest = (view, k) => Math.max.apply(null, linesOf(view, k).map((l) => sum(l.parts)));

function widthOf(app, data) {
    const what = rowsOf(app), k = scalesOf(app), off = what[0] === 'off' && what[1] === 'off';
    const frost = !!app && app.frost !== false, hold = !!app && app.hold !== false;
    if (off && !frost && !hold) return 0;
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
    } else {
        const full = Object.assign({}, data, { clock: '00:00' }, ranges);
        views.push(viewOf(app, Object.assign({}, full, { hold: false })) || viewOf(app, Object.assign({ clock: '00:00', outside: 10 }, some)));
        // the sign alone in the bottom row can be wider than the row above it
        if (what[1] === 'off' && hold) views.push(viewOf(app, Object.assign({}, full, { hold: true })));
        // (what is shown now too: Auto Hold beside the time with no temperature known is wider)
        views.push(viewOf(app, Object.assign({}, full, { clock: data.clock ? '00:00' : null })));
    }
    return Math.ceil(Math.max.apply(null, views.filter(Boolean).map((v) => widest(v, k))) - 1e-6);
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

/* arrows: the arrows' colour without their brightness, [r, g, b] 0-1 */
function draw(app, view, at, arrows) {
    const px = Buffer.alloc(IW * IH * 4);
    if (!view) return px;
    const k = (Number.isInteger(app.text_brightness) ? app.text_brightness : 100) / 100;
    const lit = (c) => c.map((v) => v * k);
    const text = lit(app.text_color === 'arrows' && arrows ? arrows : COLORS[app.text_color] || COLORS.white);
    // the first line is level with the arrows, the second one under it; or (text_level 'both') the two lines' middle is
    const sizes = scalesOf(app), lines = linesOf(view, sizes);
    // a sign is higher than the digits: the lines stand that much further apart
    const signs = [TOP, UNDER].reduce((h, size, n) => h + (view.icons && ICONS[view.what[n]] ? size * sizes[n] * CAP * (ICON - 1) / 2 : 0), 0);
    const step = stepOf(sizes) + signs;
    const up = app.text_level === 'both' && view.what.indexOf('off') < 0 && lines.length === 2 && lines.every((l) => l.parts.length)
        ? (step + (lines[1].size - lines[0].size) * CAP / 2) / 2 : 0;
    lines.forEach((l, n) => {
        const mid = IH / 2 + at.dy - up + n * step;
        let x = IW / 2 + at.dx - sum(l.parts) / 2;
        l.parts.forEach((p) => {
            if (p.kind === 'text') putText(px, p.text, x, Math.round(mid + p.size * CAP / 2), p.size, p.cold ? lit(ICE) : text, p.font);
            else if (p.kind === 'flake') putFlake(px, x + flakeR(p.size), mid, flakeR(p.size), lit(ICE));
            else if (p.kind === 'icon') putIcon(px, ICONS[p.name], x, mid, iconH(p.size), text);
            else putHold(px, x + p.w / 2, mid, ringR(p.size), lit(HOLD));
            x += p.w;
        });
    });
    return px;
}

module.exports = { IW, IH, ROWS, FROST_C, LINE_MAX, tempText, viewOf, widthOf, linesOf, draw };
