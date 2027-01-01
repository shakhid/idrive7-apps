'use strict';
/*
 * tachodraw.js - the four rev scales of the tab "Tachometer", drawn on any surface with fillRect, circle, arc, line, polyline, quad and text
 * (and fill, where there is one: any polygon in one piece): the service's tachocanvas.js and the recorder of the app's page. The same file in both.
 *
 * The drawings are those of Redline's head-up display (apps/redline/hud-m.js and hud-draw.js of cauliflowermossgrape's idrive7-apps, MIT License,
 * Copyright (c) 2026 cauliflowermossgrape, see LICENSE.idrive7-apps), cut down to what is shown here:
 *   ramp   after the BMW M3 / M4 (G80, G82): a rail that climbs and then runs flat, slanted lights over it
 *   arc    after the BMW M3 / M4 (F80, F82): a curved band under curved lights
 *   dial   after the BMW M5 (E60): a ring round the gear, green, orange and red; it has no lights and flashes as a whole
 *   wings  lights on both sides of the gear over a slanted bar
 *
 *   draw(cv, f, layer)   one picture of W x H; layer 'bg': what does not follow the revs, 'fg': the rest over it, neither: both.
 *     f = { look, rpm (where the scale stands, or null), now (the revs themselves: for the lights and the peak mark, never late), gear (text or null), mode (a letter or null), redline, max, shift, cold, blink, peak (rpm, 0: none), lights, lightLook 'm' | 'race',
 *           cue: { from, at, flash, limiter, full (at the shift point, not flashing) }, digits (the size of the ramp's numbers, 1: as in Redline), up (how much higher they stand), gearSize (the gear's, 1: as in Redline: on the ramp its top stays, on the arc and the wings its foot, on the dial its middle), letter (the mode's),
 *           tall (the height of the lights, on the wings their size, 1: as in Redline),
 *           body (the height of the scale itself, on the dial the ring's width, 1: as in Redline),
 *           power: { v, lo, hi } kW or null: no meter, room: keep the ramp's room for it, alone: the meter and nothing else }
 *   scaled(cv, k, x, y, dim)   a surface that draws k times as large from (x, y), dim (0-1) times as bright
 */
const W = 400, H = 134;
const isNum = (x) => typeof x === 'number' && isFinite(x);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const withAlpha = (c, a) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(Math.round(255 * a));
const COL = { low: '#2fd27a', mid: '#ffc21a', high: '#ff2a2a', text: '#ffffff', blue: '#2a7dff' };
/* a light's colour at f (0 the first, 1 the last) in the two looks that are not a scale's own */
const lightCol = (look, f) => (look === 'race' ? (f < 0.42 ? COL.low : f < 0.84 ? COL.high : COL.blue) : f < 0.34 ? COL.low : f < 0.67 ? COL.mid : COL.high);
const flashCol = (f, red) => (!f.cue.limiter && f.lightLook === 'race' ? COL.blue : red);
const counted = (f) => (f.cue.full ? 1 : isNum(f.now) ? clamp((f.now - f.cue.from) / Math.max(1, f.cue.at - f.cue.from), 0, 1) : 0);
const peaked = (f) => isNum(f.peak) && f.peak > 0 && !(isNum(f.now) && f.now >= f.peak - 50);
const turning = (f) => isNum(f.rpm) && f.rpm > 50;

/* how much higher (below 1: lower) than Redline's the scale itself is with f.body: it grows away from the lights, on the dial inwards; what stands behind it makes room */
const BODY = { ramp: 13.4, arc: 18, dial: 10, wings: 32 };
const bodyMore = (look, body) => BODY[look] * (body - 1);

/*
 * The gearbox mode's letter (D, S, M) at the gear, f.letter: its size, 1: as in Redline. -> [left edge, baseline, size]. A larger one grows to where there is room: on ramp
 * and arc its top stays, on the dial it keeps inside the ring (an M, the widest, does), on the wings it grows upwards, over the lights, and larger lights (tall) lift it.
 */
const CAP = 0.7, WIDE = 0.8;
function letterAt(look, m, foot, tall, body) {
    const more = Math.max(0, m - 1);
    if (look === 'ramp') return [135, foot - 16 + 14 * CAP * (m - 1), 14 * m];
    if (look === 'arc') return [230, 86 + 16 * CAP * (m - 1), 16 * m];
    if (look === 'wings') return [234, 24 - 5 * more - 8 * Math.max(0, tall - 1), 18 * m];
    const S = 14 * m, x = 24 - 5 * more, right = x + S * WIDE, room = 45 - Math.max(0, bodyMore('dial', body)), top = -Math.min(14 + 14 * CAP, Math.sqrt(Math.max(0, room * room - right * right)));
    return [200 + x, 70 + top + S * CAP, S];
}
function letter(cv, f, col, foot) {
    if (!f.mode) return;
    const q = letterAt(f.look, f.letter, foot, f.tall, f.body);
    cv.text(f.mode, q[0], q[1], q[2], withAlpha(col, 0.85), 'left', 'bold');
}

