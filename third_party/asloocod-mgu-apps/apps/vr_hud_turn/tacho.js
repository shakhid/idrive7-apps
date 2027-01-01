'use strict';
/*
 * tacho.js - the rev scale and the oil and coolant temperatures beside it (the tab "Tachometer"): what is shown, how large and where. tachodraw.js
 * draws the scale; the service (tachorun.js) and the app's picture of the HUD ask here, both with the same file.
 *
 *   on(app)                  -> is the scale switched on
 *   place(app)               -> { x, y, w, h, k, ox, oy }: the scale's picture on the 800 x 480 canvas, and where in it the drawing's own (0, 0) is, k times as large
 *   limits(app, type, oil)   -> { redline, max, shift, cold }, rpm; type: 'diesel' or 'petrol' (what the car says, or null), oil: °C or null
 *   frame(app, s)            -> what tachodraw.js draws; s: { rpm, now (the revs where the scale follows them softly, else rpm), gear, mode, blink, peak, cue, power, type, oil, runs: the engine runs, alone: the power by itself }
 *   temps(app)               -> which temperatures are chosen: of 'oil', 'coolant'
 *   tempsView(app, data, all) -> { parts, box, pad, round, cx, cy, w, h } or null, px, as extras.js viewOf; data: { oil, coolant } °C or null; all: the normal ones too.
 *                             parts: { id, text, tx, S, color, mark: { icon, x, h } or { word, x, size }, markColor, mid }, colours [r, g, b] 0-1
 */
const layout = require('./layout');
const extras = require('./extras');
const { CLEAR } = require('./config');
const drawing = require('./tachodraw');

const W = 800, H = 480;
const LOOKS = drawing.LOOKS;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, usual) => (Number.isInteger(v) ? v : usual);
const share = (v, usual) => num(v, usual) / 100;
const on = (app) => !!app && app.tacho === true;

