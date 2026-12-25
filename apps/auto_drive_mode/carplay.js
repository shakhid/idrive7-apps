'use strict';
/*
 * What a short press of NAV, MAP, COM or MEDIA does, without car or kit code (tests run it on a fake clock). The same file is
 * apps/idrive_buttons/carplay.js and apps/auto_drive_mode/carplay.js; a test keeps them equal.
 *
 * The controller's NAV and MAP keys (FrontCCU.statusPushButtonsState: frontOperationButton6 = NAV, 7 = MAP, found with
 * NAV Probe on a G30) open BMW's own navigation unless CarPlay is guiding. The car reports TASTE_KURZ_GEDRUECKT while
 * a key is down and KEINE_BETAETIGUNG when it is let go (about 0.2 s later for a short press). So the app waits for
 * the release: a key switched on that was let go within LONG_MS (and never reported TASTE_LANG_GEDRUECKT) asks
 * CarPlay for its screen after `delay` ms (CarPlayManager.requestProjectedScreen, url "" = CarPlay as it was). A key
 * held longer is left to the car: that is how to reach BMW's navigation (setting `hold`, on by default).
 * (`hold` may differ for the two keys: get('hold', key).) With `hold` off nothing has to be told apart: CarPlay is asked for on the press itself (after `delay`), the key may
 * still be down. The car answers the same press with its own map, maybe later than CarPlay came: each time it takes the
 * screen while the key is down or within RETRY_MS, CarPlay is asked again, AGAIN_MAX times at most, and no more once
 * another key is pressed. Not asked while CarPlay keeps the screen (the screen owner stayed PROJECTED since the press).
 * If the car takes the screen (NATIVE) within RETRY_MS after a request, or after a press that found CarPlay kept,
 * CarPlay is asked once more. One request can be lost: on the owner's G30 a press made in CarPlay left BMW's map on the
 * screen (0.2.8, 0.2.9), so CarPlay is asked again at BLIND_MS, whatever the car reported. Without CarPlay connected the car refuses and nothing else happens.
 * request(key) asks for the key's screen. get('longMs', key): how long a press may be (LONG_MS when not a number).
 * Setting `second` (off by default): a press made while CarPlay is on the screen is left to the car, which opens its own
 * map; the next one opens CarPlay again. What was on the screen is judged when the key goes down: see shown().
 */
// 0.4.4 (Auto Drive Mode): COM and MEDIA too, each by its own setting (get('com'), get('media')); off = BMW's own as before
const KEYS = { frontOperationButton4: 'com', frontOperationButton5: 'media', frontOperationButton6: 'nav', frontOperationButton7: 'map' };
const SHORT = 'TASTE_KURZ_GEDRUECKT';
const LONG = 'TASTE_LANG_GEDRUECKT';
const LONG_MS = 700;          // held longer: a long press, left to the car
const COOLDOWN_MS = 1500;     // one request for a burst of presses
const AGAIN_MAX = 2;          // `hold` off: this many more requests for one press
const RETRY_MS = 1500;        // the car's map came back this soon after a request: ask once more
const BLIND_MS = [500, 1200, 2000]; // asked again this long after the press was acted on, see again()
const GRACE_MS = 300;         // `second`: the car's map may take the screen this long before the press is reported here

