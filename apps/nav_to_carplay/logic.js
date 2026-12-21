'use strict';
/*
 * logic.js - NAV to CarPlay's decisions, without car or kit code (tests run it on a fake clock).
 *
 * The controller's NAV and MAP keys (FrontCCU.statusPushButtonsState: frontOperationButton6 = NAV, 7 = MAP, found with
 * NAV Probe on a G30) open BMW's own navigation unless CarPlay is guiding. On a short press of a key that is switched
 * on, after `delay` ms (the HMI has opened its own map by then), CarPlay is asked for its screen once
 * (CarPlayManager.requestProjectedScreen, url "" = CarPlay as it was: the phone's map app). Not asked when CarPlay
 * kept the screen (the screen owner stayed PROJECTED since the press). A long press is left to the car: that is how
 * to reach BMW's navigation. Without CarPlay connected the car refuses the request and nothing changes.
 */
const KEYS = { frontOperationButton6: 'nav', frontOperationButton7: 'map' };
const SHORT = 'TASTE_KURZ_GEDRUECKT';
const COOLDOWN_MS = 1500;     // one request for a burst of presses
// what CarPlay is asked to show (setting "open"): the url of requestProjectedScreen. "" = CarPlay as it was (proven on
// the car); the rest are app links of iOS, which CarPlay may or may not take (0.1.1 is a test of them)
const OPEN = { last: '', maps: 'maps:', waze: 'waze://', google: 'comgooglemaps://' };
const urlFor = (v) => (Object.prototype.hasOwnProperty.call(OPEN, v) ? OPEN[v] : '');

function createController(o) {
    const now = o.now, setT = o.setTimeout, clearT = o.clearTimeout;
    const was = {};               // the last state of each key
    let owner = null, ownerAt = -Infinity, timer = null, lastAskAt = -Infinity;
    const st = { last: null, error: null, owner: null, asks: 0 };
    const changed = () => { if (o.changed) { try { o.changed(); } catch (e) { /* the screen is gone */ } } };
    const on = (k) => o.get(k) !== false;

    function ask(key, pressAt) {
        timer = null;
        // CarPlay kept the screen (shown before the press and nothing changed since): nothing to do
        if (owner === 'PROJECTED' && ownerAt < pressAt) { st.last = { key, at: now(), result: 'shown' }; changed(); return; }
        if (now() - lastAskAt < COOLDOWN_MS) return;
        lastAskAt = now();
        st.asks++;
        const open = Object.prototype.hasOwnProperty.call(OPEN, o.get('open')) ? o.get('open') : 'last';
        Promise.resolve().then(() => o.request(urlFor(open))).then((reply) => {
            const err = reply && reply.RequestProjectedScreenError;
            const ok = !err || err === 'NO_ERROR' || err === 0;
            st.last = { key, at: now(), result: ok ? 'ok' : 'refused', open };
            st.error = ok ? null : String(err);
            if (o.log) o.log(key + ': CarPlay ' + open + ' ' + (ok ? 'asked' : 'refused ' + err));
        }, (e) => {
            st.last = { key, at: now(), result: 'error', open };
            st.error = String(e && e.message || e).slice(0, 80);
            if (o.log) o.log(key + ': ' + st.error);
        }).then(changed);
    }

    return {
        /** FrontCCU.statusPushButtonsState */
        onButtons(v) {
            if (!v || typeof v !== 'object') return;
            Object.keys(KEYS).forEach((b) => {
                const s = v[b], prev = was[b];
                was[b] = s;
                if (s !== SHORT || prev === SHORT) return;          // a new short press only
                const key = KEYS[b];
                if (!on('enabled') || !on(key)) return;
                if (timer) clearT(timer);
                const pressAt = now();
                timer = setT(() => ask(key, pressAt), Math.max(0, Number(o.get('delay')) || 0));
            });
        },
        /** CarPlayManager.onScreenChange: { screenOwner: NATIVE | PROJECTED } (or the bare value) */
        onScreen(v) {
            const x = v && typeof v === 'object' ? v.screenOwner : v;
            if (x !== 'NATIVE' && x !== 'PROJECTED') return;
            owner = x; ownerAt = now(); st.owner = x;
            changed();
        },
        status: () => Object.assign({ on: on('enabled'), nav: on('nav'), map: on('map') }, st),
    };
}

module.exports = { OPEN, urlFor, createController, KEYS, SHORT, COOLDOWN_MS };
