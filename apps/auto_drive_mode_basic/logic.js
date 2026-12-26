'use strict';
/*
 * logic.js - Auto Drive Mode: which driving mode the car should be in, by speed. No car code here: the caller hands in
 * what the car says (state, mode, speed) and a send() that asks the car for a mode, so it runs the same on a fake clock.
 *
 * What it does, in a drive cycle (the car drive-ready, state 10, FAHREN):
 *   - at the start (setting "Set mode at start"): the car starts in Hybrid whatever was chosen last; if the low speed
 *     mode is another one, it is asked for once, as the driver would with the car's eDrive button. A mode already
 *     chosen by hand (not the start default) is left as it is.
 *   - the speed rule: at or above "Switch up at" the high speed mode, at or below "Switch down at" (only when in the
 *     high speed mode) the low speed mode; in between nothing changes (a "down" not under "up" counts as 1 km/h under it). The wish has to hold for "Delay" seconds.
 *   - the same mode for low and high speed: no speed rule; that mode is held. It is asked for whenever the car is in another
 *     one (also after the settings are changed while driving), unless a manual choice stands.
 *   - "Manual choice wins": a mode the car reports that was not asked for here is the driver's; nothing more is sent
 *     for the rest of the drive cycle.
 * Only a plug-in hybrid (its modes are PHEV_*). Sending is the car's own switch, as eDrive's Battery Control does: up
 * to TRIES requests TRY_MS apart until the car reports the mode; then a pause of RETRY_AFTER_MS. In the first EARLY_MS of
 * a drive cycle the car may not take a mode yet: there the requests go on, TRY_MS apart, without the pause.
 *
 * Mode numbers on the wire, and the request, after batterycontrol.js of idrive7-apps (MIT, see LICENSE.idrive7-apps).
 */
const MODES = { 15: 'PHEV_SPORT_STANDARD', 16: 'PHEV_SPORT_INDIVIDUAL', 17: 'PHEV_HYBRID_STANDARD', 18: 'PHEV_HYBRID_ECO', 19: 'PHEV_HYBRID_COMFORT',
    20: 'PHEV_ELECTRIC_STANDARD', 21: 'PHEV_ELECTRIC_INDIVIDUAL', 22: 'PHEV_BATTERYCONTROL', 23: 'PHEV_SPORT_PLUS' };
const START_DEFAULT = 'PHEV_HYBRID_STANDARD';
const TRIES = 5, TRY_MS = 2000, RETRY_AFTER_MS = 10000, START_WINDOW_MS = 60000, EARLY_MS = 60000, START_DELAY_MS = 1000, SETTLE_MS = 8000, OWN_MS = 30000;
const NO_VALUE = /^(INITIALISIERUNG|SIGNAL_|RESERVIERT)/;
const SPEED_FACTOR = 0.015625;     // statusCarSpeed2: 1/64 km/h, 65535 not available

/* a statusFESVehicleDynamicSwitchHMI value -> a mode name, or undefined when it says nothing */
function modeOf(payload) {
    const x = payload !== null && typeof payload === 'object' ? payload.actualValueModeDrivingExperience : payload;
    const m = typeof x === 'number' ? MODES[x] || String(x) : x === undefined || x === null ? undefined : String(x);
    return !m || NO_VALUE.test(m) ? undefined : m;
}

/* a statusCarSpeed2 value -> km/h, or null (no signal) */
function speedOf(payload) {
    const v = payload !== null && typeof payload === 'object' ? payload.speedVehicleCentreOfGravity : payload;
    return typeof v === 'number' && isFinite(v) && v >= 0 && v < 65535 ? v * SPEED_FACTOR : null;
}

const isMode = (m) => Object.keys(MODES).some((k) => MODES[k] === m);

/* deps: { get(key) -> setting, now() -> ms, setTimeout, clearTimeout, send(mode) -> Promise (the car took it),
 * log(line), changed() (the status text may have changed) } */