function createController(o) {
    const now = o.now, setT = o.setTimeout, clearT = o.clearTimeout;
    const was = {}, downAt = {}, long = {};       // each key: its last state, when it went down, held long
    let owner = null, ownerAt = -Infinity, timer = null, lastAskAt = -Infinity, retry = null;
    let watch = null;                             // `hold` off: { b, key, left, until }, the press CarPlay is kept for
    let gen = 0;                                  // counts presses: a late reply must not act for an older one
    let wantAt = -Infinity;                       // CarPlay was asked for and nothing was pressed since
    let leftAt = -Infinity;                       // a press was left to the car: its map is coming
    let front = null;                             // 'carplay' / 'car': the last word, the car's report or what this app did
    let otherAt = -Infinity, fromCarplay = false; // another key's last press; the last screen change was CarPlay -> car
    const st = { last: null, error: null, owner: null, asks: 0 };
    const changed = () => { if (o.changed) { try { o.changed(); } catch (e) { /* the screen is gone */ } } };
    const on = (k) => o.get(k) !== false;
    const pressed = (s) => s === SHORT || s === LONG;
    // a key the car does not see pressed (iDrive Buttons Service hides it) can be held longer: get('longMs', key)
    const longMs = (key) => { const ms = o.get('longMs', key); return typeof ms === 'number' && ms > 0 ? ms : LONG_MS; };

    /** `second`: is CarPlay on the screen, or on its way, for the driver who presses now? */
    function shown() {
        const t = now();
        if (t - leftAt <= RETRY_MS) return false;                 // just left to the car: its map, even if not reported yet
        if (front === 'carplay' || t - wantAt <= RETRY_MS) return true;
        // the map of this very press came before the press itself did (not the screen of another key)
        return fromCarplay && t - ownerAt <= GRACE_MS && ownerAt - otherAt > RETRY_MS;
    }
    /** the press is the car's own: nothing is asked for it, nor for the one before */
    function leave(at) {
        watch = null; retry = null; wantAt = -Infinity; leftAt = at; front = 'car';
        if (timer) { clearT(timer); timer = null; }
    }

    function send(key, again, onPress) {
        const g = gen;
        st.asks++;
        wantAt = now(); leftAt = -Infinity;
        Promise.resolve().then(() => o.request(key)).then((reply) => {
            const err = reply && reply.RequestProjectedScreenError;
            const ok = !err || err === 'NO_ERROR' || err === 0;
            st.last = { key, at: now(), result: ok ? 'ok' : 'refused' };
            st.error = ok ? null : String(err);
            if (!ok && g === gen) { watch = null; wantAt = -Infinity; }
            if (ok && g === gen) front = 'carplay';
            if (ok && g === gen && !again && !onPress) retry = { key, until: now() + RETRY_MS };
            if (o.log) o.log(key + ': CarPlay ' + (ok ? (again ? 'asked again' : 'asked') : 'refused ' + err));
        }, (e) => {
            if (g === gen) { watch = null; wantAt = -Infinity; }
            st.last = { key, at: now(), result: 'error' };
            st.error = String(e && e.message || e).slice(0, 80);
            if (o.log) o.log(key + ': ' + st.error);
        }).then(changed);
    }

    /** the map may be there unreported, or reported while the request for CarPlay came too early to count */
    function again(key, pressAt) {
        const g = gen;
        BLIND_MS.forEach((ms, i) => setT(() => {
            if (g !== gen || wantAt === -Infinity) return;
            if (i === BLIND_MS.length - 1 && owner === 'PROJECTED') return;      // the last one only while CarPlay is not back
            // `second`: CarPlay is reported there, and a request still on its way would undo a quick second press
            if (o.get('second', key) === true && owner === 'PROJECTED' && ownerAt >= pressAt) return;
            send(key, true);
        }, ms));
    }

    /** b: the button, for a request on the press (`hold` off) */
    function ask(key, pressAt, b) {
        timer = null;
        watch = b ? { b, key, left: AGAIN_MAX, until: now() + RETRY_MS } : null;
        again(key, pressAt);
        const keep = () => { wantAt = now(); leftAt = -Infinity; if (!b) retry = { key, until: now() + RETRY_MS }; };
        // CarPlay kept the screen so far (shown before the press and nothing changed since): only if the car's map still comes
        if (owner === 'PROJECTED' && ownerAt < pressAt && front !== 'car') { keep(); st.last = { key, at: now(), result: 'shown' }; changed(); return; }
        if (now() - lastAskAt < COOLDOWN_MS) {
            // asked a moment ago. The car took the screen since: ask again; if not, CarPlay is on its way
            if (owner === 'NATIVE' && ownerAt > lastAskAt) { lastAskAt = now(); send(key, true); }
            keep();
            return;
        }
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
                    leave(-Infinity);                                        // taken for the car's screen until the car says CarPlay
                    gen++; otherAt = now();
                }
                was[b] = v[b];
            });
            Object.keys(KEYS).forEach((b) => {
                const s = v[b], prev = was[b];
                was[b] = s;
                const down = pressed(s), wasDown = pressed(prev), key = KEYS[b];
                if (down && !wasDown) {
                    downAt[b] = now(); long[b] = false;
                    const second = o.get('second', key) === true && shown();
                    gen++; retry = null;
                    if (!on('enabled') || !on(key) || second) {          // this one is BMW's own
                        leave(now());
                        delete downAt[b];
                        return;
                    }
                    if (o.get('hold', key) === false && on('enabled') && on(key)) {           // on the press itself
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
                if (long[b] || now() - pressAt >= longMs(key)) { leave(pressAt); return; }      // a long press: BMW's navigation
                if (!on('enabled') || !on(key)) return;
                if (timer) clearT(timer);
                timer = setT(() => ask(key, pressAt), Math.max(0, Number(o.get('delay')) || 0));
            });
        },
        /** another action took the screen (a key or the knob held): nothing is asked any more, also not when the key is let go */
        taken() {
            Object.keys(downAt).forEach((b) => { delete downAt[b]; });
            leave(-Infinity);
            gen++; otherAt = now();
        },
        /** CarPlayManager.onScreenChange: { screenOwner: NATIVE | PROJECTED } (or the bare value) */
        onScreen(v) {
            const x = v && typeof v === 'object' ? v.screenOwner : v;
            if (x !== 'NATIVE' && x !== 'PROJECTED') return;
            if (x !== owner) fromCarplay = owner === 'PROJECTED';
            owner = x; ownerAt = now(); st.owner = x; front = x === 'PROJECTED' ? 'carplay' : 'car';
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

module.exports = { createController, KEYS, SHORT, LONG, LONG_MS, COOLDOWN_MS, RETRY_MS, AGAIN_MAX, BLIND_MS, GRACE_MS };
