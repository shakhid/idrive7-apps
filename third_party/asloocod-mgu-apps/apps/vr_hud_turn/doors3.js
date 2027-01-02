'use strict';
/*
 * doors3.js - the third look of the open doors (setting doors_look "metal"): the car from above as if of metal, lighter in the middle than at its sides, with
 * a white edge; what is open in red. No line in it is thinner than it must be: at 100 % the car is 96 px tall, and thinner ones only blur it. In the same box
 * as the car of doors.js, which also says where it stands and draws it into pixels. Our own drawing, of no make. The same file in the service and in the app.
 *
 *   car(open) -> [{ q: four corners, c: [r, g, b] 0-1 }], in units of doors.js CAR
 */
const OPEN = ['FL', 'FR', 'RL', 'RR', 'hood', 'boot'], BLACK = [0, 0, 0];

/* a shape the same on both sides of x = m: [[y, half width], ...] from the top, grown by g; each strip reaches a little into the next: no seams */
function strips(m, rows, c, g, f) {
    const wide = (w) => Math.max(0, (w + (g || 0)) * (f || 1)), last = rows.length - 2;
    return rows.slice(1).map((b, i) => {
        const a = rows[i], y0 = a[0] - (i ? 0 : g || 0), y1 = b[0] + (i === last ? g || 0 : 0.6);
        return { c, q: [[m - wide(a[1]), y0], [m + wide(a[1]), y0], [m + wide(b[1]), y1], [m - wide(b[1]), y1]] };
    });
}
/* drawn in units of its own, 0, 0 in the middle and the nose at -222, and made smaller here */
const U = 0.525, FLAT = (l) => l.map((e) => ({ c: e.c, q: e.q.map((p) => [70 + p[0] * U, 125.5 + p[1] * U]) }));
const mixed = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f), pair = (q, c) => [{ q, c }, { q: q.map((p) => [-p[0], p[1]]), c }];
/* half a shape's edge, from cubic curves: [x, y] ... -> [[y, half width], ...] */
function edge(pts, n) {
    const out = [[pts[0][1], pts[0][0]]];
    for (let i = 0; i + 3 < pts.length; i += 3) for (let k = 1; k <= n; k++) {
        const t = k / n, u = 1 - t, b = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t], at = (x) => b.reduce((a, v, m) => a + v * pts[i + m][x], 0);
        if (at(1) > out[out.length - 1][0] + 0.2) out.push([at(1), at(0)]);
    }
    return out;
}
/* an arch: nothing at y0, half width w at y1 */
const arch = (y0, y1, w) => [0, 0.03, 0.1, 0.25, 0.5, 0.75, 1].map((t) => [y0 + (y1 - y0) * t, w * Math.sqrt(t)]), dome = (y0, y1, w) => arch(y1, y0, w).reverse();
const tint = (rows, a, b) => strips(0, rows, a).map((e) => ({ q: e.q, c: mixed(a, b, (e.q[0][1] - rows[0][0]) / (rows[rows.length - 1][0] - rows[0][0])) }));
const split = (rows, n) => rows.slice(1).reduce((l, b, i) => { const a = rows[i]; for (let k = 1; k <= n; k++) l.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); return l; }, [rows[0]]);
const BODY = edge([[0, -222], [34, -222], [62, -216], [74, -196], [83, -180], [86, -156], [86, -124], [86, -90], [84, -60], [84, -20], [84, 30], [87, 70], [88, 112], [88, 160], [85, 190], [75, 206], [64, 219], [36, 223], [0, 223]], 7);
const DIM = [0.56, 0.61, 0.67], MILD = [0.8, 0.835, 0.875], BRIGHT = [0.94, 0.955, 0.97], EDGE_C = [1, 1, 1], GLASS = [0, 0, 0], SKY = [0.1, 0.14, 0.18], R1 = [1, 0.3, 0.24], R2 = [1, 0.17, 0.12], TAIL = [1, 0.23, 0.19];
const SKINS = [1, 0.96, 0.92, 0.88, 0.84, 0.8, 0.76, 0.72, 0.6, 0.46, 0.3, 0.14].map((f) => [f, f > 0.72 ? mixed(MILD, DIM, (f - 0.72) / 0.28) : mixed(BRIGHT, MILD, f / 0.72)]);
const TOP = [0.98, 0.85, 0.7, 0.55, 0.4, 0.25, 0.1].map((f) => [f, mixed([0.933, 0.95, 0.96], [0.78, 0.815, 0.855], f)]);
const HOOD = [[-205, 20]].concat(arch(-204.9, -196, 62).slice(2), [[-170, 68], [-135, 71.5], [-104, 70]]), LID = [[152, 66], [172, 71], [190, 69], [202, 64]].concat(dome(202, 209, 64).slice(1));
const HINGE = { FL: [-84, -80, -1, 90], FR: [84, -80, 1, 90], RL: [-85, 20, -1, 82], RR: [85, 20, 1, 82] }, SWING = 62 * Math.PI / 180;
function door(id) {
    const d = HINGE[id], s = Math.sin(SWING), c = Math.cos(SWING), L = d[3], at = (u, v) => [d[0] + d[2] * (v * s + u * c), d[1] + v * c - u * s];
    const part = (a, b, c1) => ({ c: c1, q: [at(a[1], a[0]), at(a[2], a[0]), at(b[2], b[0]), at(b[1], b[0])] }), rows = [[-4, -10, 8], [8, -12, 12], [L - 4, -12, 12], [L + 3, -8, 8]], out = [];
    rows.slice(1).forEach((b, i) => out.push(part(rows[i], [b[0] + 0.5, b[1], b[2]], mixed(R1, R2, i / 2))));
    return out;
}
function car(open) {
    const has = (id) => open.indexOf(id) >= 0, out = [], add = (l) => out.push.apply(out, l), skins = (rows) => SKINS.slice(7).forEach((e) => add(strips(0, rows, e[1], 0, e[0] / 0.72)));
    add(pair([[82, -86], [96, -89], [109, -81], [85, -71]], EDGE_C)); add(pair([[84, -83], [96, -86], [105, -80.5], [86, -74]], [0.667, 0.71, 0.757]));
    add(strips(0, BODY, EDGE_C, 3)); SKINS.forEach((e) => add(strips(0, BODY, e[1], -3.5, e[0])));
    add(pair([[36, 210], [58, 207], [60, 216], [36, 218]], TAIL)); add(pair([[58, 207], [79, 191], [74, 205], [60, 216]], TAIL));
    if (has('hood')) { add(strips(0, HOOD, BLACK, 4)); add(tint(split(HOOD, 4), R1, R2).map((e) => ({ c: e.c, q: e.q.map((p) => [p[0] * 0.94, p[1]]) }))); add(strips(0, arch(-124, -101, 76), BLACK)); skins(arch(-118, -95, 76)); }
    if (has('boot')) { add(strips(0, LID, BLACK, 4)); add(tint(split(LID, 3), R1, R2).map((e) => ({ c: e.c, q: e.q.map((p) => [p[0] * 0.94, p[1]]) }))); add(strips(0, [[149, 69]].concat(dome(152, 165, 69)), BLACK)); skins([[140, 69]].concat(dome(146, 159, 69))); }
    add(tint(split(arch(-106, -88, 64).concat([[-64, 57], [-38, 51]]), 3), SKY, GLASS)); add(strips(0, arch(-47, -35, 57).concat([[-30, 57]]), MILD));
    add(tint(split([[98, 54], [108, 56.4], [118, 58.8], [128, 61.1], [140, 64]].concat(dome(140, 152, 64).slice(1)), 2), SKY, GLASS));
    add(pair([[72, -70], [75, -20], [63, -20], [63, -36]], GLASS)); add(pair([[75, -20], [75.5, 12], [63, 12], [63, -20]], GLASS));
    add(pair([[63, 27], [76, 27], [77, 70], [63, 70]], GLASS)); add(pair([[63, 70], [77, 70], [75, 116], [69, 116]], GLASS));
    const roof = arch(-41, -32, 53).concat([[0, 55.5], [50, 55.5], [92, 53]], dome(92, 97, 53).slice(1)); add(strips(0, roof, MILD, 1)); TOP.forEach((e) => add(strips(0, roof, e[1], 0, e[0])));
    OPEN.slice(0, 4).filter(has).forEach((id) => { const d = HINGE[id], a = d[0] - d[2] * 8, b = d[0] + d[2] * 6; add([{ c: BLACK, q: [[a, d[1]], [b, d[1]], [b, d[1] + d[3]], [a, d[1] + d[3]]] }]); });
    OPEN.slice(0, 4).filter(has).forEach((id) => add(door(id)));
    return FLAT(out);
}

module.exports = { car };
