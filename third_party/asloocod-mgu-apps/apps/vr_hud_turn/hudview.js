'use strict';
/*
 * hudview.js - what the HUD shows with the settings as they are now, drawn on a page of the app: the places come from the
 * service's own files (layout.js, fuel.js, config.js: the same ones here), the shapes are drawn with the kit's recorder. Lines and
 * boxes only, no picture: it costs no memory and follows every change at once.
 *
 *   scene(app)                  -> { p (the arrows), marks, view, rows }, px of the HUD's 800 x 480
 *   draw(cv, box, app, o)       -> the picture in box { x, y, w, h }: the whole HUD with everything in its place, and the arrows
 *                                  and rows close up in a frame where it is free; o: at the function
 *   gauge(cv, box, app, look)   -> a fuel look alone, for its tile
 *   scale(cv, box, app, look)   -> a rev scale alone, for its tile
 */
const layout = require('./layout');
const fuel = require('./fuel');
const lane = require('./lane');
const doors = require('./doors');
const doors2 = require('./doors2');
const doors3 = require('./doors3');
const { tr } = require('./request');
const config = require('./config');
const extras = require('./extras');
const tacho = require('./tacho');
const drawing = require('./tachodraw');

/* an example: the car's own values are with the service */
const DATA = { clock: '14:46', date: { wd: 2, d: 29, m: 12 }, oil: 104, coolant: 92, outside: 9, range: { n: 458, unit: 'km' }, petrol: { n: 430, unit: 'km' }, electric: { n: 28, unit: 'km' },
    average: { n: 7.2, litres: true }, hold: false, cabin: 21.5, soc: 64, aux: 91 };
const LEVEL = 0.62;
const SKY = [16, 24, 36], RED = [1, 0.23, 0.15], AMBER = [1, 0.69, 0.125], ICE = [0.7, 0.89, 1];
const HOLD = [0, 0.85, 0.3];
const TEXT = { white: [1, 1, 1], gray: [0.45, 0.47, 0.48], green: [0, 0.85, 0.3] };

const dataOf = (app) => Object.assign({ litres: LEVEL * app.tank }, DATA);
/* a colour at a brightness k, over the dark of the picture: a HUD only adds light */
const mix = (rgb, k) => rgb.map((v, i) => Math.round(255 * v * k + SKY[i] * (1 - k)));

function scene(app) {
    const d = dataOf(app), view = layout.viewOf(app, d), p = config.placement(config.DEFAULTS, 'normal', app, layout.widthOf(app, d));
    return { p, view, marks: config.marksPlace(p, app), rows: view ? layout.place(app, view) : null };
}

/* t: { x, y, k }: a HUD pixel (0, 0) is at x, y and k wide */
const rect = (cv, t, x, y, w, h, c) => cv.fillRect(t.x + x * t.k, t.y + y * t.k, w * t.k, h * t.k, c);
const line = (cv, t, pts, w, c) => { for (let i = 0; i + 3 < pts.length; i += 2) cv.line(t.x + pts[i] * t.k, t.y + pts[i + 1] * t.k, t.x + pts[i + 2] * t.k, t.y + pts[i + 3] * t.k, w * t.k, c); };
const quad = (cv, t, pts, c) => cv.quad(pts.map((q) => [t.x + q[0] * t.k, t.y + q[1] * t.k]), c);
const put = (cv, t, s, x, y, size, c, align, font) => cv.text(s, t.x + x * t.k, t.y + y * t.k, size * t.k, c, { font: font || 'bold', align: align || 'left', literal: true });
const at = (t, x, y, k) => ({ x: t.x + x * t.k, y: t.y + y * t.k, k: t.k * (k || 1) });

/* an arrow with its tip at (x, y), d = -1 to the left, 1 to the right: arrow.js */
function arrow(cv, t, x, y, s, d, c) {
    const head = Math.round(s * 0.55), shaft = Math.round(s * 0.5), sh = Math.round(s * 0.36), b = x - d * head;
    quad(cv, t, [[x, y - 0.3], [b, y - s / 2], [b, y + s / 2], [x, y + 0.3]], c);
    const o = c.length > 3 && c[3] < 255 ? 0 : 0.8;               // into the head, so that no line is left between them
    rect(cv, t, d < 0 ? b - o : b - shaft, y - sh / 2, shaft + o, sh, c);
}
/* a car from above, in its own box of 96 x 200: what is cut out of the body is dark, on the HUD nothing is lit there (config.js CAR) */
const DARK = '#0b0f16';
function car(cv, t, x, y, w, h, c) {
    const B = config.CAR.body;
    const kx = w * t.k / 96, ky = h * t.k / 200, x0 = t.x + (x - w / 2) * t.k, y0 = t.y + (y - h / 2) * t.k;
    const shape = (pts, col) => [0, 1].forEach((r) => cv.quad(pts.map((q) => [x0 + (r ? 96 - q[0] : q[0]) * kx, y0 + q[1] * ky]), col));
    shape(config.CAR.mirror, c);
    cv.roundRect(x0 + (48 - B[0]) * kx, y0 + (100 - B[1]) * ky, 2 * B[0] * kx, 2 * B[1] * ky, B[2] * kx, c);
    config.CAR.cuts.forEach((pts) => shape(pts, DARK));
}
/* a blind spot mark centred on (x, y); shape: config.js marksPlace */
function mark(cv, t, x, y, w, h, shape, c) {
    if (shape === 2) car(cv, t, x, y, w, h, c);
    else if (shape === 1) quad(cv, t, [[x - 0.3, y - h / 2], [x + 0.3, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]], c);
    else cv.roundRect(t.x + (x - w / 2) * t.k, t.y + (y - h / 2) * t.k, w * t.k, h * t.k, w * t.k / 2, c);
}

