'use strict';
/*
 * knob.js - presses the knob for a tap with two fingers in a list. An app cannot: iDrive Buttons Service (nav-buttongate 0.2.6, a library
 * in the car's HMI) gives the HMI one press each time PRESS is written. An update of the service works after the next start of iDrive;
 * till then nothing happens, so its log is read a moment later and ours says what became of the press.
 */
const PRESS = '/run/nav-buttongate/press', SERVICE_LOG = '/var/opt/nav-buttongate/log/hmi.log', LOOK_MS = 1200, TAIL = 4096;

/** o: { write(file, text), tail(file, bytes) -> text, setTimeout, now() -> wall clock ms, log(line) } */
function createKnob(o) {
    return {
        press() {
            const at = o.now();
            try { o.write(PRESS, String(at)); } catch (e) { o.log('knob: not pressed, no service (' + (e && e.code || e) + ')'); return; }
            o.setTimeout(() => {
                let said = null;
                try { o.tail(SERVICE_LOG, TAIL).split('\n').forEach((l) => { const m = /^(\d{13}) knob: (.*)$/.exec(l); if (m && Number(m[1]) >= at - 50) said = m[2]; }); } catch (e) { /* no log: no service */ }
                o.log('knob: ' + (said || 'no answer, iDrive must be restarted after the update'));
            }, LOOK_MS);
        },
    };
}

module.exports = { createKnob, PRESS, SERVICE_LOG };
