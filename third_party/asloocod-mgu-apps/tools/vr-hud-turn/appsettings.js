'use strict';
/*
 * appsettings.js - the offsets the driver set in the vr_hud_turn app (iDrive: "Поворотники на HUD"). The kit keeps them
 * in the app's own data folder: /var/opt/public/oap/oap_<uid>/data/settings.json. The app is found by the name in
 * oap_<uid>/source/package.json (as vr-start-sound finds its app). Each value is checked on its own; a missing or
 * wrong one counts as no offset (green, full brightness).
 */
const path = require('path');

const { LOOKS } = require('./fuel');
const { ownColor } = require('./config');
const { LEVELS } = require('./layout');
const { ITEMS } = require('./extras');
const { LOOKS: SCALES } = require('./tacho');

const APP_ID = 'vr_hud_turn';
const OAP_ROOT = '/var/opt/public/oap';

const isInt = (lo, hi) => (v) => Number.isInteger(v) && v >= lo && v <= hi;
const COLOR_NAMES = ['green', 'white', 'yellow', 'amber', 'orange', 'pink', 'violet', 'deepblue', 'blue', 'turquoise'];     // config.js COLORS
const GHOST_NAMES = ['gray', 'white', 'off'];                          // config.js GHOSTS
const ROWS = ['time', 'date', 'temp', 'range', 'petrol', 'electric', 'average', 'off'];   // middle.js ROWS
const isBool = (v) => typeof v === 'boolean';
const KEYS = {
    up: [isInt(-200, 200), 0],          // px higher on the HUD
    wide: [isInt(-150, 150), 0],        // px further apart (towards the edges); old settings only, `gap` replaced it
    shift: [isInt(-250, 250), 0],       // px, the pair to the right (+) or left (-)
    // px between the arrows' inner ends; 0: as the config's margin gives (the only default before 0.3.0, so a saved 0
    // stays that); -1: by itself, to fit the middle
    gap: [isInt(-1, 760), -1],
    scale: [(v) => v === 0 || isInt(50, 200)(v), 0],    // % of the size; 0: by itself (larger with something in the middle)
    color: [(v) => COLOR_NAMES.indexOf(v) >= 0 || !!ownColor(v), 'green'],
    ghost: [(v) => GHOST_NAMES.indexOf(v) >= 0, 'gray'],   // the arrow that is not flashing: gray, white or none
    ghost_brightness: [isInt(10, 100), 50],    // % of that arrow's colour, its own, apart from `brightness`
    brightness: [isInt(10, 100), 100],  // %
    clear: [isBool, false],             // black round the arrows and what is between them: no map of another app there
    top: [(v) => ROWS.indexOf(v) >= 0, 'time'],         // what stands between the arrows (middle.js): the top row
    bottom: [(v) => ROWS.indexOf(v) >= 0, 'temp'],      // and the bottom one
    layout: [(v) => v === 'two' || v === 'one', 'two'], // one under the other, or side by side
    middle_when: [(v) => v === 'always' || v === 'turn', 'always'],
    frost: [isBool, true],              // the snowflake
    range_icon: [isBool, true],         // a pump / a plug / both before a range
    hold: [isBool, true],               // Auto Hold's sign instead of the bottom row
    // two lines: the arrows a little above the top one, level with it, a little under it, level with the middle of both, with
    // the bottom one, a little under it
    text_level: [(v) => LEVELS.indexOf(v) >= 0, 'time'],
    text_color: [(v) => ['gray', 'arrows'].concat(COLOR_NAMES).indexOf(v) >= 0 || !!ownColor(v), 'white'],
    top_scale: [isInt(70, 160), 100],   // % of the top row's size
    bottom_scale: [isInt(70, 160), 100],    // % of the bottom row's, Auto Hold's sign's with it
    top_brightness: [isInt(10, 100), 100],      // %, apart from the arrows' and from each other
    bottom_brightness: [isInt(10, 100), 100],
    fuel_brightness: [isInt(10, 100), 100],
    fuel: [isBool, false],              // the fuel level (fuel.js)
    fuel_look: [(v) => LOOKS.indexOf(v) >= 0, 'tank'],
    fuel_long: [isInt(60, 200), 100],   // % of its length
    fuel_thick: [isInt(60, 200), 100],  // % of its thickness
    fuel_room: [isInt(0, 20), 10],      // px, the rows' distance from it (layout.js)
    tank: [isInt(20, 120), 60],         // the size of the tank, litres
    lang: [(v) => v === 'en' || v === 'ru', 'en'],      // the language of the units; the app writes it when it runs
    blind: [isBool, true],              // the blind spot marks (blindspot.js, config.js marksPlace)
    blind_look: [(v) => ['triangle', 'bar', 'car'].indexOf(v) >= 0, 'triangle'],
    blind_up: [isInt(-200, 200), 0],    // px, from their own place beside the arrows (blind_place 'arrows')
    blind_shift: [isInt(-250, 250), 0],
    blind_wide: [isInt(-200, 200), 0],  // px each further out (+) or in (-)
    blind_place: [(v) => v === 'arrows' || v === 'free', 'arrows'],     // beside the arrows, or on their own from the HUD's centre:
    blind_high: [isInt(-220, 220), 0],  // px higher than it
    blind_side: [isInt(-340, 340), 0],  // px to its right (+) or left (-)
    blind_apart: [isInt(60, 760), 480], // px between the two marks
    blind_scale: [isInt(50, 200), 100],         // %
    blind_brightness: [isInt(10, 100), 100],    // %
    blind_alert: [(v) => v === 'flash' || v === 'red', 'flash'],     // signalling towards a car: it flashes, as BMW's mirror lamps do, or is red
    blind_flash: [(v) => ['2.5', '3', '4'].indexOf(v) >= 0, '3'],     // how many times a second it flashes
    blind_clear: [isBool, false],       // the same round the marks
    lane: [isBool, false],              // the cluster's green lane sign (lane.js, lanewatch.js); off: nothing of it is asked of the car
    lane_when: [(v) => v === 'cluster' || v === 'flash', 'cluster'],     // as in the cluster, or only while it flashes
    lane_up: [isInt(-230, 230), -56],   // px, its middle from the HUD's centre: inside what the glass shows (up to 0.5.7 it was not)
    lane_shift: [isInt(-380, 380), -150],
    lane_scale: [isInt(40, 200), 80],  // %
    lane_brightness: [isInt(10, 100), 100],
    lane_clear: [isBool, false],        // black behind it: no map there
    doors: [isBool, false],                         // the open doors, bonnet and boot (doors.js, doorwatch.js)
    doors_look: [(v) => v === 'car' || v === 'line' || v === 'metal', 'car'],     // doors.js, the outline of doors2.js, the metal one of doors3.js
    doors_up: [isInt(-230, 230), -78],
    doors_shift: [isInt(-380, 380), 120],
    doors_scale: [isInt(40, 200), 100],
    doors_brightness: [isInt(10, 100), 100],
    doors_clear: [isBool, false],
    belts: [isBool, false],                         // who is not belted: no signal known yet, so only the example
    belts_up: [isInt(-230, 230), -78],
    belts_shift: [isInt(-380, 380), 215],
    belts_scale: [isInt(40, 200), 100],
    belts_brightness: [isInt(10, 100), 100],
    belts_clear: [isBool, false],
    extra_on: [isBool, true],           // off: the choice is kept, nothing is shown or asked of the car
    extra_1: [(v) => ITEMS.indexOf(v) >= 0, 'off'],     // the group of up to three items at a place of its own (extras.js)
    extra_2: [(v) => ITEMS.indexOf(v) >= 0, 'off'],
    extra_3: [(v) => ITEMS.indexOf(v) >= 0, 'off'],
    extra_4: [(v) => ITEMS.indexOf(v) >= 0, 'off'],
    extra_when: [(v) => v === 'always' || v === 'turn', 'always'],
    extra_layout: [(v) => v === 'row' || v === 'column', 'row'],
    extra_marks: [(v) => v === 'icons' || v === 'words' || v === 'none', 'icons'],      // what says which value it is
    extra_room: [(v) => ['touch', 'near', 'middle', 'far'].indexOf(v) >= 0, 'near'],    // between the items
    extra_clear: [isBool, true],        // black behind it: no map there
    extra_up: [isInt(-230, 230), -80],  // px, its middle from the HUD's centre
    extra_shift: [isInt(-380, 380), 0],
    extra_scale: [isInt(50, 200), 100],         // %, the values
    extra_mark_scale: [isInt(50, 200), 100],    // %, the icons or the words
    extra_brightness: [isInt(10, 100), 100],    // %
    extra_word_brightness: [isInt(10, 100), 75],    // % of that, the words
    extra_icon_brightness: [isInt(10, 100), 100],   // % of that, the icons
    extra_color: [(v) => ['gray', 'arrows'].concat(COLOR_NAMES).indexOf(v) >= 0 || !!ownColor(v), 'white'],
    tacho: [isBool, false],             // the rev scale (tacho.js); off: nothing of it is asked of the car
    tacho_look: [(v) => SCALES.indexOf(v) >= 0, 'ramp'],
    tacho_up: [isInt(-230, 230), 80],   // px, its middle from the HUD's centre
    tacho_shift: [isInt(-380, 380), -110],
    tacho_scale: [isInt(40, 200), 85],  // %
    tacho_digits: [isInt(70, 200), 140],        // %, the numbers of the look 'ramp'
    tacho_digits_up: [isInt(-10, 10), 0],       // px, those numbers higher (+) or lower
    tacho_gear_scale: [isInt(80, 120), 100],    // %, the gear
    tacho_brightness: [isInt(10, 100), 100],
    tacho_clear: [isBool, true],        // black behind it and the temperatures: no map there
    tacho_move: [(v) => v === 'smooth' || v === 'quick', 'smooth'],       // the scale follows the revs softly, as the needle of the instrument cluster, or at once
    tacho_fps: [(v) => ['10', '20', '30'].indexOf(v) >= 0, '20'],     // pictures a second
    tacho_engine: [(v) => ['auto', 'petrol', 'diesel'].indexOf(v) >= 0, 'auto'],
    tacho_max: [(v) => v === 0 || isInt(5000, 10000)(v), 0],    // rpm, the end of the scale, the red zone and where the lights flash; 0: by the engine
    tacho_red: [(v) => v === 0 || isInt(4000, 9000)(v), 0],
    tacho_shift_at: [(v) => v === 0 || isInt(2500, 9000)(v), 0],
    tacho_cold: [isBool, true],         // the lights come earlier while the oil is cold
    tacho_lights: [isBool, true],
    tacho_light_look: [(v) => v === 'm' || v === 'race', 'm'],
    tacho_body: [isInt(50, 150), 100],          // %, how high the scale itself is (the ring's width on the dial)
    tacho_light_tall: [isInt(30, 150), 100],    // %, how high they are (their size on the wings)
    tacho_flash: [isBool, true],
    tacho_gear: [isBool, true],
    tacho_mode: [isBool, true],         // D, S or M beside the gear
    tacho_mode_scale: [isInt(40, 200), 100],    // %, that letter
    tacho_peak: [isBool, true],         // a mark at the highest revs
    tacho_power: [(v) => v === 'always' || v === 'electric' || v === 'off', 'always'],     // the high-voltage battery's power; 'electric': only while the engine is off
    tacho_stop: [isBool, true],         // not there while the engine is off
    tacho_when: [(v) => v === 'always' || v === 'sport', 'always'],
    temps_oil: [isBool, true],
    temps_coolant: [isBool, true],
    temps_hide: [isBool, true],         // not there while normal
    temps_layout: [(v) => v === 'column' || v === 'row', 'column'],
    temps_up: [isInt(-300, 300), 0],    // px, from their place beside the scale
    temps_shift: [isInt(-400, 400), 0],
    temps_marks: [(v) => v === 'words' || v === 'icons' || v === 'none', 'words'],
    temps_scale: [isInt(40, 200), 100],         // %, the values
    temps_mark_scale: [isInt(40, 200), 100],    // %, the words or the icons
    temps_brightness: [isInt(10, 100), 100],
    temps_mark_brightness: [isInt(10, 100), 60],
};