/* the signs before a range, h high, their left edge at x and their middle at y (layout.js ICONS) */
const HOSE = [0.55, 0.52, 0.65, 0.55, 0.66, 0.8, 0.735, 0.87, 0.81, 0.8, 0.81, 0.38, 0.66, 0.16];
function pump(cv, t, level, c) {
    if (level === null) {
        rect(cv, t, 0, 0, 0.55, 0.13, c); rect(cv, t, 0, 0.13, 0.11, 0.27, c); rect(cv, t, 0.44, 0.13, 0.11, 0.27, c); rect(cv, t, 0, 0.4, 0.55, 0.6, c);
    } else {
        rect(cv, t, 0, 0, 0.55, 0.07, c); rect(cv, t, 0, 0.93, 0.55, 0.07, c); rect(cv, t, 0, 0.07, 0.07, 0.86, c); rect(cv, t, 0.48, 0.07, 0.07, 0.86, c);
        rect(cv, t, 0.115, 0.885 - 0.77 * level, 0.32, 0.77 * level, c);
    }
    line(cv, t, HOSE, 0.095, c);
}
function plug(cv, t, c) {
    rect(cv, t, 0.13, 0, 0.12, 0.3, c); rect(cv, t, 0.45, 0, 0.12, 0.3, c); rect(cv, t, 0, 0.27, 0.7, 0.15, c);
    rect(cv, t, 0.06, 0.42, 0.58, 0.06, c);
    cv.arc(t.x + 0.35 * t.k, t.y + 0.46 * t.k, 0, 0.29 * t.k, 90, 270, c);
    rect(cv, t, 0.29, 0.7, 0.12, 0.3, c);
}
/* c: the colour, low: a pump's where there is little fuel left; level: the pump as a tank, or null */
function sign(cv, t, name, x, y, h, c, low, level) {
    const u = at(t, x, y - h / 2, h);
    if (name !== 'petrol') plug(cv, u, c);
    if (name !== 'electric') pump(cv, name === 'range' ? at(u, 0.86, 0) : u, level, low);
}
/* the average's sign, S: the digits' size */
function average(cv, t, x, y, S, c) {
    const r = S * 0.27, w = Math.max(1.6, S * 0.075);
    cv.arc(t.x + x * t.k, t.y + y * t.k, (r - w) * t.k, r * t.k, 0, 360, c);
    line(cv, t, [x - r, y + r, x + r, y - r], w, c);
}
function flake(cv, t, x, y, r, c) {
    const w = Math.max(1.6, r * 0.19), b = r * 0.36;
    for (let i = 0; i < 6; i++) {
        const a = Math.PI / 2 + i * Math.PI / 3, ex = x + Math.cos(a) * r * 0.58, ey = y + Math.sin(a) * r * 0.58;
        line(cv, t, [x, y, x + Math.cos(a) * (r - w / 2), y + Math.sin(a) * (r - w / 2)], w, c);
        [a + Math.PI / 4, a - Math.PI / 4].forEach((q) => line(cv, t, [ex, ey, ex + Math.cos(q) * b, ey + Math.sin(q) * b], w, c));
    }
}

