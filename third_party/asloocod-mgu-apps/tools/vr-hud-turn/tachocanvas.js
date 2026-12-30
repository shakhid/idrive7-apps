'use strict';
/*
 * tachocanvas.js - the surface the rev scale is drawn on (tachodraw.js): an RGBA picture with the few shapes it needs, anti-aliased. After
 * kit/runtime/canvas.js of idrive7-apps (MIT, see LICENSE.idrive7-apps). Fonts: 'bold' of glyphs.json (Ubuntu) and gearfont.json (Barlow, see
 * OFL-Barlow.txt).
 */
const zlib = require('zlib');

const RAD = Math.PI / 180;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const cache = {};
function rgba(c) {
    if (Array.isArray(c)) return c.length === 4 ? c : [c[0], c[1], c[2], 255];
    if (!cache[c]) cache[c] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(255);
    return cache[c];
}

/* { size, w (of the atlas), cover, glyphs: { character: [x, y, w, h, left, up, advance] } }, read when first used */
const fonts = {};
function font(name) {
    if (fonts[name]) return fonts[name];
    const glyphs = {};
    let f;
    if (name === 'gear' || name === 'gearwings') {
        f = require(name === 'gear' ? './gearfont.json' : './gearwings.json').sizes[0];
        Object.keys(f.glyphs).forEach((k) => { glyphs[String.fromCharCode(k)] = f.glyphs[k]; });
    } else {
        f = require('./glyphs.json')[name];
        Object.keys(f.glyphs).forEach((k) => { const g = f.glyphs[k]; glyphs[k] = [g[0], 0, g[1], g[2], g[3], g[4], g[5]]; });
    }
    fonts[name] = { size: f.size, w: f.atlasW || f.w, cover: zlib.inflateSync(Buffer.from(f.alpha, 'base64')), glyphs };
    return fonts[name];
}

class Canvas {
    constructor(w, h) {
        this.w = w; this.h = h;
        this.d = Buffer.alloc(w * h * 4);
    }

    /** src-over blend of colour c with coverage cov (0..1) at integer pixel. */
    _blend(x, y, c, cov) {
        if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
        const sa = (c[3] / 255) * cov;
        if (sa <= 0) return;
        const i = (y * this.w + x) * 4, d = this.d;
        const da = d[i + 3] / 255;
        const oa = sa + da * (1 - sa);
        if (oa <= 0) return;
        const k = da * (1 - sa);
        d[i] = (c[0] * sa + d[i] * k) / oa;
        d[i + 1] = (c[1] * sa + d[i + 1] * k) / oa;
        d[i + 2] = (c[2] * sa + d[i + 2] * k) / oa;
        d[i + 3] = oa * 255;
    }