/* { dir, gid } of the installed app named appId under oapRoot, or null */
function findApp(oapRoot, appId, fs) {
    let names;
    try { names = fs.readdirSync(oapRoot); } catch (e) { return null; }
    for (const n of names.filter((x) => /^oap_\d+$/.test(x)).sort()) {
        const dir = path.join(oapRoot, n);
        try {
            const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'source', 'package.json'), 'utf8'));
            if (pkg && pkg.name === appId) return { dir, gid: fs.statSync(dir).gid };
        } catch (e) { /* not an app, or half written: skip */ }
    }
    return null;
}

/* Settings of app 0.2.3 and older (one choice `middle` for both rows, sizes of the time and of the temperature, or one
 * for both) in today's keys: what looks the same. {}: nothing to change. The app does the same to its file
 * (apps/vr_hud_turn/oldsettings.js); this is for a car where it was not opened since. */
const OLD_MIDDLE = {
    two: { top: 'time', bottom: 'temp', layout: 'two' },
    one: { top: 'time', bottom: 'temp', layout: 'one' },
    time: { top: 'time', bottom: 'off', frost: false },
    temp: { top: 'off', bottom: 'temp' },
    frost: { top: 'off', bottom: 'off', frost: true, hold: false },
    off: { top: 'off', bottom: 'off', frost: false, hold: false },
};
function fromOld(s) {
    if (!s || typeof s !== 'object' || s.top !== undefined) return {};
    const out = {}, size = (k) => [s[k], s.text_scale].filter(isInt(70, 160))[0];
    if (Object.prototype.hasOwnProperty.call(OLD_MIDDLE, s.middle)) Object.assign(out, OLD_MIDDLE[s.middle]);
    const top = size('time_scale'), bottom = s.middle === 'time' ? top : size('temp_scale');
    if (top !== undefined) out.top_scale = top;
    if (bottom !== undefined) out.bottom_scale = bottom;
    return out;
}

