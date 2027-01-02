'use strict';
/*
 * vr_hud_turn - the iDrive app of HUD Signals: where the arrows stand (higher / lower, the pair left / right, the gap
 * between them, size), what is between them, the fuel level, the blind spot marks, the lane sign, the open doors, the belts, a tachometer and up to four extra items, as kit settings, saved in this app's
 * data/settings.json, where the vr-hud-turn service reads them.
 *
 * The screen (0.3.0): drawn pages in the look of BMW M with a picture of the HUD that follows every change (pages.js; screen.js loads them when
 * the screen opens and lets everything go when it is closed). Its "Settings" button, there without the GPU renderer
 * (idrive7-renderd, installed with the app), opens the car's own menu with every setting (MENU: the whole app up to 0.2.9) but the lane sign's, the doors', the belts', the tachometer's and the extra items': an
 * app may bring 1024 strings, and their lists would not fit.
 *
 * Every change and "Show on HUD" ask the service to light both arrows (standing only) until a turn signal, a second
 * press or driving off, so the new place is seen at once (menu.js). "Start / Stop log recording" and "Send log to phone":
 * a recording of everything the service sees, taken to a phone on the car's hotspot (a page the service opens for 10 minutes).
 */
const fs = require('fs');
const net = require('net');
const path = require('path');
const v8 = require('v8');
const vm = require('vm');
// no connection to the GPU renderer and no timer waiting for it in the background: screen.js turns it on while the screen is open
process.env.MGU_RENDERER = 'software';
const mgu = require('./kit/mgu');
const i18n = require('./kit/i18n');
const { request } = require('./request');
const { wireMenu } = require('./menu');
const { createScreen, forget } = require('./screen');
const { moveOldSettings } = require('./oldsettings');

const TIMEOUT_MS = 5000;
const LANGUAGE_MS = 60000;

// before mgu.run() reads it; this file is in oap_<uid>/source/javascript, the settings in oap_<uid>/data (kit/mgu.js)
moveOldSettings(path.resolve(__dirname, '..', '..', 'data', 'settings.json'), fs);

/* what pages.js loads; forgotten when the screen is closed */
const PAGE_FILES = ['pages', 'pagetabs', 'pagetacho', 'pagesettings', 'pagecolor', 'draw', 'hudview', 'layout', 'tacho', 'tachodraw', 'extras', 'fuel', 'lane', 'doors', 'doors2', 'doors3', 'config'].map((f) => path.join(__dirname, f + '.js'));
/* the memory of a closed screen given back at once: Node by itself would keep it for hours. One run of a few ms */
function collect() {
    v8.setFlagsFromString('--expose_gc');
    const gc = vm.runInNewContext('gc');
    gc(); gc();
}

const MENUS = ['MENU', 'ARROWS', 'BLIND', 'MIDDLE', 'FUEL', 'LOG'];

mgu.run({
    async start(ctx) {
        const ui = ctx.ui;
        let screen = null;
        const menu = wireMenu({ ui, settings: ctx.settings, log: ctx.log, setTimeout, clearTimeout, changed: () => { if (screen) screen.later(); },
            request: (line) => request(line, (p) => net.createConnection(p), TIMEOUT_MS) });
        // the car tells its language some time after the start; none told by then: it is the one there is
        const setLanguage = i18n.setLanguage;
        if (setLanguage) i18n.setLanguage = function () { const r = setLanguage.apply(this, arguments); menu.units(); return r; };
        setTimeout(menu.units, LANGUAGE_MS);
        screen = createScreen({ ctx, menu, load: () => require('./pages'), failed: () => ui.open('MENU'), gc: collect,
            unload: () => { forget(PAGE_FILES, require.cache); require('./kit/record').drop(); } });
        ui.onClick('BTN_MENU', () => ui.open('MENU'));
        ui.onVisible((name, on) => {
            if (name === 'MAIN') { if (on) screen.show(); else screen.hide(); }
            // the car's own menu lies over the drawn screen: the kit takes the picture away for its screen "SETTINGS" (display.js)
            if (MENUS.indexOf(name) >= 0 && typeof ui._setVisible === 'function') ui._setVisible('SETTINGS', MENUS.some((m) => ui.isVisible(m)));
        });
        if (ui.isVisible('MAIN')) screen.show();
    },
});
