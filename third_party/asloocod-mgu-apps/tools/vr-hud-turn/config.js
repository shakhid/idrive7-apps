'use strict';
/*
 * config.js - vr-hud-turn's settings: the defaults, and /var/opt/vr-hud-turn/config.json over them (kept over
 * updates). A key with a value of the wrong kind or out of range is ignored, the previous value stays.
 */

const DEFAULTS = Object.freeze({
    period_ms: 640,             // one flash cycle, lit + dark (measured on the car, 2026-11-07)
    duty: 0.5,                  // the lit share of a cycle (measured: 320 ms of 640)
    phase: 'light2',            // 'light2': Light.StatusFunctionsIndicators2, sent at every flash start, re-syncs each flash;
                                // 'timer': the flash runs from the moment the indicator goes on
    stale_ms: 1500,             // no indicator event this long during a turn: the arrows go off (0: never)
    size: 40,                   // arrow height, px of the 800x480 HUD canvas (chosen on the car)
    margin: 190,                // from the canvas edge to the arrow tip, px (the HUD shows less than the canvas; 150 was too far out)
    y: 240,                     // the arrows' vertical centre, px (0 at the top)
    y_sport: 240,               // the same in Sport / Sport+, where the HUD shows its rev counter
    show_ms: 20000,             // "Показать на HUD" from the app: both arrows this long while the car's speed is not known
    show_max_kmh: 5,            // and only below this speed (no speed signal: allowed)
    color: Object.freeze([0, 0.85, 0.3]),
    test_pattern: false,        // both arrows on all the time (to place them on the HUD)
});

const isInt = (lo, hi) => (v) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (lo, hi) => (v) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi;
const RULES = {
    period_ms: isInt(300, 1500),
    duty: isNum(0.2, 0.8),
    phase: (v) => v === 'light2' || v === 'timer',
    stale_ms: (v) => v === 0 || isInt(700, 10000)(v),
    size: isInt(20, 400),
    margin: isInt(0, 300),
    y: isInt(0, 480),
    y_sport: isInt(0, 480),
    show_ms: isInt(1000, 60000),
    show_max_kmh: isInt(0, 50),
    color: (v) => Array.isArray(v) && v.length === 3 && v.every(isNum(0, 1)),
    test_pattern: (v) => typeof v === 'boolean',
};

/* base with the valid keys of patch over it; a new object, the colour array copied */
function merge(base, patch) {
    const out = {};
    Object.keys(DEFAULTS).forEach((k) => {
        const p = patch && typeof patch === 'object' ? patch[k] : undefined;
        const v = p !== undefined && RULES[k](p) ? p : base[k];
        out[k] = k === 'color' ? v.slice() : v;
    });
    return out;
}

