'use strict';
/*
 * gate.js - tells iDrive Buttons Service (the tool nav-buttongate, a library in the car's HMI) which of NAV and MAP this
 * app wants to itself: the file /run/nav-buttongate/gate, touched every TICK_MS while a key is wanted. Its words: "nav",
 * "map" (a short press does not reach the HMI, so BMW's map does not come up before CarPlay; held 2 s it does), "nav+",
 * "map+" (held too: the app has its own action for the hold). Nothing wanted, the app gone or hung: the file is not
 * touched, it is old within 0.6 s and the HMI gets every key again. Without the tool the file does nothing.
 * "tn700" (0.2.5; also te, ts, tw): the joystick tilted north and held that many ms is the app's, BMW does not act when it is let go.
 * "voice" (0.2.4 of the service): the wheel's voice key, a press and a hold change places (Siri / BMW's assistant);
 * "speech" in its place while Siri is on: the key is the car's own, so a press stops Siri.
 * Nothing assigned at all (rest()): no timer runs; start() again when a setting changes.
 * No car or kit code: the tests run it on a fake clock and a fake file system.
 */
const FILE = '/run/nav-buttongate/gate';
const TICK_MS = 200;

/** o: { words() -> e.g. ['nav', 'map+'], rest() (optional) -> true: no words can come until a setting changes, write(file, text), touch(file), setTimeout, log(line), file } */
function createGate(o) {
    const file = o.file || FILE;
    let text = null, said = '', failed = null, timer = null;     // text: what the file holds; said: the words last logged
    function tick() {
        timer = null;
        let w = [];
        try { w = o.words() || []; } catch (e) { w = []; }
        const now = w.join(' ');
        if (now !== said) { said = now; o.log('gate: ' + (now || 'off')); }
        try {
            if (now && now !== text) o.write(file, now);
            else if (now) o.touch(file);
            if (failed) { failed = null; o.log('gate: written again'); }
            text = now || null;
        } catch (e) {
            const why = String(e && (e.code || e.message) || e);
            if (failed !== why) o.log('gate: cannot write ' + file + ': ' + why);
            failed = why; text = null;
        }
        if (!now && o.rest && o.rest()) return;
        timer = o.setTimeout(tick, TICK_MS);
        if (timer && timer.unref) timer.unref();
    }
    return {
        start() { if (!timer) tick(); },
        /** what was last written: '' when nothing is wanted */
        words: () => text || '',
    };
}

module.exports = { createGate, FILE, TICK_MS };
