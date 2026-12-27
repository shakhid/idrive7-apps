'use strict';
/*
 * blindspot.js - is a car in the blind spot, as BMW's lane change warning tells it with the lamps in the door mirrors:
 * a level a side, null, 'warn' (the lamp lit) or 'acute' (blinking: signalling towards a car there). Three sources, the
 * more urgent one counts:
 *   de.bmw.dass.driverassistanceapplications.LateralCollisionAvoidance lateralCollisionAvoidanceQualifiers and
 *   requestWarningSteeringWheelExteriorMirror, where the car sends them (each new raw value logged once)
 *   the lamps themselves, read from the body controller (UDS 22 D347: a byte the left mirror, a byte the right; 0 off,
 *   1 on, 2 to 4 blinking), on a car that sends neither: the owner's G30 answers it (2026-12-27)
 * After hud-signals.js and mirrorlamps.js of Redline, idrive7-apps (MIT, see LICENSE.idrive7-apps).
 *
 * It repeats the mirrors, a little later: nothing shown never says that the way is free.
 */
const ECU = 0x40, DID = 0xD347;
const POLL_MS = 400, READ_MS = 1500, STALE_MS = 2500, MIN_KMH = 10;
/* after FAILS readings without an answer in a row: the next one this much later, sooner on a car that has answered */
const FAILS = 3, RETRY_MS = 60000, RETRY_SOON_MS = 5000;
const NEVER = [0x11, 0x12, 0x13, 0x31];     // the unit does not know the question

const worse = (a, b) => (a === 'acute' || b === 'acute' ? 'acute' : a || b || null);
const obj = (v) => (v !== null && typeof v === 'object' ? v : {});

const LAMP = { 1: 'warn', 2: 'acute', 3: 'acute', 4: 'acute' };
const known = (b) => b >= 0 && b <= 4;

function levelOf(x) {
    if (typeof x === 'number') return { 1: 'warn', 2: 'acute', 3: 'acute' }[x] || null;
    return typeof x !== 'string' ? null : /ACUTE/.test(x) ? 'acute' : /^WARNING_/.test(x) ? 'warn' : null;
}
const ON = ['FUNCTION_AVAILABLE', 'FUNCTION_AVAILABLE_REDUCED', 'FUNCTION_ACTIVE', 'FUNCTION_ACTIVE_REDUCED', 1, 3, 9, 11];

/* d: { read(ecu, did, ms) (diagread.js, optional), speed() km/h or null, enabled(), onChange(), now, setTimeout, log, once(what, raw), trace } */
function createBlindSpot(d) {
    const none = { left: null, right: null };
    let status = none, mirror = none, lamps = none, last = '';
    let sends = false, refused = 0, fails = 0, everOk = false, okAt = 0, waitTill = 0, timer = null, raw = '';
    const rest = { left: false, right: false };

    const levels = () => ({ left: worse(worse(status.left, mirror.left), lamps.left), right: worse(worse(status.right, mirror.right), lamps.right) });
    function changed() {
        const l = levels(), key = l.left + ' ' + l.right;
        if (key === (last || 'null null')) return;
        last = key;
        d.trace('blind spot ' + key);
        d.onChange();
    }

    const wanted = () => { const v = d.speed(); return !!d.read && refused < FAILS && !sends && d.enabled() && v !== null && v >= MIN_KMH; };
    function arm() { if (timer === null) timer = d.setTimeout(poll, POLL_MS); }
    function forget() { lamps = none; changed(); }
    function poll() {
        timer = null;
        if (!wanted()) { forget(); return; }
        const t = d.now();
        if (t - okAt > STALE_MS) forget();
        arm();
        if (t < waitTill) return;
        d.read(ECU, DID, READ_MS).then(got);
    }
    function failed(why) {
        if (++fails < FAILS) return;
        if (fails === FAILS) d.log('mirror lamps: not read (' + why + '), again in ' + (everOk ? RETRY_SOON_MS : RETRY_MS) / 1000 + ' s');
        waitTill = d.now() + (everOk ? RETRY_SOON_MS : RETRY_MS);
    }
    function got(r) {
        if (r.error === 'busy') return;             // the last reading is still on its way
        if (r.nrc !== undefined && NEVER.indexOf(r.nrc) >= 0 && !everOk) {
            if (++refused === FAILS) d.log('mirror lamps: this car does not tell them (NRC ' + r.nrc.toString(16) + ')');
            return;
        }
        if (!r.data || r.data.length < 2) { failed(r.error || (r.data ? 'short reply' : 'NRC ' + r.nrc.toString(16))); return; }
        fails = refused = 0;
        const l = r.data[0], k = r.data[1], text = 'left ' + l + ' right ' + k;
        if (text !== raw) { raw = text; d.once('mirror lamps', [l, k]); d.trace('mirror lamps ' + text); }
        if (!known(l) && !known(k)) { waitTill = d.now() + RETRY_MS; forget(); return; }
        everOk = true;
        okAt = d.now();
        if (!wanted()) return;                      // stopped while it was asked
        lamps = { left: LAMP[l] || null, right: LAMP[k] || null };
        changed();
    }

    return {
        levels,
        /* the speed or the settings changed */
        check() { if (wanted()) arm(); else if (timer === null) forget(); },
        onStatus(v) {
            const w = obj(obj(v).statusLaneChangeWarning), q = obj(v).qualifierLaneChangeWarning;
            d.once('blind spot', [q, w.statusLaneChangeWarningLeft, w.statusLaneChangeWarningRight]);
            status = { left: levelOf(w.statusLaneChangeWarningLeft), right: levelOf(w.statusLaneChangeWarningRight) };
            if (status.left || status.right || ON.indexOf(q) >= 0) sends = true;
            changed();
        },
        /* a side counts once it has been 0: a car whose lamp at rest is another number shows no mark all day */
        onMirror(v) {
            const l = obj(v).requestExteriorMirrorDisplayWarningLeftHand, r = obj(v).requestExteriorMirrorDisplayWarningRightHand;
            d.once('mirror lamps asked for', [l, r]);
            if (l === 0) rest.left = true;
            if (r === 0) rest.right = true;
            if (l === 0 || r === 0) sends = true;
            mirror = { left: rest.left ? levelOf(l) : null, right: rest.right ? levelOf(r) : null };
            changed();
        },
        /* the provider of the two messages went: the lamps are read again */
        gone() { status = mirror = none; sends = false; changed(); this.check(); },
    };
}

module.exports = { createBlindSpot, ECU, DID, POLL_MS, STALE_MS, MIN_KMH };
