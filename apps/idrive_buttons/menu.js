'use strict';
/*
 * menu.js - the controller's MENU key held opens the car's Apps screen (the setting "menu", off by default). Without
 * car or kit code (tests run it on a fake clock); separate from logic.js, which Auto Drive Mode shares.
 *
 * MENU is frontOperationButton1. The car opens its main menu on the press itself; held HOLD_MS, still down, the app
 * asks the HMI for the Apps screen (HMIControl.requestGraphicalContext) once. HOLD_MS unless the app gives holdMs(). A short press stays the car's own.
 * The HMI numbers its screens; Apps is 20588 on the owner's BMW G30 (found with NAV Probe, docs/MAINTAINING.md).
 */
const KEY = 'frontOperationButton1';
const HOLD_MS = 400;
const APPS = { visibleContext: 20588, focusIndex: 23259, listIndex: 1 };
const DOWN = ['TASTE_KURZ_GEDRUECKT', 'TASTE_LANG_GEDRUECKT'];

/** o: { get(key), setTimeout, clearTimeout, request(), log(line), holdMs()? } */
function createMenuHold(o) {
    let down = false, timer = null;
    const on = () => o.get('enabled') !== false && o.get('menu') === true;
    const stop = () => { if (timer) { o.clearTimeout(timer); timer = null; } };
    const held = () => {
        timer = null;
        if (!on()) return;
        Promise.resolve().then(() => o.request()).then((r) => {
            const code = r && typeof r === 'object' && r.errorCode !== undefined ? r.errorCode : r;
            o.log('menu: Apps asked, ' + JSON.stringify(code === undefined ? null : code));
        }, (e) => o.log('menu: ' + String(e && e.message || e).slice(0, 80)));
    };
    return {
        /** FrontCCU.statusPushButtonsState */
        onButtons(v) {
            if (!v || typeof v !== 'object') return;
            const now = DOWN.indexOf(v[KEY]) >= 0;
            if (now === down) return;      // the car repeats itself, and says "long" after 2 s
            down = now;
            stop();
            if (down && on()) timer = o.setTimeout(held, Number(o.holdMs && o.holdMs()) || HOLD_MS);
        },
    };
}

module.exports = { createMenuHold, KEY, HOLD_MS, APPS };
