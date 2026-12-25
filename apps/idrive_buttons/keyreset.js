'use strict';
/*
 * keyreset.js - MENU held HOLD_MS (25 s, the owner's choice, 2026-12-25) puts the button settings back to their
 * defaults: a way out when a button setting leaves the screen unusable (black), with no menu to press. Counted from the
 * moment MENU goes down until it is let go; the car's "held" after 2 s and its repeats change nothing, and neither does
 * MENU's own hold action firing on the way (holds.js). Once per hold. No car or kit code: the tests run it on a fake clock.
 */
const HOLD_MS = 25000;
const DOWN = ['TASTE_KURZ_GEDRUECKT', 'TASTE_LANG_GEDRUECKT'];

/** o: { setTimeout, clearTimeout, reset(), holdMs } */
function createKeyReset(o) {
    let timer = null, down = false;
    const ms = () => (Number(o.holdMs) > 0 ? Number(o.holdMs) : HOLD_MS);
    return {
        /** FrontCCU.statusPushButtonsState: MENU is frontOperationButton1 */
        onButtons(v) {
            if (!v || typeof v !== 'object' || !Object.prototype.hasOwnProperty.call(v, 'frontOperationButton1')) return;
            const is = DOWN.indexOf(v.frontOperationButton1) >= 0;
            if (is === down) return;
            down = is;
            if (timer) { o.clearTimeout(timer); timer = null; }
            if (is) timer = o.setTimeout(() => { timer = null; if (down) o.reset(); }, ms());
        },
    };
}

module.exports = { createKeyReset, HOLD_MS };