/* ---- arc ---- */
const A = { cx: 200, cy: 372, span: 27, l0: 352, l1: 368, b0: 325, b1: 343, rim: 3 };
const AM = { r0: 314, r1: 320, span: 25 };
const AC = { amber: '#f2a81d', red: '#e3262a', rim: '#f4f4f4', fill: '#bcd6e8', unlit: '#5d6b74', warn: '#f2b81d', zone: '#e3262a' };
const aPt = (a, r) => [A.cx + r * Math.sin(a * Math.PI / 180), A.cy - r * Math.cos(a * Math.PI / 180)];
function cbox(cv, cx, cy, a0, a1, r0, r1, c, w) {
    if (!w) { cv.arc(cx, cy, r0, r1, a0, a1, c); return; }
    const da = (w / r1) * 180 / Math.PI;
    cv.arc(cx, cy, r1 - w, r1, a0, a1, c); cv.arc(cx, cy, r0, r0 + w, a0, a1, c);
    cv.arc(cx, cy, r0, r1, a0, a0 + da, c); cv.arc(cx, cy, r0, r1, a1 - da, a1, c);
}
/* the power meter as a ring from angle a0 to a1, radii r0..r1; its zero tick t0..t1 */
function ringMeter(cv, cx, cy, r0, r1, a0, a1, t0, t1, bar, c, layer) {
    const az = a0 + (a1 - a0) * (-bar.lo) / (bar.hi - bar.lo);
    if (layer !== 'fg') {
        cbox(cv, cx, cy, a0, a1, r0, r1, c.line, 1.1);
        cv.arc(cx, cy, t0, t1, az - 1.5 * 60 / r1, az + 1.5 * 60 / r1, c.tick);
    }
    if (layer === 'bg' || !isNum(bar.v)) return;
    const k = clamp(bar.v < 0 ? bar.v / bar.lo : bar.v / bar.hi, 0, 1);
    if (k > 0.01) cv.arc(cx, cy, r0, r1, bar.v < 0 ? az - (az - a0) * k : az, bar.v < 0 ? az : az + (a1 - az) * k, bar.v < 0 ? c.low : bar.v >= 0.85 * bar.hi ? c.warm : c.fill);
}
function drawArc(cv, f, layer) {
    const cue = f.cue, bg = layer !== 'fg', fg = layer !== 'bg', R = (r) => -A.span + 2 * A.span * clamp(r / f.max, 0, 1), warn = Math.max(0, f.redline - 500), b0 = A.b0 - bodyMore('arc', f.body);
    if (f.lights) {
        const n = 8, gap = 1.3, step = 2 * A.span / n, lit = cue.flash || cue.full ? n : Math.ceil(counted(f) * (n - 1)), top = A.l0 + (A.l1 - A.l0) * f.tall;
        for (let i = 0; i < n; i++) {
            const a0 = -A.span + i * step + gap / 2, a1 = a0 + step - gap, col = f.lightLook === 'race' ? lightCol('race', i / (n - 1)) : i >= n - 2 ? AC.red : AC.amber;
            if (bg) cbox(cv, A.cx, A.cy, a0, a1, A.l0, top, withAlpha(col, 0.85), 1.6);
            if (fg && i < lit && (!cue.flash || f.blink)) cbox(cv, A.cx, A.cy, a0, a1, A.l0, top, cue.flash ? flashCol(f, AC.red) : col, 0);
        }
    }
    if (bg) {
        cv.arc(A.cx, A.cy, b0, A.b1, R(0), R(warn), withAlpha(AC.unlit, 0.9));
        cv.arc(A.cx, A.cy, b0, A.b1, R(warn), R(f.redline), withAlpha(AC.warn, 0.55));
        cv.arc(A.cx, A.cy, b0, A.b1, R(f.redline), R(f.max), withAlpha(AC.zone, 0.55));
    }
    if (fg && turning(f)) {
        const top = Math.min(f.rpm, f.max), one = cue.limiter ? (f.blink ? AC.zone : withAlpha(AC.zone, 0.4)) : null;
        cv.arc(A.cx, A.cy, b0, A.b1, R(0), R(Math.min(top, warn)), one || AC.fill);
        if (top > warn) cv.arc(A.cx, A.cy, b0, A.b1, R(warn), R(Math.min(top, f.redline)), one || AC.warn);
        if (top > f.redline) cv.arc(A.cx, A.cy, b0, A.b1, R(f.redline), R(top), one || AC.zone);
    }
    if (bg) {
        cv.arc(A.cx, A.cy, A.b1, A.b1 + A.rim, R(0) - 0.4, R(f.max) + 0.4, AC.rim);
        for (let r = 1000; r < f.max; r += 1000) { const p = aPt(R(r), A.b1), q = aPt(R(r), b0 + 6); cv.line(p[0], p[1], q[0], q[1], 1.6, AC.rim); }
    }
    if (fg && peaked(f)) { const a = R(f.peak), p = aPt(a, A.b1 + A.rim), q = aPt(a, b0); cv.line(p[0], p[1], q[0], q[1], 2.4, COL.text); }
    meter(cv, f, layer);
    if (!fg) return;
    if (f.gear) cv.text(f.gear, A.cx, 124, 62 * f.gearSize, cue.limiter && f.blink ? AC.red : AC.rim, 'center', 'gear');
    letter(cv, f, AC.rim);
}

