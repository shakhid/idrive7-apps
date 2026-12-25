'use strict';
/*
 * middle.js - what stands between the arrows: the time level with the arrows and the outside temperature under
 * it, smaller and thinner (or both side by side, or one of them), a snowflake and the temperature in ice blue when it is cold, an "A" in a ring in the temperature's place while Auto Hold holds the car (under the time where only the time is shown).
 * It is a picture of its own (an image layer, hud.js); the arrows stay the shader's. Black is see-through on the glass,
 * so a lower brightness is a darker colour.
 *
 *   viewOf(app, data)     -> what to show: { mode, clock, temp, frost, hold }, or null: nothing
 *   widthOf(app, data)    -> the room it takes between the arrows, px (0: the middle is off); the same for every time of
 *                            day and for Auto Hold, so the arrows do not move with them
 *   draw(app, view, at)   -> the picture, RGBA, IW x IH, the middle at.dx px right of and at.dy px below the picture's own
 * The writing is glyphs.json (out of the kit's fonts), scaled to the size asked for.
 */
const zlib = require('zlib');
const FONT = require('./glyphs.json');

const IW = 400, IH = 160;
const MODES = ['two', 'one', 'time', 'temp', 'frost', 'off'];
const FROST_C = 3;
const ICE = [0.7, 0.89, 1], HOLD = [0, 0.85, 0.3];
const COLORS = { white: [1, 1, 1], gray: [0.45, 0.47, 0.48] };
/* px at 100 %: the letters' size (the time, alone or above; the temperature under it; both in one line; the temperature
 * or the snowflake alone), how far the second line's middle is under the first's; a digit's height as a share of its size.
 * The time and the temperature are scaled each by its own setting (scalesOf). */
const TIME = 38, UNDER = 26, ONE = 32, ALONE = 35, LINE_STEP = 36, CAP = 45 / 64;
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
    const r = Math.round(Math.abs(c));
    return (c < 0 && r > 0 ? '–' : '+') + r + '°';
}

const modeOf = (app) => (app && MODES.indexOf(app.middle) >= 0 ? app.middle : 'off');
const hasTime = (m) => m === 'two' || m === 'one' || m === 'time';
const hasTemp = (m) => m === 'two' || m === 'one' || m === 'temp';
const share = (v) => (Number.isInteger(v) ? v : 100) / 100;
/* { time, temp }: the driver's sizes, 1 = 100 %; the snowflake and Auto Hold's sign go with the temperature */
const scalesOf = (app) => ({ time: share(app && app.time_scale), temp: share(app && app.temp_scale) });
/* from the first line's middle to the second's: half a digit of each and the room between them, which grows with both */
const stepOf = (k) => (TIME * k.time + UNDER * k.temp) * CAP / 2 + (LINE_STEP - (TIME + UNDER) * CAP / 2) * (k.time + k.temp) / 2;

/* data: { clock: 'HH:MM' | null, outside: °C | null, hold: true while Auto Hold holds the car } */
function viewOf(app, data) {
    const mode = modeOf(app);
    if (mode === 'off') return null;
    const cold = typeof data.outside === 'number' && data.outside <= FROST_C;
    if (mode === 'frost') return cold ? { mode, clock: null, temp: null, frost: true, hold: false } : null;
    const hold = app.hold !== false && !!data.hold;
    const clock = hasTime(mode) ? data.clock || null : null;
    const temp = hasTemp(mode) ? tempText(data.outside) : null;
    if (!clock && !temp && !hold) return null;
    return { mode, clock, temp, frost: temp !== null && cold && app.frost !== false, hold };
}

/* the pieces of a line, left to right: { w, size, kind, text, font, cold } */
const textPart = (text, size, font, cold) => ({ kind: 'text', size, text, font, cold: !!cold, w: textWidth(text, size, font) });
const flakeR = (size) => size * CAP * 0.5;
const ringR = (size) => size * 0.52;
/* the temperature, or Auto Hold's sign in the room it takes, so the time beside it stays where it is */
function tempParts(view, size, font) {
    const out = [];
    if (view.frost) out.push({ kind: 'flake', size, w: 2 * flakeR(size) + size * 0.25 });
    if (view.temp) out.push(textPart(view.temp, size, font, view.frost));
    if (view.hold) return [{ kind: 'hold', size, w: Math.max(2 * ringR(size), sum(out)) }];
    return out;
}
const sum = (parts) => parts.reduce((w, p) => w + p.w, 0);

