'use strict';
/*
 * lane.js - the lane sign, as the cluster shows it in green: a car that leaves its lane over the line at its right, a broken line at its left. Its shape, its
 * size and where it stands on the HUD. The same file in the service and in the app (its picture of the HUD).
 *
 *   place(app)    -> { cx, cy, size }, px of the HUD; the sign stands in a square of that size
 *   cover(n)      -> how much of each pixel of a square n x n is lit, 0-255
 *   BARS, strips(grow), CUTS   the same as shapes, 0-1 in the square: [x0, y0, x1, y1], and quads for the car (grow: px of SIDE wider) and for its windows
 */
const W = 800, H = 480, SIDE = 490, SIZE = 80, EDGE = 2;
const GREEN = [0.16, 1, 0.04];
/* the lines; the car's middle and its slant; its half widths from the nose to the tail: [forwards, half width]; the windows [sideways, forwards] */
const LINES = [[48, 15, 84, 95], [48, 111, 84, 217], [48, 233, 84, 337], [48, 353, 84, 470], [343, 5, 389, 480]];
const CAR = [253, 255], SLANT = 33 * Math.PI / 180, FREE = 17;
const SHAPE = [[182.0, 0], [180.0, 26.8], [176.0, 41.6], [170.0, 52.9], [162.0, 62.8], [152.0, 71.4], [137.0, 78.7], [117.0, 82.3], [100, 83.2], [70, 80.7], [40, 79.1], [0, 78.0], [-50, 78.0], [-100, 78.1], [-135, 77.0], [-150, 75.0], [-160, 71.9], [-168, 66.0], [-174, 54.8], [-178, 40.0], [-183.0, 0]];
const WINDOWS = [[[-43, 90], [45, 90], [43, 56], [-41, 56]], [[-40, -110], [40, -110], [41, -140], [-41, -140]], [[-57, 44], [-46, 40], [-46, -82], [-57, -90]], [[57, 44], [46, 40], [46, -82], [57, -90]]];

const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d), clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const at = (u, v) => [(CAR[0] + u * Math.cos(SLANT) + v * Math.sin(SLANT)) / SIDE, (CAR[1] + u * Math.sin(SLANT) - v * Math.cos(SLANT)) / SIDE];
const BARS = LINES.map((b) => b.map((v) => v / SIDE)), CUTS = WINDOWS.map((q) => q.map((p) => at(p[0], p[1])));
/* each strip reaches a little into the next: no seams */
function strips(grow) {
    const g = grow || 0, long = SHAPE[0][0], f = (long + g) / long;
    return SHAPE.slice(1).map((b, i) => {
        const a = SHAPE[i], wide = (w) => w + (w > 0 || g ? g : 0), v1 = b[0] * f - (i < SHAPE.length - 2 ? 1 : 0);
        return [at(-wide(a[1]), a[0] * f), at(wide(a[1]), a[0] * f), at(wide(b[1]), v1), at(-wide(b[1]), v1)];
    });
}

function place(app) {
    const size = Math.round(SIZE * clamp(num(app.lane_scale, 100), 40, 200) / 100), room = size / 2 + EDGE;
    return { size, cx: Math.round(clamp(W / 2 + num(app.lane_shift, -310), room, W - room)), cy: Math.round(clamp(H / 2 - num(app.lane_up, -105), room, H - room)) };
}

/* 4 x 4 samples a pixel; the last picture is kept */
const S = 4;
let kept = null;
function cover(n) {
    if (kept && kept.n === n) return kept.a;
    const N = n * S, on = new Uint8Array(N * N), a = new Uint8Array(n * n);
    const fill = (q, v) => {
        const ys = q.map((p) => p[1] * N);
        for (let y = Math.max(0, Math.floor(Math.min.apply(null, ys))); y < Math.min(N, Math.ceil(Math.max.apply(null, ys))); y++) {
            const xs = [];
            for (let i = 0; i < q.length; i++) {
                const p = q[i], r = q[(i + 1) % q.length], y0 = p[1] * N, y1 = r[1] * N;
                if ((y0 <= y + 0.5) !== (y1 <= y + 0.5)) xs.push(p[0] * N + (y + 0.5 - y0) / (y1 - y0) * (r[0] - p[0]) * N);
            }
            if (xs.length > 1) on.fill(v, y * N + Math.max(0, Math.round(Math.min.apply(null, xs))), y * N + Math.min(N, Math.max(0, Math.round(Math.max.apply(null, xs)))));
        }
    };
    BARS.forEach((b) => fill([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], 1));
    strips(FREE).forEach((q) => fill(q, 0));
    strips(0).forEach((q) => fill(q, 1));
    CUTS.forEach((q) => fill(q, 0));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (on[y * N + x]) a[Math.floor(y / S) * n + Math.floor(x / S)]++;
    for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i] * 255 / (S * S));
    kept = { n, a };
    return a;
}

module.exports = { W, H, GREEN, FREE, BARS, CUTS, strips, place, cover };