/* the fuel looks, as fuel.js has them; g: its gauge (w, h, labels), long / thick: the driver's sizes, col: { text, dim, red } */
const LOOKS = {
    frame(cv, t, g, thick, L, col) {
        const x0 = 3.2, len = g.w - 2 * x0, c = L <= fuel.LOW ? col.red : col.text, stops = [0, 0.25, 0.5, 0.75, 1];
        cv.strokeRoundRect(t.x, t.y, g.w * t.k, g.h * t.k, 3 * t.k, 1.5 * t.k, col.text);
        for (let i = 0; i < 4; i++) {
            const a = stops[i] * len + (i ? 0.8 : 0), b = Math.min(L * len, stops[i + 1] * len - (i < 3 ? 0.8 : 0));
            if (b > a) rect(cv, t, x0 + a, x0, b - a, g.h - 2 * x0, c);
            if (i && stops[i] > L) rect(cv, t, x0 + stops[i] * len - 0.8, g.h - 1.5 - 3 * thick, 1.6, 3 * thick, col.text);
        }
    },
    blocks(cv, t, g, thick, L, col) {
        const n = 10, one = (g.w - 3 * (n - 1)) / n, on = L > 0 ? Math.max(1, Math.round(L * n)) : 0;
        for (let i = 0; i < n; i++) cv.roundRect(t.x + i * (one + 3) * t.k, t.y, one * t.k, g.h * t.k, 1.4 * t.k, i >= on ? col.dim : i ? col.text : col.red);
    },
    pointer(cv, t, g, thick, L, col) {
        const tri = 7 * (1 + thick) / 2, x0 = tri * 5 / 7, len = g.w - 2 * x0, f = x0 + len * L, c = L <= fuel.LOW ? col.red : col.text;
        quad(cv, t, [[f - x0, 0], [f + x0, 0], [f + 0.3, tri], [f - 0.3, tri]], c);
        rect(cv, t, x0, tri, len, 3 * thick, col.dim);
        if (L > fuel.LOW) rect(cv, t, x0, tri, len * L, 3 * thick, col.text);
        rect(cv, t, x0, tri, len * fuel.LOW, 3 * thick, col.red);
        [0, 0.5, 1].forEach((m) => rect(cv, t, x0 + m * len - 0.9, tri + 3 * thick, 1.8, 5, col.text));
    },
    scale(cv, t, g, thick, L, col) {
        const x0 = 4, len = g.w - 2 * x0, bar = 3.4 + 5 * thick, c = L <= fuel.LOW ? col.red : col.text;
        rect(cv, t, x0 - 0.9, 0, len + 1.8, 1.8, col.text); rect(cv, t, x0 - 0.9, 0, len * fuel.LOW + 0.9, 1.8, col.red);
        rect(cv, t, x0, 3.4, len * L, bar - 3.4, c);
        [0, 0.5, 1].forEach((m) => rect(cv, t, x0 + m * len - 0.9, 1.8, 1.8, bar + 1.2, m ? col.text : col.red));
        [0.25, 0.75].forEach((m) => rect(cv, t, x0 + m * len - 0.9, 1.8, 1.8, 3.7, col.text));
    },
    tank(cv, t, g, thick, L, col, marks) {
        const pts = [[2.5 * thick, 8], [10 + 2 * thick, 1], [g.w - 10 - 2 * thick, 1], [g.w - 2.5 * thick, 8]], down = 2.7 + 2.5 * thick;
        /* the line's part from its start to q (0-1) of it */
        const part = (q, dy, w, c, q0) => {
            const seg = [0, 1, 2].map((i) => Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]));
            let left = q * (seg[0] + seg[1] + seg[2]), skip = (q0 || 0) * (seg[0] + seg[1] + seg[2]);
            for (let i = 0; i < 3 && left > 0; i++) {
                const m = Math.min(1, left / seg[i]), n = Math.max(0, skip / seg[i]), a = pts[i], b = pts[i + 1];
                skip -= seg[i];
                if (n < m) line(cv, t, [a[0] + (b[0] - a[0]) * n, a[1] + (b[1] - a[1]) * n + dy, a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m + dy], w, c);
                left -= seg[i];
            }
        };
        if (L > 0) part(L, down, 5 * thick, L <= fuel.LOW ? col.red : col.text);
        if (!marks) { part(1, 0, 1.9, col.text); part(fuel.LOW, 0, 1.9, col.red); return; }
        // the marks of the cluster's gauge (fuel.js markAt): dark round them, so that they show over the bar
        const M = fuel.MARK, m = fuel.marksOf(g.w, thick), tooth = marks === 'tooth', c = m.x(0.5);
        (tooth ? [0.25, 0.75] : [0.25, 0.5, 0.75]).forEach((q) => {
            const x = m.x(q), low = q === 0.5 ? m.long : m.tick;
            if (L > q - 0.03) rect(cv, t, x - M.cut, 1.95, 2 * M.cut, low, DARK);
            rect(cv, t, x - M.half, 1, 2 * M.half, low, col.text);
        });
        if (!tooth) { part(1, 0, 1.9, col.text); part(fuel.LOW, 0, 1.9, col.red); return; }
        const gap = M.gap / m.all, half = M.tooth / m.all;
        if (L > 0.5 - 2 * half) quad(cv, t, [[c - M.tooth - 1.6, 1.95], [c + M.tooth + 1.6, 1.95], [c + 0.2, m.tip + 2.2], [c - 0.2, m.tip + 2.2]], DARK);
        part(fuel.LOW - gap, 0, 1.9, col.red); part(0.5 - half, 0, 1.9, col.text, fuel.LOW + gap); part(1, 0, 1.9, col.text, 0.5 + half);
        line(cv, t, [c - M.tooth, 1, c, m.tip, c + M.tooth, 1], 1.9, col.text);
    },
    needle(cv, t, g, thick, L, col) {
        const N = fuel.NEEDLE, len = g.w - 2 * N.x0, c = L <= fuel.LOW ? col.red : col.text, f = N.x0 + len * L, deep = g.h - 0.5 - N.low;
        for (let i = 0; i < N.steps; i++) {
            const k = fuel.glowAt((i + 0.5) / N.steps);
            if (L > 0) rect(cv, t, N.x0, N.low + i * deep / N.steps, len * L, deep / N.steps, c.map((v, n) => Math.round(v * k + SKY[n] * 0.5 * (1 - k))));
        }
        rect(cv, t, N.x0 + len * fuel.LOW + 1.5, 0, len * (1 - fuel.LOW) - 1.5, 1.9, col.text); rect(cv, t, N.x0, 0, len * fuel.LOW, 1.9, col.red);
        [0.25, 0.5, 0.75].forEach((m) => { if (Math.abs(m - L) * len > 3) rect(cv, t, N.x0 + m * len - 0.8, 1.9, 1.6, m === 0.5 ? 5 : 3, col.text); });
        rect(cv, t, f - N.cut, 1.9, 2 * N.cut, g.h - 1.9, DARK); rect(cv, t, f - N.half, 0, 2 * N.half, g.h, c);
    },
    dot(cv, t, g, thick, L, col) {
        const r = g.h / 2, len = g.w - 2 * r, c = L <= fuel.LOW ? col.red : col.text, lw = 1.8 + 0.7 * thick, f = r + len * L, ring = (x, s, q) => cv.circle(t.x + x * t.k, t.y + r * t.k, s * t.k, q);
        rect(cv, t, r, r - lw / 2, len, lw, col.dim); rect(cv, t, r, r - lw / 2, len * L, lw, c); rect(cv, t, r, r - lw / 2, len * fuel.LOW, lw, col.red);
        [0, 0.25, 0.5, 0.75, 1].forEach((m) => ring(r + m * len, Math.min(r, m === 0.5 ? 2.6 : 1.9), m === 0 ? col.red : m <= L ? c : col.dim));
        ring(f, r + 0.8, DARK); ring(f, r * 0.86, c); ring(f, r * 0.42, DARK);
    },
};
LOOKS.bare = LOOKS.tank;
LOOKS.marks = LOOKS.marks_bare = (cv, t, g, thick, L, col) => LOOKS.tank(cv, t, g, thick, L, col, 'tooth');
LOOKS.ticks = LOOKS.ticks_bare = (cv, t, g, thick, L, col) => LOOKS.tank(cv, t, g, thick, L, col, 'ticks');
function drawGauge(cv, t, app, g, L, col) {
    LOOKS[app.fuel_look](cv, t, g, app.fuel_thick / 100, L, col);
    (g.labels || []).forEach((l) => put(cv, t, l[0], l[1], l[2], g.label, col.text, 'center'));
}