/* ---- ramp: one thick rail, a rounded tab hanging from it every 1,000 rpm, the revs a band under it up to a red needle; the red zone a thin line ahead of it ---- */
// the rail's top edge: from (x0, y0) up to the knee (kx, ky), then flat to x1; rt the rail, ft the band under it,
// kr the knee's radius
// (the climb a little short of 2,000 rpm, so the 2 sits under the flat clear of it, as on the G80)
// rt: where the band starts under the rail's top edge (the rail 2.4 px, then a 0.9 px gap, as on the glass)
const RP = { x0: 38, y0: 72, kx: 90, ky: 22, x1: 372, rt: 4.4, ft: 9, kr: 44 };
const RC = { line: '#f4f1e6', fill: '#f4f1e6', yellow: '#ffd84a', red: '#ff4636', text: '#f4f1e6' };
// the lights over the flat part: 8 bars (the last twice as wide), leaning right by slant
const RL = { x0: 121, x1: 372, y0: 3.5, y1: 18.5, gap: 3, slant: 10, n: 8 };
/** The rail's path (points, their normals pointing under it, the length to each), worked out once. */
const RPATH = (() => {
    const P0 = [RP.x0, RP.y0], K = [RP.kx, RP.ky], E = [RP.x1, RP.ky];
    const cl = Math.hypot(K[0] - P0[0], K[1] - P0[1]), u = [(K[0] - P0[0]) / cl, (K[1] - P0[1]) / cl];
    const turn = Math.acos(u[0]), dk = RP.kr * Math.tan(turn / 2);
    const T1 = [K[0] - u[0] * dk, K[1] - u[1] * dk], C = [K[0] + dk, K[1] + RP.kr];
    const pts = [P0, T1];
    const a0 = Math.atan2(T1[1] - C[1], T1[0] - C[0]), a1 = -Math.PI / 2, N = 16;
    for (let i = 1; i <= N; i++) { const a = a0 + (a1 - a0) * i / N; pts.push([C[0] + RP.kr * Math.cos(a), C[1] + RP.kr * Math.sin(a)]); }
    pts.push(E);
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    // a segment's normal (-ty, tx) points under the rail; a point's is the mean of its segments'
    const segN = [];
    for (let i = 1; i < pts.length; i++) { const l = len[i] - len[i - 1]; segN.push([-(pts[i][1] - pts[i - 1][1]) / l, (pts[i][0] - pts[i - 1][0]) / l]); }
    const ptN = pts.map((p, i) => {
        const a = segN[Math.max(0, i - 1)], b = segN[Math.min(segN.length - 1, i)], m = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
        return [(a[0] + b[0]) / m, (a[1] + b[1]) / m];
    });
    // knee: half way round the bend (the meter's zero)
    return { pts: pts, len: len, segN: segN, ptN: ptN, all: len[len.length - 1], knee: (len[1] + len[N + 1]) / 2 };
})();
const rS = (rpm, max) => clamp(rpm / max, 0, 1) * RPATH.all;
/** The point s px along the rail and the normal there: [x, y, nx, ny]. */
function rAtS(s) {
    const L = RPATH.len;
    let i = 1;
    while (i < L.length - 1 && L[i] < s) i++;
    const a = RPATH.pts[i - 1], b = RPATH.pts[i], k = clamp((s - L[i - 1]) / ((L[i] - L[i - 1]) || 1), 0, 1), n = RPATH.segN[i - 1];
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, n[0], n[1]];
}
const off = (p, d) => [p[0] + p[2] * d, p[1] + p[3] * d];
/** The strip between d0 and d1 px under the rail from s0 to s1 px along it, as quads (bent round the knee). */
function rStrip(cv, s0, s1, d0, d1, c) {
    if (s1 - s0 < 0.3) return;
    const pts = [rAtS(s0)];
    RPATH.len.forEach((l, i) => { if (l > s0 + 0.01 && l < s1 - 0.01) { const p = RPATH.pts[i], n = RPATH.ptN[i]; pts.push([p[0], p[1], n[0], n[1]]); } });
    pts.push(rAtS(s1));
    // (each quad reaches 0.4 px past an inner joint into the next: no hairline seams fanning round the knee)
    const ext = (p, q, k) => { const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; return [p[0] + dx / l * k, p[1] + dy / l * k, p[2], p[3]]; };
    for (let i = 1; i < pts.length; i++) {
        const a = i > 1 ? ext(pts[i - 1], pts[i], -0.4) : pts[i - 1], b = i < pts.length - 1 ? ext(pts[i], pts[i - 1], -0.4) : pts[i];
        cv.quad([off(a, d0), off(b, d0), off(b, d1), off(a, d1)], c);
    }
}
/** A short stroke across the band at s (from d0 to d1 px under the rail). */
function rTick(cv, s, d0, d1, w, c) { const p = rAtS(s), a = off(p, d0), b = off(p, d1); cv.line(a[0], a[1], b[0], b[1], w, c); }
/*
 * The rail and band as on the G80's glass: a solid rail along the top; at every 1,000 rpm (and at each end) a small
 * rounded tab hangs from it (straight sides, a round bottom, soft shoulders); under it a hairline gap, then the band
 * (the revs). The gap runs round each tab and on down to the band's bottom as the split, so the dark line reads as a
 * U with a stem under it. At the numbered marks (0, 2, 4, 6, 8) a small V is cut into the rail's top over the tab (the
 * hollow); the 1,000s between have no V and a slightly narrower tab.
 * RD: the rail's thickness; the tab's half-width (numbered, between), bottom corners' radius, depth under the rail and
 * shoulder radius;
 * the V's half-width and depth; the gap; the split's half-width.
 */
