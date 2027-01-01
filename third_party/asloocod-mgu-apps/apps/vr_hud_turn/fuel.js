'use strict';
/*
 * fuel.js - the fuel level between the arrows (middle.js): twelve looks (a '_bare' one, and 'bare' of 'tank': the same without numbers). 'marks' has the
 * marks of the cluster's own gauge: a tooth at 1/2, ticks at 1/4 and 3/4, a gap after the red part. The car tells litres (fluidLevelFuelTank), so
 * the size of the tank is a setting of the driver's.
 *
 *   levelOf(app, litres)  -> 0-1, or null: off, or not known
 *   gauge(app, level)     -> { w, h, at(x, y): 'text' | 'dim' | 'red' | null, or [one of them, its brightness 0-1], labels: [[text, centre x, base y]], label:
 *                            their letters' size, under: see bare }, px; as long and as thick as the driver set
 */
const LOOKS = ['marks', 'marks_bare', 'ticks', 'ticks_bare', 'tank', 'bare', 'needle', 'dot', 'scale', 'frame', 'blocks', 'pointer'];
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

/*
 * The marks of the looks 'marks' (tooth) and 'ticks' on the bent line of tank(), for its length w and thickness t: x, the place of a share of the line; the
 * reach of a tick and of the tooth under the line's middle; cut: what is kept free round them, so that they show over the bar too.
 */
const MARK = { half: 0.85, cut: 1.8, tooth: 2.9, line: 0.95, gap: 0.8 };
function marksOf(w, t) {
    const x1 = 10 + 2 * t, end = Math.hypot(10 - 0.5 * t, 7), all = 2 * end + w - 2 * x1;
    return { x: (m) => x1 + m * all - end, all, tick: 2.6 + 1.5 * t, long: 4.2 + 2.5 * t, tip: 2.9 + 2.9 * t };
}
const toSegment = (x, y, x0, y0, x1, y1) => {
    const dx = x1 - x0, dy = y1 - y0, at = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - x0 - at * dx, y - y0 - at * dy);
};
/* 'on': a mark is here, 'off': free round one, null: neither */
function markAt(m, tooth, x, y) {
    if (y < 0 || y > m.long + 3) return null;
    for (const q of tooth ? [0.25, 0.75] : [0.25, 0.5, 0.75]) {
        const d = Math.abs(x - m.x(q)), low = 1 + (q === 0.5 ? m.long : m.tick);
        if (d <= MARK.half && y >= 1 && y <= low) return 'on';
        if (d <= MARK.cut && y > 1.95 && y <= low + 0.95) return 'off';
    }
    if (!tooth) return null;
    const d = Math.abs(x - m.x(0.5)), side = toSegment(d, y, MARK.tooth, 1, 0, m.tip);
    if (side <= MARK.line) return 'on';
    return side <= MARK.line + 1 || d < MARK.tooth * (m.tip - y) / (m.tip - 1) ? 'off' : null;
}

/* the ends bent down, like the cluster's own; marks: 'tooth', 'ticks' or none */
function tank(level, w, t, marks) {
    const own = marks ? marksOf(w, t) : null, tooth = marks === 'tooth';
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
        const mark = own && markAt(own, tooth, x, y);
        if (mark) return mark === 'on' ? 'text' : null;
        // most of the picture is empty: between the ends only the two flat lines count
        if (x > pts[1][0] + 3 * t + 1 && x < pts[2][0] - 3 * t - 1 && Math.abs(y - 1) > 0.95 && Math.abs(y - down - 1) > 2.5 * t) return null;
        if (y > 8 + down + 2.5 * t) return null;
        const top = near(x, y, 1);
        if (top.d <= 0.95) return tooth && Math.abs(top.q - LOW) * from[3] < MARK.gap ? null : top.q <= LOW ? 'red' : 'text';
        return level > 0 && near(x, y - down, level).d <= 2.5 * t ? lit(level) : null;
    } };
}

