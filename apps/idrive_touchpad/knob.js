'use strict';
/*
 * knob.js - presses a button of the car's for a sign. An app cannot: iDrive Buttons Service (nav-buttongate 0.2.7, a library in the car's HMI) gives
 * the HMI one press each time KEY is written. An update of the service works after the next start of iDrive; till then nothing happens, so its
 * log is read a moment later and ours says what became of the press.
 * key('menu' | 'com' | 'media' | 'nav' | 'map') -> Promise: one press of that button, as BMW has it; false when the service did not do it.
 * The service can also press and turn the knob (files press, turn): used for the lists of BMW and the frame over CarPlay's icons till X 0.6.3.
 */
const KEY = '/run/nav-buttongate/key', SERVICE_LOG = '/var/opt/nav-buttongate/log/hmi.log', KEY_MS = 500, TAIL = 4096;

/** o: { write(file, text), tail(file, bytes) -> text, setTimeout, now() -> wall clock ms, log(line) } */
function createKnob(o) {
    /* what the service wrote since then about a button */
    const said = (at) => {
        let s = null;
        try { o.tail(SERVICE_LOG, TAIL).split('\n').forEach((l) => { const m = /^(\d{13}) button: (.*)$/.exec(l); if (m && Number(m[1]) >= at - 50) s = m[2]; }); } catch (e) { /* no log: no service */ }
        return s;
    };
    return {
        key(name) {
            const at = o.now();
            try { o.write(KEY, name); } catch (e) { o.log('button: ' + name + ' not pressed, no service (' + (e && e.code || e) + ')'); return Promise.resolve(false); }
            return new Promise((res) => o.setTimeout(() => {
                const s = said(at);
                o.log('button: ' + (s || name + ' not pressed, no answer'));
                res(!!s && / pressed for the app$/.test(s) && s.indexOf(name + ' ') === 0);
            }, KEY_MS));
        },
    };
}

module.exports = { createKnob, KEY, SERVICE_LOG };