/* the rows and the fuel level: t's (0, 0) is the middle of the top row */
function middle(cv, t, app, s, arrows) {
    const rgb = app.text_color === 'arrows' ? arrows : TEXT[app.text_color] || config.colorNamed(app.text_color) || TEXT.white;
    const view = s.view, k = app.fuel_brightness / 100, col = { text: mix(rgb, k), dim: mix(rgb, k * 0.38), red: mix(RED, k) };
    const rows = [app.top_brightness / 100, app.bottom_brightness / 100].map((b) => ({ text: mix(rgb, b), ice: mix(ICE, b) }));
    const little = view.fuel !== null && view.fuel <= fuel.LOW;
    s.rows.lines.forEach((l) => {
        let x = l.x;
        l.parts.forEach((q) => {
            const c = rows[q.row || 0];
            if (q.kind === 'text') put(cv, t, q.text, x, l.mid + q.size * layout.CAP / 2, q.size, q.cold ? c.ice : c.text, 'left', q.font === 'bold' ? 'bold' : 'label');
            else if (q.kind === 'flake') flake(cv, t, x + layout.flakeR(q.size), l.mid, layout.flakeR(q.size), c.ice);
            else if (q.kind === 'icon') sign(cv, t, q.name, x, l.mid, layout.iconH(q.size), c.text, c.text, null);
            else if (q.kind === 'avg') average(cv, t, x + q.size * 0.38, l.mid, q.size, c.text);
            x += q.w;
        });
    });
    const b = s.rows.bar;
    if (!b) return;
    if (b.pump) sign(cv, t, 'petrol', b.x, b.mid, b.pump, col.text, little ? col.red : col.text, null);
    if (b.gauge) drawGauge(cv, at(t, b.x + b.w - b.gauge.w, b.mid - b.gauge.h / 2), app, b.gauge, view.fuel, col);
}

