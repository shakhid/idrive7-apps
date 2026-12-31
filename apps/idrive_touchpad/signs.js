'use strict';
/*
 * signs.js - signs drawn on the knob: how two drawings are compared, and the signs the person has saved. No car or kit code here.
 *
 * A sign is one line or more: a place [x, y, 1] begins a new line (the finger was lifted). Compared are POINTS places evenly along the lines, moved to a common middle and
 * scaled to one size (the longer side = 1), in the order they were drawn: size and place do not matter, the way and the slant do.
 * How near is near enough was measured on drawings from the car's log (test/idrive_touchpad_test.js has them).
 */
const POINTS = 32, WAY = 2, NEAR = 0.3, CLEAR = 1.15, MIN_PATH = 150, MIN_SIZE = 60, MAX = 9, DRAWS = 3;

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pathOf = (pts) => pts.reduce((n, p, i) => n + (i && !p[2] ? dist(p, pts[i - 1]) : 0), 0);

/** pts [[x, y], ...] -> POINTS places around 0,0 with the longer side 1; null = too small for a sign */
function shape(pts) {
    const len = pathOf(pts), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const size = Math.max(Math.max.apply(null, xs) - Math.min.apply(null, xs), Math.max.apply(null, ys) - Math.min.apply(null, ys));
    if (pts.length < 2 || len < MIN_PATH || size < MIN_SIZE) return null;
    const step = len / (POINTS - 1), out = [pts[0]];
    let at = pts[0], left = step, i = 1, cut = false;
    while (out.length < POINTS && i < pts.length) {
        if (pts[i][2]) { at = pts[i++]; cut = true; continue; }
        const d = dist(at, pts[i]);
        if (d < left) { left -= d; at = pts[i++]; continue; }
        at = [at[0] + (pts[i][0] - at[0]) * left / d, at[1] + (pts[i][1] - at[1]) * left / d];
        out.push(cut ? [at[0], at[1], 1] : at); left = step; cut = false;
    }
    while (out.length < POINTS) { const z = pts[pts.length - 1]; out.push([z[0], z[1]]); }
    const mx = out.reduce((n, p) => n + p[0], 0) / POINTS, my = out.reduce((n, p) => n + p[1], 0) / POINTS;
    return out.map((p, i) => { const q = [Math.round((p[0] - mx) / size * 1000) / 1000, Math.round((p[1] - my) / size * 1000) / 1000]; return i && p[2] ? q.concat(1) : q; });
}
/** which way the line goes at each place, looked at over WAY places before and after, in the same line */
const ways = (a) => a.map((p, i) => {
    let k = i, j = i;
    while (k < POINTS - 1 && k < i + WAY && !a[k + 1][2]) k++;
    while (j > 0 && j > i - WAY && !a[j][2]) j--;
    const q = a[k], r = a[j], d = dist(q, r) || 1;
    return [(q[0] - r[0]) / d, (q[1] - r[1]) / d];
});
/** how far apart two shapes are, 0 = the same: the middle distance of their places, and how much their ways differ (0 the same,
 *  1 opposite). By the places alone a V is near a W and a swipe near an M */
const apart = (a, b) => {
    const x = ways(a), y = ways(b);
    return a.reduce((n, p, i) => n + dist(p, b[i]) + (1 - x[i][0] * y[i][0] - x[i][1] * y[i][1]) / 2, 0) / POINTS;
};
/** the distance of a shape to a sign: to the nearest of its drawings */
const toSign = (a, sign) => Math.min.apply(null, sign.draws.map((d) => apart(a, d)));

/** how many lines */
const lines = (pts) => pts.reduce((n, p) => n + (p[2] ? 1 : 0), 1);
/** the first n lines of a saved drawing as a shape of their own */
function start(d, n) {
    const l = [];
    for (let i = 0, k = 1; i < d.length; i++) { if (d[i][2] && ++k > n) break; l.push([d[i][0] * 400, d[i][1] * 400].concat(d[i][2] ? 1 : [])); }
    return shape(l);
}

/** the sign a shape is, or null: near enough, and clearly nearer than to any other */
function match(a, signs) {
    if (!a) return null;
    const l = signs.map((s) => ({ sign: s, d: toSign(a, s) })).sort((x, y) => x.d - y.d);
    return l.length && l[0].d <= NEAR && (l.length < 2 || l[1].d >= l[0].d * CLEAR) ? l[0].sign : null;
}

const okShape = (d) => Array.isArray(d) && d.length === POINTS && d.every((p) => Array.isArray(p) && (p.length === 2 || p.length === 3) && p.every((v) => typeof v === 'number' && isFinite(v)));
/** o: { load() -> what save() was given (or null), save(list), acts: the actions there are } */
function createSigns(o) {
    let list = [];
    try { list = (o.load() || []).filter((s) => s && o.acts.indexOf(s.act) >= 0 && Array.isArray(s.draws) && s.draws.length && s.draws.every(okShape)).slice(0, MAX); } catch (e) { list = []; }
    const keep = () => o.save(list);
    return {
        list: () => list,
        full: () => list.length >= MAX,
        match: (pts) => match(shape(pts), list),
        /** may another line follow? Only when a saved sign has more lines: it begins like this drawing, or this drawing is no sign yet */
        more(pts) {
            const n = lines(pts), a = shape(pts), longer = [].concat.apply([], list.map((s) => s.draws)).filter((d) => lines(d) > n);
            if (!longer.length) return false;
            return !a || !match(a, list) || longer.some((d) => { const b = start(d, n); return !!b && apart(a, b) <= NEAR; });
        },
        /** for the log: the nearest sign and how far it is */
        nearest: (pts) => { const a = shape(pts); return a ? list.map((s) => s.act + ' ' + toSign(a, s).toFixed(2)).sort((x, y) => x.split(' ')[1] - y.split(' ')[1])[0] : undefined; },
        remove(i) { list = list.filter((s, k) => k !== i); keep(); },
        setAct(i, act) { if (!list[i] || o.acts.indexOf(act) < 0) return; list[i].act = act; keep(); },
        /** a new sign from DRAWS shapes */
        add(draws, act) { if (list.length >= MAX || draws.length < DRAWS || o.acts.indexOf(act) < 0) return false; list = list.concat({ draws, act }); keep(); return true; },
        /** a drawing of a new sign, after `draws`: { ok: its shape } or { no: 'small' | 'other' (not like the ones before) | 'known' (like the sign number n) } */
        check(pts, draws) {
            const a = shape(pts);
            if (!a) return { no: 'small' };
            const n = list.findIndex((s) => toSign(a, s) <= NEAR);
            if (n >= 0) return { no: 'known', n };
            if (draws.length && Math.min.apply(null, draws.map((d) => apart(a, d))) > NEAR) return { no: 'other' };
            return { ok: a };
        },
    };
}

module.exports = { createSigns, shape, apart, match, pathOf, NEAR, POINTS, MAX, DRAWS };