/* "Consumption now" was there up to 0.4.1: the average instead, or nothing where the other row shows that (the app does the
 * same to its file) */
function noCurrent(s) {
    const out = {};
    if (s.top === 'current') out.top = s.bottom === 'average' ? 'off' : 'average';
    if (s.bottom === 'current') out.bottom = s.top === 'average' || out.top === 'average' ? 'off' : 'average';
    return out;
}

/* the look "pump" was there up to 0.4.5: the one that took its place (the app does the same to its file) */
const noPump = (s) => (s.fuel_look === 'pump' ? { fuel_look: 'bare' } : {});

/* the rows' distance from the fuel level was one of four up to 0.4.6 (the app does the same to its file) */
const ROOMS = { touch: 2, near: 4, middle: 8, far: 13 };
const roomPx = (s) => (Object.prototype.hasOwnProperty.call(ROOMS, s.fuel_room) ? { fuel_room: ROOMS[s.fuel_room] } : {});

/* the rows and the fuel level had one brightness up to 0.4.7 (the app does the same to its file) */
const oneBrightness = (s) => {
    const out = {};
    if (Number.isInteger(s.text_brightness)) ['top_brightness', 'bottom_brightness', 'fuel_brightness'].forEach((k) => { if (s[k] === undefined) out[k] = s.text_brightness; });
    return out;
};

