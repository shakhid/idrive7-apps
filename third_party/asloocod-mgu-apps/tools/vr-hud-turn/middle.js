'use strict';
/*
 * middle.js - what stands between the arrows: a top and a bottom row, each the time, the outside temperature, a
 * range (petrol and electricity together, or one of them), the average consumption, or
 * nothing. The top row is level with the arrows, the bottom one under it, smaller and thinner; or both side by side; a row alone is level with the arrows. When it is cold a snowflake stands before the temperature (in ice blue), or
 * at the bottom row where no temperature is shown. Before a range stands its sign: a pump, a plug, or both for the total. While Auto Hold holds the car an "A" in a ring takes the bottom row.
 * The fuel level (fuel.js) stands between the two rows, under the only one, or alone level with the arrows; with no petrol
 * range beside it a small pump stands before it, if the signs are on (range_icon).
 * It is a picture of its own (an image layer, hud.js); the arrows stay the shader's. Black is see-through on the glass,
 * so a lower brightness is a darker colour.
 *
 *   viewOf(app, data)     -> what to show: { layout, rows: [top, bottom] (the text, null: not known, false: nothing
 *                            chosen), what: [top, bottom], flake: [top, bottom], hold, icons, fuel (0-1 or null), look }, or null: nothing
 *   widthOf(app, data)    -> the room it takes between the arrows, px (0: the middle is off); the same for every time of
 *                            day and for Auto Hold, so the arrows do not move with them
 *   liftOf(app, view)     -> how far the arrows are under the top row's middle, px ("Arrows level with")
 *   draw(app, view, at, arrows, room)   -> the picture, RGBA, IW x IH, the top row's middle at.dx px right of and at.dy px below the picture's own
 * All but the drawing is in layout.js. The writing is glyphs.json (out of the kit's fonts), scaled to the size asked for.
 */
const zlib = require('zlib');
const FONT = require('./glyphs.json');
const fuel = require('./fuel');
const layout = require('./layout');
const { CLEAR } = require('./config');

const { IW, IH, CAP, ICONS, textWidth, iconH, flakeR, ringR, clamp01 } = layout;
const ICE = [0.7, 0.89, 1], HOLD = [0, 0.85, 0.3];
const RED = [1, 0.23, 0.15];
const COLORS = { white: [1, 1, 1], gray: [0.45, 0.47, 0.48] };
const { ownColor } = require('./config');
const TEXT_COLORS = Object.assign({}, require('./config').COLORS, COLORS, { green: [0, 0.85, 0.3] });
const alpha = {};

