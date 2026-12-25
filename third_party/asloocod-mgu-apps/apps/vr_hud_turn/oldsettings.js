'use strict';
/*
 * oldsettings.js - up to 0.2.2 the time and the temperature had one size, "text_scale". Before the kit reads the
 * saved settings it becomes the size of each, or the first change made here would put both back to 100 %.
 */
const NEW = ['time_scale', 'temp_scale'];

/* true: the file was written */
function moveTextScale(file, fs) {
    try {
        const s = JSON.parse(fs.readFileSync(file, 'utf8'));
        const old = s.text_scale, missing = NEW.filter((k) => s[k] === undefined);
        if (!Number.isInteger(old) || old < 70 || old > 160 || !missing.length) return false;
        missing.forEach((k) => { s[k] = old; });
        fs.writeFileSync(file, JSON.stringify(s, null, 1));
        return true;
    } catch (e) { return false; /* nothing saved yet, or not readable: the defaults */ }
}

module.exports = { moveTextScale };