const RD = { rt: 3.4, uw: 2.7, uwOdd: 2.1, rb: 1.5, td: 4.8, rf: 0.3, vw: 1.5, vd: 3.0, endVw: 2.2, endVd: 5.0, endIn: 3.6, gap: 1.0, split: 0.55 };
/* the band's depth and the tabs' with the height m of the whole; what was worked out for another height is dropped */
const TD = RD.td, ENDVD = RD.endVd, FT = RP.ft;
let bodyNow = 1;
function rBody(m) {
    if (m === bodyNow) return;
    bodyNow = m; gaps.n = 0;
    RP.ft = FT + bodyMore('ramp', m); RD.td = TD * m; RD.endVd = ENDVD * m;
}
const RW = RD.uw + RD.rf;     // a numbered tab's half-width with its shoulders (the widest)
/** The marks along the rail: { s (px), big (numbered: a V and the wider tab) }, one every 1,000 rpm and one at each end. */
const marks = {};
const rMarks = (max) => marks[max] || (marks[max] = marksOf(max));
function marksOf(max) {
    // (the ends' marks far enough in that the cup's outer arm keeps some weight)
    const lab = max <= 9000 ? 2000 : 3000, m = [{ s: RD.endIn, big: true, end: true }];
    for (let r = 1000; r < max; r += 1000) m.push({ s: rS(r, max), big: r % lab === 0 });
    m.push({ s: RPATH.all - RD.endIn, big: true, end: true });
    return m;
}
/** A mark's tab half-width (to its walls): the ends' reach flush to the rail's end, the numbered ones wider than the rest. */
const uwOf = (m) => (m.end ? RD.endIn : m.big ? RD.uw : RD.uwOdd);
const reachOf = (m) => uwOf(m) + RD.rf;
/** How far mark m's tab reaches under the rail at t px from its middle: the round bottom, the straight sides, the shoulders. */
function rTab(t, m) {
    const a = Math.abs(t), uw = uwOf(m), w = uw + RD.rf;
    if (a <= uw - RD.rb) return RD.td;
    if (a <= uw) { const k = a - (uw - RD.rb); return RD.td - RD.rb + Math.sqrt(RD.rb * RD.rb - k * k); }
    if (a < w) return RD.rf - Math.sqrt(Math.max(0, RD.rf * RD.rf - (w - a) * (w - a)));
    return 0;
}
/** The V cut into the rail's top at t px from a numbered mark's middle (0 beyond it). */
// (soft: a cosine dip; at the ends a deep cup cut down through the tab, so the line ends in an open V / U)
const rVee = (t, m) => { const w = m.end ? RD.endVw : RD.vw, d = m.end ? RD.endVd : RD.vd; return Math.abs(t) < w ? d * (1 + Math.cos(Math.PI * t / w)) / 2 : 0; };
/** The tabs grown by the gap: where the band's top must stay (px under the rail's bottom) at s. */
// the same places are asked for at every picture: kept, to 0.02 px, for the marks of one scale's end
const gaps = { n: 0, at: {} };
function rTabGap(ms, s) {
    if (gaps.n !== ms.length) { gaps.n = ms.length; gaps.at = {}; }
    const k = Math.round(s * 50);
    if (gaps.at[k] === undefined) gaps.at[k] = gapAt(ms, k / 50);
    return gaps.at[k];
}
function gapAt(ms, s) {
    let best = 0;
    ms.forEach((m) => {
        if (Math.abs(s - m.s) > reachOf(m) + RD.gap) return;
        for (let k = -4; k <= 4; k++) { const du = RD.gap * k / 4; best = Math.max(best, rTab(s - m.s + du, m) + Math.sqrt(RD.gap * RD.gap - du * du) - RD.gap); }
    });
    return best;
}
/** The points s0..s1 along the rail to draw through: its bends, and every 0.4 px across a tab. */
function rSamples(cv, ms, s0, s1) {
    const ss = [s0, s1];
    RPATH.len.forEach((l) => { if (l > s0 && l < s1) ss.push(l); });
    ms.forEach((m) => {
        for (let v = Math.max(s0, m.s - reachOf(m) - RD.gap); v <= Math.min(s1, m.s + reachOf(m) + RD.gap); v += cv.fill ? 0.4 : 0.7) ss.push(v);
        const uw = uwOf(m), end = reachOf(m) + RD.gap;
        [-end, end].forEach((d) => { if (m.s + d > s0 && m.s + d < s1) ss.push(m.s + d); });
        [-uw - 0.02, -uw + 0.02, uw - 0.02, uw + 0.02].forEach((d) => { if (m.s + d > s0 && m.s + d < s1) ss.push(m.s + d); });
    });
    return ss.sort((p, q) => p - q).filter((v, i, a) => i === 0 || v - a[i - 1] > 0.05);
}
/** The point d px under the rail at s, with the path's own normal at its bends (a smooth offset round the knee). */
function rPt(v, d) {
    const i = RPATH.len.findIndex((l) => Math.abs(l - v) < 1e-6);
    if (i < 0) return off(rAtS(v), d);
    const p = RPATH.pts[i], n = RPATH.ptN[i];
    return [p[0] + n[0] * d, p[1] + n[1] * d];
}
/**
 * The shape between d0(s) and d1(s) for the samples ss, as ONE polygon (canvas fill): pieces drawn side by side
 * left hairline seams, and where they met a gap, a faint line across it. Quads where a canvas has no fill.
 */
function rShape(cv, ss, d0, d1, c) {
    // (rNPt: the normal turns smoothly round the knee, so the rail, tabs and band end step nowhere as it bends)
    const top = ss.map((v) => rNPt(v, Math.min(d0(v), d1(v) - 0.05))), bot = ss.map((v) => rNPt(v, d1(v)));
    if (cv.fill) { cv.fill(top.concat(bot.reverse()), c); return; }
    // each piece begins a little inside the one before it: no seams
    const back = (v, d) => rNPt(Math.max(ss[0], v - 0.6), d);
    for (let k = 1; k < ss.length; k++) cv.quad([back(ss[k - 1], Math.min(d0(ss[k - 1]), d1(ss[k - 1]) - 0.05)), top[k], bot[k], back(ss[k - 1], d1(ss[k - 1]))], c);
}
const veeAt = (ms) => { const big = ms.filter((m) => m.big); return (v) => big.reduce((a, m) => Math.max(a, rVee(v - m.s, m)), 0); };
function rRail(cv, max, c) {
    const ms = rMarks(max), vee = veeAt(ms);
    // the rail with its tabs, one shape: its top cut into a V at the numbered marks (a cup at the ends), its bottom
    // hanging into a tab at every mark
    const tab = (v) => ms.reduce((a, m) => Math.max(a, rTab(v - m.s, m)), 0);
    rShape(cv, rSamples(cv, ms, 0, RPATH.all), vee, (v) => RD.rt + tab(v), c);
}
/*
 * The needle from s0 to s1 (2.0.35): the band's own shape (one piece: not split at a mark's middle, see rNeedle), down
 * to the band's bottom, its top the band's top (rTabGap: the tab grown by the gap, the same rounded corner, the same depth under the
 * tab, full height right up to where the band's corner rounds off; no early dip). One guard so it never leaves a sliver:
 * a morphological opening by a NEEDLE_OPEN px wide flat bar (or the piece's own width, if narrower) along the rail
 * (erode, then dilate): a full-height part narrower than that, a hair beside a tab's wall, is trimmed down to the band's
 * curve under it. The curve is fixed to the rail (a grid at whole multiples
 * of NEEDLE_H), so as the revs move the needle slides along it and only its ends change. Its outline is offset along a
 * normal that turns smoothly round the knee (rNPt), so it doesn't fold where the knee's polygon bends.
 */