/* ---- drawing ---- */
/* px: RGBA, IW x IH, or px.w x px.h (extradraw.js) */
function put(px, x, y, rgb, a) {
    const w = px.w || IW;
    if (x < 0 || y < 0 || x >= w || y >= (px.h || IH) || a <= 0) return;
    const i = (y * w + x) * 4, v = Math.round(a * 255);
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
                if (typeof q === 'string') for (let j = 0; j < 3; j++) c[j] += rgb[q][j]; else for (let j = 0; j < 3; j++) c[j] += rgb[q[0]][j] * q[1];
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

/* the colours at a brightness (%): name: the setting's; arrows: the arrows' own */
function palette(name, brightness, arrows) {
    const k = (Number.isInteger(brightness) ? brightness : 100) / 100, lit = (c) => c.map((v) => v * k);
    const text = lit(name === 'arrows' && arrows ? arrows : TEXT_COLORS[name] || ownColor(name) || COLORS.white);
    return { text, dim: text.map((v) => v * 0.38), red: lit(RED), ice: lit(ICE), hold: lit(HOLD) };
}

/* the squared distance of every pixel of a w x h field to the nearest one where on[i] is 1 (Felzenszwalb and Huttenlocher), columns then rows */
function distances(on, w, h) {
    const FAR = 1e6, d = new Float32Array(w * h), n = Math.max(w, h), f = new Float32Array(n), v = new Int32Array(n), z = new Float32Array(n + 1);
    for (let i = 0; i < d.length; i++) d[i] = on[i] ? 0 : FAR;
    const pass = (start, step, len) => {
        let k = 0;
        for (let q = 0; q < len; q++) f[q] = d[start + q * step];
        v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
        for (let q = 1; q < len; q++) {
            let s;
            for (;;) {
                s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
                if (s > z[k]) break;
                k--;
            }
            v[++k] = q; z[k] = s; z[k + 1] = Infinity;
        }
        k = 0;
        for (let q = 0; q < len; q++) {
            while (z[k + 1] < q) k++;
            d[start + q * step] = (q - v[k]) * (q - v[k]) + f[v[k]];
        }
    };
    for (let x = 0; x < w; x++) pass(x, w, h);
    for (let y = 0; y < h; y++) pass(y * w, 1, w);
    return d;
}
/* black under what is drawn and CLEAR px round it, the gaps between letters and rows filled: no map of another app there. Not further than
 * room px from cx: the arrows are there, under this picture */
const GAPS = 9;
function clear(px, cx, room) {
    let x0 = IW, y0 = IH, x1 = -1, y1 = -1;
    for (let i = 3; i < px.length; i += 4) {
        if (px[i] < 40) continue;
        const p = (i - 3) / 4, x = p % IW, y = (p - x) / IW;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
    }
    if (x1 < 0) return;
    const m = CLEAR + GAPS + 2, w = x1 - x0 + 1 + 2 * m, h = y1 - y0 + 1 + 2 * m, on = new Uint8Array(w * h);    // may reach over the picture's edge
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (px[(y * IW + x) * 4 + 3] >= 40) on[(y - y0 + m) * w + x - x0 + m] = 1;
    let d = distances(on, w, h);
    for (let i = 0; i < on.length; i++) on[i] = d[i] > (CLEAR + GAPS) * (CLEAR + GAPS) ? 1 : 0;
    d = distances(on, w, h);
    for (let y = Math.max(0, y0 - m); y < Math.min(IH, y1 + m + 1); y++) {
        for (let x = Math.max(0, x0 - m); x < Math.min(IW, x1 + m + 1); x++) {
            if (Math.abs(x + 0.5 - cx) > room) continue;
            const under = clamp01(Math.sqrt(d[(y - y0 + m) * w + x - x0 + m]) - GAPS), i = (y * IW + x) * 4, a = px[i + 3] / 255, all = a + under * (1 - a);
            if (all <= a) continue;
            for (let c = 0; c < 3; c++) px[i + c] = Math.round(px[i + c] * a / all);
            px[i + 3] = Math.round(all * 255);
        }
    }
}

/* arrows: the arrows' colour without their brightness, [r, g, b] 0-1; room: from the middle to the arrows, px */
function draw(app, view, at, arrows, room) {
    const px = Buffer.alloc(IW * IH * 4);
    if (!view) return px;
    const lit = (key) => palette(app.text_color, app[key], arrows), rows = [lit('top_brightness'), lit('bottom_brightness')], { text, dim, red } = lit('fuel_brightness');
    const { lines, bar } = layout.place(app, view), cy = IH / 2 + at.dy, cx = IW / 2 + at.dx;
    lines.forEach((l) => {
        const mid = cy + l.mid;
        let x = cx + l.x;
        l.parts.forEach((p) => {
            const { text, ice, hold } = rows[p.row || 0];
            if (p.kind === 'text') putText(px, p.text, x, Math.round(mid + p.size * CAP / 2), p.size, p.cold ? ice : text, p.font);
            else if (p.kind === 'flake') putFlake(px, x + flakeR(p.size), mid, flakeR(p.size), ice);
            else if (p.kind === 'icon') putIcon(px, ICONS[p.name], x, mid, iconH(p.size), text);
            else if (p.kind === 'avg') putAvg(px, x + p.size * 0.38, mid, p.size, text);
            else putHold(px, x + p.w / 2, mid, ringR(p.size), hold);
            x += p.w;
        });
    });
    if (bar) {
        const mid = cy + bar.mid, x = cx + bar.x, little = view.fuel <= fuel.LOW;
        if (bar.pump) putIcon(px, ICONS.petrol, x, mid, bar.pump, little ? red : text);
        if (bar.gauge) putGauge(px, bar.gauge, x + bar.w - bar.gauge.w, mid - bar.gauge.h / 2, { text, dim, red });
    }
    if (app.clear === true) clear(px, cx, room === undefined ? IW : room);
    return px;
}

const liftOf = (app, view) => layout.place(app, view).lift;

module.exports = { IW, IH, ROWS: layout.ROWS, FROST_C: layout.FROST_C, LINE_MAX: layout.LINE_MAX, tempText: layout.tempText, viewOf: layout.viewOf, widthOf: layout.widthOf,
    linesOf: layout.linesOf, liftOf, draw, palette, distances, paint: { put, putText, putBar, putFlake, putAvg, putHold, putIcon, putGauge } };