/* ---- the extra items (extras.js): the service's extradraw.js draws the same ---- */
const EXTRA = {
    cabin(cv, u, c) {
        const Q = extras.CABIN, at0 = (p) => [u.x + p[0] * u.k, u.y + p[1] * u.k], r = Q.line / 2;
        Q.paths.forEach((p) => p.forEach((q, i) => { if (i) line(cv, u, p[i - 1].concat(q), Q.line, c); cv.circle(at0(q)[0], at0(q)[1], r * u.k, c); }));
        Q.wheels.forEach((q) => cv.arc(at0(q)[0], at0(q)[1], Q.wheel[0] * u.k, Q.wheel[1] * u.k, 0, 360, c));
        cv.roundRect(u.x + (Q.tube[0] - Q.tube[2]) * u.k, u.y + Q.tube[1] * u.k, 2 * Q.tube[2] * u.k, (Q.tube[3] - Q.tube[1]) * u.k, Q.tube[2] * u.k, c);
        cv.circle(u.x + Q.tube[0] * u.k, u.y + Q.bulb[0] * u.k, Q.bulb[1] * u.k, c);
    },
    temp(cv, u, c, dark) {
        cv.roundRect(u.x + 0.13 * u.k, u.y, 0.26 * u.k, 0.8 * u.k, 0.13 * u.k, c);
        cv.circle(u.x + 0.26 * u.k, u.y + 0.77 * u.k, 0.23 * u.k, c);
        cv.roundRect(u.x + 0.21 * u.k, u.y + 0.1 * u.k, 0.1 * u.k, 0.5 * u.k, 0.05 * u.k, dark);
    },
    soc(cv, u, c, dark, level) {
        cv.strokeRoundRect(u.x + 0.055 * u.k, u.y + 0.055 * u.k, 1.59 * u.k, 0.89 * u.k, 0.15 * u.k, 0.11 * u.k, c);
        rect(cv, u, 1.73, 0.32, 0.13, 0.36, c); rect(cv, u, 0.2, 0.2, 1.3 * level, 0.6, c);
        extras.bolt(0.1).forEach((q) => quad(cv, u, q, dark)); extras.bolt(0).forEach((q) => quad(cv, u, q, c));
    },
    aux(cv, u, c) {
        cv.strokeRoundRect(u.x + 0.055 * u.k, u.y + 0.225 * u.k, 1.24 * u.k, 0.72 * u.k, 0.09 * u.k, 0.11 * u.k, c);
        [[0.2, 0.03, 0.26, 0.17], [0.89, 0.03, 0.26, 0.17], [0.2, 0.54, 0.3, 0.09], [0.85, 0.54, 0.3, 0.09], [0.955, 0.435, 0.09, 0.3]].forEach((q) => rect(cv, u, q[0], q[1], q[2], q[3], c));
    },
};
/* extras.js SHAPES */
const SHAPE = {
    box: (cv, u, s, c) => cv.roundRect(u.x + s[1] * u.k, u.y + s[2] * u.k, (s[3] - s[1]) * u.k, (s[4] - s[2]) * u.k, s[5] * u.k, c), quad: (cv, u, s, c) => quad(cv, u, s[1], c),
    line: (cv, u, s, c) => { line(cv, u, s[1], s[2], c); for (let i = 0; i < s[1].length; i += 2) cv.circle(u.x + s[1][i] * u.k, u.y + s[1][i + 1] * u.k, s[2] / 2 * u.k, c); },
    dot: (cv, u, s, c) => cv.circle(u.x + s[1] * u.k, u.y + s[2] * u.k, s[3] * u.k, c),
};
Object.keys(extras.SHAPES).forEach((id) => { EXTRA[id] = (cv, u, c, dark) => extras.SHAPES[id].forEach((s) => (s[0] === 'hole' ? SHAPE.box(cv, u, s, dark) : SHAPE[s[0]](cv, u, s, c))); });
/* t's (0, 0) is the group's middle; dark: what is behind it */
function group(cv, t, app, view, dark, arrows) {
    const k = app.extra_brightness / 100, rgb = app.extra_color === 'arrows' ? arrows : TEXT[app.extra_color] || config.colorNamed(app.extra_color) || TEXT.white;
    const col = { text: mix(rgb, k), dim: mix(rgb, k * 0.38), red: mix(RED, k) }, ice = mix(ICE, k), S = view.S, pk = k * extras.iconPaleOf(app), lit = mix(rgb, pk);
    view.parts.forEach((p) => {
        const low = p.level <= fuel.LOW ? mix(RED, pk) : lit;
        if (p.text) put(cv, t, p.text, p.tx, p.mid + S * layout.CAP / 2, S, p.cold ? ice : col.text, 'left', 'bold');
        if (p.word) put(cv, t, p.word, p.wx, p.wy, p.ws, mix(rgb, k * extras.paleOf(app)), 'left', 'regular');
        if (p.gauge) drawGauge(cv, at(t, p.x, p.mid - p.ih / 2, p.k), app, p.gauge, p.level, col);
        else if (p.id === 'hold') {
            const r = layout.ringR(p.u), x = p.x + p.iw / 2, w = Math.max(1.8, r * 0.17), c = mix(HOLD, pk);
            cv.arc(t.x + x * t.k, t.y + p.mid * t.k, (r - w) * t.k, r * t.k, 0, 360, c);
            put(cv, t, 'A', x, p.mid + r * 1.3 * layout.CAP / 2, r * 1.3, c, 'center', 'bold');
        } else if (p.text && !p.iw) return;
        else if (p.cold) flake(cv, t, p.x + p.iw / 2, p.mid, layout.flakeR(p.u), mix(ICE, pk));
        else if (p.id === 'average') average(cv, t, p.x + p.iw / 2, p.mid, p.u, lit);
        else if (p.id === 'gauge' || p.id === 'litres') sign(cv, t, 'petrol', p.x, p.mid, p.ih, lit, low, p.level);
        else if (layout.ICONS[p.id]) sign(cv, t, p.id, p.x, p.mid, p.ih, lit, lit, null);
        else if (EXTRA[p.id]) EXTRA[p.id](cv, at(t, p.x, p.mid - p.ih / 2, p.ih), lit, dark, p.level);
    });
}
/* ---- the rev scale and the temperatures beside it (tacho.js) ---- */
/* tachodraw.js on the kit's recorder; its gear stands in the app's own font (gearfont.json), on the wings in the kit's "gear" */
const surface = (cv) => ({
    fillRect: (x, y, w, h, c) => cv.fillRect(x, y, w, h, c), circle: (x, y, r, c) => cv.circle(x, y, r, c), arc: (x, y, r0, r1, a0, a1, c) => cv.arc(x, y, r0, r1, a0, a1, c),
    line: (xa, ya, xb, yb, w, c) => cv.line(xa, ya, xb, yb, w, c), polyline: (pts, w, c) => cv.polyline(pts, w, c), quad: (pts, c) => cv.quad(pts, c),
    text: (s, x, y, size, c, align, font) => cv.text(s, x, y, size, c, { font: font === 'gear' ? '../../gearfont' : font === 'gearwings' ? 'gear' : 'bold', align: align || 'left', literal: true }),
});
const revs = (app) => tacho.example(app, null);
function tachoOf(app) {
    if (!tacho.on(app)) return null;
    const p = tacho.place(app), v = tacho.tempsView(app, tacho.exampleHeat(app), false);
    const box = { x0: p.x, y0: p.y, x1: p.x + p.w, y1: p.y + p.h }, warm = v && { x0: v.cx + v.box.x0 - v.pad, y0: v.cy + v.box.y0 - v.pad, x1: v.cx + v.box.x1 + v.pad, y1: v.cy + v.box.y1 + v.pad };
    return { p, v, box, warm, all: warm ? { x0: Math.min(box.x0, warm.x0), y0: Math.min(box.y0, warm.y0), x1: Math.max(box.x1, warm.x1), y1: Math.max(box.y1, warm.y1) } : box, f: revs(app), dim: app.tacho_brightness / 100 };
}
function drawTacho(cv, t, m) {
    const p = m.p;
    drawing.draw(drawing.scaled(surface(cv), p.k * t.k, t.x + (p.x + p.ox) * t.k, t.y + (p.y + p.oy) * t.k, m.dim), m.f);
    if (!m.v) return;
    const u = at(t, m.v.cx, m.v.cy);
    m.v.parts.forEach((q) => {
        const c = css(q.markColor), k = q.mark;
        put(cv, u, q.text, q.tx, q.mid + q.S * layout.CAP / 2, q.S, css(q.color));
        if (k && k.icon) EXTRA[k.icon](cv, at(u, k.x, q.mid - k.h / 2, k.unit), c, DARK);
        else if (k) put(cv, u, k.word, k.x, q.mid + k.size * layout.CAP / 2, k.size, c);
    });
}
/* a scale alone, for its tile */
const TILE = { ramp: [22, 2, 376, 94], arc: [28, 2, 372, 127], dial: [124, -4, 276, 116], wings: [0, 8, 400, 133] };
function scale(cv, b, app, look) {
    const f = Object.assign({}, revs(Object.assign({}, app, { tacho_look: look, tacho_digits: 140, tacho_mode_scale: 100, tacho_light_tall: 100, tacho_body: 100, tacho_digits_up: 0, tacho_gear_scale: 100, tacho_lights: true })), { power: null, peak: 0 }), q = TILE[look], k = Math.min((b.w - 12) / (q[2] - q[0]), (b.h - 6) / (q[3] - q[1]));
    drawing.draw(drawing.scaled(surface(cv), k, b.x + b.w / 2 - (q[0] + q[2]) / 2 * k, b.y + b.h / 2 - (q[1] + q[3]) / 2 * k), f);
}
/* the close-up of the scale, over the picture's half that it is not in: with its temperatures, or, where that is no larger, one of them */
function closeUpTacho(cv, b, t, m, what) {
    const q0 = frameOf(cv, b.x + (b.w - 480) / 2, t.y + (m.p.y + m.p.h / 2) * t.k < b.y + b.h / 2 ? b.y + b.h - 178 : b.y + 10, 480, 168), x = q0.x, y = q0.y, w = q0.w, h = q0.h;
    const fit = (q) => { const k = Math.min((w - 24) / (q.x1 - q.x0), (h - 16) / (q.y1 - q.y0), 2.4); return { k, x: x + w / 2 - (q.x0 + q.x1) / 2 * k, y: y + h / 2 - (q.y0 + q.y1) / 2 * k }; };
    const u = [m.all, what === 'temps' && m.warm ? m.warm : m.box].map(fit).find((q) => q.k >= t.k * 1.25);
    if (!u) return;
    q0.open();
    drawTacho(cv, u, m);
    cv.noclip();
}

