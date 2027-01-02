'use strict';
/*
 * doors.js - what is open of the car, and who is not belted: a car seen from above with its open doors, bonnet and boot in red, and two people side by side,
 * the driver at the left, red = not belted, gray = belted. Both drawings are our own; the belt is the usual sign. Everything is made of quads, so any of the
 * 64 cars is put together from the same parts. The same file in the service and in the app (its picture of the HUD).
 *
 *   car(open)            open: some of OPEN -> [{ q: four corners, c: [r, g, b] 0-1 }], one over the other, in units of CAR
 *   belts(driver, other) true = not belted -> the same, in units of PAIR
 *   place(app, what)     what: 'doors' | 'belts' -> { cx, cy, w, h, k }, px of the HUD; k: px a unit
 *   cover(list, box, k, w, h) -> RGBA of w x h px, the box's middle in the middle
 */
const W = 800, H = 480, EDGE = 2;
const OPEN = ['FL', 'FR', 'RL', 'RR', 'hood', 'boot'];       // doors: front / rear, left / right (the car's own: the nose is up)
const CAR = { x0: -22, x1: 162, y0: 0, y1: 251 }, PAIR = { x0: 0, x1: 222, y0: -1, y1: 136 };
const TALL = { doors: 96, belts: 62 };                       // px at 100 %
const RED = [1, 0.23, 0.18], PINK = [1, 0.72, 0.69], GRAY = [0.37, 0.4, 0.45], BLACK = [0, 0, 0], LAMP = [0.72, 0.2, 0.17];
const RIM = [0.96, 0.97, 0.98], SIDE = [0.58, 0.63, 0.69], SKIN = [0.83, 0.86, 0.9], RIDGE = [0.73, 0.77, 0.82], ROOF = [0.87, 0.9, 0.93], FOLD = [0.49, 0.53, 0.58];

const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d), clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/* a shape the same on both sides of x = m: [[y, half width], ...] from the top, grown by g; each strip reaches a little into the next: no seams */
function strips(m, rows, c, g, f) {
    const wide = (w) => Math.max(0, (w + (g || 0)) * (f || 1)), last = rows.length - 2;
    return rows.slice(1).map((b, i) => {
        const a = rows[i], y0 = a[0] - (i ? 0 : g || 0), y1 = b[0] + (i === last ? g || 0 : 0.6);
        return { c, q: [[m - wide(a[1]), y0], [m + wide(a[1]), y0], [m + wide(b[1]), y1], [m - wide(b[1]), y1]] };
    });
}
const disc = (x, y, r, c) => strips(x, [-1, -0.9, -0.7, -0.4, 0, 0.4, 0.7, 0.9, 1].map((s) => [y + s * r, r * Math.sqrt(1 - s * s)]), c);
/* a line with flat ends, t thick */
function bar(x0, y0, x1, y1, t, c) {
    const d = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / d * t / 2, ny = (x1 - x0) / d * t / 2;
    return { c, q: [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]] };
}
const flip = (q, m) => q.map((p) => [2 * m - p[0], p[1]]);
const both = (q, c) => [{ q, c }, { q: flip(q, 70), c }];

/* ---- the car, its middle at x = 70 ---- */
const BODY = [[6, 14], [8, 22], [12, 29], [18, 33], [24, 35.5], [32, 37], [46, 38.5], [78, 39], [120, 39.4], [176, 40], [200, 39.6], [212, 37.5], [221, 33], [227, 26], [231, 15], [232, 8]];
const WINDSCREEN = [[77, 9], [79, 17], [83, 24], [88, 30], [112, 24]], BACKLIGHT = [[180, 23.5], [203, 30], [207, 20], [209, 9]];
const CABIN = [[112, 20], [115, 23], [177, 23], [181, 16]];
const HATCH = [[10, 14], [14, 25], [20, 31], [30, 35], [72, 37], [80, 35]], HOOD = [[22, 15], [24, 23], [28, 28], [36, 30], [71, 32]];
const WELL = [[203, 34], [224, 34], [230, 24]], LID = [[207, 31.5], [239, 33.5], [243, 27], [246, 14]];
const HINGE = { FL: [33, 92, -1, 52], FR: [107, 92, 1, 52], RL: [32, 140, -1, 44], RR: [108, 140, 1, 44] }, SWING = Math.PI / 3;