/* under(x): how far down it reaches from x px inside its ends on: between the bent ends there is room for a row closer to the line */
const bare = (level, w, t, marks) => {
    const g = tank(level, w, t, marks), h = 10.7 + 5 * t, flat = 3.7 + 5 * t, m = 7 / (10 - 0.5 * t), round = 2.5 * t * (Math.sqrt(1 + m * m) - 1);
    return { w, h, at: g.at, under: (x) => Math.min(h, flat + Math.max(0, (10 + 2 * t - x) * m + round)) };
};

/* a line with marks, under it a glow up to the level that fades downwards, and a needle at the level, as in the cluster */
const NEEDLE = { x0: 2, low: 3, half: 1.4, cut: 2.5, steps: 12 };
const glowAt = (f) => 0.62 * Math.pow(1 - f, 1.4);
const GLOW = ['text', 'red'].reduce((o, c) => { o[c] = Array.from({ length: NEEDLE.steps }, (x, i) => [c, glowAt((i + 0.5) / NEEDLE.steps)]); return o; }, {});
function needle(level, w, t) {
    const x0 = NEEDLE.x0, len = w - 2 * x0, h = 5 + 8 * t, f = x0 + len * level, deep = h - 0.5 - NEEDLE.low;
    return { w, h, at(x, y) {
        const q = (x - x0) / len, off = Math.abs(x - f);
        if (y < 0 || y > h) return null;
        if (off <= NEEDLE.half) return lit(level);
        if (off <= NEEDLE.cut && y > 1.9) return null;
        if (q < 0 || q > 1) return null;
        if (y <= 1.9) return q > LOW && (q - LOW) * len < 1.5 ? null : q <= LOW ? 'red' : 'text';
        if ([0.25, 0.5, 0.75].some((m) => Math.abs(m - level) * len > 3 && Math.abs(q - m) * len <= 0.8 && y <= 1.9 + (m === 0.5 ? 5 : 3))) return 'text';
        return q <= level && y >= NEEDLE.low && y < NEEDLE.low + deep ? GLOW[lit(level)][Math.min(NEEDLE.steps - 1, Math.floor((y - NEEDLE.low) / deep * NEEDLE.steps))] : null;
    } };
}

/* a thin line with a dot at every quarter and a ring at the level */
function dot(level, w, t) {
    const r = 4.5 * t, len = w - 2 * r, f = r + len * level, thin = (1.8 + 0.7 * t) / 2, h = 2 * r;
    return { w, h, at(x, y) {
        const d = Math.hypot(x - f, y - r), q = (x - r) / len;
        if (d <= r * 0.86) return d <= r * 0.42 ? null : lit(level);
        if (d <= r + 0.8) return null;
        const spot = [0, 0.25, 0.5, 0.75, 1].find((m) => Math.hypot(x - r - m * len, y - r) <= Math.min(r, m === 0.5 ? 2.6 : 1.9));
        if (spot !== undefined) return spot === 0 ? 'red' : spot <= level ? lit(level) : 'dim';
        return Math.abs(y - r) > thin || q < 0 || q > 1 ? null : q <= LOW ? 'red' : q <= level ? lit(level) : 'dim';
    } };
}

const DRAW = { frame, blocks, pointer, scale, bare, tank, needle, dot, marks: (l, w, t) => tank(l, w, t, 'tooth'), marks_bare: (l, w, t) => bare(l, w, t, 'tooth'),
    ticks: (l, w, t) => tank(l, w, t, 'ticks'), ticks_bare: (l, w, t) => bare(l, w, t, 'ticks') };
const gauge = (app, level) => DRAW[lookOf(app)](level, W * share(app.fuel_long), share(app.fuel_thick));

module.exports = { LOOKS, LOW, MARK, marksOf, NEEDLE, glowAt, lookOf, levelOf, gauge };