const laneBox = (app) => { const q = lane.place(app), h = q.size / 2; return { x0: q.cx - h, y0: q.cy - h, x1: q.cx + h, y1: q.cy + h }; };
/* a box for a close-up */
function frameOf(cv, x, y, w, h) {
    return { x, y, w, h, open() { cv.roundRect(x, y, w, h, 8, '#0b0f15'); cv.strokeRoundRect(x, y, w, h, 8, 1.2, [255, 255, 255, 70]); cv.clip(x + 2, y + 2, w - 4, h - 4); } };
}

/* the lane sign (lane.js) in a square s large, its middle at x, y; k: its brightness; bg: what is behind it */
function laneSign(cv, x, y, s, k, bg) {
    const c = mix(lane.GREEN, k), P = (q) => q.map((p) => [x + (p[0] - 0.5) * s, y + (p[1] - 0.5) * s]);
    lane.BARS.forEach((b) => cv.fillRect(x + (b[0] - 0.5) * s, y + (b[1] - 0.5) * s, (b[2] - b[0]) * s, (b[3] - b[1]) * s, c));
    lane.strips(lane.FREE).forEach((q) => cv.quad(P(q), bg));
    lane.strips(0).forEach((q) => cv.quad(P(q), c));
    lane.CUTS.forEach((q) => cv.quad(P(q), bg));
}

/* a picture of doors.js, h high, its middle at x, y; black in it is bg */
function parts(cv, list, box, x, y, h, k, bg) {
    const s = h / (box.y1 - box.y0), mx = (box.x0 + box.x1) / 2, my = (box.y0 + box.y1) / 2;
    list.forEach((e) => cv.quad(e.q.map((p) => [x + (p[0] - mx) * s, y + (p[1] - my) * s]), e.c[0] + e.c[1] + e.c[2] ? mix(e.c, k) : bg));
}
const carSign = (cv, x, y, h, open, k, bg, look) => parts(cv, (look === 'line' ? doors2 : look === 'metal' ? doors3 : doors).car(open), doors.CAR, x, y, h, k, bg);
const beltSign = (cv, x, y, h, who, k, bg) => parts(cv, doors.belts(who[0], who[1]), doors.PAIR, x, y, h, k, bg);

/* What the glass shows of the 800 x 480 the service draws on: measured on a photo of the owner's G30 (2027-01-01), a few px either way; up to 0.4.6 the lane
 * sign stood outside it and was not to be seen. Around it the picture is pale, and what reaches out of it is named. BMW's own speed limit stands where it does in that car */