/* the battery's power had a switch up to 0.5.1 (the app does the same to its file) */
const powerSwitch = (s) => (isBool(s.tacho_power) ? { tacho_power: s.tacho_power ? 'always' : 'off' } : {});

/* every key of KEYS from the app's settings; no app: nothing in the middle and no blind spot marks (they could not be
 * switched off) */
function read(appDir, fs) {
    let s = null;
    if (appDir) {
        try { s = JSON.parse(fs.readFileSync(path.join(appDir, 'data', 'settings.json'), 'utf8')); } catch (e) { s = null; }
    }
    s = s && typeof s === 'object' ? Object.assign({}, s, fromOld(s), noCurrent(s), noPump(s), roomPx(s), oneBrightness(s), powerSwitch(s)) : null;
    const out = {};
    Object.keys(KEYS).forEach((k) => {
        const v = s ? s[k] : undefined;
        out[k] = KEYS[k][0](v) ? v : KEYS[k][1];
    });
    // settings older than `gap`: the distance `wide` gave
    if (out.wide !== 0 && s.gap === undefined) out.gap = 0;
    if (!appDir) Object.assign(out, OLD_MIDDLE.off, { blind: false, tacho: false, lane: false, doors: false, belts: false });
    return out;
}

module.exports = { APP_ID, OAP_ROOT, findApp, fromOld, read };