function door(id) {
    const d = HINGE[id], s = Math.sin(SWING), c = Math.cos(SWING), L = d[3];
    // along the door from its hinge, and across it
    const at = (v, u) => [d[0] + d[2] * v * s + u * c, d[1] + v * c - d[2] * u * s];
    const part = (a, b, c1) => ({ c: c1, q: [at(a[0], -a[1]), at(a[0], a[1]), at(b[0], b[1]), at(b[0], -b[1])] });
    return [part([-4, 5], [0, 7.5], RED), part([-0.5, 7.5], [L - 6, 8.5], RED), part([L - 6.5, 8.5], [L - 1, 6], RED), part([8, 1.3], [L - 9, 1.3], PINK)];
}
function car(open) {
    const has = (id) => open.indexOf(id) >= 0, out = [];
    out.push.apply(out, both([[32, 88], [21, 93], [22, 100], [32, 98]], ROOF));
    [[1.5, 1, RIM], [-0.5, 1, SIDE], [-0.5, 0.88, SKIN], [-0.5, 0.45, RIDGE]].forEach((q) => out.push.apply(out, strips(70, BODY, q[2], q[0], q[1])));
    if (has('hood')) out.push.apply(out, strips(70, HATCH, BLACK).concat(strips(70, HOOD, RED), both([[54, 31], [56, 31], [57, 60], [55, 60]], PINK)));
    else out.push.apply(out, both([[49, 20], [51, 20], [54, 73], [52, 73]], FOLD).concat(both([[37, 29], [40, 20], [54, 12], [52, 18]], RIM), both([[37, 29], [52, 18], [44, 21], [40, 28]], RIM)));
    if (has('boot')) out.push.apply(out, strips(70, WELL, BLACK).concat(strips(70, LID, RED), [{ c: PINK, q: [[51, 234], [89, 234], [89, 237], [51, 237]] }]));
    else out.push.apply(out, both([[34, 212], [39, 210], [50, 221], [50, 228]], LAMP));
    out.push.apply(out, strips(70, WINDSCREEN, BLACK).concat(strips(70, BACKLIGHT, BLACK)));
    out.push.apply(out, both([[37, 94], [43, 115], [43, 143], [36, 143]], BLACK).concat(both([[36, 147], [43, 147], [43, 178], [37, 197]], BLACK), strips(70, CABIN, ROOF)));
    OPEN.slice(0, 4).filter(has).forEach((id) => { const d = HINGE[id]; out.push({ c: BLACK, q: [[d[0] - d[2] * 3, d[1] - 2], [d[0] + d[2] * 5, d[1] - 2], [d[0] + d[2] * 5, d[1] + d[3] - 7], [d[0] - d[2] * 3, d[1] + d[3] - 7]] }); });
    OPEN.slice(0, 4).filter(has).forEach((id) => { out.push.apply(out, door(id)); });
    return out;
}

/* ---- the belts ---- */
function person(x, c) {
    const m = x + 50, move = (l) => l.map((e) => ({ c: e.c, q: e.q.map((p) => [p[0] + x, p[1]]) }));
    return disc(m, 16, 15, c).concat(strips(m, [[37, 21], [40, 24], [45, 25], [92, 27]], c), move([bar(30, 82, 11, 100, 12, c), bar(70, 82, 89, 100, 12, c)]), disc(x + 11, 100, 6, c), disc(x + 89, 100, 6, c),
        move([{ c, q: [[22, 95], [78, 95], [75, 112], [25, 112]] }, { c, q: [[25, 111], [47.5, 111], [45, 135], [30, 135]] }, { c, q: [[52.5, 111], [75, 111], [70, 135], [55, 135]] },
            bar(24, 90, 86, 29, 13.5, BLACK), bar(27, 87, 86, 29, 5.5, c), bar(19, 95.5, 50, 92, 5, BLACK), bar(50, 92, 81, 95.5, 5, BLACK)]), disc(x + 86, 29, 2.7, c));
}
const belts = (driver, other) => person(0, driver ? RED : GRAY).concat(person(122, other ? RED : GRAY));

const BOX = { doors: CAR, belts: PAIR };
function place(app, what) {
    const b = BOX[what], k = TALL[what] * clamp(num(app[what + '_scale'], 100), 40, 200) / 100 / (b.y1 - b.y0), w = Math.ceil((b.x1 - b.x0) * k), h = Math.ceil((b.y1 - b.y0) * k);
    const sx = what === 'doors' ? 120 : 215;
    return { k, w, h, cx: Math.round(clamp(W / 2 + num(app[what + '_shift'], sx), w / 2 + EDGE, W - w / 2 - EDGE)), cy: Math.round(clamp(H / 2 - num(app[what + '_up'], -78), h / 2 + EDGE, H - h / 2 - EDGE)) };
}

/* 4 x 4 samples a pixel: the number of the quad on top, then the mean of what is there */
const S = 4;
function cover(list, box, k, w, h) {
    const NW = w * S, NH = h * S, on = new Uint8Array(NW * NH), px = new Uint8Array(w * h * 4), K = k * S;
    const mx = (box.x0 + box.x1) / 2, my = (box.y0 + box.y1) / 2, colors = [null];
    list.forEach((e) => {
        let id = colors.indexOf(e.c);
        if (id < 0) id = colors.push(e.c) - 1;
        const q = e.q.map((p) => [(p[0] - mx) * K + NW / 2, (p[1] - my) * K + NH / 2]), ys = q.map((p) => p[1]);
        for (let y = Math.max(0, Math.floor(Math.min.apply(null, ys))); y < Math.min(NH, Math.ceil(Math.max.apply(null, ys))); y++) {
            const xs = [];
            for (let i = 0; i < 4; i++) {
                const p = q[i], r = q[(i + 1) % 4];
                if ((p[1] <= y + 0.5) !== (r[1] <= y + 0.5)) xs.push(p[0] + (y + 0.5 - p[1]) / (r[1] - p[1]) * (r[0] - p[0]));
            }
            if (xs.length > 1) on.fill(id, y * NW + clamp(Math.round(Math.min.apply(null, xs)), 0, NW), y * NW + clamp(Math.round(Math.max.apply(null, xs)), 0, NW));
        }
    });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let n = 0, r = 0, g = 0, b = 0;
        for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const c = colors[on[(y * S + j) * NW + x * S + i]]; if (c) { n++; r += c[0]; g += c[1]; b += c[2]; } }
        if (n) { const o = (y * w + x) * 4; px[o] = Math.round(r / n * 255); px[o + 1] = Math.round(g / n * 255); px[o + 2] = Math.round(b / n * 255); px[o + 3] = Math.round(n / S / S * 255); }
    }
    return px;
}

module.exports = { W, H, OPEN, CAR, PAIR, car, belts, place, cover };