/* the settings from file (readFileSync injected); a missing file is no warning */
function load(file, readFileSync) {
    let text;
    try {
        text = readFileSync(file, 'utf8');
    } catch (e) {
        if (e && e.code === 'ENOENT') return { config: merge(DEFAULTS, {}), warning: null };
        return { config: merge(DEFAULTS, {}), warning: 'config ' + file + ': ' + (e && e.code ? e.code : e) };
    }
    try {
        return { config: merge(DEFAULTS, JSON.parse(text)), warning: null };
    } catch (e) {
        return { config: merge(DEFAULTS, {}), warning: 'config ' + file + ': ' + e.message };
    }
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const offset = (o, k, dflt) => (o && Number.isInteger(o[k]) ? o[k] : dflt);

/* the arrows' height and distance to what stands between them, px; the least distance with a gap of the driver's own */
const MIDDLE_SIZE = 56, MIDDLE_PAD = 10, MIDDLE_PAD_MIN = 4;

/* where the arrows go: { y, margin, cx, size }. mode 'sport' takes y_sport (anything else y); app: the offsets from the
 * vr_hud_turn app (appsettings.js): up px higher, shift px to the right (the pair's centre cx = W / 2 + shift),
 * gap px between the inner ends (0 or none: the gap the config's margin gives, less 2 * wide for old settings),
 * scale % of size. A gap of -1 and a scale of 0 are "by itself": as without them when the middle is off; with something
 * between the arrows (middle: its width, px) the arrows are MIDDLE_SIZE high and MIDDLE_PAD from it. A gap that was set
 * stays, unless the middle would run into the arrows; so do a size and margin set in config.json. margin is the left
 * tip's x; the right arrow is its mirror image about cx. Kept on the canvas. */
function placement(cfg, mode, app, middle) {
    const sport = mode === 'sport';     // idrive7-ru 0.2.7: the service always asks for 'normal'
    const up = offset(app, 'up', 0);
    const scale = offset(app, 'scale', 0);
    const own = middle > 0 && cfg.size === DEFAULTS.size ? MIDDLE_SIZE : cfg.size;
    const size = clamp(Math.round(scale > 0 ? cfg.size * scale / 100 : own), 20, 400);
    const len = Math.round(size * 0.55) + Math.round(size * 0.5);
    const W = 800;
    const gapSet = offset(app, 'gap', -1);
    const base = W - 2 * (cfg.margin + len) + 2 * offset(app, 'wide', 0);
    const fit = gapSet < 0 && middle > 0 && cfg.margin === DEFAULTS.margin ? middle + 2 * MIDDLE_PAD : Math.max(gapSet > 0 ? gapSet : base, middle > 0 ? middle + 2 * MIDDLE_PAD_MIN : 0);
    const gap = clamp(fit, 0, Math.max(0, W - 2 * len));
    const half = gap / 2 + len;
    const cx = clamp(W / 2 + offset(app, 'shift', 0), Math.min(half, W / 2), Math.max(W - half, W / 2));
    return {
        y: clamp((sport ? cfg.y_sport : cfg.y) - up, 0, 480),
        margin: Math.round(cx - half),
        cx,
        size,
    };
}

/* where the blind spot marks go beside the arrows at p (placement): { shape (0: a bar, 1: a triangle, 2: a car from above), xl, xr (their
 * centres), y, w, h }, px; by themselves MARK_GAP outside the tips, moved and sized by the app's blind_... Kept on the
 * canvas and apart from each other. blind_place 'free': not beside the arrows but blind_apart px from each other, their middle
 * blind_high px above and blind_side px right of the HUD's centre. */
/* how far round an arrow, a row or a mark the map behind is taken away (clear, blind_clear), px */
const CLEAR = 8;
const MARK_GAP = 12, SHAPES = ['bar', 'triangle', 'car'], SIZES = [[8, 56], [34, 30], [27, 56]];
function marksPlace(p, app) {
    const at = SHAPES.indexOf(app && app.blind_look), shape = at < 0 ? 1 : at, k = offset(app, 'blind_scale', 100) / 100;
    const w = Math.round(SIZES[shape][0] * k), h = Math.round(SIZES[shape][1] * k);
    const free = !!app && app.blind_place === 'free';
    const half = Math.max(free ? offset(app, 'blind_apart', 480) / 2 : p.cx - p.margin + MARK_GAP + w / 2 + offset(app, 'blind_wide', 0), w / 2 + 2), cx = free ? 400 + offset(app, 'blind_side', 0) : p.cx + offset(app, 'blind_shift', 0);
    const y = free ? 240 - offset(app, 'blind_high', 0) : p.y - offset(app, 'blind_up', 0);
    const x = (v) => Math.round(clamp(v, w / 2, 800 - w / 2));
    return { shape, xl: x(cx - half), xr: x(cx + half), y: Math.round(clamp(y, h / 2, 480 - h / 2)), w, h };
}

/* the look 'car': a car from above in its own box of 96 x 200, the same for the shader (arrow.js) and the app's picture. body: half
 * its width, half its length, the radius of its corners; mirror and cuts (not lit): convex quads of the left half, the right one mirrors it */
const CAR = Object.freeze({
    body: [36, 97, 24],
    mirror: [[14, 66], [3, 68], [3, 74], [14, 78]],
    cuts: [
        [[18, 64], [49, 57], [49, 84], [27, 88]], // the windscreen
        [[28, 150], [49, 153], [49, 175], [22, 169]], // the rear window
        [[18, 76], [24, 95], [24, 143], [18, 158]], // a side window
        [[18, 28], [21, 16], [31, 10], [30, 16]], // a headlight
        [[19, 183], [36, 189], [35, 193], [20, 189]], // a tail light
    ],
});

/* the app's colours; green is config.json's `color` (the default [0, 0.85, 0.3]) */
const COLORS = Object.freeze({
    green: null,
    white: Object.freeze([1, 1, 1]),
    yellow: Object.freeze([1, 0.85, 0]),
    amber: Object.freeze([1, 0.7, 0]),
    orange: Object.freeze([1, 0.55, 0]),
    pink: Object.freeze([1, 0.35, 0.7]),
    violet: Object.freeze([0.62, 0.38, 1]),
    deepblue: Object.freeze([0.1, 0.32, 1]),
    blue: Object.freeze([0.2, 0.6, 1]),
    turquoise: Object.freeze([0, 0.88, 0.82]),
});

/* a colour of the driver's own, "h<hue, 0-355 in steps of 5>s<saturation, 1-10>": [r, g, b] 0-1, or null: not one */
const HUE_STEP = 5;
function ownColor(v) {
    const m = typeof v === 'string' ? /^h(0|[1-9]\d{0,2})s([1-9]|10)$/.exec(v) : null, h = m ? Number(m[1]) : 360;
    if (h >= 360 || h % HUE_STEP) return null;
    return [5, 3, 1].map((n) => { const k = (n + h / 60) % 6; return Math.round(1000 * (1 - m[2] / 10 * Math.max(0, Math.min(k, 4 - k, 1)))) / 1000; });
}
/* a colour of the app by its name or an own one, [r, g, b] 0-1; undefined: neither */
const colorNamed = (name) => ownColor(name) || (typeof name === 'string' && Object.prototype.hasOwnProperty.call(COLORS, name) && COLORS[name]) || undefined;

/* the arrows' colour without its brightness, [r, g, b] 0-1: the app's colour, else `color` */
function baseColor(cfg, app) {
    return (app && colorNamed(app.color)) || cfg.color;
}

/* the arrows' colour times its brightness (% , else 100) */
function look(cfg, app) {
    const base = baseColor(cfg, app);
    const k = offset(app, 'brightness', 100) / 100;
    return base.map((v) => Math.round(clamp(v * k, 0, 1) * 1000) / 1000);
}

/* the arrow that is not flashing while a turn signal is on: gray (default), white, or off (null) */
const GHOSTS = Object.freeze({
    gray: Object.freeze([0.45, 0.47, 0.48]),
    white: Object.freeze([1, 1, 1]),
    off: null,
});

/* its colour, [r, g, b] 0-1 with its own brightness (ghost_brightness, % ; not the flashing arrow's brightness) in it, or null when it is off */
function ghostLook(app) {
    const name = app && typeof app.ghost === 'string' && Object.prototype.hasOwnProperty.call(GHOSTS, app.ghost) ? app.ghost : 'gray';
    const base = GHOSTS[name];
    if (!base) return null;
    const k = offset(app, 'ghost_brightness', 50) / 100;
    return base.map((v) => Math.round(clamp(v * k, 0, 1) * 1000) / 1000);
}

module.exports = { CAR, CLEAR, DEFAULTS, COLORS, HUE_STEP, GHOSTS, ownColor, colorNamed, merge, load, placement, marksPlace, baseColor, look, ghostLook };
