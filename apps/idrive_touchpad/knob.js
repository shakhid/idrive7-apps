'use strict';
/*
 * knob.js - presses the knob for a tap with two fingers on an icon of CarPlay. An app cannot: iDrive Buttons Service (nav-buttongate 0.2.6, a library
 * in the car's HMI) gives the HMI one press each time PRESS is written. An update of the service works after the next start of iDrive;
 * till then nothing happens, so its log is read a moment later and ours says what became of the press.
 * key('menu' | 'com' | 'media' | 'nav' | 'map') -> Promise: one press of that button of the car's (0.2.7), as BMW has it; false when the service did not do it.
 * turn(1 / -1): one step of the knob (nav-buttongate 0.2.7), for the frame over CarPlay's icons. Many come in a row, so the log is read once for them.
 */
const PRESS = '/run/nav-buttongate/press', TURN = '/run/nav-buttongate/turn', KEY = '/run/nav-buttongate/key', SERVICE_LOG = '/var/opt/nav-buttongate/log/hmi.log', LOOK_MS = 1200, ROW_MS = 3500, KEY_MS = 500, TAIL = 4096;

/** o: { write(file, text), tail(file, bytes) -> text, setTimeout, now() -> wall clock ms, log(line) } */
function createKnob(o) {
    let asked = false;                                 // the log is to be read for the turns
    /* what the service wrote since then about a "knob" or a "button" */
    const said = (what, at) => {
        let s = null;
        try { o.tail(SERVICE_LOG, TAIL).split('\n').forEach((l) => { const m = /^(\d{13}) (knob|button): (.*)$/.exec(l); if (m && m[2] === what && Number(m[1]) >= at - 50) s = m[3]; }); } catch (e) { /* no log: no service */ }
        return s;
    };
    const look = (at) => o.setTimeout(() => {
        asked = false;
        o.log('knob: ' + (said('knob', at) || 'no answer, iDrive must be restarted after the update'));
    }, LOOK_MS);
    const ask = (file, text, what) => { const at = o.now(); try { o.write(file, text(at)); return at; } catch (e) { o.log('knob: not ' + what + ', no service (' + (e && e.code || e) + ')'); return null; } };
    let last = -Infinity;
    return {
        press() { const at = ask(PRESS, String, 'pressed'); if (at !== null) look(at); },
        key(name) {
            const at = o.now();
            try { o.write(KEY, name); } catch (e) { o.log('button: ' + name + ' not pressed, no service (' + (e && e.code || e) + ')'); return Promise.resolve(false); }
            return new Promise((res) => o.setTimeout(() => {
                const s = said('button', at);
                o.log('button: ' + (s || name + ' not pressed, no answer'));
                res(!!s && / pressed for the app$/.test(s) && s.indexOf(name + ' ') === 0);
            }, KEY_MS));
        },
        turn(by) {
            const row = o.now() - last < ROW_MS;
            last = o.now();
            const at = ask(TURN, () => String(by), 'turned');
            // the service writes one line for a row of turns
            if (at !== null && !asked && !row) { asked = true; look(at); }
        },
    };
}

module.exports = { createKnob, PRESS, TURN, KEY, SERVICE_LOG };