/* what of tachodraw.js's 400 x 134 a look fills: x0, y0, x1, y1; its middle, which stays where it is whatever is switched on */
const FILLS = { ramp: [22, 2, 376, 94], arc: [28, 2, 372, 127], dial: [124, -4, 276, 116], wings: [0, 8, 400, 133] };
const MID = [200, 65];
const lookOf = (app) => (LOOKS.indexOf(app.tacho_look) >= 0 ? app.tacho_look : 'ramp');
const digitsOf = (app) => (lookOf(app) === 'ramp' ? share(app.tacho_digits, 140) : 1);
/* the battery's power: 'always', 'electric' (only while the engine is off) or 'off' */
const powerOf = (app) => (app.tacho_power === 'electric' || app.tacho_power === 'off' ? app.tacho_power : 'always');
/* the numbers of the ramp higher or lower, in tachodraw.js's px; the gear's size */
const upOf = (app) => (lookOf(app) === 'ramp' ? num(app.tacho_digits_up, 0) / share(app.tacho_scale, 85) : 0);
const gearOf = (app) => share(app.tacho_gear_scale, 100);
const letterOf = (app) => share(app.tacho_mode_scale, 100);
/* the height of the shift lights */
const tallOf = (app) => share(app.tacho_light_tall, 100);
/* the height of the scale itself, and how far under the ramp all goes down with it, with the power meter and larger numbers */
const bodyOf = (app) => share(app.tacho_body, 100);
const lowOf = (app) => drawing.rampDown(powerOf(app) !== 'off', digitsOf(app), bodyOf(app));
const withLetter = (app) => app.tacho_gear !== false && app.tacho_mode !== false;
/* what the look fills with this size of numbers, this height of the lights and this size of the mode's letter, which grows over the top of the wings */
function fillOf(app, look) {
    const d = digitsOf(app) * 5.75, k = share(app.tacho_scale, 85), up = (top, y) => top - Math.max(0, Math.ceil((top - y) * k)) / k;      // higher by whole px: the scale stays where it is
    const high = app.tacho_lights !== false ? drawing.lightsTop(look, Math.max(1, tallOf(app))) : null, top = high === null ? 2 : up(2, high - 1.5);
    if (look === 'ramp') return [Math.min(22, 28 - d), top, Math.max(376, 373 + d), 94];
    if (look === 'arc') return [FILLS.arc[0], top, FILLS.arc[2], FILLS.arc[3]];
    if (look !== 'wings' || !withLetter(app)) return FILLS[look];
    const q = drawing.letterAt(look, letterOf(app), 0, tallOf(app), bodyOf(app));
    return [0, up(8, q[1] - q[2] * 0.72 - 1), 400, 133];
}
function place(app) {
    const k = share(app.tacho_scale, 85), look = lookOf(app), f = fillOf(app, look), more = Math.max(0, drawing.bodyMore(look, bodyOf(app)));
    // room for a higher scale, lower numbers and a larger gear, by whole px too
    const low = look === 'ramp' ? drawing.rampDown(powerOf(app) !== 'off', digitsOf(app), 1) : 0, add = (look === 'ramp' || look === 'wings' ? Math.ceil(more * k) : 0) + (look === 'ramp' ? Math.ceil(drawing.rampDeeper(upOf(app), app.tacho_gear !== false ? gearOf(app) : 1) * k) : 0);
    const w = Math.min(W, Math.ceil((f[2] - f[0]) * k) + 2 * CLEAR), h = Math.min(H, Math.ceil((f[3] + low - f[1]) * k) + add + 2 * CLEAR);
    const left = W / 2 + num(app.tacho_shift, -110) + (f[0] - MID[0]) * k - CLEAR, top = H / 2 - num(app.tacho_up, 80) + (f[1] - MID[1]) * k - CLEAR;
    const x = Math.round(clamp(left, 0, W - w)), y = Math.round(clamp(top, 0, H - h));
    // a scale wider than the HUD: its middle in the middle
    const ox = (w - (f[2] - f[0]) * k) / 2 - f[0] * k, oy = (h - add - (f[3] + low - f[1]) * k) / 2 - f[1] * k;
    return { x, y, w, h, k, ox, oy };
}

/* rpm: what an engine is taken for without a word from the car or the driver. A cold one is spared: from COLD_OIL down to 30 °C the lights come earlier, down to `cold` */
const ENGINES = { petrol: { redline: 7000, cold: 4500 }, diesel: { redline: 5000, cold: 3000 } };
const COLD_OIL = 80, COUNT = 1500;
function limits(app, type, oil) {
    const e = ENGINES[app.tacho_engine] || ENGINES[type] || ENGINES.petrol;
    let redline = num(app.tacho_red, 0) || e.redline;
    const max = num(app.tacho_max, 0) || Math.ceil((redline + 800) / 1000) * 1000;
    redline = Math.min(redline, max);
    let shift = clamp(num(app.tacho_shift_at, 0) || redline - 300, 2000, redline - 150);
    const cold = app.tacho_cold !== false && typeof oil === 'number' && oil < COLD_OIL && shift > e.cold;
    if (cold) shift = Math.round((e.cold + (shift - e.cold) * clamp((oil - 30) / (COLD_OIL - 30), 0, 1)) / 50) * 50;
    return { redline, max, shift, cold };
}