const SEEN = { x0: 120, y0: 60, x1: 680, y1: 380 };
function seen(cv, b, t, boxes) {
    const x0 = t.x + SEEN.x0 * t.k, x1 = t.x + SEEN.x1 * t.k, y0 = t.y + SEEN.y0 * t.k, y1 = t.y + SEEN.y1 * t.k, dim = [9, 12, 18, 150], line = '#7fb4e6';
    cv.fillRect(b.x, b.y, b.w, y0 - b.y, dim); cv.fillRect(b.x, y1, b.w, b.y + b.h - y1, dim); cv.fillRect(b.x, y0, x0 - b.x, y1 - y0, dim); cv.fillRect(x1, y0, b.x + b.w - x1, y1 - y0, dim);
    for (let x = x0; x < x1; x += 12) [y0, y1].forEach((y) => cv.fillRect(x, y - 0.7, Math.min(7, x1 - x), 1.4, line));
    for (let y = y0; y < y1; y += 12) [x0, x1].forEach((x) => cv.fillRect(x - 0.7, y, 1.4, Math.min(7, y1 - y), line));
    const out = boxes.filter((q) => q[1] && (q[1].x0 < SEEN.x0 - 6 || q[1].x1 > SEEN.x1 + 6 || q[1].y0 < SEEN.y0 - 6 || q[1].y1 > SEEN.y1 + 6)).map((q) => q[0]);
    const s = out.length ? tr('Not all seen on the HUD: ', 'Не всё видно на HUD: ') + out.join(', ') : tr('seen on the HUD', 'видно на HUD');
    cv.text(s, b.x + b.w / 2, y1 + 24, 17, out.length ? '#ff8a5c' : line, { align: 'center', font: 'label', literal: true });
}

/* the glass: a dark sky and a road */
function glass(cv, b) {
    const x = (v) => b.x + v * b.w / 616, y = (v) => b.y + v * b.h / 338;
    cv.gradientRect(b.x, b.y, b.w, b.h * 0.45, [[0, '#0d1420'], [1, '#1a2433']]);
    cv.gradientRect(b.x, b.y + b.h * 0.45, b.w, b.h * 0.55, [[0, '#10141a'], [1, '#07090c']]);
    cv.quad([[x(300), y(153)], [x(316), y(153)], [x(596), b.y + b.h], [x(20), b.y + b.h]], '#171b22');
    cv.quad([[x(307), y(290)], [x(309), y(290)], [x(323), b.y + b.h], [x(293), b.y + b.h]], [255, 255, 255, 24]);
}

/* the arrows and what is between them, with room around: px from the arrows' middle */
function extent(s) {
    const p = s.p, half = p.cx - p.margin + 18, lift = s.rows ? s.rows.lift : 0, ys = [-p.size / 2, p.size / 2];
    const row = (mid, h) => ys.push(mid - lift - h / 2, mid - lift + h / 2);
    if (s.rows) {
        s.rows.lines.forEach((l) => l.parts.forEach((v) => row(l.mid, v.size)));
        if (s.rows.bar) row(s.rows.bar.mid, s.rows.bar.h);
    }
    return { half, y0: Math.min.apply(null, ys), y1: Math.max.apply(null, ys) };
}

/* a box for the close-up: under the arrows or over them, where more is free; null: no room, or a blind spot mark, the extra items or the rev scale are there */
function closeUpBox(b, s, e, t, marks, more, others) {
    const gap = 10, top = t.y + (s.p.y + e.y0) * t.k - gap, low = t.y + (s.p.y + e.y1) * t.k + gap, w = 340;
    const boxes = [[low, b.y + b.h - gap], [b.y + gap, top]].map((y) => ({ x: b.x + (b.w - w) / 2, y0: y[0], y1: y[1], w }))
        .sort((a, c) => (c.y1 - c.y0) - (a.y1 - a.y0)).filter((q) => q.y1 - q.y0 >= 84);
    boxes.forEach((q, i) => { q.h = Math.min(150, q.y1 - q.y0); q.y = q.y0 >= low ? q.y1 - q.h : q.y0; });
    const m = s.marks, hit = (q) => marks && [m.xl, m.xr].some((x) => Math.abs(t.x + x * t.k - (q.x + w / 2)) < (w + m.w * t.k) / 2 && Math.abs(t.y + m.y * t.k - (q.y + q.h / 2)) < (q.h + m.h * t.k) / 2);
    const under = (q) => (others || []).some((r) => r && q.x < t.x + r.x1 * t.k && q.x + w > t.x + r.x0 * t.k && q.y < t.y + r.y1 * t.k && q.y + q.h > t.y + r.y0 * t.k);
    const over = (q) => more && q.x < t.x + (more.cx + more.box.x1) * t.k && q.x + w > t.x + (more.cx + more.box.x0) * t.k && q.y < t.y + (more.cy + more.box.y1) * t.k && q.y + q.h > t.y + (more.cy + more.box.y0) * t.k;
    return boxes.filter((q) => !hit(q) && !over(q) && !under(q))[0] || null;
}

/* o: near (only the arrows and the rows, as large as they fit), left, right (which arrow is lit), marks (the blind spot marks too),
 * tacho ('scale', 'temps'): the close-up is of the rev scale, or of the temperatures beside it */
