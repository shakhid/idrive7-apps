'use strict';
/*
 * oldsettings.js - settings saved by 0.2.3 and older in today's keys, before the kit reads them (or the first change
 * made here would put these back to their defaults): one choice "middle" for both rows, the sizes of the time and of the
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

/* true: the file was written */
function moveOldSettings(file, fs) {
    try {
        const s = JSON.parse(fs.readFileSync(file, 'utf8')), out = fromOld(s);
        if (!Object.keys(out).length) return false;
        fs.writeFileSync(file, JSON.stringify(Object.assign(s, out), null, 1));
        return true;
    } catch (e) { return false; /* nothing saved yet, or not readable: the defaults */ }
}

module.exports = { fromOld, moveOldSettings };