/* the view's lines: [{ size, parts }], one or two (size: of its digits); k: scalesOf */
function linesOf(view, k) {
    if (view.mode === 'frost') return [{ size: ALONE * k.temp, parts: [{ kind: 'flake', size: ALONE * k.temp, w: 2 * flakeR(ALONE * k.temp) }] }];
    const time = (size) => (view.clock ? [textPart(view.clock, size, 'bold')] : []);
    if (view.mode === 'two' || (view.mode === 'time' && view.hold)) {
        return [{ size: TIME * k.time, parts: time(TIME * k.time) }, { size: UNDER * k.temp, parts: tempParts(view, UNDER * k.temp, 'regular') }];
    }
    const base = { one: ONE, time: TIME, temp: ALONE }[view.mode], a = time(base * k.time), b = tempParts(view, base * k.temp, 'bold');
    const size = base * (a.length && b.length ? Math.min(k.time, k.temp) : a.length ? k.time : k.temp);
    const sep = a.length && b.length ? [textPart(SEP, size, 'bold')] : [];
    return [{ size, parts: a.concat(sep, b) }];
}

/* with the time only there is no temperature: Auto Hold's sign under it goes with the time */
function sizesFor(app) {
    const k = scalesOf(app);
    return modeOf(app) === 'time' ? { time: k.time, temp: k.time } : k;
}

function widthOf(app, data) {
    const mode = modeOf(app);
    if (mode === 'off') return 0;
    const full = mode === 'frost' ? { mode, frost: true }
        : viewOf(app, { clock: '00:00', outside: data.outside, hold: false }) || { mode, temp: '+00°' };
    // (what is shown now too: Auto Hold beside the time with no temperature known is wider)
    const views = [full, viewOf(app, Object.assign({}, data, { clock: data.clock ? '00:00' : null }))].filter(Boolean);
    return Math.ceil(Math.max.apply(null, views.map((v) => Math.max.apply(null, linesOf(v, sizesFor(app)).map((l) => sum(l.parts))))));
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

/* arrows: the arrows' colour without their brightness, [r, g, b] 0-1 */
function draw(app, view, at, arrows) {
    const px = Buffer.alloc(IW * IH * 4);
    if (!view) return px;
    const k = (Number.isInteger(app.text_brightness) ? app.text_brightness : 100) / 100;
    const lit = (c) => c.map((v) => v * k);
    const text = lit(app.text_color === 'arrows' && arrows ? arrows : COLORS[app.text_color] || COLORS.white);
    // the first line is level with the arrows, the second one under it; or (text_level 'both') the two lines' middle is
    const sizes = sizesFor(app), step = stepOf(sizes), lines = linesOf(view, sizes);
    const up = view.mode === 'two' && app.text_level === 'both' && lines.every((l) => l.parts.length)
        ? (step + (lines[1].size - lines[0].size) * CAP / 2) / 2 : 0;
    lines.forEach((l, n) => {
        const mid = IH / 2 + at.dy - up + n * step;
        let x = IW / 2 + at.dx - sum(l.parts) / 2;
        l.parts.forEach((p) => {
            if (p.kind === 'text') putText(px, p.text, x, Math.round(mid + p.size * CAP / 2), p.size, p.cold ? lit(ICE) : text, p.font);
            else if (p.kind === 'flake') putFlake(px, x + flakeR(p.size), mid, flakeR(p.size), lit(ICE));
            else putHold(px, x + p.w / 2, mid, ringR(p.size), lit(HOLD));
            x += p.w;
        });
    });
    return px;
}

module.exports = { IW, IH, MODES, FROST_C, tempText, viewOf, widthOf, linesOf, draw };
