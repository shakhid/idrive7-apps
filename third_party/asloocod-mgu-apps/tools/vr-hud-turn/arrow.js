'use strict';
/*
 * arrow.js - the two arrows on cluster-render's HUD canvas (800 x 480 on iDrive 7), as triangles, and the GLSL ES 1.00
 * fragment shader of an effect layer that draws them: uniforms u_left / u_right (0 or 1) light a side, u_ghost (0 or 1)
 * draws both arrows in the colour u_gr / u_gg / u_gb where they are not lit (gray or white, while a turn signal is on), u_y / u_margin /
 * u_cx / u_size place them (px), u_r / u_g / u_b colour them (0-1, the brightness in them), so place and colour change
 * without a new layer. Everything else is transparent (black, which a HUD
 * shows as nothing). The blind spot marks: u_ml / u_mr (0 none, 1 amber, 2 red, 3 the dark half of a flash: only the black of u_cm) at u_mxl / u_mxr, u_my, u_mw wide and
 * u_mh high, a car from above (u_mt 2, config.js CAR), a triangle (1) or a bar with round ends (0), u_mk their brightness; an arrow over a mark covers it. u_cl / u_cr / u_cm (0 or 1): opaque black CLEAR px round the left and the right arrow, lit or not, and round
 * the marks that are lit: nothing of its own on the glass, but a map of another app is not seen there. hit() is the shader's test in JavaScript, for the tests; round(x) is floor(x + 0.5) in both.
 *
 * Left arrow, s = size, m = margin: a head [m, y] [m + head, y - s/2] [m + head, y + s/2], head = round(s * 0.55),
 * and a shaft from m + head to m + head + round(s * 0.5), round(s * 0.36) high. The right arrow is its mirror image about the vertical line x = cx (the pair's centre, W / 2 by default).
 */

const { CAR, CLEAR } = require('./config');

const W = 800;
const H = 480;
const MARK_AMBER = [1, 0.69, 0.125], MARK_RED = [1, 0.23, 0.19];

function triangles(cfg) {
    const s = cfg.size, m = cfg.margin, y = cfg.y, cx = cfg.cx === undefined ? W / 2 : cfg.cx;
    const head = Math.round(s * 0.55), shaft = Math.round(s * 0.5), sh = Math.round(s * 0.36);
    const x0 = m + head, x1 = m + head + shaft, y0 = y - sh / 2, y1 = y + sh / 2;
    const left = [
        [[m, y], [x0, y - s / 2], [x0, y + s / 2]],
        [[x0, y0], [x1, y0], [x1, y1]],
        [[x0, y0], [x1, y1], [x0, y1]],
    ];
    const right = left.map((tri) => tri.map((p) => [2 * cx - p[0], p[1]]));
    return { left, right };
}

/* which side of the edge a -> b the point is on; 0 on the edge */
const side = (p, a, b) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

function inTri(p, t) {
    const d = [side(p, t[0], t[1]), side(p, t[1], t[2]), side(p, t[2], t[0])];
    const neg = d.some((v) => v < 0), pos = d.some((v) => v > 0);
    return !(neg && pos);
}

function hit(cfg, which, x, y) {
    return triangles(cfg)[which].some((t) => inTri([x, y], t));
}

/* a GLSL float literal: 40 -> 40.0, 0.85 -> 0.85, never exponent notation */
function f(n) {
    const r = +Number(n).toFixed(4);
    return Number.isInteger(r) ? r.toFixed(1) : String(r);
}

/* GLSL: q (in the box of config.js CAR, on its left half) is in one of the convex quads */
function quads(list) {
    const v = (p) => 'vec2(' + p.map(f).join(', ') + ')';
    return list.map((q) => 'quad(q, ' + q.map(v).join(', ') + ')').join(' || ');
}