/* s.cue: { from, at, shift, limiter } (tachorun.js); the flashing is the driver's choice, and there is none without the lights */
const POWER = { lo: -40, hi: 80 };
function frame(app, s) {
    const l = limits(app, s.type, s.oil), c = s.cue, lights = app.tacho_lights !== false, up = !!(c.shift || c.limiter), flash = lights && app.tacho_flash !== false;
    const g = app.tacho_gear !== false ? s.gear : null, room = powerOf(app) !== 'off' && s.power !== undefined;
    return { look: lookOf(app), rpm: s.rpm, now: s.now === undefined ? s.rpm : s.now, gear: g, mode: g && app.tacho_mode !== false && ['P', 'R', 'N'].indexOf(s.gear) < 0 ? s.mode : null, redline: l.redline, max: l.max, shift: l.shift, cold: l.cold,
        blink: !!s.blink, peak: app.tacho_peak !== false ? s.peak : 0, lights, lightLook: app.tacho_light_look === 'race' ? 'race' : 'm', cue: { from: c.from, at: c.at, flash: flash && up, limiter: flash && !!c.limiter, full: up && !flash },
        digits: digitsOf(app), up: upOf(app), gearSize: gearOf(app), letter: letterOf(app), tall: tallOf(app), body: bodyOf(app), room, alone: !!s.alone, power: room && !(s.runs && powerOf(app) === 'electric') ? { v: s.power, lo: POWER.lo, hi: POWER.hi } : null };
}

/* an example that shows all there is (the battery's power too, where it is chosen for driving on electricity only), for the app's picture and for "Show on HUD": shortly before the shift point; the temperatures cold where the normal ones are not shown */
const exampleHeat = (app) => (app.temps_hide === false ? { oil: 98, coolant: 92 } : { oil: 64, coolant: 52 });
function example(app, type) {
    const oil = exampleHeat(app).oil, l = limits(app, type, oil), rpm = Math.min(l.redline * 0.84, l.shift - 100);
    return frame(app, { rpm, gear: '4', mode: 'D', blink: true, peak: rpm + 350, cue: { from: l.shift - COUNT, at: l.shift, shift: false, limiter: false }, power: 22, type, oil });
}