function draw(cv, b, app, o) {
    const s = scene(app), p = s.p, lift = s.rows ? s.rows.lift : 0, e = extent(s);
    const lit = config.baseColor(config.DEFAULTS, app), c = mix(lit, app.brightness / 100), ghost = config.GHOSTS[app.ghost] || null;
    const pair = (t) => {
        [[-1, o.left], [1, o.right]].forEach((a) => {
            const q = a[1] ? c : ghost && mix(ghost, app.ghost_brightness / 100);
            if (q) arrow(cv, t, a[0] < 0 ? p.margin : 2 * p.cx - p.margin, p.y, p.size, a[0], q);
        });
        if (s.rows) middle(cv, at(t, p.cx, p.y - lift), app, s, lit);
    };
    const near = (q, room) => {
        const k = Math.min(q.w / (2 * e.half), q.h / (e.y1 - e.y0 + room));
        return { k, x: q.x + q.w / 2 - p.cx * k, y: q.y + q.h / 2 - (p.y + (e.y0 + e.y1) / 2) * k };
    };
    glass(cv, b);
    const k = b.w / 800, t = o.near ? near(b, 60) : { k, x: b.x, y: b.y + b.h / 2 - 240 * k };
    cv.clip(b.x, b.y, b.w, b.h);
    if (o.marks && app.blind) {
        const m = s.marks, mc = mix(AMBER, app.blind_brightness / 100);
        [m.xl, m.xr].forEach((x) => mark(cv, t, x, m.y, m.w, m.h, m.shape, mc));
    }
    // Auto Hold and the snowflake, which come and go in the car, are shown when chosen
    const cold = extras.on(app).indexOf('frost') >= 0 ? { outside: 2 } : {};
    const revScale = o.near ? null : tachoOf(app);
    if (revScale) drawTacho(cv, t, revScale);
    const more = o.near ? null : extras.viewOf(app, Object.assign(dataOf(app), { hold: true }, cold));
    if (more) group(cv, at(t, more.cx, more.cy), app, more, DARK, lit);
    if (!o.near) {
        // the service draws nothing of it
        const q = at(t, 179, 352);
        cv.circle(q.x, q.y, 27 * q.k, '#5a2226'); cv.circle(q.x, q.y, 20.5 * q.k, '#8c9096');
        put(cv, q, '90', 0, 8, 23, [0.06, 0.07, 0.09], 'center', 'bold');
    }
    if (app.lane === true && !o.near) {
        const q = lane.place(app);
        laneSign(cv, t.x + q.cx * t.k, t.y + q.cy * t.k, q.size * t.k, app.lane_brightness / 100, DARK);
    }
    const signs = o.near ? [] : ['doors', 'belts'].filter((id) => app[id] === true).map((id) => { const q = doors.place(app, id); return { id, q, box: { x0: q.cx - q.w / 2, y0: q.cy - q.h / 2, x1: q.cx + q.w / 2, y1: q.cy + q.h / 2 } }; });
    signs.forEach((g) => (g.id === 'doors' ? carSign : beltSign)(cv, t.x + g.q.cx * t.k, t.y + g.q.cy * t.k, g.q.h * t.k, g.id === 'doors' ? ['FL', 'boot'] : [true, false], app[g.id + '_brightness'] / 100, DARK, app.doors_look));
    pair(t);
    if (!o.near) {
        const m = s.marks, d = (x) => ({ x0: x - m.w / 2, x1: x + m.w / 2, y0: m.y - m.h / 2, y1: m.y + m.h / 2 }), two = o.marks && app.blind && { x0: d(m.xl).x0, x1: d(m.xr).x1, y0: d(m.xl).y0, y1: d(m.xl).y1 };
        const sign = (id) => { const g = signs.find((q) => q.id === id); return g && g.box; };
        seen(cv, b, t, [[tr('arrows', 'стрелки'), { x0: p.cx - e.half, x1: p.cx + e.half, y0: p.y + e.y0, y1: p.y + e.y1 }], [tr('marks', 'метки'), two], [tr('tachometer', 'тахометр'), revScale && revScale.all], [tr('lane', 'полоса'), app.lane === true && laneBox(app)],
            [tr('doors', 'двери'), sign('doors')], [tr('belts', 'ремни'), sign('belts')], [tr('extra', 'дополнительно'), more && { x0: more.cx + more.box.x0, x1: more.cx + more.box.x1, y0: more.cy + more.box.y0, y1: more.cy + more.box.y1 }]]);
    }
    cv.noclip();
    if (o.tacho && revScale) { closeUpTacho(cv, b, t, revScale, o.tacho); return; }
    const q = o.near ? null : closeUpBox(b, s, e, t, o.marks && app.blind, more, [revScale && revScale.all, app.lane === true && laneBox(app)].concat(signs.map((g) => g.box))), u = q && near(q, 12);
    if (!q || u.k < t.k * 1.25) return;
    cv.roundRect(q.x, q.y, q.w, q.h, 8, '#0b0f15');
    cv.strokeRoundRect(q.x, q.y, q.w, q.h, 8, 1.2, [255, 255, 255, 70]);
    cv.clip(q.x + 2, q.y + 2, q.w - 4, q.h - 4);
    pair(u);
    cv.noclip();
}

function gauge(cv, b, app, look) {
    const a = Object.assign({}, app, { fuel: true, fuel_look: look, fuel_long: 150, fuel_thick: 150 }), col = { text: [255, 255, 255], dim: [98, 100, 104], red: mix(RED, 1) };
    const g = fuel.gauge(a, LEVEL), k = Math.min(b.w / g.w, b.h / g.h, 1.15);
    drawGauge(cv, { x: b.x + (b.w - g.w * k) / 2, y: b.y + (b.h - g.h * k) / 2, k }, a, g, LEVEL, col);
}

const css = (rgb) => rgb.map((v) => Math.round(v * 255));
/* a colour of the settings by its name, 0-255 */
const colorOf = (name, app) => css(name === 'arrows' ? config.baseColor(config.DEFAULTS, app) : name === 'gray' ? [0.6, 0.63, 0.66] : TEXT[name] || config.colorNamed(name) || TEXT.white);

module.exports = { laneSign, carSign, beltSign, SEEN, scene, draw, gauge, scale, arrow, mark, colorOf, AMBER: css(AMBER), LOOKS, drawGauge };
