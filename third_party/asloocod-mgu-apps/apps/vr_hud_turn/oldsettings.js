'use strict';
/*
 * oldsettings.js - settings saved by older versions in today's keys, before the kit reads them (or the first change
 * made here would put these back to their defaults). Up to 0.2.3: one choice "middle" for both rows, the sizes of the time and of the
 * temperature, up to 0.2.2 one "text_scale" for both. The service has the same rule (appsettings.js fromOld).
 */
const OLD_MIDDLE = {
    two: { top: 'time', bottom: 'temp', layout: 'two' },
    one: { top: 'time', bottom: 'temp', layout: 'one' },
    time: { top: 'time', bottom: 'off', frost: false },
    temp: { top: 'off', bottom: 'temp' },
    frost: { top: 'off', bottom: 'off', frost: true, hold: false },
    off: { top: 'off', bottom: 'off', frost: false, hold: false },
};
const isSize = (v) => Number.isInteger(v) && v >= 70 && v <= 160;

/* the keys to change, {}: none */
function fromOld(s) {
    if (!s || typeof s !== 'object' || s.top !== undefined) return {};
    const out = {}, size = (k) => [s[k], s.text_scale].filter(isSize)[0];
    if (Object.prototype.hasOwnProperty.call(OLD_MIDDLE, s.middle)) Object.assign(out, OLD_MIDDLE[s.middle]);
    const top = size('time_scale'), bottom = s.middle === 'time' ? top : size('temp_scale');
    if (top !== undefined) out.top_scale = top;
    if (bottom !== undefined) out.bottom_scale = bottom;
    return out;
}

/* "Consumption now", up to 0.3.0: the average instead, or nothing where the other row shows that */
function noCurrent(s) {
    const out = {};
    if (s.top === 'current') out.top = s.bottom === 'average' ? 'off' : 'average';
    if (s.bottom === 'current') out.bottom = s.top === 'average' || out.top === 'average' ? 'off' : 'average';
    return out;
}

/* the look "pump" of the fuel level, up to 0.3.4: the one that took its place */
const noPump = (s) => (s.fuel_look === 'pump' ? { fuel_look: 'bare' } : {});

/* the rows' distance from the fuel level, one of four up to 0.3.5: px */
const ROOMS = { touch: 2, near: 4, middle: 8, far: 13 };
const roomPx = (s) => (Object.prototype.hasOwnProperty.call(ROOMS, s.fuel_room) ? { fuel_room: ROOMS[s.fuel_room] } : {});

/* the rows and the fuel level had one brightness up to 0.3.6 */
const oneBrightness = (s) => {
    const out = {};
    if (Number.isInteger(s.text_brightness)) ['top_brightness', 'bottom_brightness', 'fuel_brightness'].forEach((k) => { if (s[k] === undefined) out[k] = s.text_brightness; });
    return out;
};

/* the battery's power had a switch up to 0.4.0 */
const powerSwitch = (s) => (typeof s.tacho_power === 'boolean' ? { tacho_power: s.tacho_power ? 'always' : 'off' } : {});

/* The distance between the arrows saved as 0 ("As before", up to 0.2.6) or, in the first versions, as `wide`: what the
 * service makes of it (its config.js placement: the canvas less twice the margin and the arrow's length) as a number the
 * menu has; past the menu's last one it stays as it is. undefined: nothing to change. */
const MENU_GAP_MAX = 360;
function gapOf(s) {
    const wide = Number.isInteger(s.wide) ? s.wide : 0;
    if (s.gap !== 0 && !(s.gap === undefined && wide !== 0)) return undefined;
    const middle = s.top !== 'off' || s.bottom !== 'off' || s.frost !== false || s.hold !== false;
    const size = s.scale > 0 ? Math.round(40 * s.scale / 100) : middle ? 56 : 40;
    const px = 800 - 2 * (190 + Math.round(size * 0.55) + Math.round(size * 0.5)) + 2 * wide;
    return px > MENU_GAP_MAX ? px : Math.max(10, Math.round(px / 10) * 10);
}

/* true: the file was written */
function moveOldSettings(file, fs) {
    try {
        const s = JSON.parse(fs.readFileSync(file, 'utf8')), out = Object.assign(fromOld(s), noCurrent(s), noPump(s), roomPx(s), oneBrightness(s), powerSwitch(s)), gap = gapOf(Object.assign({}, s, out));
        if (gap !== undefined) out.gap = gap;
        if (!Object.keys(out).length) return false;
        delete s.text_brightness;
        fs.writeFileSync(file, JSON.stringify(Object.assign(s, out), null, 1));
        return true;
    } catch (e) { return false; /* nothing saved yet, or not readable: the defaults */ }
}

module.exports = { fromOld, gapOf, moveOldSettings };