    fillRect(x, y, w, h, c) {
        c = rgba(c);
        const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
        const x1 = Math.min(this.w, Math.ceil(x + w)), y1 = Math.min(this.h, Math.ceil(y + h));
        if (x1 <= x0 || y1 <= y0 || c[3] === 0) return this;
        const d = this.d, W4 = this.w * 4, r = c[0], g = c[1], b = c[2], ca = c[3] / 255;
        // the pixel loop is inlined (no call per pixel); edge pixels get fractional coverage
        for (let py = y0; py < y1; py++) {
            const cy = clamp01(Math.min(py + 1, y + h) - Math.max(py, y));
            let i = py * W4 + x0 * 4;
            for (let px = x0; px < x1; px++, i += 4) {
                const cov = (px === x0 || px === x1 - 1) ? cy * clamp01(Math.min(px + 1, x + w) - Math.max(px, x)) : cy;
                const sa = ca * cov;
                if (sa >= 1) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; continue; }
                if (sa <= 0) continue;
                const da = d[i + 3] / 255, oa = sa + da * (1 - sa), k = da * (1 - sa);
                d[i] = (r * sa + d[i] * k) / oa;
                d[i + 1] = (g * sa + d[i + 1] * k) / oa;
                d[i + 2] = (b * sa + d[i + 2] * k) / oa;
                d[i + 3] = oa * 255;
            }
        }
        return this;
    }

    /* a ring sector, degrees clockwise from 12 o'clock */
    arc(cx, cy, r0, r1, a0, a1, c) {
        c = rgba(c);
        const full = a1 - a0 >= 360;
        if (a1 <= a0) return this;
        // the box of the sector only: its corners and any quarter point in it
        let bx0 = cx - r1, bx1 = cx + r1, by0 = cy - r1, by1 = cy + r1;
        if (!full) {
            const xs = [], ys = [], at = (a, r) => { xs.push(cx + Math.sin(a * RAD) * r); ys.push(cy - Math.cos(a * RAD) * r); };
            [a0, a1].forEach((a) => { at(a, r0); at(a, r1); });
            for (let q = Math.ceil(a0 / 90) * 90; q <= a1; q += 90) at(q, r1);
            bx0 = Math.min.apply(null, xs); bx1 = Math.max.apply(null, xs); by0 = Math.min.apply(null, ys); by1 = Math.max.apply(null, ys);
        }
        const x0 = Math.max(0, Math.floor(bx0 - 2)), x1 = Math.min(this.w, Math.ceil(bx1 + 2)), y0 = Math.max(0, Math.floor(by0 - 2)), y1 = Math.min(this.h, Math.ceil(by1 + 2));
        const mid = ((a0 + a1) / 2) * RAD, half = ((a1 - a0) / 2) * RAD, out2 = (r1 + 1) * (r1 + 1), in2 = r0 > 1 ? (r0 - 1) * (r0 - 1) : 0;
        for (let py = y0; py < y1; py++) {
            const dy = py + 0.5 - cy;
            for (let px = x0; px < x1; px++) {
                const dx = px + 0.5 - cx, d2 = dx * dx + dy * dy;
                if (d2 > out2 || d2 < in2) continue;
                const dd = Math.sqrt(d2);
                let cov = clamp01(r1 - dd + 0.5) * (r0 > 0 ? clamp01(dd - r0 + 0.5) : 1);
                if (cov <= 0) continue;
                if (!full) {
                    let ang = Math.atan2(dx, -dy) - mid;
                    while (ang > Math.PI) ang -= 2 * Math.PI;
                    while (ang < -Math.PI) ang += 2 * Math.PI;
                    cov *= clamp01(0.5 - (Math.abs(ang) - half) * Math.max(dd, 1));
                }
                if (cov > 0) this._blend(px, py, c, cov);
            }
        }
        return this;
    }
    circle(cx, cy, r, c) { return this.arc(cx, cy, 0, r, 0, 360, c); }

    /** Anti-aliased thick line with round caps. */
    line(xa, ya, xb, yb, width, c) {
        c = rgba(c);
        const hw = width / 2;
        const x0 = Math.max(0, Math.floor(Math.min(xa, xb) - hw - 1)), x1 = Math.min(this.w, Math.ceil(Math.max(xa, xb) + hw + 1));
        const y0 = Math.max(0, Math.floor(Math.min(ya, yb) - hw - 1)), y1 = Math.min(this.h, Math.ceil(Math.max(ya, yb) + hw + 1));
        const vx = xb - xa, vy = yb - ya, len2 = vx * vx + vy * vy || 1;
        for (let py = y0; py < y1; py++) {
            for (let px = x0; px < x1; px++) {
                const qx = px + 0.5 - xa, qy = py + 0.5 - ya;
                const t = clamp01((qx * vx + qy * vy) / len2);
                const ex = qx - vx * t, ey = qy - vy * t;
                const cov = clamp01(hw - Math.sqrt(ex * ex + ey * ey) + 0.5);
                if (cov > 0) this._blend(px, py, c, cov);
            }
        }
        return this;
    }

    /**
     * Filled convex polygon (quad / triangle), anti-aliased: coverage is the product of each
     * edge's distance ramp (as the GPU renderer does it). pts = [[x,y],...] in either order.
     */
    convex(pts, c) {
        c = rgba(c);
        const n = pts.length;
        let area = 0;
        for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
        if (Math.abs(area) < 1e-6) return this;
        const s = area > 0 ? 1 : -1, E = [];
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < n; i++) {
            const a = pts[i], b = pts[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.sqrt(ex * ex + ey * ey);
            if (l > 1e-6) { const nx = -ey / l * s, ny = ex / l * s; E.push([nx, ny, -(nx * a[0] + ny * a[1])]); }
            x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); y0 = Math.min(y0, a[1]); y1 = Math.max(y1, a[1]);
        }
        for (let py = Math.max(0, Math.floor(y0) - 1); py < Math.min(this.h, Math.ceil(y1) + 1); py++) {
            for (let px = Math.max(0, Math.floor(x0) - 1); px < Math.min(this.w, Math.ceil(x1) + 1); px++) {
                const qx = px + 0.5, qy = py + 0.5;
                let cov = 1;
                for (let k = 0; k < E.length && cov > 0; k++) cov *= clamp01(E[k][0] * qx + E[k][1] * qy + E[k][2] + 0.5);
                if (cov > 0) this._blend(px, py, c, cov);
            }
        }
        return this;
    }
    quad(pts, c) { return this.convex(pts, c); }
    polyline(pts, width, c) {
        for (let i = 1; i < pts.length; i++) this.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], width, c);
        return this;
    }

    /* any simple polygon in one piece: 4 rows a pixel, each span's ends by their exact share of a pixel */
    fill(poly, c) {
        c = rgba(c);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        poly.forEach((p) => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
        const X0 = Math.max(0, Math.floor(x0)), X1 = Math.min(this.w, Math.ceil(x1)), Y0 = Math.max(0, Math.floor(y0)), Y1 = Math.min(this.h, Math.ceil(y1));
        if (X1 <= X0 || Y1 <= Y0) return this;
        const S = 4, acc = new Float32Array(X1 - X0), xs = [];
        const span = (l, r) => {
            l = Math.max(l, X0); r = Math.min(r, X1);
            for (let px = Math.floor(l); px < r; px++) acc[px - X0] += Math.min(r, px + 1) - Math.max(l, px);
        };
        // the edges by the rows they touch: a, b with a the upper end
        const rows = [];
        for (let py = Y0; py < Y1; py++) rows.push([]);
        const n = poly.length;
        for (let i = 0; i < n; i++) {
            let a = poly[i], b = poly[(i + 1) % n];
            if (a[1] === b[1]) continue;
            if (a[1] > b[1]) { const t = a; a = b; b = t; }
            for (let py = Math.max(Y0, Math.floor(a[1])); py < Math.min(Y1, Math.ceil(b[1])); py++) rows[py - Y0].push(a, b);
        }
        for (let py = Y0; py < Y1; py++) {
            const edges = rows[py - Y0];
            acc.fill(0);
            for (let k = 0; k < S; k++) {
                const sy = py + (k + 0.5) / S;
                xs.length = 0;
                for (let i = 0; i < edges.length; i += 2) {
                    const a = edges[i], b = edges[i + 1];
                    if (a[1] <= sy && b[1] > sy) xs.push(a[0] + (sy - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
                }
                xs.sort((p, q) => p - q);
                for (let j = 0; j + 1 < xs.length; j += 2) span(xs[j], xs[j + 1]);
            }
            for (let px = X0; px < X1; px++) { const cov = acc[px - X0] / S; if (cov > 0.002) this._blend(px, py, c, Math.min(1, cov)); }
        }
        return this;
    }

    /* y: the baseline; align: 'left' or 'center'; a character the font does not have is left out */
    text(str, x, y, size, c, align, name) {
        const f = font(name), scale = size / f.size, list = String(str).split('').map((ch) => f.glyphs[ch]).filter(Boolean);
        c = rgba(c);
        let pen = align === 'center' ? x - list.reduce((a, g) => a + g[6], 0) * scale / 2 : x;
        list.forEach((g) => {
            this._blit(f, g[0], g[1], g[2], g[3], pen + g[4] * scale, y + g[5] * scale, scale, c);
            pen += g[6] * scale;
        });
        return this;
    }

    /** Blit an alpha glyph from the atlas, scaled (bilinear) and tinted. */
    _blit(f, gx, gy, gw, gh, dx, dy, scale, c) {
        // the same sums as a per-pixel lookup helper, with what only changes per row worked out once per row and no
        // function made per pixel (about a fifth of a frame; the pixels are the same)
        const A = f.cover, AW = f.w;
        const tw = gw * scale, th = gh * scale;
        const x0 = Math.floor(dx), y0 = Math.floor(dy);
        const pxA = Math.max(0, x0), pxB = Math.min(this.w, Math.ceil(dx + tw));
        for (let py = Math.max(0, y0); py < Math.min(this.h, Math.ceil(dy + th)); py++) {
            const sy = (py + 0.5 - dy) / scale - 0.5;
            if (scale === 1) {
                const ry = Math.round(sy), rowOk = ry >= 0 && ry < gh, rb = (gy + ry) * AW + gx;
                for (let px = pxA; px < pxB; px++) {
                    const rx = Math.round((px + 0.5 - dx) / scale - 0.5);
                    const v = rowOk && rx >= 0 && rx < gw ? A[rb + rx] : 0;
                    if (v > 0) this._blend(px, py, c, v / 255);
                }
                continue;
            }
            const iy = Math.floor(sy), fy = sy - iy;
            const r0 = iy >= 0 && iy < gh, r1 = iy + 1 >= 0 && iy + 1 < gh, b0 = (gy + iy) * AW + gx, b1 = b0 + AW;
            for (let px = pxA; px < pxB; px++) {
                const sx = (px + 0.5 - dx) / scale - 0.5;
                const ix = Math.floor(sx), fx = sx - ix;
                const c0 = ix >= 0 && ix < gw, c1 = ix + 1 >= 0 && ix + 1 < gw;
                const v = (r0 && c0 ? A[b0 + ix] : 0) * (1 - fx) * (1 - fy) + (r0 && c1 ? A[b0 + ix + 1] : 0) * fx * (1 - fy)
                    + (r1 && c0 ? A[b1 + ix] : 0) * (1 - fx) * fy + (r1 && c1 ? A[b1 + ix + 1] : 0) * fx * fy;
                if (v > 0) this._blend(px, py, c, v / 255);
            }
        }
    }
}

module.exports = { Canvas };