/* ---- the temperatures ---- */
/* °C: blue under COOL, yellow up to `warm`, normal, red over `hot` */
const COOL = 60, TEMPS = { oil: { warm: 80, hot: 130 }, coolant: { warm: 70, hot: 112 } };
const TONES = { cold: [0.24, 0.55, 1], warm: [1, 0.76, 0.1], normal: [1, 1, 1], hot: [1, 0.16, 0.16] }, ORANGE = [1, 0.54, 0.18];
const toneOf = (id, v) => (v < COOL ? 'cold' : v < TEMPS[id].warm ? 'warm' : v > TEMPS[id].hot ? 'hot' : 'normal');
const temps = (app) => (on(app) ? ['oil', 'coolant'].filter((id) => app['temps_' + id] !== false) : []);
const WORDS = { oil: ['OIL', 'МАСЛО'], coolant: ['COOL', 'ОЖ'] };
/* where they stand by themselves, in tachodraw.js's px, the first line's middle: column: its left edge; row: from its left edge, or up to its right one */
const AT = {
    ramp: { column: [262, 68], row: [null, 68, 384] }, arc: { column: [282, 101], row: [250, 116] },
    dial: { column: [284, 51], row: [null, 65, 116] }, wings: { column: [284, 50], row: [null, 60, 398] },
};
const VALUE = 22, WORD = 16, ICON = 20;     // at 100 %
function tempsView(app, data, all) {
    const ids = temps(app);
    if (!ids.length) return null;
    const p = place(app), k = p.k, look = lookOf(app), row = app.temps_layout === 'row', at = AT[look][row ? 'row' : 'column'], vs = share(app.temps_scale, 100), ms = share(app.temps_mark_scale, 100), marks = app.temps_marks;
    const S = VALUE * k * vs, none = marks === 'none', icons = marks === 'icons', M = (icons ? ICON : WORD) * k * ms, R = Math.max(S, none ? 0 : M), gap = none ? 0 : R * (icons ? 0.32 : 0.38), apart = R * 0.75;
    const vb = share(app.temps_brightness, 100), mb = share(app.temps_mark_brightness, 60), mark = look === 'dial' ? ORANGE : TONES.normal, dim = (c, b) => c.map((v) => v * b);
    // every chosen one keeps its place, also while the other is not shown
    const parts = ids.map((id) => {
        const v = typeof data[id] === 'number' ? data[id] : null, tone = v === null ? null : toneOf(id, v), q = { id, S, text: v === null ? '80°' : (v < 0 ? '–' : '') + Math.abs(v) + '°', mark: null };
        q.shown = v !== null && (all || app.temps_hide === false || tone !== 'normal');
        q.color = dim(TONES[tone || 'normal'], vb); q.markColor = dim(mark, mb);
        q.tw = layout.textWidth(q.text, S, 'bold');
        if (icons) q.mark = { icon: id, h: M * extras.ICONS[id].h, w: M * extras.ICONS[id].w, unit: M };
        else if (!none) q.mark = { word: WORDS[id][app.lang === 'ru' ? 1 : 0], size: M };
        if (q.mark && q.mark.word) q.mark.w = layout.textWidth(q.mark.word, M, 'bold');
        return q;
    });
    const wide = Math.max.apply(null, parts.map((q) => (q.mark ? q.mark.w : 0))), pitch = Math.max(S, none ? 0 : M * (icons ? 1.2 : 1.2)) * 1.09;
    const own = parts.map((q) => (q.mark ? q.mark.w : 0) + gap + q.tw), all1 = own.reduce((a, b) => a + b, 0) + apart * (parts.length - 1);
    let x = (at[0] === null ? at[2] * k - all1 : at[0] * k) + p.x + p.ox + num(app.temps_shift, 0);
    const y = (at[1] + (look === 'ramp' ? lowOf(app) : 0)) * k + p.y + p.oy - num(app.temps_up, 0) + Math.max(0, R - VALUE * k) * layout.CAP / 2;
    parts.forEach((q, i) => {
        q.mid = row ? y : y + i * pitch;
        if (q.mark) q.mark.x = row ? x : x + (icons ? (wide - q.mark.w) / 2 : 0);
        q.tx = row ? x + (q.mark ? q.mark.w : 0) + gap : x + wide + gap;
        if (row) x += own[i] + apart;
    });
    const seen = parts.filter((q) => q.shown);
    if (!seen.length) return null;
    // kept on the HUD as a whole
    const high = (q) => Math.max(q.S * layout.CAP / 2 + q.S * 0.08, q.mark ? (q.mark.h || q.mark.size * layout.CAP) / 2 : 0), pad = Math.max(3, R * 0.15);
    const boxOf = (list) => ({ x0: Math.min.apply(null, list.map((q) => (q.mark ? q.mark.x : q.tx))), x1: Math.max.apply(null, list.map((q) => q.tx + q.tw)), y0: Math.min.apply(null, list.map((q) => q.mid - high(q))), y1: Math.max.apply(null, list.map((q) => q.mid + high(q))) });
    const full = boxOf(parts), box = boxOf(seen), dx = clamp(0, pad - full.x0, Math.max(pad - full.x0, W - pad - full.x1)), dy = clamp(0, pad - full.y0, Math.max(pad - full.y0, H - pad - full.y1));
    const cx = Math.round((box.x0 + box.x1) / 2 + dx), cy = Math.round((box.y0 + box.y1) / 2 + dy);
    seen.forEach((q) => { q.tx += dx - cx; q.mid += dy - cy; if (q.mark) q.mark.x += dx - cx; });
    const rel = { x0: box.x0 + dx - cx, x1: box.x1 + dx - cx, y0: box.y0 + dy - cy, y1: box.y1 + dy - cy };
    return { parts: seen, box: rel, pad, round: Math.min(R * 0.46, (rel.y1 - rel.y0) / 2 + pad), cx, cy, w: Math.min(W, 2 * Math.ceil(Math.max(-rel.x0, rel.x1) + pad + 2)), h: Math.min(H, 2 * Math.ceil(Math.max(-rel.y0, rel.y1) + pad + 2)) };
}

module.exports = { LOOKS, COUNT, POWER, COLD_OIL, on, powerOf, place, limits, frame, example, exampleHeat, temps, tempsView };
