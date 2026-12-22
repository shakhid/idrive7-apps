'use strict';
/*
 * NAV to CarPlay's decisions, without car or kit code (tests run it on a fake clock). The same file is
 * apps/nav_to_carplay/logic.js and apps/auto_drive_mode/carplay.js; a test keeps them equal.
 *
 * The controller's NAV and MAP keys (FrontCCU.statusPushButtonsState: frontOperationButton6 = NAV, 7 = MAP, found with
 * NAV Probe on a G30) open BMW's own navigation unless CarPlay is guiding. The car reports TASTE_KURZ_GEDRUECKT while
 * a key is down and KEINE_BETAETIGUNG when it is let go (about 0.2 s later for a short press). So the app waits for
 * the release: a key switched on that was let go within LONG_MS (and never reported TASTE_LANG_GEDRUECKT) asks
 * CarPlay for its screen after `delay` ms (CarPlayManager.requestProjectedScreen, url "" = CarPlay as it was). A key
 * held longer is left to the car: that is how to reach BMW's navigation (setting `hold`, on by default).
 * With `hold` off nothing has to be told apart: CarPlay is asked for on the press itself (after `delay`), the key may
 * still be down. The car answers the same press with its own map, maybe later than CarPlay came: each time it takes the
 * screen while the key is down or within RETRY_MS, CarPlay is asked again, AGAIN_MAX times at most, and no more once
 * another key is pressed. Not asked when CarPlay kept the screen (the screen owner stayed PROJECTED since the press). If the car takes the screen back (NATIVE) within RETRY_MS after a
 * request, CarPlay is asked once more. Without CarPlay connected the car refuses and nothing else happens.
 */
const KEYS = { frontOperationButton6: 'nav', frontOperationButton7: 'map' };
const SHORT = 'TASTE_KURZ_GEDRUECKT';
const LONG = 'TASTE_LANG_GEDRUECKT';
const LONG_MS = 700;          // held longer: a long press, left to the car
const COOLDOWN_MS = 1500;     // one request for a burst of presses
const AGAIN_MAX = 2;          // `hold` off: this many more requests for one press
const RETRY_MS = 1500;        // the car's map came back this soon after a request: ask once more

function createController(o) {
    const now = o.now, setT = o.setTimeout, clearT = o.clearTimeout;
    const was = {}, downAt = {}, long = {};       // each key: its last state, when it went down, held long
    let owner = null, ownerAt = -Infinity, timer = null, lastAskAt = -Infinity, retry = null;
    let watch = null;                             // `hold` off: { b, key, left, until }, the press CarPlay is kept for
    const st = { last: null, error: null, owner: null, asks: 0 };
    const changed = () => { if (o.changed) { try { o.changed(); } catch (e) { /* the screen is gone */ } } };
    const on = (k) => o.get(k) !== false;
    const pressed = (s) => s === SHORT || s === LONG;

    function send(key, again, onPress) {
        st.asks++;
        Promise.resolve().then(() => o.request()).then((reply) => {
            const err = reply && reply.RequestProjectedScreenError;
            const ok = !err || err === 'NO_ERROR' || err === 0;
            st.last = { key, at: now(), result: ok ? 'ok' : 'refused' };
            st.error = ok ? null : String(err);
            if (!ok) watch = null;
            if (ok && !again && !onPress) retry = { key, until: now() + RETRY_MS };
            if (o.log) o.log(key + ': CarPlay ' + (ok ? (again ? 'asked again' : 'asked') : 'refused ' + err));
        }, (e) => {
            watch = null;
            st.last = { key, at: now(), result: 'error' };
            st.error = String(e && e.message || e).slice(0, 80);
            if (o.log) o.log(key + ': ' + st.error);
        }).then(changed);
    }

    /** b: the button, for a request on the press (`hold` off) */
    function ask(key, pressAt, b) {
        timer = null;
        watch = b ? { b, key, left: AGAIN_MAX, until: now() + RETRY_MS } : null;
        // CarPlay kept the screen (shown before the press and nothing changed since): nothing to do
        if (owner === 'PROJECTED' && ownerAt < pressAt) { st.last = { key, at: now(), result: 'shown' }; changed(); return; }
        if (now() - lastAskAt < COOLDOWN_MS) return;
        lastAskAt = now();
        retry = null;
        send(key, false, !!b);
    }

    return {
        /** FrontCCU.statusPushButtonsState */
        onButtons(v) {
            if (!v || typeof v !== 'object') return;
            // another key (MENU, MEDIA...): the driver goes elsewhere, the screen is no longer asked back
            Object.keys(v).forEach((b) => {
                if (KEYS[b] || !/^frontOperationButton/.test(b)) return;
                if (pressed(v[b]) && !pressed(was[b])) {
                    watch = null; retry = null;
                    if (timer) { clearT(timer); timer = null; }
                }
                was[b] = v[b];
            });
            Object.keys(KEYS).forEach((b) => {
                const s = v[b], prev = was[b];
                was[b] = s;
                const down = pressed(s), wasDown = pressed(prev), key = KEYS[b];
                if (down && !wasDown) {
                    downAt[b] = now(); long[b] = false;
                    if (!on('enabled') || !on(key)) { watch = null; retry = null; }     // this one is BMW's own
                    if (!on('hold') && on('enabled') && on(key)) {           // on the press itself
                        const at = now();
                        delete downAt[b];                                    // its release has nothing left to do
                        if (timer) clearT(timer);
                        timer = setT(() => ask(key, at, b), Math.max(0, Number(o.get('delay')) || 0));
                        return;
                    }
                }
                if (s === LONG) long[b] = true;
                if (down || !wasDown || downAt[b] === undefined) return;     // only a release counts
                const pressAt = downAt[b];
                delete downAt[b];
                if (long[b] || now() - pressAt >= LONG_MS) return;          // a long press: BMW's navigation
                if (!on('enabled') || !on(key)) return;
                if (timer) clearT(timer);
                timer = setT(() => ask(key, pressAt), Math.max(0, Number(o.get('delay')) || 0));
            });
        },
        /** CarPlayManager.onScreenChange: { screenOwner: NATIVE | PROJECTED } (or the bare value) */
        onScreen(v) {
            const x = v && typeof v === 'object' ? v.screenOwner : v;
            if (x !== 'NATIVE' && x !== 'PROJECTED') return;
            owner = x; ownerAt = now(); st.owner = x;
            if (x === 'NATIVE' && watch) {
                if (watch.left > 0 && (pressed(was[watch.b]) || now() <= watch.until)) { watch.left--; send(watch.key, true); } else watch = null;
            }
            // the car's own map came back right after CarPlay was asked: once more
            if (x === 'NATIVE' && retry && now() <= retry.until) { const k = retry.key; retry = null; send(k, true); }
            changed();
        },
        status: () => Object.assign({ on: on('enabled'), nav: on('nav'), map: on('map') }, st),
    };
}

module.exports = { createController, KEYS, SHORT, LONG, LONG_MS, COOLDOWN_MS, RETRY_MS, AGAIN_MAX };
