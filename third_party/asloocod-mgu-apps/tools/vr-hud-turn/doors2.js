'use strict';
/*
 * doors2.js - the second look of the open doors (setting doors_look "line"): the car from above as a plain outline, what is open in red. See-through inside:
 * less of the road and of a map is covered. Of the same kind and in the same box as the car of doors.js, which also says where it stands and draws it into
 * pixels. Our own drawing. The same file in the service and in the app.
 *
 *   car(open) -> [{ q: four corners, c: [r, g, b] 0-1 }], in units of doors.js CAR
 */
const WHITE = [0.95, 0.96, 0.98], RED = [1, 0.23, 0.18], THICK = 8.5, DOOR = 16;

/* the left side from the nose to the tail, its middle at x = 70; the two doors' pieces are left out when they are open */
const NOSE = [[70, 7], [58, 8], [48, 11.5], [41, 17.5], [36.5, 26], [34, 37], [33, 50], [32, 92]];
const FRONT = [[32, 92], [31.5, 137]], POST = [[31.5, 137], [31.3, 143]], REAR = [[31.3, 143], [31, 184]];
const TAIL = [[31, 184], [32, 203], [36, 217], [43, 226], [55, 231], [70, 232]];
const SCREEN = [[42, 92], [51, 86.5], [60, 83.5], [70, 82.5]], BACK = [[44, 187], [53, 190.5], [61, 192], [70, 192.5]];
const HOOD = [[19, 12], [21, 19], [25, 23.5], [32, 26], [70, 26.5]], LID = [[206, 27], [238, 27], [243, 22], [246, 12]];
/* hinge x, y, which way, how long */
const HINGE = { FL: [32, 95, -1, 45], FR: [108, 95, 1, 45], RL: [31.5, 145, -1, 40], RR: [108.5, 145, 1, 40] };

function bar(a, b, t, c) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d * t / 2, ny = (b[0] - a[0]) / d * t / 2;
    return { c, q: [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]] };
}
const disc = (p, r, c) => [-1, -0.9, -0.65, -0.3, 0.3, 0.65, 0.9, 1].reduce((l, s, i, all) => {
    if (i) { const o = all[i - 1], w0 = r * Math.sqrt(1 - o * o), w1 = r * Math.sqrt(1 - s * s); l.push({ c, q: [[p[0] - w0, p[1] + o * r], [p[0] + w0, p[1] + o * r], [p[0] + w1, p[1] + s * r + 0.3], [p[0] - w1, p[1] + s * r + 0.3]] }); }
    return l;
}, []);
/* a bent line: a bar for each piece, round where they meet */
const path = (pts, t, c) => [].concat.apply([], pts.map((p, i) => (i ? [bar(pts[i - 1], p, t, c)] : []).concat(disc(p, t / 2, c))));
const flip = (pts) => pts.map((p) => [140 - p[0], p[1]]);
const fill = (rows, c) => rows.slice(1).map((b, i) => ({ c, q: [[70 - rows[i][1], rows[i][0]], [70 + rows[i][1], rows[i][0]], [70 + b[1], b[0] + (i < rows.length - 2 ? 0.6 : 0)], [70 - b[1], b[0] + (i < rows.length - 2 ? 0.6 : 0)]] }));

function car(open) {
    const has = (id) => open.indexOf(id) >= 0, out = [], add = (l) => { out.push.apply(out, l); };
    [[(p) => p, 'FL', 'RL'], [flip, 'FR', 'RR']].forEach((s) => {
        [NOSE, TAIL].concat(has(s[1]) ? [] : [FRONT], has(s[1]) && has(s[2]) ? [] : [POST], has(s[2]) ? [] : [REAR]).forEach((l) => add(path(s[0](l), THICK, WHITE)));
        [SCREEN, BACK].forEach((l) => add(path(s[0](l), THICK * 0.85, WHITE)));
    });
    if (has('hood')) add(fill(HOOD, RED));
    if (has('boot')) add(fill(LID, RED));
    Object.keys(HINGE).filter(has).forEach((id) => { const h = HINGE[id]; add(path([[h[0], h[1]], [h[0] + h[2] * h[3] * 0.88, h[1] + h[3] * 0.475]], DOOR, RED)); });
    return out;
}

module.exports = { car };
