'use strict';
/*
 * wake.js - what reaches the app in the first two minutes after its start and after the car wakes, for the log: every key
 * and tilt of the controller as it arrives, the car's interfaces coming and going, and the app itself standing still.
 * Why: keys pressed in the first half minute of a drive did nothing and left no line (the owner's log, 2026-12-24). No
 * line for a key = the car did not pass it on; a line without "hold: ... asked" = it came, but too short or too late.
 * Outside those two minutes nothing runs here. It only looks: no request goes to the car. No car code, for the tests.
 */
const { KEYS, TILTS } = require('./holds');

const WINDOW_MS = 120000, TICK_MS = 1000, LATE_MS = 1500, AWAKE = 5;

/* o: { now, setTimeout, log(line), up() -> { name: true | false } } */
function createWake(o) {
    let until = 0, timer = null, due = 0, asleep = false, tilt = null;
    const seen = {}, was = {};
    const look = () => {
        const all = o.up();
        Object.keys(all).forEach((n) => { if (seen[n] !== all[n]) { seen[n] = all[n]; o.log((all[n] ? 'available: ' : 'not available: ') + n); } });
    };
    const next = () => { due = o.now() + TICK_MS; timer = o.setTimeout(tick, TICK_MS); };
    function tick() {
        timer = null;
        const t = o.now(), late = t - due;
        if (late > LATE_MS) o.log('the app stood still for ' + (late / 1000).toFixed(1) + ' s');
        look();
        if (t < until) next();
    }
    const open = () => { until = o.now() + WINDOW_MS; if (timer === null) next(); };
    return {
        open,
        onState(n) {
            if (n >= AWAKE && asleep) open();
            asleep = n < AWAKE;
        },
        onButtons(v) {
            if (!v || typeof v !== 'object') return;
            Object.keys(v).forEach((b) => {
                if (!/^frontOperationButton/.test(b)) return;
                const is = /GEDRUECKT$/.test(v[b]);
                if (is === !!was[b]) return;
                was[b] = is;
                if (o.now() < until) o.log('key ' + (KEYS[b] || b) + (is ? ' down' : ' up'));
            });
        },
        onKnob(v) {
            if (!v || typeof v !== 'object') return;
            const d = TILTS[String(v.frontRotaryEncoderDeflection).split('_')[0]] || null;
            if (d === tilt) return;
            const before = tilt;
            tilt = d;
            if (o.now() < until) o.log('key ' + (d || before) + (d ? ' down' : ' up'));
        },
    };
}

module.exports = { createWake, WINDOW_MS, TICK_MS };
