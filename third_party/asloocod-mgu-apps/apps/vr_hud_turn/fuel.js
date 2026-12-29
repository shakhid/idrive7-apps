'use strict';
/*
 * fuel.js - the fuel level between the arrows (middle.js): six looks ('bare': 'tank' without its numbers). The car tells litres (fluidLevelFuelTank), so
 * the size of the tank is a setting of the driver's.
 *
 *   levelOf(app, litres)  -> 0-1, or null: off, or not known
 *   gauge(app, level)     -> { w, h, at(x, y): 'text' | 'dim' | 'red' | null, labels: [[text, centre x, base y]], label:
 *                            their letters' size, under: see bare }, px; as long and as thick as the driver set
 */
const LOOKS = ['frame', 'blocks', 'pointer', 'scale', 'bare', 'tank'];
const W = 116, LOW = 0.12;

const lookOf = (app) => (app && app.fuel === true && LOOKS.indexOf(app.fuel_look) >= 0 ? app.fuel_look : null);
const share = (v) => (Number.isInteger(v) ? v : 100) / 100;

function levelOf(app, litres) {
    if (!lookOf(app) || typeof litres !== 'number' || !(litres >= 0 && litres < 255)) return null;
    const tank = Number.isInteger(app.tank) && app.tank > 0 ? app.tank : 60;
    return Math.min(1, Math.round(litres / tank * 100) / 100);
}

const box = (x, y, x0, y0, x1, y1, r) => x >= x0 && x <= x1 && y >= y0 && y <= y1 &&
    Math.hypot(Math.max(x0 + r - x, x - x1 + r, 0), Math.max(y0 + r - y, y - y1 + r, 0)) <= r;

/* the level's own colour: red when there is little left */
const lit = (level) => (level <= LOW ? 'red' : 'text');

/* the looks; w: the length, t: the thickness (1 = as drawn) */
function frame(level, w, t) {
    const x0 = 3.2, len = w - 2 * x0, h = 5.6 * t + 2 * x0;
    return { w, h, at(x, y) {
        if (box(x, y, 0, 0, w, h, 3) && !box(x, y, 1.5, 1.5, w - 1.5, h - 1.5, 1.8)) return 'text';
        const q = (x - x0) / len, mark = [0.25, 0.5, 0.75].some((m) => Math.abs(x - x0 - m * len) <= 0.8);
        if (q < 0 || q > 1) return null;
        if (q <= level) return y >= x0 && y <= h - x0 && !mark ? lit(level) : null;
        return mark && y >= h - 1.5 - 3 * t && y <= h - 1.5 ? 'text' : null;
    } };
}

function blocks(level, w, t) {
    const n = 10, gap = 3, one = (w - gap * (n - 1)) / n, on = level > 0 ? Math.max(1, Math.round(level * n)) : 0, h = 9 * t;
    return { w, h, at(x, y) {
        const i = Math.floor(x / (one + gap));
        if (i < 0 || i >= n || !box(x - i * (one + gap), y, 0, 0, one, h, 1.4)) return null;
        return i >= on ? 'dim' : i === 0 ? 'red' : 'text';
    } };
}

function pointer(level, w, t) {
    const tri = 7 * (1 + t) / 2, x0 = tri * 5 / 7, len = w - 2 * x0, f = x0 + len * level, y1 = tri + 3 * t, h = y1 + 5;
    return { w, h, at(x, y) {
        if (y >= 0 && y < tri && Math.abs(x - f) <= x0 * (1 - y / tri)) return lit(level);
        const q = (x - x0) / len;
        if (y >= tri && y <= y1 && q >= 0 && q <= 1) return q <= LOW ? 'red' : q <= level ? 'text' : 'dim';
        return y > y1 && y <= h && [0, 0.5, 1].some((m) => Math.abs(x - x0 - m * len) <= 0.9) ? 'text' : null;
    } };
}