const NEEDLE_OPEN = 1, NEEDLE_STEPS = 4, NEEDLE_H = 0.2;       // Redline: 8 and 0.05, five times the work for no pixel one sees
// the knee's normals at its vertices: radial inside the arc, the climb's and the flat's at its two ends
const RVN = RPATH.pts.map((p, i) => (i === 1 ? RPATH.segN[0] : i === RPATH.pts.length - 2 ? RPATH.segN[RPATH.segN.length - 1] : RPATH.ptN[i]));
/** The point d px under the rail at s, its normal blended along each of the knee's segments (no seam at its bends). */
function rNPt(s, d) {
    const L = RPATH.len, last = L.length - 1;
    let i = 1;
    while (i < last && L[i] < s) i++;
    const a = RPATH.pts[i - 1], b = RPATH.pts[i], k = clamp((s - L[i - 1]) / ((L[i] - L[i - 1]) || 1), 0, 1);
    let n = RPATH.segN[i - 1];
    if (i > 1 && i < last) { const p = RVN[i - 1], q = RVN[i], x = p[0] + (q[0] - p[0]) * k, y = p[1] + (q[1] - p[1]) * k, m = Math.hypot(x, y); n = [x / m, y / m]; }
    return [a[0] + (b[0] - a[0]) * k + n[0] * d, a[1] + (b[1] - a[1]) * k + n[1] * d];
}
function rNeedle(cv, s0, s1, max, c) {
    // (the app's picture: a plain bar)
    if (!cv.fill) { rStrip(cv, s0, s1, RD.rt + RD.gap, RP.rt + RP.ft, c); return; }
    // one piece, over a mark's middle too: split there as the band is, the two halves (~0.6 px each) all but vanished
    // at 1x as the revs crossed it. Clear of the end marks' tabs as the band is
    const all = rMarks(max), pcs = [];
    const a = Math.max(s0, all[0].s + reachOf(all[0]) + RD.gap), b = Math.min(s1, all[all.length - 1].s - reachOf(all[all.length - 1]) - RD.gap);
    if (b - a > 0.01) pcs.push([a, b]);
    // (the trim's width never more than the widest piece: with the split in the middle, two thin halves both stay)
    const open = Math.min(NEEDLE_OPEN, pcs.reduce((w, p) => Math.max(w, p[1] - p[0]), 0));
    pcs.forEach((p) => rNeedlePiece(cv, all, p[0], p[1], open, c));
}
function rNeedlePiece(cv, all, s0, s1, open, c) {
    const ms = all.filter((m) => Math.abs(m.s - (s0 + s1) / 2) < reachOf(m) + RD.gap + 4);
    const D1 = RP.rt + RP.ft, base = RD.rt + RD.gap, h = NEEDLE_H;
    // the band's clearance at u (on the grid, linear between)
    const i0 = Math.floor(s0 / h), n = Math.ceil(s1 / h) - i0 + 1, g = new Float64Array(n);
    if (ms.length) for (let i = 0; i < n; i++) g[i] = rTabGap(ms, (i0 + i) * h);
    const P = (u) => { const x = u / h - i0, i = clamp(Math.floor(x), 0, n - 2), k = x - i; return g[i] + (g[i + 1] - g[i]) * k; };
    // the grid points strictly inside (a, b)
    const inside = (a, b) => { const o = []; for (let i = Math.floor(a / h) + 1; i * h < b - 1e-9; i++) o.push(i * h); return o; };
    if (s1 - s0 < open / NEEDLE_STEPS) return;
    const ss = [s0].concat(inside(s0, s1), [s1]), d = ss.map(() => 0);
    // the opening by a bar L wide: erode (the deepest top under the bar, wherever it sits inside the piece), then
    // dilate (at each point the shallowest of the bars covering it). Averaged over NEEDLE_STEPS widths up to
    // NEEDLE_OPEN, so a hair is trimmed in step with its width (a w px wide part keeps w / NEEDLE_OPEN of its extra
    // height) rather than all at once: no jump as it narrows.
    for (let st = 1; st <= NEEDLE_STEPS; st++) {
        // (a bar wider than the piece fits nowhere: the opening leaves none of it, so a piece narrower than
        // NEEDLE_OPEN, a hair beside a mark's split, is only w / NEEDLE_OPEN of its height and grows as it widens)
        const L = open * st / NEEDLE_STEPS;
        if (L > s1 - s0 + 1e-9) { ss.forEach((v, j) => { d[j] += (D1 - base) / NEEDLE_STEPS; }); continue; }
        const bars = [s0].concat(inside(s0, s1 - L), [s1 - L]).map((a) => {
            let e = Math.max(P(a), P(a + L));
            inside(a, a + L).forEach((u) => { e = Math.max(e, P(u)); });
            return [a, e];
        });
        ss.forEach((v, j) => {
            let t = Infinity;
            bars.forEach((b) => { if (b[0] <= v + 1e-9 && v <= b[0] + L + 1e-9) t = Math.min(t, b[1]); });
            d[j] += (t === Infinity ? P(v) : t) / NEEDLE_STEPS;
        });
    }
    const tp = ss.map((v, j) => rNPt(v, Math.min(D1, base + d[j]))), bt = ss.map((v) => rNPt(v, D1));
    cv.fill(tp.concat(bt.reverse()), c);
}
/**
 * The band from s0 to s1 (the revs), split at each mark; its top keeps the gap to the rail
 * and round each tab, so nothing drawn with it touches the rail or a tab.
 */
function rBand(cv, s0, s1, max, c) {
    const ms = rMarks(max), D1 = RP.rt + RP.ft, top = (v) => Math.min(D1, RD.rt + RD.gap + rTabGap(ms, v));
    for (let i = 0; i < ms.length - 1; i++) {
        // (the ends' tabs: the band starts and stops clear of them)
        const a = Math.max(s0, i === 0 ? ms[0].s + reachOf(ms[0]) + RD.gap : ms[i].s + RD.split);
        const b = Math.min(s1, i === ms.length - 2 ? ms[i + 1].s - reachOf(ms[i + 1]) - RD.gap : ms[i + 1].s - RD.split);
        // (b is clear of the end cup's tab as it was of its old place)
        if (b > a) rShape(cv, rSamples(cv, ms, a, b), top, () => D1, c);
    }
}

/*
 * The squared strokes of the G80's look, for the numbers under the rail and for the gear: as Redline draws them (hud-m.js sqGlyph, sqText). h high, 1.15 times as
 * wide, a 1 narrower; every text of cardata.js gearText has its shape here: P R N D and the digits.
 */