/* the shader: place and colour come from the uniforms */
function shader() {
    return [
        '#version 100',
        '#ifdef GL_FRAGMENT_PRECISION_HIGH',
        'precision highp float;',
        '#else',
        'precision mediump float;',
        '#endif',
        'uniform float u_left;',
        'uniform float u_right;',
        'uniform float u_y;',
        'uniform float u_margin;',
        'uniform float u_cx;',
        'uniform float u_size;',
        'uniform float u_r;',
        'uniform float u_g;',
        'uniform float u_b;',
        'uniform float u_ghost;',
        'uniform float u_gr;',
        'uniform float u_gg;',
        'uniform float u_gb;',
        'uniform float u_ml;',
        'uniform float u_mr;',
        'uniform float u_mxl;',
        'uniform float u_mxr;',
        'uniform float u_my;',
        'uniform float u_mw;',
        'uniform float u_mh;',
        'uniform float u_mt;',
        'uniform float u_mk;',
        'uniform float u_cl;',
        'uniform float u_cr;',
        'uniform float u_cm;',
        'varying vec2 v_uv;',
        'float side(vec2 p, vec2 a, vec2 b) { return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); }',
        'bool tri(vec2 p, vec2 a, vec2 b, vec2 c) {',
        '    float d1 = side(p, a, b);',
        '    float d2 = side(p, b, c);',
        '    float d3 = side(p, c, a);',
        '    bool neg = d1 < 0.0 || d2 < 0.0 || d3 < 0.0;',
        '    bool pos = d1 > 0.0 || d2 > 0.0 || d3 > 0.0;',
        '    return !(neg && pos);',
        '}',
        '/* the left arrow at p; the right one is its mirror image */',
        'bool arrow(vec2 p) {',
        '    float head = floor(u_size * 0.55 + 0.5);',
        '    float shaft = floor(u_size * 0.5 + 0.5);',
        '    float sh = floor(u_size * 0.36 + 0.5);',
        '    float x0 = u_margin + head;',
        '    float x1 = x0 + shaft;',
        '    float y0 = u_y - sh / 2.0;',
        '    float y1 = u_y + sh / 2.0;',
        '    return tri(p, vec2(u_margin, u_y), vec2(x0, u_y - u_size / 2.0), vec2(x0, u_y + u_size / 2.0)) ||',
        '        tri(p, vec2(x0, y0), vec2(x1, y0), vec2(x1, y1)) ||',
        '        tri(p, vec2(x0, y0), vec2(x1, y1), vec2(x0, y1));',
        '}',
        'bool quad(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d) {',
        '    vec4 s = vec4(side(p, a, b), side(p, b, c), side(p, c, d), side(p, d, a));',
        '    return all(greaterThanEqual(s, vec4(0.0))) || all(lessThanEqual(s, vec4(0.0)));',
        '}',
        '/* a car from above at d from its centre; its right half mirrors the left one */',
        'bool car(vec2 d) {',
        '    vec2 q = vec2(48.0 - abs(d.x) * 96.0 / u_mw, d.y * 200.0 / u_mh + 100.0);',
        '    if (q.x < 0.0 || q.y < 0.0 || q.y > 200.0) return false;',
        '    vec2 e = max(abs(vec2(q.x - 48.0, q.y - 100.0)) - vec2(' + f(CAR.body[0] - CAR.body[2]) + ', ' + f(CAR.body[1] - CAR.body[2]) + '), vec2(0.0));',
        '    if (dot(e, e) > ' + f(CAR.body[2] * CAR.body[2]) + ') return ' + quads([CAR.mirror]) + ';',
        '    return !(' + quads(CAR.cuts) + ');',
        '}',
        '/* a mark at d from its centre */',
        'bool mark(vec2 d) {',
        '    if (u_mt > 1.5) return car(d);',
        '    if (u_mt > 0.5) return tri(d, vec2(0.0, -u_mh / 2.0), vec2(u_mw / 2.0, u_mh / 2.0), vec2(-u_mw / 2.0, u_mh / 2.0));',
        '    float r = u_mw / 2.0;',
        '    float e = max(abs(d.y) - (u_mh / 2.0 - r), 0.0);',
        '    return d.x * d.x + e * e <= r * r;',
        '}',
        'vec4 marks(vec2 p) {',
        '    float level = 0.0;',
        '    if (u_ml > 0.5 && mark(vec2(p.x - u_mxl, p.y - u_my))) level = u_ml;',
        '    if (u_mr > 0.5 && mark(vec2(p.x - u_mxr, p.y - u_my))) level = u_mr;',
        '    if (level < 0.5 || level > 2.5) return vec4(0.0);',
        '    return vec4((level > 1.5 ? vec3(' + MARK_RED.map(f).join(', ') + ') : vec3(' + MARK_AMBER.map(f).join(', ') + ')) * u_mk, 1.0);',
        '}',
        '/* how far p is from the line a - b, from the triangle, from a box round c with the half sides h */',
        'float line(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return distance(p, a + d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }',
        'float far(vec2 p, vec2 a, vec2 b, vec2 c) { return tri(p, a, b, c) ? 0.0 : min(line(p, a, b), min(line(p, b, c), line(p, c, a))); }',
        'float box(vec2 p, vec2 c, vec2 h) { return length(max(abs(p - c) - h, vec2(0.0))); }',
        'bool roundArrow(vec2 p) {',
        '    float head = floor(u_size * 0.55 + 0.5);',
        '    float half1 = floor(u_size * 0.5 + 0.5) / 2.0;',
        '    float x0 = u_margin + head;',
        '    return min(far(p, vec2(u_margin, u_y), vec2(x0, u_y - u_size / 2.0), vec2(x0, u_y + u_size / 2.0)),',
        '        box(p, vec2(x0 + half1, u_y), vec2(half1, floor(u_size * 0.36 + 0.5) / 2.0))) <= ' + f(CLEAR) + ';',
        '}',
        'bool roundMark(vec2 d) {',
        '    if (u_mt > 1.5) {',
        '        vec2 k = vec2(u_mw / 96.0, u_mh / 200.0);',
        '        float r = ' + f(CAR.body[2]) + ' * k.x;',
        '        return min(box(d, vec2(0.0), vec2(' + f(CAR.body[0]) + ', ' + f(CAR.body[1]) + ') * k - r) - r, box(d, vec2(0.0, -28.0) * k, vec2(45.0, 6.0) * k)) <= ' + f(CLEAR) + ';',
        '    }',
        '    if (u_mt > 0.5) return far(d, vec2(0.0, -u_mh / 2.0), vec2(u_mw / 2.0, u_mh / 2.0), vec2(-u_mw / 2.0, u_mh / 2.0)) <= ' + f(CLEAR) + ';',
        '    return box(d, vec2(0.0), vec2(0.0, u_mh / 2.0 - u_mw / 2.0)) <= u_mw / 2.0 + ' + f(CLEAR) + ';',
        '}',
        'bool cleared(vec2 p) {',
        '    if (u_cl > 0.5 && roundArrow(p)) return true;',
        '    if (u_cr > 0.5 && roundArrow(vec2(2.0 * u_cx - p.x, p.y))) return true;',
        '    if (u_cm < 0.5) return false;',
        '    return (u_ml > 0.5 && roundMark(vec2(p.x - u_mxl, p.y - u_my))) || (u_mr > 0.5 && roundMark(vec2(p.x - u_mxr, p.y - u_my)));',
        '}',
        'void main() {',
        '    vec2 p = v_uv * vec2(' + f(W) + ', ' + f(H) + ');',
        '    bool al = arrow(p);',
        '    bool ar = arrow(vec2(2.0 * u_cx - p.x, p.y));',
        '    bool l = u_left > 0.5 && al;',
        '    bool r = u_right > 0.5 && ar;',
        '    bool g = u_ghost > 0.5 && (al || ar);',
        '    gl_FragColor = (l || r) ? vec4(u_r, u_g, u_b, 1.0) : (g ? vec4(u_gr, u_gg, u_gb, 1.0) : marks(p));',
        '    if (gl_FragColor.a < 0.5 && cleared(p)) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);',
        '}',
        '',
    ].join('\n');
}

module.exports = { W, H, MARK_AMBER, MARK_RED, triangles, hit, shader };
