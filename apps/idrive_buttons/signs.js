'use strict';
/*
 * signs.js - signs drawn on the knob: how two drawings are compared, and the signs the person has saved. No car or kit code here.
 *
 * A sign is one line or more: a place [x, y, 1] begins a new line (the finger was lifted). A drawing becomes POINTS places evenly along its lines, moved to a
 * common middle and scaled to one size (the longer side = 1). Compared is the picture, not the hand: which line came first, from which end, and where the
 * finger was lifted do not matter (an X was refused as "not like the ones before" when a line of it was drawn from its other end), the slant does.
 * How near is near enough was measured on drawings from the car's log and on 18 letters drawn unevenly (test/idrive_touchpad_test.js).
 */
const POINTS = 32, WAY = 2, SLANT = 0.5, LENGTH = 0.1, OPEN = 0.25, OPEN_FREE = 0.2, NEAR = 0.2, LIKE = 0.28, KNOWN = 0.13, CLEAR = 1.15, MIN_PATH = 150, MIN_SIZE = 60, MAX = 15, DRAWS = 3;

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
/** the cheapest pairing of the rows of c with its columns, each used once: the middle cost of a pair (the Hungarian method) */
function pairs(c) {
    const n = c.length, u = new Array(n + 1).fill(0), v = u.slice(), p = u.slice(), way = u.slice();
    for (let i = 1; i <= n; i++) {
        const min = new Array(n + 1).fill(Infinity), used = new Array(n + 1).fill(false);
        let at = 0;
        p[0] = i;
        do {
            used[at] = true;
            const row = p[at];
            let d = Infinity, next = 0;
            for (let j = 1; j <= n; j++) {
                if (used[j]) continue;
                const x = c[row - 1][j - 1] - u[row] - v[j];
                if (x < min[j]) { min[j] = x; way[j] = at; }
                if (min[j] < d) { d = min[j]; next = j; }
            }
            for (let j = 0; j <= n; j++) { if (used[j]) { u[p[j]] += d; v[j] -= d; } else min[j] -= d; }
            at = next;
        } while (p[at]);
        while (at) { p[at] = p[way[at]]; at = way[at]; }
    }
    return -v[0] / n;
}
/** a shape of one line: how far its two ends are from each other, closed (an O) or open (a U). Two such shapes differ by it, but for OPEN_FREE: nobody closes
 *  an O quite (the owner, 2027-01-01: O and U were near each other) */
const ends = (a) => (a.some((p) => p[2]) ? null : dist(a[0], a[a.length - 1]));
const openness = (a, b) => { const x = ends(a), y = ends(b); return x === null || y === null ? 0 : OPEN * Math.max(0, Math.abs(x - y) - OPEN_FREE); };
/** how far apart two shapes are, 0 = the same: every place of one with a place of the other, the middle of their distance and of how much the slant of the
 *  line differs there (either way along it), and a little of how much longer one is than the other: by the places alone a V is near a W */
const apart = (a, b) => {
    const x = ways(a), y = ways(b);
    return pairs(a.map((p, i) => b.map((q, j) => dist(p, q) + SLANT * (1 - Math.abs(x[i][0] * y[j][0] + x[i][1] * y[j][1]))))) + LENGTH * Math.abs(Math.log(pathOf(a) / pathOf(b))) + openness(a, b);
};
/** the distance of a shape to a sign: to the nearest of its drawings */
const toSign = (a, sign) => Math.min.apply(null, sign.draws.map((d) => apart(a, d)));

/** how many lines */
const lines = (pts) => pts.reduce((n, p) => n + (p[2] ? 1 : 0), 1);
/** n lines of a saved drawing, any of them, each choice as a shape of its own */
function parts(d, n) {
    const all = [], out = [];
    d.forEach((p, i) => { if (!i || p[2]) all.push([]); all[all.length - 1].push([p[0] * 400, p[1] * 400]); });
    const pick = (from, got) => {
        if (got.length === n) { out.push(shape([].concat.apply([], got.map((l, k) => l.map((p, i) => (k && !i ? p.concat(1) : p)))))); return; }
        for (let i = from; i < all.length; i++) pick(i + 1, got.concat([all[i]]));
    };
    pick(0, []);
    return out.filter(Boolean);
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
        /** may another line follow? Yes while this drawing is no sign yet, or is some of the lines of a sign that has more */
        more(pts) {
            const n = lines(pts), a = shape(pts);
            if (!list.length) return false;
            if (!a || !match(a, list)) return true;
            const longer = [].concat.apply([], list.map((s) => s.draws)).filter((d) => lines(d) > n);
            return longer.some((d) => lines(d) > 4 || parts(d, n).some((b) => apart(a, b) <= NEAR));
        },
        /** for the log: the nearest sign and how far it is */
        nearest: (pts) => { const a = shape(pts); return a ? list.map((s) => s.act + ' ' + toSign(a, s).toFixed(2)).sort((x, y) => x.split(' ')[1] - y.split(' ')[1])[0] : undefined; },
        remove(i) { list = list.filter((s, k) => k !== i); keep(); },
        setAct(i, act) { if (!list[i] || o.acts.indexOf(act) < 0) return; list[i].act = act; keep(); },
        /** a new sign from DRAWS shapes */
        add(draws, act) { if (list.length >= MAX || draws.length < DRAWS || o.acts.indexOf(act) < 0) return false; list = list.concat({ draws, act }); keep(); return true; },
        /** a drawing of a new sign, after `draws`: { ok: its shape } or { no: 'small' | 'other' (nothing like the ones before) | 'known' (like the sign number n) } */
        check(pts, draws) {
            const a = shape(pts);
            if (!a) return { no: 'small' };
            const own = draws.length ? Math.min.apply(null, draws.map((d) => apart(a, d))) : Infinity;
            const near = list.map((s, n) => ({ n, d: toSign(a, s) })).sort((x, y) => x.d - y.d)[0];
            if (near && near.d <= KNOWN && near.d < own) return { no: 'known', n: near.n };
            if (draws.length && own > LIKE) return { no: 'other' };
            return { ok: a };
        },
    };
}

module.exports = { createSigns, shape, apart, match, pathOf, NEAR, POINTS, MAX, DRAWS };
