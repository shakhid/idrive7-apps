'use strict';
/*
 * lanewatch.js - when the cluster's green lane sign is on, as far as the car tells it:
 *   de.bmw.dass.driverassistanceapplications.AssistedDrivingViewLateralCollisionAvoidance assistedDrivingViewLcaInput, directionLaneDepartureWarning: the car is
 *     leaving its lane: the sign flashes
 *   de.bmw.dass.pad.communication.AssistedDrivingViewLateralFunctionInput lateralFunctionInputAssistedDrivingView, lsaState: the steering assistant holds the lane:
 *     the sign is lit
 * The names and the values are those of dap.js of Cluster Layouts (eroobeeroo's idrive7-cluster-info, MIT), from the car's catalog. NOT SEEN ON A CAR YET (2027-01-01): so the
 * first raw values of each and every change of what is read out of them go to the log, to compare with the cluster.
 * A warning without a new message ends by itself after STUCK_MS. It repeats the cluster: nothing shown never says that the lane is kept.
 */
const WARN = 'de.bmw.dass.driverassistanceapplications.AssistedDrivingViewLateralCollisionAvoidance';
const HOLD = 'de.bmw.dass.pad.communication.AssistedDrivingViewLateralFunctionInput';
const FIELDS = { [WARN]: 'assistedDrivingViewLcaInput', [HOLD]: 'lateralFunctionInputAssistedDrivingView' };
const STUCK_MS = 10000, FLASH_MS = 334, RAW_FIRST = 3, RAW_MOST = 40;

const DIRECTIONS = { NO_WARNING: null, WARNING_LEFT: 'left', WARNING_RIGHT: 'right', WARNING_BOTH_SIDES: 'both', 0: null, 1: 'left', 2: 'right', 3: 'both' };
const ACTIVE = /FOLLOW|HOO_|LANECHANGEASSISTANT|EMERGENCYSTOPASSISTANT|ACTIVE_CONTROL/, ACTIVE_NUMBERS = [5, 12, 13, 14, 15, 16, 17, 18, 19, 20];

const isObject = (v) => v !== null && typeof v === 'object';
const plain = (v) => (isObject(v) ? (v.name !== undefined ? v.name : v.value) : v);
/* the value under `key`, however deep the binding wraps it */
function find(v, key, depth) {
    if (!isObject(v) || (depth || 0) > 6) return undefined;
    if (Object.prototype.hasOwnProperty.call(v, key)) return v[key];
    for (const k of Object.keys(v)) { const r = find(v[k], key, (depth || 0) + 1); if (r !== undefined) return r; }
    return undefined;
}
/* 'left', 'right', 'both', null: none */
const warningOf = (v) => { const d = DIRECTIONS[plain(find(v, 'directionLaneDepartureWarning'))]; return d === undefined ? null : d; };
function holdsOf(v) {
    const s = plain(find(v, 'lsaState'));
    return typeof s === 'string' ? ACTIVE.test(s) && !/INACTIVE|NOT_ACTIVE/.test(s) : typeof s === 'number' && ACTIVE_NUMBERS.indexOf(s) >= 0;
}

/* d: { watch(iface, handlers, onAvail), now, setTimeout, clearTimeout, log, trace, onChange() } */
function createLaneWatch(d) {
    let warning = null, holds = false, from = 0, timer = null, started = false;
    const raws = {};
    function raw(what, v, changed) {
        const q = raws[what] || (raws[what] = { n: 0, last: '' }), text = String(JSON.stringify(v)).slice(0, 600);
        if (text === q.last) return;
        q.last = text;
        // a value that never rests must not push the rest out of the log
        if (q.n < RAW_FIRST || (changed && q.n < RAW_MOST)) { q.n++; d.log('lane ' + what + ' raw ' + text); } else d.trace('lane ' + what + ' raw ' + text);
    }
    function arm() {
        if (timer !== null) d.clearTimeout(timer);
        timer = warning === null ? null : d.setTimeout(() => { timer = null; d.log('lane warning: nothing new for ' + STUCK_MS / 1000 + ' s, taken for over'); setWarning(null); }, STUCK_MS);
    }
    function setWarning(w) {
        const was = warning;
        warning = w;
        if (w !== null && was === null) from = d.now();
        arm();
        if (w === was) return;
        d.log('lane warning ' + (w || 'off'));
        d.onChange();
    }
    function setHolds(h) {
        if (h === holds) return;
        holds = h;
        d.log('lane holding ' + (h ? 'on' : 'off'));
        d.onChange();
    }
    return {
        /* asked for once the sign is switched on, kept until the service ends (the binding has no unsubscribing) */
        start() {
            if (started) return;
            started = true;
            d.watch(WARN, { [FIELDS[WARN]]: (v) => { const w = warningOf(v); raw('warning', v, w !== warning); setWarning(w); } }, (a) => { if (!a) setWarning(null); });
            d.watch(HOLD, { [FIELDS[HOLD]]: (v) => { const h = holdsOf(v); raw('holding', v, h !== holds); setHolds(h); } }, (a) => { if (!a) setHolds(false); });
        },
        /* when: 'cluster' or 'flash'. -> { on, dark: the dark half of a flash, next: when that changes, or null } */
        state(when, t) {
            if (warning !== null) { const half = FLASH_MS / 2, n = Math.max(0, Math.floor((t - from) / half)); return { on: true, dark: n % 2 === 1, next: from + (n + 1) * half }; }
            return { on: holds && when !== 'flash', dark: false, next: null };
        },
    };
}

module.exports = { createLaneWatch, warningOf, holdsOf, WARN, HOLD, FIELDS, FLASH_MS, STUCK_MS };