const SQ = { 0: 'abcdef', 1: '', 2: 'abged', 3: 'abgcd', 4: 'g', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abfgcd', P: 'abfge', N: 'efbc', R: 'abfge', D: 'abcdef' };
const sqWide = (ch, h) => h * (ch === '1' ? 0.55 : 1.15);
function sqGlyph(cv, ch, x, y, h, c) {
    const w = sqWide(ch, h), t = Math.max(1.9, h * 0.25), hh = h / 2, D = ch === 'D';
    if (ch === '1') { cv.fillRect(x + w - t, y, t, h, c); cv.fillRect(x + w * 0.15, y, w * 0.85, t, c); return; }
    const R = {
        a: [x, y, w, t], g: [x, y + hh - t / 2, w, t], d: [x, y + h - t, w, t],
        f: [x, y, t, hh + t / 2], b: [x + w - t, y, t, hh + t / 2], e: [x, y + hh - t / 2, t, hh + t / 2], c: [x + w - t, y + hh - t / 2, t, hh + t / 2],
    };
    // D: its corners on the right are cut, a 0 has them
    if (D) { R.a = [x, y, w - t, t]; R.d = [x, y + h - t, w - t, t]; R.b = [x + w - t, y + t, t, hh]; R.c = [x + w - t, y + hh - t / 2, t, hh - t / 2]; }
    for (const k of SQ[ch]) cv.fillRect(R[k][0], R[k][1], R[k][2], R[k][3], c);
    if (D) {
        cv.quad([[x + w - t, y], [x + w, y + t], [x + w - t, y + t]], c);
        cv.quad([[x + w - t, y + h - t], [x + w, y + h - t], [x + w - t, y + h]], c);
    }
    const slant = (x0, y0, x1, y1) => cv.quad([[x0, y0], [x0 + t * 1.1, y0], [x1, y1], [x1 - t * 1.1, y1]], c);
    if (ch === 'N') slant(x + t * 0.4, y, x + w - t * 0.4, y + h);
    if (ch === 'R') slant(x + w * 0.35, y + hh, x + w + t * 0.45, y + h);
    if (ch !== '4') return;
    const sx = x + w * 0.8 - t;     // the 4's stem, its bar running past it, a slant down to the bar's left end
    cv.fillRect(sx, y, t, h, c);
    cv.quad([[sx - t * 0.9, y], [sx + t * 0.6, y], [x + t * 1.6, y + hh - t / 2], [x, y + hh - t / 2]], c);
}
/* its middle at cx, its top at y */
function sqText(cv, str, cx, y, h, c) {
    const list = str.split('').filter((ch) => SQ[ch] !== undefined), gap = h * 0.22;
    let x = cx - (list.reduce((a, ch) => a + sqWide(ch, h) + gap, -gap)) / 2;
    list.forEach((ch) => { sqGlyph(cv, ch, x, y, h, c); x += sqWide(ch, h) + gap; });
}

/* the ramp's power meter: a strip under the band, its zero at the knee, recovery down the climb, power along the flat */
// 3 px, a 3 px gap under the band (closer it read as a second rev band)
const RM = { gap: 3, h: 3, start: 0.14 };
function rampMeter(cv, bar, layer) {
    const zero = RPATH.knee, s0 = zero * RM.start, end = RPATH.all, d0 = RP.rt + RP.ft + RM.gap, d1 = d0 + RM.h;
    if (layer !== 'fg') {
        rStrip(cv, s0, end, d0, d1, withAlpha(RC.line, 0.25));
        // the zero: a short mark across the strip at the knee
        rTick(cv, zero, d0 - 1.5, d1 + 1.5, 1.6, RC.line);
    }
    if (layer === 'bg' || !isNum(bar.v)) return;
    const lo = isNum(bar.lo) && bar.lo < 0 ? bar.lo : -1, hi = isNum(bar.hi) && bar.hi > 0 ? bar.hi : 1;
    if (bar.v < 0) { const k = clamp(bar.v / lo, 0, 1); if (k > 0.01) rStrip(cv, zero - (zero - s0) * k, zero, d0, d1, COL.low); }
    else if (bar.v > 0) { const k = clamp(bar.v / hi, 0, 1); if (k > 0.01) rStrip(cv, zero, zero + (end - zero) * k, d0, d1, bar.v >= 0.85 * hi ? RC.yellow : RC.fill); }
}
/** The 8 bars' corners (bottom left first); the last twice as wide. m: how high they are, 1: as in Redline; they grow up from the rail, the row as wide as ever, a low one less slanted. */
const barTop = (m) => RL.y1 - (RL.y1 - RL.y0) * m;
function rBars(m) {
    const slant = RL.slant * m, top = barTop(m), unit = (RL.x1 - RL.x0 - slant - (RL.n - 1) * RL.gap) / (RL.n + 1), out = [];
    let x = RL.x0;
    for (let i = 0; i < RL.n; i++) {
        const w = i === RL.n - 1 ? 2 * unit : unit;
        out.push([[x, RL.y1], [x + w, RL.y1], [x + w + slant, top], [x + slant, top]]);
        x += w + RL.gap;
    }
    return out;
}
/* the top edge of the lights m times as high, in a look where they may stand over all else; null: they never do */
const lightsTop = (look, m) => (look === 'ramp' ? barTop(m) : look === 'arc' ? A.cy - A.l0 - (A.l1 - A.l0) * m : null);
/* how far what hangs lowest on the ramp, its 0 or the gear, goes down under its usual foot: with the numbers' size and place (up) and the gear's size, which keeps its top */
const GEAR = 27;
const rampDeeper = (up, gear) => Math.max(0, Math.max(0, -up) - 4, GEAR * (gear - 1) - 2);
/* how far the gear and what stands under the rail go down with the power meter and larger numbers */
const rampDown = (room, digits, body) => (room ? 5 : 0) + bodyMore('ramp', body) + Math.max(0, 10 * (digits - 1));
function drawRamp(cv, f, layer) {
    const cue = f.cue, bg = layer !== 'fg', fg = layer !== 'bg', max = f.max, dn = f.room ? 5 : 0;
    rBody(f.body);
    if (bg) {
        rRail(cv, max, RC.line);
        const lab = max <= 9000 ? 2000 : 3000;
        for (let r = 0; r <= max; r += lab) {
            const p = rAtS(rS(r, max));
            if (r / 1000 < 10) sqText(cv, String(r / 1000), p[0], r === 0 ? p[1] + 8 + dn - f.up + Math.max(0, bodyMore('ramp', f.body)) : RP.ky + RP.rt + RP.ft + 4 + dn - f.up, 10 * f.digits, RC.text);
        }
    }
    if (fg && turning(f)) {
        const st = rS(f.rpm, max), NW = 2.4, NG = 1.0;
        rBand(cv, 0, st - NW - NG, max, RC.fill);
        if (st > NW) rNeedle(cv, st - NW, st, max, RC.red);
    }
    if (fg) {
        // the red zone: a yellow dash and dot, then a thin red line into the last cup; only ahead of the needle and clear of the tabs
        const zs = rS(f.redline, max), zm = RP.rt + Math.min(2, RP.ft / 2), from = turning(f) ? rS(f.rpm, max) + 0.8 : -Infinity, tabs = rMarks(max);
        const zOf = (m) => (m.end ? uwOf(m) : reachOf(m) + RD.gap);
        const seg = (a, b, col) => {
            let v = Math.max(a, from);
            tabs.filter((m) => m.s + zOf(m) > v && m.s - zOf(m) < b).forEach((m) => {
                const z = zOf(m);
                if (m.s - z > v) rStrip(cv, v, m.s - z, zm - 0.8, zm + 0.8, col);
                v = Math.max(v, m.s + z);
            });
            if (b > v) rStrip(cv, v, b, zm - 0.8, zm + 0.8, col);
        };
        if (zs < RPATH.all - 6) { seg(zs + 3, RPATH.all, RC.red); seg(zs - 12, zs - 6, RC.yellow); seg(zs - 3.5, zs - 1.5, RC.yellow); }
    }
    if (fg && peaked(f)) rTick(cv, rS(f.peak, max), RP.rt, RP.rt + RP.ft, 2.2, COL.text);
    // the lights: not there until the count begins, then those not lit as outlines
    if (fg && f.lights && ((isNum(f.now) && f.now >= cue.from) || cue.flash || cue.full)) {
        const lit = cue.flash ? (f.blink ? RL.n : 0) : Math.max(1, Math.ceil(counted(f) * RL.n));
        rBars(f.tall).forEach((q, i) => {
            const red = i >= RL.n - 2;
            if (i < lit) cv.quad(q, cue.flash ? flashCol(f, RC.red) : f.lightLook === 'race' ? lightCol('race', i / (RL.n - 1)) : red ? RC.red : RC.yellow);
            else cv.polyline(q.concat([q[0]]), 1, red ? withAlpha(RC.red, 0.6) : withAlpha(RC.line, 0.5));
        });
    }
    meter(cv, f, layer);
    if (!fg) return;
    const foot = RP.y0 + 18 + rampDown(f.room, f.digits, f.body);
    if (f.gear) sqText(cv, f.gear, 113, foot - GEAR, GEAR * f.gearSize, cue.limiter && f.blink ? RC.red : RC.text);
    letter(cv, f, RC.text, foot);
}

/* ---- dial ---- */
const D = { cx: 200, cy: 70, r0: 50, r1: 60, a0: -125, a1: 110 };
const DM = { r0: 64, r1: 70 };
const DC = { green: '#a6d64a', orange: '#ff8a2e', red: '#f0313a', text: '#ff8a2e' };
function drawDial(cv, f, layer) {
    const cue = f.cue, bg = layer !== 'fg', fg = layer !== 'bg', max = f.max, step = 250, r0 = D.r0 - bodyMore('dial', f.body), warn = Math.max(0, f.redline - 1000);
    const ang = (r) => D.a0 + (D.a1 - D.a0) * clamp(r / max, 0, 1), gapOf = (r) => ((r + step) % 1000 === 0 ? 0.9 : 0);
    const Z = f.lightLook === 'race' ? [COL.low, COL.high, COL.blue] : [DC.green, DC.orange, DC.red], zone = (r) => (r >= f.redline ? Z[2] : r >= warn ? Z[1] : Z[0]);
    if (bg) for (let r = 0; r < max; r += step) cv.arc(D.cx, D.cy, r0, D.r1, ang(r), ang(r + step) - gapOf(r), withAlpha(zone(r), 0.22));
    if (fg && turning(f) && !(cue.flash && !f.blink)) {
        const top = Math.min(f.rpm, max);
        for (let r = 0; r < top; r += step) cv.arc(D.cx, D.cy, r0, D.r1, ang(r), ang(Math.min(top, r + step)) - (r + step <= top ? gapOf(r) : 0), cue.flash ? flashCol(f, DC.red) : zone(r));
    }
    if (fg && peaked(f)) cv.arc(D.cx, D.cy, r0 - 3, f.power ? D.r1 : D.r1 + 3, ang(f.peak) - 0.8, ang(f.peak) + 0.8, COL.text);
    meter(cv, f, layer);
    if (!fg) return;
    if (f.gear) cv.text(f.gear, D.cx, D.cy + 20 * f.gearSize, 56 * f.gearSize, cue.limiter && f.blink ? DC.red : DC.text, 'center', 'gear');
    letter(cv, f, DC.text);
}

/* ---- wings ---- */
/* the bar's slanted pieces of 500 rpm, a mark over it at the shift point and at the redline */
function drawBar(cv, f, layer) {
    const bg = layer !== 'fg', fg = layer !== 'bg', cue = f.cue, y = 92, h = 32 * f.body, slant = 10 * Math.min(1, f.body), X = (r) => clamp(r / f.max, 0, 1) * (W - 10);
    const seg = (a, b, c) => {
        const xa = X(a) + 2, xb = X(b) - 2;
        if (xb > xa) cv.quad([[xa + slant, y], [xb + slant, y], [xb, y + h], [xa, y + h]], c);
    };
    const mark = (r, c) => cv.fillRect(Math.round(X(r) + slant) - 1, 84, 3, 6, c);
    if (bg) for (let r = 0; r < f.max; r += 500) {
        if (r < f.redline) seg(r, Math.min(f.redline, r + 500), withAlpha(COL.text, 0.12));
        if (r + 500 > f.redline) seg(Math.max(r, f.redline), Math.min(f.max, r + 500), withAlpha(COL.high, 0.4));
    }
    if (!fg) return;
    if (f.shift < f.redline) mark(f.shift, COL.mid);
    mark(f.redline, COL.high);
    const top = turning(f) ? Math.min(f.rpm, f.max) : 0;
    const col = (r) => (cue.limiter ? (f.blink ? COL.high : withAlpha(COL.high, 0.35)) : r + 250 >= f.redline ? COL.high : r + 250 >= f.shift ? COL.mid : COL.low);
    for (let r = 0; r < top; r += 500) seg(r, Math.min(top, r + 500), col(r));
    // a cold engine: from the lowered shift point to the redline faintly yellow
    if (f.cold) for (let r = Math.floor(f.shift / 500) * 500; r < f.redline; r += 500) {
        const a = Math.max(r, f.shift, top), b = Math.min(r + 500, f.redline);
        if (b > a) seg(a, b, withAlpha(COL.mid, 0.3));
    }
    if (peaked(f)) { const x = X(f.peak); cv.line(x + slant, y, x, y + h, 2, COL.text); }
}
/* the power meter under it: 18 slanted pieces, a third of them for recovery */
function drawBarMeter(cv, bar, layer, y) {
    const h = 4, sl = 2, n = 18, nl = clamp(Math.round(n * -bar.lo / (bar.hi - bar.lo)), 1, n - 1), nr = n - nl, stepL = -bar.lo / nl, stepR = bar.hi / nr;
    const X = (v) => clamp((v - bar.lo) / (bar.hi - bar.lo), 0, 1) * (W - 12);
    const seg = (a, b, c) => { const xa = X(a) + 1, xb = X(b) - 1; if (xb > xa) cv.quad([[xa + sl, y], [xb + sl, y], [xb, y + h], [xa, y + h]], c); };
    if (layer !== 'fg') {
        for (let i = 0; i < nl; i++) seg(-stepL * (i + 1), -stepL * i, withAlpha(COL.text, 0.12));
        for (let i = 0; i < nr; i++) seg(stepR * i, stepR * (i + 1), withAlpha(COL.text, 0.12));
        cv.fillRect(X(0) - 0.4, y - 1, 2.8, h + 2, COL.text);
    }
    if (layer === 'bg' || !isNum(bar.v)) return;
    const v = clamp(bar.v, bar.lo, bar.hi), c = v < 0 ? COL.low : v >= 0.85 * bar.hi ? COL.mid : COL.text;
    if (v < 0) for (let i = 0; -stepL * i > v; i++) seg(Math.max(v, -stepL * (i + 1)), -stepL * i, c);
    else for (let i = 0; stepR * i < v; i++) seg(stepR * i, Math.min(v, stepR * (i + 1)), c);
}
function drawWings(cv, f, layer) {
    const cue = f.cue, n = 6;
    if (f.lights) {
        const lit = cue.full ? n : Math.ceil(counted(f) * (n - 1));
        for (let i = 0; i < n; i++) [14 + i * 26, W - 14 - i * 26].forEach((x) => {
            if (layer !== 'fg') cv.circle(x, 30, 8 * f.tall, withAlpha(lightCol(f.lightLook, i / (n - 1)), 0.16));
            const c = cue.flash ? (f.blink ? flashCol(f, COL.high) : null) : i < lit ? lightCol(f.lightLook, i / (n - 1)) : null;
            if (layer !== 'bg' && c) cv.circle(x, 30, 8 * f.tall, c);
        });
    }
    drawBar(cv, f, layer);
    meter(cv, f, layer);
    if (layer === 'bg') return;
    if (f.gear) cv.text(f.gear, W / 2, 70, 72 * f.gearSize, cue.limiter && f.blink ? COL.high : COL.text, 'center', 'gearwings');
    letter(cv, f, COL.text);
}

/* each look's power meter, in the scale or, f.alone, by itself at the same place */
const METERS = {
    ramp: (cv, bar, layer, f) => { rBody(f.body); rampMeter(cv, bar, layer); },
    arc: (cv, bar, layer, f, m) => ringMeter(cv, A.cx, A.cy, AM.r0 - m, AM.r1 - m, -AM.span, AM.span, AM.r0 - 3 - m, AM.r1 + 2 - m, bar, { line: withAlpha(AC.rim, 0.6), tick: AC.rim, low: COL.low, fill: AC.fill, warm: AC.amber }, layer),
    dial: (cv, bar, layer) => ringMeter(cv, D.cx, D.cy, DM.r0, DM.r1, D.a0, D.a1, DM.r0, DM.r1 + 3, bar, { line: withAlpha(DC.text, 0.6), tick: DC.text, low: COL.low, fill: DC.orange, warm: DC.red }, layer),
    wings: (cv, bar, layer, f, m) => drawBarMeter(cv, bar, layer, 126.5 + m),
};
function meter(cv, f, layer) { if (f.power) METERS[f.look](cv, f.power, layer, f, bodyMore(f.look, f.body)); }

const LOOKS = { ramp: drawRamp, arc: drawArc, dial: drawDial, wings: drawWings };
const draw = (cv, f, layer) => (f.alone ? meter : LOOKS[f.look])(cv, f, layer);

function scaled(r, k, ox, oy, dim) {
    const X = (x) => ox + x * k, Y = (y) => oy + y * k, P = (pts) => pts.map((p) => [X(p[0]), Y(p[1])]), b = dim === undefined ? 1 : dim, seen = {};
    // a darker colour, not a see-through one: black is nothing on the glass
    const C = (c) => {
        if (b === 1) return c;
        if (typeof c === 'string' && seen[c]) return seen[c];
        const v = typeof c === 'string' ? withAlpha(c, 1) : c, q = v.map((x, i) => (i < 3 ? Math.round(x * b) : x));
        if (typeof c === 'string') seen[c] = q;
        return q;
    };
    const o = {
        circle: (cx, cy, rad, c) => r.circle(X(cx), Y(cy), rad * k, C(c)),
        arc: (cx, cy, r0, r1, a0, a1, c) => r.arc(X(cx), Y(cy), r0 * k, r1 * k, a0, a1, C(c)),
        fillRect: (x, y, w, h, c) => r.fillRect(X(x), Y(y), w * k, h * k, C(c)),
        quad: (pts, c) => r.quad(P(pts), C(c)),
        polyline: (pts, w, c) => r.polyline(P(pts), w * k, C(c)),
        line: (xa, ya, xb, yb, w, c) => r.line(X(xa), Y(ya), X(xb), Y(yb), w * k, C(c)),
        text: (s, x, y, size, c, align, font) => r.text(s, X(x), Y(y), size * k, C(c), align, font),
    };
    if (r.fill) o.fill = (pts, c) => r.fill(P(pts), C(c));
    return o;
}

module.exports = { W, H, LOOKS: Object.keys(LOOKS), draw, scaled, rampDown, rampDeeper, bodyMore, letterAt, lightsTop };
