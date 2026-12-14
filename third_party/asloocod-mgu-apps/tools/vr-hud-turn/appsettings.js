'use strict';
/*
 * appsettings.js - the offsets the driver set in the vr_hud_turn app (iDrive: "Поворотники на HUD"). The kit keeps them
 * in the app's own data folder: /var/opt/public/oap/oap_<uid>/data/settings.json. The app is found by the name in
 * oap_<uid>/source/package.json (as vr-start-sound finds its app). Each value is checked on its own; a missing or
 * wrong one counts as no offset (green, full brightness).
 */
const path = require('path');

const APP_ID = 'vr_hud_turn';
const OAP_ROOT = '/var/opt/public/oap';

const isInt = (lo, hi) => (v) => Number.isInteger(v) && v >= lo && v <= hi;
const COLOR_NAMES = ['green', 'white', 'yellow', 'orange', 'blue'];     // config.js COLORS
const GHOST_NAMES = ['gray', 'white', 'off'];                          // config.js GHOSTS
const KEYS = {
    up: [isInt(-200, 200), 0],          // px higher on the HUD
    wide: [isInt(-150, 150), 0],        // px further apart (towards the edges); old settings only, `gap` replaced it
    shift: [isInt(-250, 250), 0],       // px, the pair to the right (+) or left (-)
    gap: [isInt(0, 760), 0],            // px between the arrows' inner ends; 0: as the config's margin gives
    scale: [isInt(50, 200), 100],       // % of the size
    color: [(v) => COLOR_NAMES.indexOf(v) >= 0, 'green'],
    ghost: [(v) => GHOST_NAMES.indexOf(v) >= 0, 'gray'],   // the arrow that is not flashing: gray, white or none
    ghost_brightness: [isInt(10, 100), 100],   // % of that arrow's colour, its own, apart from `brightness`
    brightness: [isInt(10, 100), 100],  // %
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

/* { up, wide, shift, gap, scale, color, brightness } from the app's settings (no app, no file: no offsets) */
function read(appDir, fs) {
    let s = null;
    if (appDir) {
        try { s = JSON.parse(fs.readFileSync(path.join(appDir, 'data', 'settings.json'), 'utf8')); } catch (e) { s = null; }
    }
    const out = {};
    Object.keys(KEYS).forEach((k) => {
        const v = s && typeof s === 'object' ? s[k] : undefined;
        out[k] = KEYS[k][0](v) ? v : KEYS[k][1];
    });
    return out;
}

module.exports = { APP_ID, OAP_ROOT, findApp, read };