function createController(deps) {
    const now = deps.now, log = deps.log;
    let state, mode, phev = false, speed = null;
    let cycle = null;               // { since, startDone, manual }
    let armed = false, seenState = false;
    let cand = null;                // { target, timer }: a wish waiting out the delay
    let pending = null;             // { target, why, tries, lastT, timer }: asked of the car, not reported yet
    let blockedUntil = 0, blockTimer = null, startTimer = null, own = null, last = null;

    const get = (k) => deps.get(k);
    const on = () => get('enabled') !== false;
    const low = () => (isMode(get('low')) ? get('low') : START_DEFAULT);
    const high = () => (isMode(get('high')) ? get('high') : 'PHEV_SPORT_INDIVIDUAL');
    const up = () => (Number.isFinite(get('up')) ? get('up') : 30);
    // always at least 1 km/h under `up`: at the same speed for both, the mode would go back and forth there
    const down = () => Math.min(Number.isFinite(get('down')) ? get('down') : 25, up() - 1);
    const delayMs = () => (Number.isFinite(get('delay')) ? get('delay') : 2) * 1000;
    const manualWins = () => get('manual') !== false;

    function clearCand() { if (cand && cand.timer !== null) deps.clearTimeout(cand.timer); cand = null; }
    function clearPending() { if (pending && pending.timer !== null) deps.clearTimeout(pending.timer); pending = null; }
    function reset() {
        clearCand(); clearPending();
        if (blockTimer !== null) deps.clearTimeout(blockTimer);
        if (startTimer !== null) deps.clearTimeout(startTimer);
        blockTimer = startTimer = null;
        blockedUntil = 0;
    }

    /* the mode the speed rule wants now, or null (nothing to do) */
    function wanted() {
        if (!on() || state !== 10 || !cycle || !phev || mode === undefined || speed === null) return null;
        // a moving car does not wait for the start step (it is for a car that stands at its start)
        if ((!cycle.startDone && speed < 3) || (cycle.manual && manualWins())) return null;
        // the same mode low and high: no speed rule, the mode is held (put back whenever it is another one, unless a manual choice stands)
        if (low() === high()) return mode !== low() ? low() : null;
        if (speed >= up() && mode !== high()) return high();
        if (speed <= down() && mode === high()) return low();
        return null;
    }

    /* what happened last, for the screen: kind switched | manual | failed */
    function note(kind, m) { last = kind ? { kind, mode: m, speed: speed === null ? null : Math.round(speed) } : null; deps.changed(); }

    /* ask the car for `target`: up to TRIES times, TRY_MS apart, while it is still wanted */
    function request(target, why, stillWanted) {
        clearPending();
        pending = { target, why, tries: 0, lastT: 0, timer: null, stillWanted };
        kick();
    }
    function kick() {
        const p = pending;
        if (!p) return;
        p.timer = null;
        if (mode === p.target) { pending = null; return; }
        if (!on() || state !== 10 || !p.stillWanted()) { log('request for ' + p.target + ' dropped (no longer wanted)'); pending = null; return; }
        if (p.tries >= TRIES && !(cycle && now() - cycle.since < EARLY_MS)) {
            log('the car did not take ' + p.target + ' after ' + p.tries + ' requests (mode ' + mode + '), pause ' + RETRY_AFTER_MS / 1000 + ' s');
            blockedUntil = now() + RETRY_AFTER_MS;
            if (blockTimer !== null) deps.clearTimeout(blockTimer);
            blockTimer = deps.setTimeout(() => { blockTimer = null; evaluate(); }, RETRY_AFTER_MS);
            pending = null;
            note('failed', p.target);
            return;
        }
        p.tries++;
        p.lastT = now();
        own = { mode: p.target, until: now() + OWN_MS };
        if (p.tries <= TRIES || p.tries % 5 === 0) log('switching to ' + p.target + ' (' + p.why + ', request ' + p.tries + ', mode now ' + mode + ', speed ' + (speed === null ? '?' : Math.round(speed)) + ' km/h)');
        let res;
        try { res = deps.send(p.target); } catch (e) { res = Promise.reject(e); }
        Promise.resolve(res).catch((e) => { if (mode !== p.target) log('request: ' + (e && e.message || e)); });
        p.timer = deps.setTimeout(kick, TRY_MS);
    }

    /* look again at what is wanted: start the delay for a new wish, drop one that is gone */
    function evaluate() {
        if (pending) return;
        const w = wanted();
        if (w === null || now() < blockedUntil) { clearCand(); return; }
        if (cand && cand.target === w) return;
        clearCand();
        const t = { target: w, timer: null };
        cand = t;
        const fire = () => {
            if (cand !== t) return;
            cand = null;
            if (wanted() === w) request(w, speed >= up() ? 'speed over ' + up() : 'speed under ' + down(), () => wanted() === w);
        };
        if (delayMs() <= 0) fire();
        else t.timer = deps.setTimeout(fire, delayMs());
    }

    /* the start step: the low speed mode once, when the car starts in the default */
    function startStep() {
        if (!cycle || cycle.startDone || state !== 10) return;
        // the car may still report the last mode for a moment after it is ready: look after START_DELAY_MS
        if (now() - cycle.since < START_DELAY_MS) return;
        if (!on()) { cycle.startDone = true; return; }
        if (now() - cycle.since > START_WINDOW_MS) { cycle.startDone = true; return; }
        if (mode === undefined) return;
        if (!phev) { cycle.startDone = true; log('not a plug-in hybrid (mode ' + mode + '): nothing to do'); return; }
        if (get('atStart') === false) { cycle.startDone = true; return; }
        cycle.startDone = true;
        if (mode === low()) { log('start: already in ' + mode); return; }
        if (mode !== START_DEFAULT) {
            if (manualWins()) { cycle.manual = true; cycle.startLeft = true; log('start: left as it is (' + mode + ' is not the start default)'); return; }
        }
        request(low(), 'start', () => cycle !== null && !cycle.manual);
    }

    const api = {
        onState(n) {
            const first = !seenState;
            seenState = true;
            const before = state;
            state = n;
            if (n < 8) { armed = true; cycle = null; reset(); note(); return; }
            if (n === 10 && before !== 10) {
                // a head unit that started mid-drive (already moving) is not a start: the start step is skipped
                const fresh = armed || (first && (speed === null || speed < 3));
                armed = false;
                cycle = { since: now(), startDone: !fresh, manual: false };
                log('drive cycle: ' + (fresh ? 'start' : 'already under way') + ', mode ' + mode + ', speed ' + (speed === null ? '?' : Math.round(speed)) + ' km/h');
                if (!cycle.startDone) startTimer = deps.setTimeout(() => { startTimer = null; startStep(); evaluate(); }, START_DELAY_MS);
                evaluate();
            } else if (n !== 10) { reset(); }
            deps.changed();
        },
        onMode(payload) {
            const m = modeOf(payload);
            if (m === undefined || m === mode) return;
            const before = mode;
            mode = m;
            if (/^PHEV_/.test(m) && !phev) { phev = true; log('a plug-in hybrid (driving mode ' + m + ')'); }
            log('mode ' + m);
            const t = now();
            if (pending && m === pending.target) { log('the car reports ' + m + ' after ' + pending.tries + (pending.tries === 1 ? ' request' : ' requests')); note('switched', m); clearPending(); own = null; }
            else if (own && m === own.mode && t < own.until) { note('switched', m); own = null; }
            else if (cycle && cycle.startLeft && t - cycle.since <= SETTLE_MS && !pending) {
                // the start step looked early and saw the last mode; the car now reports its start mode: look again
                cycle.startLeft = false; cycle.manual = false; cycle.startDone = false;
                log('start: the car settles in ' + m + ', the start step looks again');
            } else if (cycle && before !== undefined && t - cycle.since > SETTLE_MS && !pending) {
                // a mode of the pair (the low or the high one) is not a manual choice: the driver is back in the rule, which goes on
                if (m === low() || m === high()) { if (cycle.manual) { cycle.manual = false; clearCand(); log('back in ' + m + ': the speed rule works again'); } }
                else if (manualWins()) { cycle.manual = true; clearCand(); log('manual choice ' + m + ': left alone until you are back in ' + low() + ' or ' + high() + ', or the next start'); note('manual', m); }
            } else if (cycle && before !== undefined && pending && m !== before) {
                // another mode while a request waits: the driver chose it
                if (m === low() || m === high()) { cycle.manual = false; clearPending(); clearCand(); log('back in ' + m + ' while a request waited: the speed rule works again'); }
                else if (manualWins()) { cycle.manual = true; clearPending(); clearCand(); log('manual choice ' + m + ' while a request waited: left alone'); note('manual', m); }
            }
            if (cycle && !cycle.startDone) startStep();
            evaluate();
            deps.changed();
        },
        onSpeed(payload) {
            const v = speedOf(payload);
            const before = speed === null ? null : Math.round(speed);
            speed = v === null ? null : Math.round(v);   // whole km/h as shown: a standing car reports 0.4, which is not '0 or less'
            if (cycle && !cycle.startDone && speed !== null && speed >= 3) { cycle.startDone = true; log('moving already (' + speed + ' km/h): no start step'); }
            if ((v === null ? null : Math.round(v)) !== before) { evaluate(); deps.changed(); }
        },
        /* a setting changed */
        reload() { evaluate(); startStep(); deps.changed(); },
        /* for the screen: { on, mode, speed, state, phev, manual, pending, last: { kind, mode, speed } | null } */
        status() {
            return { on: on(), mode, speed: speed === null ? null : Math.round(speed), state, phev,
                manual: !!(cycle && cycle.manual && manualWins()), pending: pending ? pending.target : null, last };
        },
        stop() { reset(); },
    };
    return api;
}

module.exports = { MODES, START_DEFAULT, TRIES, TRY_MS, RETRY_AFTER_MS, EARLY_MS, SETTLE_MS, modeOf, speedOf, createController };