/* the letters grow half as fast as the bar */
const labelOf = (t) => 13 * (1 + t) / 2;
const labels = (x0, x1, y) => [['0', x0, y], ['1/2', (x0 + x1) / 2, y], ['1', x1, y]];

function scale(level, w, t) {
    const x0 = 4, len = w - 2 * x0, bar = 3.4 + 5 * t, end = bar + 3, label = labelOf(t), h = end + 2.3 + label * 0.71;
    return { w, h, label, labels: labels(x0, x0 + len, h), at(x, y) {
        const q = (x - x0) / len, near = (m) => Math.abs(x - x0 - m * len) <= 0.9;
        if (y >= 0 && y <= 1.8 && x >= x0 - 0.9 && x <= x0 + len + 0.9) return q <= LOW ? 'red' : 'text';
        if (y >= 3.4 && y <= bar && q >= 0 && q <= level) return lit(level);
        if (y > 1.8 && y <= end && near(0)) return 'red';
        return y > 1.8 && ((y <= end && (near(0.5) || near(1))) || (y <= 5.5 && (near(0.25) || near(0.75)))) ? 'text' : null;
    } };
}

/* the ends bent down, like the cluster's own */
function tank(level, w, t) {
    const pts = [[2.5 * t, 8], [10 + 2 * t, 1], [w - 10 - 2 * t, 1], [w - 2.5 * t, 8]], seg = [], from = [0];
    for (let i = 0; i < 3; i++) {
        seg.push(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]));
        from.push(from[i] + seg[i]);
    }
    /* the nearest place of the line up to `end` (0-1 of its length): { d, q } */
    const near = (x, y, end) => {
        let best = { d: Infinity, q: 0 };
        for (let i = 0; i < 3; i++) {
            const most = (end * from[3] - from[i]) / seg[i];
            if (most <= 0) break;
            const ux = pts[i + 1][0] - pts[i][0], uy = pts[i + 1][1] - pts[i][1];
            const at = Math.max(0, Math.min(1, most, ((x - pts[i][0]) * ux + (y - pts[i][1]) * uy) / seg[i] / seg[i]));
            const d = Math.hypot(x - pts[i][0] - at * ux, y - pts[i][1] - at * uy);
            if (d < best.d) best = { d, q: (from[i] + at * seg[i]) / from[3] };
        }
        return best;
    };
    const down = 2.7 + 2.5 * t, label = labelOf(t), h = 5 + 5 * t + 4.8 + label * 0.71;
    return { w, h, label, labels: labels(5 + 3 * t + label * 0.2, w - 5 - 3 * t - label * 0.2, h), at(x, y) {
        // most of the picture is empty: between the ends only the two flat lines count
        if (x > pts[1][0] + 3 * t + 1 && x < pts[2][0] - 3 * t - 1 && Math.abs(y - 1) > 0.95 && Math.abs(y - down - 1) > 2.5 * t) return null;
        if (y > 8 + down + 2.5 * t) return null;
        const top = near(x, y, 1);
        if (top.d <= 0.95) return top.q <= LOW ? 'red' : 'text';
        return level > 0 && near(x, y - down, level).d <= 2.5 * t ? lit(level) : null;
    } };
}

/* under(x): how far down it reaches from x px inside its ends on: between the bent ends there is room for a row closer to the line */
const bare = (level, w, t) => {
    const g = tank(level, w, t), h = 10.7 + 5 * t, flat = 3.7 + 5 * t, m = 7 / (10 - 0.5 * t), round = 2.5 * t * (Math.sqrt(1 + m * m) - 1);
    return { w, h, at: g.at, under: (x) => Math.min(h, flat + Math.max(0, (10 + 2 * t - x) * m + round)) };
};

const DRAW = { frame, blocks, pointer, scale, bare, tank };
const gauge = (app, level) => DRAW[lookOf(app)](level, W * share(app.fuel_long), share(app.fuel_thick));

module.exports = { LOOKS, LOW, lookOf, levelOf, gauge };
