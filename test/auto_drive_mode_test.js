'use strict';
/**
 * test/auto_drive_mode_test.js - «Авто режим» (Auto Drive Mode 0.1.0): режим движения по скорости.
 * Логика (apps/auto_drive_mode/logic.js) гоняется с поддельными часами и поддельной машиной; проверяются пороги и
 * задержка, ручной выбор, повторы запроса, что ничего не делается вне состояния «готов ехать», что в машину уходит
 * только запрос режима, и что app.json, подписи и словарь согласованы.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'apps', 'auto_drive_mode');
const logic = require(path.join(APP, 'logic.js'));
const view = require(path.join(APP, 'view.js'));
const vstate = require(path.join(APP, 'vehiclestate.js'));
const spec = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));

let passed = 0;
function test(name, fn) {
    try { fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
}

/* a test that waits: its result is printed when it ends */
function testAsync(name, fn) {
    Promise.resolve().then(fn).then(() => { passed++; console.log('ok   ' + name); },
        (e) => { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; });
}

const QUIET = { error() {}, warn() {}, info() {}, debug() {} };
const KMH = (v) => Math.round(v / 0.015625);     // statusCarSpeed2 raw
const MODE = (name) => ({ actualValueModeDrivingExperience: name });

/* the kit's QR parts next to a copy of the app */
const KIT = path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit', 'runtime');
const KIT_QR = (dir) => {
    ['qr.js', 'qrlog.js', 'qrlog-dict-1.txt'].forEach((f) => fs.copyFileSync(path.join(KIT, f), path.join(dir, 'kit', f)));
    fs.writeFileSync(path.join(dir, 'kit', 'sheet.js'), 'module.exports = {};\n');
};
const LOGGED = new Set();      // every line logic.js wrote in these tests

/* a controller on a fake clock and a fake car: sent = the modes asked for; the car takes them unless `deaf` */
function rig(settings, opts) {
    opts = opts || {};
    const cfg = Object.assign({ enabled: true, low: 'PHEV_HYBRID_STANDARD', high: 'PHEV_SPORT_INDIVIDUAL', up: 30, down: 25, delay: 2, manual: true, atStart: true }, settings);
    let t = 100000;
    const timers = [];
    const sent = [], logs = [];
    const r = { sent, logs, cfg, deaf: !!opts.deaf };
    r.c = logic.createController({
        get: (k) => cfg[k], learnt: (k) => { cfg._kind = k; }, now: () => t, log: (l) => { logs.push(l); LOGGED.add(l); }, changed: () => {},
        setTimeout: (fn, ms) => { const x = { fn, at: t + ms, live: true }; timers.push(x); return x; },
        clearTimeout: (x) => { if (x) x.live = false; },
        send: (m) => { sent.push(m); if (!r.deaf) r.later = m; return Promise.resolve(); },
    });
    /* time passes: due timers run in order; afterwards the car reports what it took */
    r.wait = (ms) => {
        const end = t + ms;
        for (;;) {
            const due = timers.filter((x) => x.live && x.at <= end).sort((a, b) => a.at - b.at)[0];
            if (!due) break;
            t = due.at; due.live = false; due.fn();
            if (r.later) { const m = r.later; r.later = null; r.c.onMode(MODE(m)); }
        }
        t = end;
    };
    /* the car answers at once: what it was asked for is reported after each event */
    const flush = () => { if (r.later) { const m = r.later; r.later = null; r.c.onMode(MODE(m)); } };
    r.speed = (kmh) => { r.c.onSpeed({ speedVehicleCentreOfGravity: KMH(kmh) }); flush(); };
    r.mode = (m) => { r.c.onMode(MODE(m)); flush(); };
    r.state = (n) => { r.c.onState(n); flush(); };
    /* the car starts: parked, then ready to drive, in Hybrid, standing, the settle time over */
    r.drive = (mode) => {
        r.state(2); r.mode(mode || 'PHEV_HYBRID_STANDARD'); r.speed(0); r.state(8); r.state(10); r.wait(10000);
    };
    return r;
}

test('the car\'s values: mode by name or number, speed in 1/64 km/h', () => {
    assert.strictEqual(logic.modeOf(MODE('PHEV_SPORT_INDIVIDUAL')), 'PHEV_SPORT_INDIVIDUAL');
    assert.strictEqual(logic.modeOf(MODE(16)), 'PHEV_SPORT_INDIVIDUAL');
    assert.strictEqual(logic.modeOf(MODE(17)), 'PHEV_HYBRID_STANDARD');
    assert.strictEqual(logic.modeOf(MODE('SIGNAL_UNBEFUELLT')), undefined);
    assert.strictEqual(logic.modeOf(MODE('INITIALISIERUNG')), undefined);
    assert.strictEqual(logic.modeOf({}), undefined);
    assert.strictEqual(logic.speedOf({ speedVehicleCentreOfGravity: 64 * 30 }), 30);
    assert.strictEqual(logic.speedOf({ speedVehicleCentreOfGravity: 65535 }), null);
    assert.strictEqual(logic.speedOf({}), null);
});

test('the car\'s state: by value, or by the partial networks it keeps awake', () => {
    assert.strictEqual(vstate.fromValue({ statusConditionVehicle: 'FAHREN' }), 10);
    assert.strictEqual(vstate.fromValue({ statusConditionVehicle: 8 }), 8);
    assert.strictEqual(vstate.fromValue({ controlBasePartialNetworks: 'KOM_FAHREN' }), 10);
    assert.strictEqual(vstate.fromValue({ controlBasePartialNetworks: 'KEINE_KOMMUNIKATION' }), 1);
    assert.strictEqual(vstate.fromValue({}), undefined);
});

test('up over the threshold: the high mode after the delay, not before', () => {
    const r = rig();
    r.drive();
    r.speed(31);
    r.wait(1900);
    assert.deepStrictEqual(r.sent, []);
    r.wait(200);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
    assert.strictEqual(r.c.status().mode, 'PHEV_SPORT_INDIVIDUAL');
    assert.strictEqual(r.c.status().last.kind, 'switched');
});

test('down under the threshold: back to the low mode; in between nothing changes', () => {
    const r = rig();
    r.drive();
    r.speed(35); r.wait(2100);
    r.speed(27); r.wait(10000);              // between 25 and 30: stays
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
    r.speed(24); r.wait(2100);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL', 'PHEV_HYBRID_STANDARD']);
});

test('a wish that goes away within the delay sends nothing', () => {
    const r = rig();
    r.drive();
    r.speed(33); r.wait(1000);
    r.speed(20); r.wait(5000);
    assert.deepStrictEqual(r.sent, []);
    r.speed(33); r.wait(1000); r.speed(34); r.wait(1200);   // a new value over the threshold does not restart the delay
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
});

test('delay 0 switches at once; the thresholds are the user\'s; down never above up', () => {
    const r = rig({ delay: 0, up: 50, down: 40 });
    r.drive();
    r.speed(49); r.wait(100);
    assert.deepStrictEqual(r.sent, []);
    r.speed(50);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
    const q = rig({ delay: 0, up: 20, down: 60 });     // down above up: taken as 1 km/h under it
    q.drive();
    q.speed(21); assert.deepStrictEqual(q.sent, ['PHEV_SPORT_INDIVIDUAL']);
    q.speed(19); assert.deepStrictEqual(q.sent, ['PHEV_SPORT_INDIVIDUAL', 'PHEV_HYBRID_STANDARD']);
});

test('the modes are the user\'s: Eco below, Sport above', () => {
    const r = rig({ low: 'PHEV_HYBRID_ECO', high: 'PHEV_SPORT_STANDARD', atStart: false });
    r.drive();
    r.speed(40); r.wait(2100);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_STANDARD']);
    r.speed(10); r.wait(2100);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_STANDARD', 'PHEV_HYBRID_ECO']);
});

test('at start: the low mode once when the car starts in the default; none when it is the default', () => {
    const a = rig({ low: 'PHEV_ELECTRIC_STANDARD' });
    a.drive();
    assert.deepStrictEqual(a.sent, ['PHEV_ELECTRIC_STANDARD']);
    const b = rig();
    b.drive();
    assert.deepStrictEqual(b.sent, []);
    const c = rig({ low: 'PHEV_ELECTRIC_STANDARD', atStart: false });
    c.drive(); c.speed(5); c.wait(5000);
    assert.deepStrictEqual(c.sent, []);
});

test('at start: a mode chosen already (not the default) is left alone, and the speed rule too', () => {
    const r = rig({ low: 'PHEV_ELECTRIC_STANDARD' });
    r.drive('PHEV_SPORT_INDIVIDUAL');
    r.speed(60); r.wait(5000); r.speed(5); r.wait(5000);
    assert.deepStrictEqual(r.sent, []);
    assert.strictEqual(r.c.status().manual, true);
});

test('after a long stand: every start sets the low mode again, a new drive cycle each time', () => {
    const r = rig({ low: 'PHEV_HYBRID_ECO' });
    r.drive();
    assert.deepStrictEqual(r.sent, ['PHEV_HYBRID_ECO']);
    r.state(12); r.state(2);                         // switched off, parked
    r.mode('PHEV_HYBRID_STANDARD');                  // the car starts in Hybrid again
    r.state(8); r.state(10); r.wait(10000);
    assert.deepStrictEqual(r.sent, ['PHEV_HYBRID_ECO', 'PHEV_HYBRID_ECO']);
});

test('manual choice wins: a mode outside the pair is left alone until the next start', () => {
    const r = rig();
    r.drive();
    r.speed(10);
    r.mode('PHEV_SPORT_PLUS');                       // the driver pressed the button: XtraBoost, not Hybrid or Sport Individual
    r.wait(5000); r.speed(60); r.wait(5000); r.speed(5); r.wait(5000);
    assert.deepStrictEqual(r.sent, []);
    assert.strictEqual(r.c.status().manual, true);
    r.state(12); r.state(2); r.mode('PHEV_HYBRID_STANDARD'); r.state(8); r.state(10);   // next start: it works again
    r.wait(10000);
    r.speed(40); r.wait(2100);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
});

test('back in a mode of the pair after a manual choice: the speed rule works again at once', () => {
    const r = rig();
    r.drive();
    r.speed(10);
    r.mode('PHEV_SPORT_PLUS'); r.wait(5000);
    r.speed(60); r.wait(5000);
    assert.deepStrictEqual(r.sent, []);
    r.mode('PHEV_SPORT_INDIVIDUAL');                 // back in the high mode
    assert.strictEqual(r.c.status().manual, false);
    r.speed(5); r.wait(2100);                        // slow: the rule brings Hybrid back
    assert.deepStrictEqual(r.sent, ['PHEV_HYBRID_STANDARD']);
    r.mode('PHEV_ELECTRIC_STANDARD'); r.wait(5000);  // another manual choice
    assert.strictEqual(r.c.status().manual, true);
    r.mode('PHEV_HYBRID_STANDARD');                  // back in the low mode
    assert.strictEqual(r.c.status().manual, false);
    r.speed(40); r.wait(2100);
    assert.deepStrictEqual(r.sent, ['PHEV_HYBRID_STANDARD', 'PHEV_SPORT_INDIVIDUAL']);
});

test('a pair of Electric and Sport Individual: Hybrid is a manual choice, Electric is not', () => {
    const r = rig({ low: 'PHEV_ELECTRIC_STANDARD' });
    r.drive();                                       // the start sets Electric
    assert.deepStrictEqual(r.sent, ['PHEV_ELECTRIC_STANDARD']);
    r.mode('PHEV_HYBRID_STANDARD'); r.wait(5000);    // the driver chose Hybrid
    assert.strictEqual(r.c.status().manual, true);
    r.speed(60); r.wait(5000);
    assert.deepStrictEqual(r.sent, ['PHEV_ELECTRIC_STANDARD']);
    r.mode('PHEV_ELECTRIC_STANDARD');                // back in the low mode
    assert.strictEqual(r.c.status().manual, false);
    r.wait(2100);                                    // fast again in Electric: the high mode comes
    assert.deepStrictEqual(r.sent, ['PHEV_ELECTRIC_STANDARD', 'PHEV_SPORT_INDIVIDUAL']);
});

test('a manual mode of the pair is held by manual choice only outside it; wins off changes nothing', () => {
    const r = rig({ manual: false });
    r.drive();
    r.speed(10);
    r.mode('PHEV_SPORT_PLUS'); r.wait(2100);         // the rule goes on (up needs speed)
    r.speed(5); r.wait(2100);
    assert.strictEqual(r.c.status().manual, false);
});

test('manual choice wins off: the speed rule goes on after the driver\'s choice', () => {
    const r = rig({ manual: false });
    r.drive();
    r.speed(10);
    r.mode('PHEV_SPORT_INDIVIDUAL');
    r.wait(2100);
    assert.deepStrictEqual(r.sent, ['PHEV_HYBRID_STANDARD']);
});

test('a mode the car reports in the first seconds is its start, not a choice', () => {
    const r = rig();
    r.state(2); r.mode('PHEV_ELECTRIC_STANDARD'); r.speed(0); r.state(8); r.state(10);
    r.wait(1500); r.mode('PHEV_HYBRID_STANDARD');    // the car settles in Hybrid
    r.wait(10000);
    assert.strictEqual(r.c.status().manual, false);
    r.speed(40); r.wait(2100);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
});

test('in the first minute of a drive the car is asked every two seconds without the pause, until it takes the mode', () => {
    const r = rig({}, { deaf: true });
    r.state(2); r.mode('PHEV_HYBRID_STANDARD'); r.speed(0); r.state(8); r.state(10); r.wait(3000);
    r.speed(40); r.wait(2000);
    r.wait(20000);
    assert.strictEqual(r.sent.length, 11);
    r.deaf = false; r.wait(2000);
    assert.strictEqual(r.c.status().mode, 'PHEV_SPORT_INDIVIDUAL');
    assert.strictEqual(r.c.status().last.kind, 'switched');
    r.wait(60000); assert.strictEqual(r.sent.length, 12, 'taken: not asked any more');
    // never taken: it gives up after the minute, and the pause is back
    const q = rig({}, { deaf: true });
    q.state(2); q.mode('PHEV_HYBRID_STANDARD'); q.speed(0); q.state(8); q.state(10); q.wait(3000); q.speed(40); q.wait(60000);
    assert.strictEqual(q.c.status().last.kind, 'failed');
});

test('later in the drive: five requests two seconds apart, then a pause of ten', () => {
    const r = rig({}, { deaf: true });
    r.drive(); r.wait(60000);
    r.speed(40);
    r.wait(2000);
    assert.strictEqual(r.sent.length, 1);
    for (let n = 2; n <= 5; n++) { r.wait(2000); assert.strictEqual(r.sent.length, n); }
    r.wait(2000);
    assert.strictEqual(r.sent.length, 5);
    assert.strictEqual(r.c.status().last.kind, 'failed');
    r.wait(6000); assert.strictEqual(r.sent.length, 5);        // still in the pause
    r.wait(6000); assert.strictEqual(r.sent.length, 6);        // asks again after it (and the delay)
});

test('start: the request goes one second after the car is ready; a late start mode makes the start step look again', () => {
    const r = rig({ delay: 0, low: 'PHEV_SPORT_PLUS', high: 'PHEV_SPORT_PLUS' });
    r.state(2); r.mode('PHEV_HYBRID_STANDARD'); r.speed(0); r.state(8); r.state(10);
    r.wait(900); assert.deepStrictEqual(r.sent, []);
    r.wait(200); assert.deepStrictEqual(r.sent, ['PHEV_SPORT_PLUS']);
    // the car reports the last mode first (Electric, not the default: left alone), then its start mode Hybrid
    const q = rig({ low: 'PHEV_SPORT_PLUS', high: 'PHEV_SPORT_INDIVIDUAL' });
    q.state(2); q.mode('PHEV_ELECTRIC_STANDARD'); q.speed(0); q.state(8); q.state(10);
    q.wait(1100); assert.deepStrictEqual(q.sent, []);
    q.mode('PHEV_HYBRID_STANDARD'); q.wait(100);
    assert.deepStrictEqual(q.sent, ['PHEV_SPORT_PLUS']);
    assert.strictEqual(q.c.status().manual, false);
});

test('a request is dropped when the speed no longer wants it', () => {
    const r = rig({}, { deaf: true });
    r.drive();
    r.speed(40); r.wait(2000);
    assert.strictEqual(r.sent.length, 1);
    r.speed(15);
    r.wait(20000);
    assert.strictEqual(r.sent.length, 1);
});

test('nothing outside "ready to drive": parked, starting, switching off, no state, no speed', () => {
    const r = rig({ delay: 0 });
    r.mode('PHEV_HYBRID_STANDARD'); r.speed(80);               // no state seen yet
    assert.deepStrictEqual(r.sent, []);
    r.state(5); r.speed(80); r.speed(0); r.speed(90);
    r.state(8); r.speed(95);
    assert.deepStrictEqual(r.sent, []);
    r.state(10); r.wait(10000);                                // moving when it gets ready: the head unit started mid-drive
    r.speed(100);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
    r.state(12); r.speed(10); r.wait(10000);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
    const q = rig({ delay: 0 });
    q.drive(); q.c.onSpeed({ speedVehicleCentreOfGravity: 65535 });
    assert.deepStrictEqual(q.sent, []);
});

test('a head unit that starts while the car is already moving does not run the start step', () => {
    const r = rig({ low: 'PHEV_ELECTRIC_STANDARD' });
    r.mode('PHEV_HYBRID_STANDARD'); r.speed(70); r.state(10); r.wait(10000);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);   // only the speed rule, not the start step
});

/* a BMW that is not a plug-in hybrid starts in Comfort */
const ordinary = (r, mode) => { r.state(2); r.mode(mode || 'COMFORT'); r.speed(0); r.state(8); r.state(10); };

test('another BMW: Comfort and Sport by speed, with the default settings too', () => {
    const r = rig({ low: 'COMFORT', high: 'PHEV_SPORT_STANDARD' });
    ordinary(r); r.wait(10000);
    assert.strictEqual(r.c.status().kind, 'ordinary'); assert.strictEqual(r.cfg._kind, 'ordinary');
    r.speed(40); r.wait(2100); r.speed(10); r.wait(2100);
    assert.deepStrictEqual(r.sent, ['SPORT_DYNAMIC', 'COMFORT']);
    r.mode('SPORT_EXPERT'); r.wait(1000); r.speed(60); r.wait(5000);
    assert.strictEqual(r.c.status().manual, true, 'the driver chose Sport Plus');
    assert.strictEqual(r.sent.length, 2);
    const d = rig(); ordinary(d); d.wait(10000); d.speed(40); d.wait(2100); d.speed(0); d.wait(2100);
    assert.deepStrictEqual(d.sent, ['SPORT_INDIVIDUAL', 'COMFORT'], 'Hybrid counts as Comfort');
});

test('another BMW: each choice of the menu is one of its own modes, or none and nothing is sent', () => {
    const own = {};
    spec.settings.find((s) => s.key === 'high').options.forEach((o) => { own[o[1]] = [logic.ownMode(o[0], 'ordinary'), logic.ownMode(o[0], 'hybrid')]; });
    assert.deepStrictEqual(own, { Hybrid: ['COMFORT', 'PHEV_HYBRID_STANDARD'], 'Hybrid Eco Pro': ['ECO_PRO_EFFICIENT', 'PHEV_HYBRID_ECO'], 'Hybrid Comfort': ['COMFORT', 'PHEV_HYBRID_COMFORT'],
        Electric: [null, 'PHEV_ELECTRIC_STANDARD'], 'Electric Individual': [null, 'PHEV_ELECTRIC_INDIVIDUAL'], 'Battery Control': [null, 'PHEV_BATTERYCONTROL'],
        'Eco Pro': ['ECO_PRO_EFFICIENT', null], Comfort: ['COMFORT', null], 'Comfort Plus': ['COMFORT_PLUS', null], 'Comfort Individual': ['COMFORT_INDIVIDUAL', null], Adaptive: ['ADAPTIVE', 'ADAPTIVE'],
        Sport: ['SPORT_DYNAMIC', 'PHEV_SPORT_STANDARD'], 'Sport Individual': ['SPORT_INDIVIDUAL', 'PHEV_SPORT_INDIVIDUAL'], 'Sport Plus / XtraBoost': ['SPORT_EXPERT', 'PHEV_SPORT_PLUS'] });
    const a = rig({ delay: 0, low: 'PHEV_ELECTRIC_STANDARD' }); ordinary(a); a.wait(10000); a.speed(90); a.speed(0); a.wait(30000);
    assert.deepStrictEqual(a.sent, []); assert.strictEqual(a.c.status().missing, 'PHEV_ELECTRIC_STANDARD');
    const h = rig({ delay: 0, high: 'COMFORT_PLUS' }); h.drive(); h.speed(90); h.wait(30000);
    assert.deepStrictEqual(h.sent, [], 'a hybrid has no Comfort Plus'); assert.strictEqual(h.c.status().missing, 'COMFORT_PLUS');
});

test('another BMW: the start mode, at once when the kind is known from the last drive', () => {
    const r = rig({ low: 'ECO_PRO_EFFICIENT', high: 'COMFORT' });
    ordinary(r); r.wait(7000); assert.deepStrictEqual(r.sent, []);
    r.wait(2000); assert.deepStrictEqual(r.sent, ['ECO_PRO_EFFICIENT']);
    const k = rig({ low: 'ECO_PRO_EFFICIENT', high: 'COMFORT', _kind: 'ordinary' });
    ordinary(k); k.wait(1100); assert.deepStrictEqual(k.sent, ['ECO_PRO_EFFICIENT']);
});

test('a plug-in hybrid is never taken for another BMW: an ordinary mode at its start, Adaptive, a saved kind', () => {
    const r = rig({ delay: 0 });
    ordinary(r); r.speed(50); r.wait(3000); assert.deepStrictEqual(r.sent, [], 'not known yet');
    r.mode('PHEV_HYBRID_STANDARD'); r.wait(3000);
    assert.deepStrictEqual([r.c.status().kind, r.sent], ['hybrid', ['PHEV_SPORT_INDIVIDUAL']]);
    const a = rig({ delay: 0 }); ordinary(a, 'ADAPTIVE'); a.wait(20000); a.speed(50); a.wait(9000);
    assert.deepStrictEqual([a.c.status().kind, a.sent], [null, []], 'Adaptive is on both');
    const s = rig({ delay: 0, _kind: 'hybrid' }); ordinary(s); s.wait(20000);
    assert.strictEqual(s.c.status().kind, 'hybrid');
    const w = rig({ delay: 0, _kind: 'ordinary' }); w.drive(); assert.strictEqual(w.cfg._kind, 'hybrid', 'put right by the first PHEV mode');
});

test('disabled: nothing', () => {
    const b = rig({ delay: 0, enabled: false });
    b.drive(); b.speed(90);
    assert.deepStrictEqual(b.sent, []);
});

test('both modes the same: that mode is held, at the start and after the settings change while driving', () => {
    const a = rig({ delay: 0, low: 'PHEV_SPORT_PLUS', high: 'PHEV_SPORT_PLUS' });
    a.drive(); a.speed(90);
    assert.deepStrictEqual(a.sent, ['PHEV_SPORT_PLUS']);          // the start step, once; the speed rule adds nothing
    // the settings changed with the car in Hybrid (the case of the first report)
    const b = rig({ delay: 0, atStart: false });
    b.drive();
    b.cfg.low = 'PHEV_SPORT_PLUS'; b.cfg.high = 'PHEV_SPORT_PLUS'; b.c.reload(); b.wait(1000);
    assert.deepStrictEqual(b.sent, ['PHEV_SPORT_PLUS']);
    b.speed(90); b.speed(0); b.wait(5000);
    assert.deepStrictEqual(b.sent, ['PHEV_SPORT_PLUS']);          // already in it: nothing more
    // the car drops it: a manual choice (left alone) or, with "Manual choice wins" off, put back
    b.mode('PHEV_HYBRID_STANDARD'); b.wait(5000);
    assert.deepStrictEqual(b.sent, ['PHEV_SPORT_PLUS']);
    const c = rig({ delay: 0, atStart: false, manual: false, low: 'PHEV_SPORT_PLUS', high: 'PHEV_SPORT_PLUS' });
    c.drive(); c.wait(1000);
    c.mode('PHEV_SPORT_PLUS'); c.sent.length = 0;
    c.mode('PHEV_HYBRID_STANDARD'); c.wait(1000);
    assert.deepStrictEqual(c.sent, ['PHEV_SPORT_PLUS']);
});

test('a setting changed while driving takes effect', () => {
    const r = rig({ up: 60 });
    r.drive();
    r.speed(40); r.wait(5000);
    assert.deepStrictEqual(r.sent, []);
    r.cfg.up = 35; r.c.reload(); r.wait(2100);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
});

test('the car is asked for a mode and nothing else, in the car\'s own request', () => {
    const q = view.request('PHEV_SPORT_INDIVIDUAL');
    assert.deepStrictEqual(Object.keys(q).sort(), ['operationSetupStartUpModusDrivingExperience', 'operationTargetModeDrivingExperience', 'operationUpdateTargetModusDrivingExperience']);
    assert.strictEqual(q.operationTargetModeDrivingExperience, 'PHEV_SPORT_INDIVIDUAL');
    const main = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
    assert.strictEqual((main.match(/signals\.set\(/g) || []).length, 1, 'one write in the app');
    assert.ok(/signals\.set\(fes\.proxy, 'fesVehicleDynamicSwitchHMI'/.test(main));
    assert.ok(!/setInterval/.test(main + fs.readFileSync(path.join(APP, 'logic.js'), 'utf8') + ['carplay.js', 'buttons.js'].map((f) => fs.readFileSync(path.join(APP, f), 'utf8')).join('')), 'no polling');
    const buttons = fs.readFileSync(path.join(APP, 'buttons.js'), 'utf8');
    assert.ok(!/signals\.set\(/.test(buttons) && !/signals\.call\(/.test(main), 'the keys write no signal; their calls are in buttons.js');
    // two calls: CarPlay's screen on a NAV / MAP press (navCarplay, mapCarplay), an HMI screen by its number (Apps on MENU held; CarPlay's, trace.js), nothing else
    assert.deepStrictEqual(buttons.match(/signals\.call\([^)]*\)/g), ["signals.call(hmi.proxy, 'requestGraphicalContext', { initiator: 'SPEECH', context }, 3000)",
        "signals.call(cp.proxy, 'requestProjectedScreen', { url: u || '' }, 4000)", 'signals.call(p, m, a, 3000)'], 'the third: a track on or back (tracks.js)');
    assert.deepStrictEqual(fs.readFileSync(path.join(APP, 'tracks.js'), 'utf8').match(/p\.call\([^)]*\)/g), ["p.call('sendButtonEvent', { button, action: 'PRESS' })", "p.call('sendButtonEvent', { button, action: 'RELEASE' })"]);
});

test('the screen lines, in English and (with the language set) Russian', () => {
    const st = { on: true, state: 10, mode: 'PHEV_HYBRID_STANDARD', kind: 'hybrid', missing: null, speed: 12, manual: false,
        last: { kind: 'switched', mode: 'PHEV_SPORT_INDIVIDUAL', speed: 31 } };
    assert.deepStrictEqual(view.statusLines(st), ['Mode: Hybrid, 12 km/h', 'Last: Sport Individual at 31 km/h']);
    assert.strictEqual(view.statusLines(Object.assign({}, st, { on: false }))[0], 'Off');
    assert.strictEqual(view.statusLines(Object.assign({}, st, { state: 2 }))[0], 'Waiting for the car to start');
    assert.ok(/left alone/.test(view.statusLines(Object.assign({}, st, { manual: true }))[0]));
    assert.strictEqual(view.statusLines(Object.assign({}, st, { last: null }))[1], '');
    assert.strictEqual(view.statusLines(Object.assign({}, st, { missing: 'COMFORT_PLUS' }))[0], 'This car has no Comfort Plus: choose another');
    assert.strictEqual(view.statusLines(Object.assign({}, st, { mode: 'SPORT_DYNAMIC', kind: 'ordinary' }))[0], 'Mode: Sport, 12 km/h');
});

test('the mode names are the car\'s English ones, in Russian too', () => {
    assert.strictEqual(view.NAMES_RU, undefined);
    assert.strictEqual(view.NAMES.PHEV_HYBRID_ECO, 'Hybrid Eco Pro');
    assert.strictEqual(view.NAMES.PHEV_SPORT_PLUS, 'Sport Plus / XtraBoost');
    const words = fs.readFileSync(path.join(ROOT, 'ru', 'app_words.py'), 'utf8');
    Object.keys(view.NAMES).forEach((m) => assert.ok(words.indexOf("'" + view.NAMES[m] + "': '" + view.NAMES[m] + "',") >= 0, m));
});

test('speeds: 1 km/h steps up to 40 (down also 0), then 5; saved values stay valid', () => {
    const by = {}; spec.settings.forEach((s) => { by[s.key] = s; });
    assert.deepStrictEqual(by.up.steps.slice(0, 4), [1, 2, 3, 4]);
    assert.deepStrictEqual(by.down.steps.slice(0, 4), [0, 1, 2, 3]);
    [by.up, by.down].forEach((s) => { assert.strictEqual(s.steps[s.steps.indexOf(40) + 1], 45); assert.strictEqual(s.steps[s.steps.length - 1], 120); });
    [5, 15, 25, 30].forEach((v) => { assert.ok(by.up.steps.indexOf(v) >= 0 && by.down.steps.indexOf(v) >= 0, v); });
});

test('app.json: version, signals (one setter), settings and their defaults', () => {
    assert.strictEqual(spec.id, 'auto_drive_mode');
    assert.strictEqual(spec.version, '0.6.7');
    assert.strictEqual(spec.title, 'Auto Drive Mode X', 'the id stays, so the installed app updates');
    assert.strictEqual(spec.repoLink, 'github.com/shakhid/idrive7-apps • version {version}');   // ru/build_auto.py ставит версию (по-русски «версия»)
    assert.strictEqual(spec.autostart, true);
    const PAD = ['pad'].concat(fs.readFileSync(path.join(APP, 'main.js'), 'utf8').match(/const PAD_ROWS = \[([\s\S]*?)\]/)[1].match(/\w+/g));
    assert.strictEqual(spec.settings.find((s) => s.key === 'pad').default, false, 'the touchpad is off after an install and after an update');
    const w = [];
    Object.keys(spec.signals).forEach((i) => Object.keys(spec.signals[i]).forEach((f) => { if (/w/.test(spec.signals[i][f]) && f[0] !== '_') w.push(i + '.' + f); }));
    assert.deepStrictEqual(w, ['de.bmw.infotainment.drivingexcitement.FES.fesVehicleDynamicSwitchHMI', 'de.bmw.infotainment.controlelements.FrontCCU.ccsControlTouchCCU'], 'the mode, and touch mode of the pad');
    const by = {}; spec.settings.forEach((s) => { by[s.key] = s; });
    assert.deepStrictEqual(Object.keys(by).filter((k) => PAD.indexOf(k) < 0).sort(), ['atStart', 'carplaySecond', 'com', 'comPress', 'delay', 'down', 'enabled', 'high', 'keys', 'knobDown', 'knobHold', 'knobLeft', 'knobRight', 'knobUp', 'language', 'low', 'manual', 'mapCarplay', 'mapHold', 'media', 'mediaPress', 'menu', 'menuHold', 'navCarplay', 'navHold', 'noPhone', 'noPhoneWhen', 'up', 'voiceKey', 'windHold']);
    ['low', 'high'].forEach((k) => by[k].options.forEach((o) => assert.ok(Object.keys(logic.MODES).some((n) => logic.MODES[n] === o[0]) && view.NAMES[o[0]] === o[1], o[0])));
    assert.strictEqual(by.low.default, 'PHEV_HYBRID_STANDARD');
    assert.strictEqual(by.high.default, 'PHEV_SPORT_INDIVIDUAL');
    [by.up, by.down].forEach((s) => assert.ok(s.steps.indexOf(s.default) >= 0));
    assert.ok(by.up.default > by.down.default);
    assert.ok(by.delay.steps.indexOf(by.delay.default) >= 0);
    assert.ok(/^[A-Z0-9]{4}$/.test(spec.loggingId));
});

test('the menu: the drive mode section, then then the switch of the buttons with their settings under it', () => {
    const list = spec.screens.find((x) => x.name === 'MENU').settings, heads = list.filter((x) => Array.isArray(x) && x[0] === 'header');
    assert.deepStrictEqual(list.filter((x) => typeof x === 'string').sort(), spec.settings.map((s) => s.key).filter((k) => k !== 'language').sort(), 'the car\'s own menu is always in the language of the car');
    assert.deepStrictEqual(heads.map((h) => [h[0], h[2]]), [['header', 'Drive mode']]);
    assert.strictEqual(spec.screens.find((x) => x.name === 'MENU').repoLink, true, 'the link row stays');
    const at = list.indexOf('keys');
    assert.strictEqual(list[at - 1], 'atStart', 'no empty row');
    const rows = fs.readFileSync(path.join(APP, 'main.js'), 'utf8').match(/const KEY_ROWS = \[([\s\S]*?)\]/)[1].match(/\w+/g);
    const reset = list.findIndex((x) => x[1] === 'BTN_RESET_KEYS'), pad = fs.readFileSync(path.join(APP, 'main.js'), 'utf8').match(/const PAD_ROWS = \[([\s\S]*?)\]/)[1].match(/\w+/g);
    assert.deepStrictEqual(list.slice(reset + 1, -1), ['pad'].concat(pad), 'the touchpad last: its switch, and what is hidden with it');
    assert.deepStrictEqual(list.slice(at + 1, reset), rows, 'all below the switch are hidden with it');
    assert.ok(list.every((x, i) => typeof x === 'string' || x[0] === 'button' || i === 0), '0.5.1: only settings below the first heading: the cursor stops on each row');
    assert.strictEqual(spec.settings.find((s) => s.key === 'windHold').default, false);
    assert.deepStrictEqual(list[reset], ['button', 'BTN_RESET_KEYS', 'Reset buttons'], '0.4.4: the reset, last of the buttons (hidden with them too)');
    assert.ok(/ui\.visible\('BTN_RESET_KEYS', ctx\.settings\.get\('keys'\) === true\)/.test(fs.readFileSync(path.join(APP, 'main.js'), 'utf8')));
    assert.deepStrictEqual(list[list.length - 1], ['button', 'BTN_LOG', 'Log']);
    assert.strictEqual(spec.settings.find((s) => s.key === 'keys').default, false);
    const words = fs.readFileSync(path.join(ROOT, 'ru', 'app_words.py'), 'utf8');
    heads.forEach((h) => assert.ok(words.indexOf("'" + h[2] + "': '") >= 0, h[2]));
});

test('release: the component is registered with its version and its short English description', () => {
    const rel = JSON.parse(fs.readFileSync(path.join(ROOT, 'release', 'extra_components.json'), 'utf8'));
    const c = rel.components.find((x) => x.id === 'auto_drive_mode');
    assert.ok(c, 'in extra_components.json');
    assert.strictEqual(c.description, spec.description, 'the owner (2026-12-25): a short description, in English only');
    assert.ok(c.description.length < 1000);
    assert.deepStrictEqual(c.requires, { 'nav-buttongate': '0.2.7', 'idrive7-renderd': '2.1.7', 'mgu-inputgate': '1.0.0' }, 'the service, and for the drawn screen the renderer and its controller input');
    const words = fs.readFileSync(path.join(ROOT, 'ru', 'app_words.py'), 'utf8');
    assert.ok(words.indexOf(spec.description) >= 0, 'the description has its Russian line');
    spec.settings.forEach((s) => assert.ok(words.indexOf("'" + s.label + "'") >= 0, 'ru: ' + s.label));
});

testAsync("BMW's screens (screens.js): the focus is read from the car once, only while a chosen screen lacks it", async () => {
    const { createScreens, TICK_MS, RETRY_MS } = require(path.join(APP, 'screens.js')), { SCREENS } = require(path.join(APP, 'holds.js'));
    const settle = () => new Promise((res) => setImmediate(res));
    const make = (saved) => {
        const r = { chosen: ['none', 'apps', 'bmw', 'carplay'], timers: [], asked: [], saves: [], front: null, reply: () => ({ errorCode: 'OK' }) };
        r.s = createScreens({ screens: SCREENS, saved, wanted: () => r.chosen, read: async () => { if (r.front instanceof Error) throw r.front; return r.front; },
            ask: async (c) => { r.asked.push(c); return r.reply(c); }, save: (x) => r.saves.push(JSON.parse(JSON.stringify(x))), setTimeout: (fn, ms) => { r.timers.push([fn, ms]); return r.timers.length; } });
        r.tick = async () => { const t = r.timers.shift(); t[0](); await settle(); return t[1]; };
        return r;
    };
    const SPORT = { visibleContext: 21093, focusIndex: 23800, listIndex: 2 }, plain = { visibleContext: 21093, focusIndex: 0, listIndex: 0 };
    const r = make(null);
    r.s.watch(); assert.strictEqual(r.timers.length, 0, 'nothing chosen that needs it: no reading');
    r.chosen = ['sport']; r.s.watch(); r.s.watch(); assert.strictEqual(r.timers.length, 1);
    await r.s.show('sport'); assert.deepStrictEqual(r.asked, [plain], 'not known yet: 0 and 0');
    r.front = { visibleContext: 20000, focusIndex: 5, listIndex: 0 }; assert.strictEqual(await r.tick(), TICK_MS); assert.strictEqual(r.saves.length, 0);
    r.front = new Error('timeout'); await r.tick(); assert.strictEqual(r.timers[0][1], RETRY_MS);
    r.front = SPORT; await r.tick();
    assert.deepStrictEqual(r.saves, [{ sport: SPORT }]); assert.strictEqual(r.timers.length, 0, 'read: no more reading');
    r.asked.length = 0; await r.s.show('sport'); assert.deepStrictEqual(r.asked, [SPORT]);
    r.asked.length = 0; r.reply = (c) => ({ errorCode: c === SPORT || c.focusIndex ? 'NOT_POSSIBLE' : 'OK' }); await r.s.show('sport');
    assert.deepStrictEqual(r.asked, [SPORT, plain], 'refused: 0 and 0');
    // after a restart: from the file; a broken file counts as none
    const k = make({ sport: SPORT, tyres: 'x', trip: { visibleContext: 1, focusIndex: 1, listIndex: 1 } });
    k.chosen = ['sport']; k.s.watch(); assert.strictEqual(k.timers.length, 0);
    await k.s.show('sport'); await k.s.show('trip'); await k.s.show('apps');
    assert.deepStrictEqual(k.asked, [SPORT, { visibleContext: 20711, focusIndex: 0, listIndex: 0 }, SCREENS.apps]);
    assert.deepStrictEqual([k.s.is('sport', SPORT), k.s.is('trip', SPORT), k.s.is('trip', null), k.s.has('trip'), k.s.has('carplay')], [true, false, null, true, false]);
});

testAsync('NAV / MAP open CarPlay, each by its own setting: iDrive Buttons\' controller; off by default (BMW\'s own)', async () => {
    // carplay.js (request(key), longMs) and holds.js (Mobile devices) are ahead of iDrive Buttons, which waits for the owner (2026-12-25)
    [['trace.js', 'trace.js'], ['screens.js', 'screens.js']].forEach(([a, n]) => assert.strictEqual(fs.readFileSync(path.join(APP, a), 'utf8'), fs.readFileSync(path.join(ROOT, 'apps', 'idrive_buttons', n), 'utf8'), a + ' = apps/idrive_buttons/' + n));
    const by = {}; spec.settings.forEach((s) => { by[s.key] = s; });
    ['navCarplay', 'mapCarplay'].forEach((k) => { assert.strictEqual(by[k].type, 'choice'); assert.strictEqual(by[k].default, 'bmw'); assert.deepStrictEqual(by[k].options.map((o) => o[0]), ['bmw', 'carplay', 'cpmaps', 'waze', 'google', 'apple', 'cpmusic', 'cpnow', 'cpphone', 'apps', 'sport', 'tyres', 'trip', 'mobile', 'com', 'next', 'prev'], k); });
    assert.strictEqual(by.noPhone.default, 'none'); assert.deepStrictEqual(by.noPhone.options.map((o) => o[0]), ['none', 'com', 'mobile']);
    assert.strictEqual(by.noPhoneWhen.default, 'both'); assert.deepStrictEqual(by.noPhoneWhen.options.map((o) => o[0]), ['both', 'hold']);
    assert.strictEqual(by.voiceKey.default, 'bmw', 'the voice key: as in the original'); assert.deepStrictEqual(by.voiceKey.options, [['bmw', 'Standard'], ['siri', 'Press: Siri, hold: BMW']]);
    assert.ok(!by.carplayDelay, 'no delay row since 0.4.4: always at once');
    // 0.4.5: in the four press rows the car's own choice is marked "(default)"; the hold rows keep their labels
    ['navCarplay', 'mapCarplay'].forEach((k) => assert.deepStrictEqual(by[k].options[0], ['bmw', 'BMW map (default)'], k));
    ['navHold', 'mapHold'].forEach((k) => assert.deepStrictEqual(by[k].options[0], ['bmw', 'BMW map'], k));
    assert.strictEqual(by.comPress.default, 'bmw'); assert.strictEqual(by.comPress.label, 'Pressing COM');
    assert.deepStrictEqual(by.comPress.options.map((o) => o[0]), ['bmw', 'carplay', 'cpmaps', 'waze', 'google', 'apple', 'cpmusic', 'cpnow', 'cpphone', 'apps', 'sport', 'tyres', 'trip', 'mobile', 'next', 'prev'], 'COM: its own menu is "bmw"');
    assert.deepStrictEqual(by.comPress.options[0], ['bmw', 'COM menu (default)']);
    assert.strictEqual(by.mediaPress.default, 'bmw'); assert.strictEqual(by.mediaPress.label, 'Pressing MEDIA');
    assert.deepStrictEqual(by.mediaPress.options.map((o) => o[0]), ['bmw', 'carplay', 'cpmaps', 'waze', 'google', 'apple', 'cpmusic', 'cpnow', 'cpphone', 'apps', 'sport', 'tyres', 'trip', 'mobile', 'com', 'next', 'prev']);
    assert.deepStrictEqual(by.mediaPress.options[0], ['bmw', 'MEDIA menu (default)']);
    ['navHold', 'mapHold'].forEach((k) => { assert.strictEqual(by[k].default, 'bmw'); assert.deepStrictEqual(by[k].options.map((o) => o[0]), ['bmw', 'apps', 'carplay', 'cpmaps', 'waze', 'google', 'apple', 'cpmusic', 'cpnow', 'cpphone', 'sport', 'tyres', 'trip', 'mobile', 'com', 'next', 'prev'], k); });
    assert.strictEqual(by.carplaySecond.default, false);
    ['menu', 'com', 'media', 'knobUp', 'knobDown', 'knobLeft', 'knobRight'].forEach((k) => { assert.strictEqual(by[k].default, 'none'); assert.deepStrictEqual(by[k].options.map((o) => o[0]), ['none', 'apps', 'carplay', 'cpmaps', 'waze', 'google', 'apple', 'cpmusic', 'cpnow', 'cpphone', 'sport', 'tyres', 'trip', 'mobile', 'com', 'next', 'prev'], k); });
    assert.deepStrictEqual(by.knobHold.options.map((o) => Number(o[0])), [300, 400, 500, 600, 700, 800, 900, 1000, 1200, 1500]);
    assert.strictEqual(by.knobHold.default, '700');
    assert.deepStrictEqual(by.knobHold.options.filter((o) => o[0] !== o[1]), [['700', '700 (recommended)']]);
    assert.ok(fs.readFileSync(path.join(ROOT, 'ru', 'app_words.py'), 'utf8').indexOf("'700 (recommended)': '700 (рекомендуется)'") >= 0);
    assert.deepStrictEqual(by.menuHold.options.map((o) => Number(o[0])), [200, 300, 400, 500, 600, 700, 800, 900, 1000]);
    assert.strictEqual(by.menuHold.default, '400');
    assert.deepStrictEqual(by.menuHold.options.filter((o) => o[0] !== o[1]), [['400', '400 (recommended)']]);
    assert.ok(fs.readFileSync(path.join(ROOT, 'ru', 'app_words.py'), 'utf8').indexOf("'400 (recommended)': '400 (рекомендуется)'") >= 0);
    const nto = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', 'idrive_buttons', 'app.json'), 'utf8'));
    const bare = (x) => { const y = Object.assign({}, x, { _optional: '' }); delete y.entryButtonSetup; delete y.projectedSpeechActive; return y; };      // the iPhone signal: only here so far
    ['de.bmw.infotainment.a4a.carplay.CarPlayManager', 'de.bmw.infotainment.hmi.hmicontrol.HMIControl'].forEach((i) => assert.deepStrictEqual(bare(spec.signals[i]), bare(nto.signals[i]), i));
    assert.strictEqual(spec.signals['de.bmw.infotainment.controlelements.FrontCCU'].statusRotaryEncoderState, 'rs');
    const os = require('os');
    const S = fs.mkdtempSync(path.join(os.tmpdir(), 'admo_'));
    for (const f of fs.readdirSync(APP)) if (/\.js(on)?$/.test(f)) fs.copyFileSync(path.join(APP, f), path.join(S, f));
    fs.mkdirSync(path.join(S, 'kit'));
    fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__admo = a; } };\n');
    KIT_QR(S);
    require(path.join(S, 'main'));
    const app = global.__admo;
    const handlers = {}, calls = [], on = {};
    const signals = {
        watch: async (iface, inst, h) => { Object.assign(handlers, h || {}); return { available: true, proxy: { iface, inst } }; },
        on: async (p, name, fn) => { on[name] = fn; },
        call: async (p, m, args) => { calls.push([p.iface, p.inst, m, args]); return { RequestProjectedScreenError: 'NO_ERROR' }; },
        set: async () => ({}),
    };
    const cfg = {};
    spec.settings.forEach((s) => { cfg[s.key] = s.default; });
    const run = () => app.background({ settings: { get: (k) => cfg[k], set: (k, v) => { cfg[k] = v; }, onChange() {} }, signals, spec, log: QUIET });
    ['1500', '1100'].forEach((v) => { cfg.menuHold = v; run(); assert.strictEqual(cfg.menuHold, '1000', v + ' saved by an older version'); });
    [[true, 'apps'], [false, 'none'], ['carplay', 'carplay']].forEach(([v, now]) => { cfg.menu = v; run(); assert.strictEqual(cfg.menu, now, 'menu saved as ' + v); });
    cfg.menu = 'none';
    // the one checkbox of 0.3.1 and before
    [[false, true, false, 'carplay', 'bmw'], [false, true, true, 'carplay', 'carplay'], [false, false, false, 'bmw', 'bmw'], [true, true, true, 'bmw', 'bmw'], [undefined, true, true, 'bmw', 'bmw']].forEach(([old, nav, map, n, m]) => {
        Object.assign(cfg, { carplayHold: old, navCarplay: nav, mapCarplay: map, navHold: 'bmw', mapHold: 'bmw' });
        run(); assert.deepStrictEqual([cfg.navHold, cfg.mapHold], [n, m], JSON.stringify([old, nav, map]));
        cfg.navHold = 'bmw'; run(); assert.strictEqual(cfg.navHold, 'bmw', 'once: a later choice stays');
    });
    Object.assign(cfg, { navCarplay: false, mapCarplay: false, navHold: 'bmw', mapHold: 'bmw' });
    ['200', '1000', '400'].forEach((v) => { cfg.menuHold = v; run(); assert.strictEqual(cfg.menuHold, v); });
    cfg.keys = true;
    await new Promise((res) => setTimeout(res, 30));
    await new Promise((res) => setTimeout(res, 30));
    assert.ok(handlers.statusPushButtonsState && on.onScreenChange, 'keys and the screen owner are read');
    const IDLE = 'KEINE_BETAETIGUNG', press = (n, v) => { const o = {}; for (let i = 1; i <= 8; i++) o['frontOperationButton' + i] = IDLE; o['frontOperationButton' + n] = v; return o; };
    handlers.statusPushButtonsState(press(6, 'TASTE_KURZ_GEDRUECKT'));
    handlers.statusPushButtonsState(press(6, IDLE));
    await new Promise((res) => setTimeout(res, 400));
    assert.deepStrictEqual(calls, [], 'off by default: nothing');
    cfg.mapCarplay = true;
    handlers.statusPushButtonsState(press(6, 'TASTE_KURZ_GEDRUECKT'));
    handlers.statusPushButtonsState(press(6, IDLE));
    await new Promise((res) => setTimeout(res, 1700));
    assert.deepStrictEqual(calls, [], 'MAP on, NAV still BMW\'s own');
    cfg.carplayDelay = 300;                       // saved by 0.4.3 or older: not used any more (0.4.4)
    handlers.statusPushButtonsState(press(7, 'TASTE_KURZ_GEDRUECKT'));
    await new Promise((res) => setTimeout(res, 400));
    assert.deepStrictEqual(calls, [], 'not while the key is down');
    handlers.statusPushButtonsState(press(7, IDLE));
    await new Promise((res) => setTimeout(res, 60));
    assert.deepStrictEqual(calls, [['de.bmw.infotainment.a4a.carplay.CarPlayManager', 'CarPlayManagerInst1', 'requestProjectedScreen', { url: '' }]]);
    on.onScreenChange({ screenOwner: 'PROJECTED' });
    await new Promise((res) => setTimeout(res, 1600));
    on.onScreenChange({ screenOwner: 'NATIVE' });
    calls.splice(1);                              // the two to be sure: tested with carplay.js itself
    handlers.statusPushButtonsState(press(7, 'TASTE_KURZ_GEDRUECKT'));
    await new Promise((res) => setTimeout(res, 800));
    handlers.statusPushButtonsState(press(7, IDLE));
    await new Promise((res) => setTimeout(res, 100));
    assert.strictEqual(calls.length, 1, 'held 0.8 s: BMW\'s own');
    cfg.mapHold = 'carplay';
    handlers.statusPushButtonsState(press(7, 'TASTE_KURZ_GEDRUECKT'));
    await new Promise((res) => setTimeout(res, 50));
    assert.strictEqual(calls.length, 2, 'the long press switched off: CarPlay at once, the key still down');
    on.onScreenChange({ screenOwner: 'PROJECTED' });
    handlers.statusPushButtonsState(press(7, IDLE));
    await new Promise((res) => setTimeout(res, 100));
    assert.strictEqual(calls.length, 2, 'nothing more on the release');
    let holdFor = 450;
    const holdMenu = async () => { handlers.statusPushButtonsState(press(1, 'TASTE_KURZ_GEDRUECKT')); await new Promise((res) => setTimeout(res, holdFor)); handlers.statusPushButtonsState(press(1, IDLE)); };
    await holdMenu();
    assert.strictEqual(calls.length, 2, 'MENU off by default');
    cfg.menu = 'apps';
    await holdMenu();
    assert.deepStrictEqual(calls[2], ['de.bmw.infotainment.hmi.hmicontrol.HMIControl', 'HMI_CID', 'requestGraphicalContext', { initiator: 'SPEECH', context: { visibleContext: 20588, focusIndex: 23259, listIndex: 1 } }]);
    cfg.menuHold = '700';
    await holdMenu();
    assert.strictEqual(calls.length, 3, 'its own time: 0.45 s is short of 0.7 s');
    holdFor = 750;
    await holdMenu();
    assert.strictEqual(calls.length, 4);
    // COM: CarPlay; a tilt of the knob: Apps
    const knob = (d) => handlers.statusRotaryEncoderState({ frontRotaryEncoderOperation: 5, frontRotaryEncoderPushButton: IDLE, frontRotaryEncoderDeflection: d });
    on.onScreenChange({ screenOwner: 'PROJECTED' });
    Object.assign(cfg, { menuHold: '200', com: 'carplay', knobLeft: 'apps', knobHold: '500' });
    handlers.statusPushButtonsState(press(4, 'TASTE_KURZ_GEDRUECKT')); await new Promise((res) => setTimeout(res, 260)); handlers.statusPushButtonsState(press(4, IDLE));
    assert.deepStrictEqual(calls[4].slice(2), ['requestProjectedScreen', { url: '' }]);
    knob('MITTELSTELLUNG'); knob('WEST_KURZ_GEDRUECKT'); await new Promise((res) => setTimeout(res, 560)); knob('MITTELSTELLUNG');
    assert.deepStrictEqual(calls[5].slice(2), ['requestGraphicalContext', { initiator: 'SPEECH', context: { visibleContext: 20588, focusIndex: 23259, listIndex: 1 } }]);
    await new Promise((res) => setTimeout(res, 600));
    assert.strictEqual(calls.length, 6, 'the screen is not known (no HMIContext here): not asked again');
    // BMW's own screens, each by its number
    const { SCREENS } = require(path.join(APP, 'holds.js'));
    assert.deepStrictEqual(Object.keys(SCREENS).map((k) => [k, SCREENS[k].visibleContext]), [['apps', 20588], ['sport', 21093], ['tyres', 20398], ['trip', 20711], ['mobile', 20214], ['com', 20003]]);
    for (const k of ['sport', 'tyres', 'trip', 'mobile', 'com']) {
        calls.length = 0; cfg.media = k;
        handlers.statusPushButtonsState(press(5, 'TASTE_KURZ_GEDRUECKT')); await new Promise((res) => setTimeout(res, 260)); handlers.statusPushButtonsState(press(5, IDLE));
        assert.deepStrictEqual(calls.map((c) => c.slice(2)), [['requestGraphicalContext', { initiator: 'SPEECH', context: { visibleContext: SCREENS[k].visibleContext, focusIndex: 0, listIndex: 0 } }]], k);
    }
    cfg.media = 'none';
    // NAV and MAP held
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const APPS = 'requestGraphicalContext', CPS = 'requestProjectedScreen';
    const hold = async (n, ms) => { calls.length = 0; handlers.statusPushButtonsState(press(n, 'TASTE_KURZ_GEDRUECKT')); on.onScreenChange({ screenOwner: 'NATIVE' }); await wait(ms); handlers.statusPushButtonsState(press(n, IDLE)); await wait(2900); return calls.map((c) => c[2]); };
    Object.assign(cfg, { menuHold: '300', navCarplay: true, navHold: 'apps', mapCarplay: false, mapHold: 'carplay' });
    assert.deepStrictEqual(await hold(6, 450), [APPS], 'NAV held for Apps: the release (under 0.7 s) brings no CarPlay, nor does anything later');
    assert.ok((await hold(6, 150)).every((c) => c === CPS) && calls.length >= 1, 'a short press: CarPlay as before');
    assert.deepStrictEqual(await hold(7, 150), [], 'MAP short: BMW\'s own');
    assert.deepStrictEqual(await hold(7, 450), [CPS, CPS], 'MAP held: CarPlay, once more as BMW kept the screen');
    Object.assign(cfg, { navHold: 'bmw', mapCarplay: true });
    assert.deepStrictEqual(await hold(6, 800), [], 'NAV held for the BMW map');
    calls.length = 0; handlers.statusPushButtonsState(press(7, 'TASTE_KURZ_GEDRUECKT')); await wait(30);
    assert.deepStrictEqual(calls.map((c) => c[2]), [CPS], 'press and hold both CarPlay: on the press');
    on.onScreenChange({ screenOwner: 'PROJECTED' }); await wait(450);
    assert.ok(calls.every((c) => c[2] === CPS)); handlers.statusPushButtonsState(press(7, IDLE));
});

testAsync('holds.js: each key and tilt by its own action, once, while down; the screen asked again only when the release took it away', async () => {
    const { createHolds, CHECK_MS } = require(path.join(APP, 'holds.js'));
    const SHORT = 'TASTE_KURZ_GEDRUECKT', LONG = 'TASTE_LANG_GEDRUECKT', IDLE = 'KEINE_BETAETIGUNG';
    const rigH = (cfg) => {
        let t = 0, timers = [];
        const r = { shows: [], looks: 0, tilts: 0, seen: true };
        const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
        const h = createHolds({ action: (k) => cfg[k], holdMs: (tilt) => (tilt ? cfg.knobMs : cfg.keyMs), taken: () => { r.tilts++; },
            setTimeout: (fn, ms) => { const x = { fn, at: t + ms }; timers.push(x); return x; }, clearTimeout: (x) => { timers = timers.filter((y) => y !== x); },
            show: (a) => { r.shows.push([t, a]); return cfg.fail ? Promise.reject(new Error('no')) : 'OK'; }, shown: () => { r.looks++; return r.seen; } });
        r.wait = async (ms) => {
            const end = t + ms;
            for (;;) { const x = timers.filter((y) => y.at <= end).sort((a, b) => a.at - b.at)[0]; if (!x) break; timers = timers.filter((y) => y !== x); t = x.at; x.fn(); await flush(); }
            t = end; await flush();
        };
        r.key = (n, s) => { const v = {}; for (let i = 1; i < 8; i++) v['frontOperationButton' + i] = i === n ? s : IDLE; v.frontOperationButton8 = 'SIGNAL_UNBEFUELLT'; h.onButtons(v); };
        r.knob = (d, turn, push) => h.onKnob({ frontRotaryEncoderOperation: turn || 0, frontRotaryEncoderPushButton: push || IDLE, frontRotaryEncoderDeflection: d ? d + '_GEDRUECKT' : 'MITTELSTELLUNG' });
        r.bad = () => { h.onButtons(null); h.onKnob(null); h.onKnob({}); };
        r.pending = () => timers.length;
        return r;
    };
    const base = { menu: 'apps', com: 'carplay', media: 'none', up: 'apps', down: 'none', left: 'carplay', right: undefined, keyMs: '400', knobMs: '1000' };
    // the keys
    let r = rigH(base);
    r.bad(); r.knob(null);
    r.key(1, SHORT); await r.wait(399); r.key(0); await r.wait(3000);
    assert.deepStrictEqual(r.shows, [], 'a short press is the car\'s');
    r.key(1, SHORT); r.key(1, SHORT); await r.wait(2000); r.key(1, LONG); await r.wait(1000); r.key(0); await r.wait(3000);
    assert.deepStrictEqual(r.shows.map((x) => x[1]), ['apps'], 'once'); assert.strictEqual(r.looks, 0, 'Apps on a key: as in 0.3.0, not looked at');
    r.key(5, SHORT); await r.wait(3000); r.key(0); r.key(3, SHORT); await r.wait(3000); r.key(0);
    assert.strictEqual(r.shows.length, 1, 'MEDIA set to nothing, and a key without a setting');
    r.key(4, SHORT); await r.wait(400); assert.deepStrictEqual(r.shows[1][1], 'carplay'); r.seen = false; await r.wait(CHECK_MS); r.key(0); await r.wait(5000);
    assert.deepStrictEqual(r.shows.map((x) => x[1]), ['apps', 'carplay', 'carplay'], 'CarPlay lost to the car\'s screen: once more, no more');
    assert.strictEqual(r.tilts, 1, 'COM held: its press (0.4.4) is over');
    // the knob
    r = rigH(base);
    for (let i = 0; i < 30; i++) r.knob(null, i);
    r.knob('NORD_KURZ', 30); await r.wait(900); r.knob(null, 30); await r.wait(2000);
    r.knob('SUED_KURZ', 30); await r.wait(3000); r.knob(null, 30); r.knob('OST_KURZ', 30); await r.wait(3000); r.knob(null, 30); await r.wait(2000);
    assert.deepStrictEqual([r.shows, r.pending()], [[], 0], 'short, set to nothing, no setting');
    r.knob('NORD_KURZ', 30); await r.wait(1500); r.knob(null, 30); await r.wait(3000);
    assert.strictEqual(r.shows.length, 1, 'still there after the release: left alone'); assert.deepStrictEqual([r.looks, r.tilts], [1, 1]);
    r.seen = null; r.knob('NORD_KURZ', 30); await r.wait(1500); r.knob(null, 30); await r.wait(3000);
    assert.strictEqual(r.shows.length, 2, 'not known: left alone');
    r.seen = false; r.knob('WEST_KURZ', 30); await r.wait(1500); r.knob('WEST_LANG', 30); await r.wait(100); r.knob(null, 30); await r.wait(3000);
    assert.deepStrictEqual(r.shows.slice(2).map((x) => x[1]), ['carplay', 'carplay'], 'gone after the release: once more');
    // the driver goes on before the check: a turn, a push, a key, another tilt
    for (const next of [() => r.knob(null, 31), () => r.knob(null, 30, 'DREHGEBER_KURZ_GEDRUECKT'), () => r.key(5, SHORT), () => r.knob('SUED_KURZ', 30)]) {
        r = rigH(base); r.seen = false;
        r.knob(null, 30); r.knob('NORD_KURZ', 30); await r.wait(1500); r.knob(null, 30); await r.wait(200); next(); await r.wait(3000);
        assert.strictEqual(r.shows.length, 1, String(next));
    }
    // from one side straight to the other, a key pressed during a tilt, a refused request
    r = rigH(base);
    r.knob('NORD_KURZ'); await r.wait(600); r.knob('WEST_KURZ'); await r.wait(600); r.knob(null); await r.wait(2000);
    assert.deepStrictEqual(r.shows, [], 'each side counts on its own');
    r.knob('NORD_KURZ'); await r.wait(600); r.key(5, SHORT); await r.wait(3000);
    assert.deepStrictEqual(r.shows, []);
    // NAV / MAP: looked at too (BMW's map may come late)
    r = rigH(Object.assign({}, base, { nav: 'apps', map: 'bmw' })); r.seen = false;
    r.key(6, SHORT); await r.wait(500); r.key(0); await r.wait(3000); r.key(7, SHORT); await r.wait(3000); r.key(0);
    assert.deepStrictEqual([r.shows.map((x) => x[1]), r.tilts], [['apps', 'apps'], 1]);
    r = rigH(Object.assign({}, base, { fail: true })); r.key(1, SHORT); await r.wait(3000); assert.strictEqual(r.shows.length, 1);
});

testAsync('nophone.js: COM in CarPlay\'s place without an iPhone; at once when the car\'s signal is proven, else after a wait; never over what the driver does', async () => {
    const { createNoPhone, numberOf, COM, WAIT_MS } = require(path.join(APP, 'nophone.js'));
    assert.deepStrictEqual([0, 15, '15', 15n, { value: 0 }, { entryButtonSetup: 15 }, null, undefined, {}, true, 'x'].map(numberOf), [0, 15, 15, 15, 0, 15, null, null, null, null, null]);
    const IDLE = 'KEINE_BETAETIGUNG', SHORT = 'TASTE_KURZ_GEDRUECKT';
    const rigN = (x) => {
        let t = 0, timers = [];
        const r = Object.assign({ on: true, up: true, seen: 0, owner: null, front: 111, app: 'HOME', asks: 0, coms: [], taken: 0 }, x);
        const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
        r.n = createNoPhone({ on: () => r.on, up: () => r.up, seen: () => r.seen, see: (b) => { r.seen = b; }, projected: () => r.owner === 'PROJECTED',
            read: () => (r.blind ? Promise.reject(new Error('no')) : Promise.resolve({ context: { visibleContext: r.front }, app: r.app })),
            show: (c) => { assert.strictEqual(c, COM); r.coms.push(t); if (!r.deaf) r.front = COM.visibleContext; return Promise.resolve({ errorCode: 'OK' }); },
            taken: () => { r.taken++; }, log() {}, setTimeout: (fn, ms) => { timers.push({ fn, at: t + ms }); } });
        r.want = async () => { r.n.carplay(() => { r.asks++; return Promise.resolve({}); }); await flush(); };
        r.wait = async (ms) => { const end = t + ms; for (;;) { const y = timers.filter((z) => z.at <= end).sort((a, b) => a.at - b.at)[0]; if (!y) break; timers = timers.filter((z) => z !== y); t = y.at; y.fn(); await flush(); } t = end; await flush(); };
        r.key = (s) => r.n.onButtons({ frontOperationButton4: s });
        r.knob = (turn, d) => r.n.onKnob({ frontRotaryEncoderOperation: turn, frontRotaryEncoderPushButton: IDLE, frontRotaryEncoderDeflection: d || 'MITTELSTELLUNG' });
        return r;
    };
    // the setting off: as before
    let r = rigN({ on: false, seen: 3 }); r.n.onSetup(0); await r.want(); await r.wait(9000);
    assert.deepStrictEqual([r.asks, r.coms, r.taken], [1, [], 0]);
    // the signal unknown, or only one value seen so far: CarPlay is asked for, COM after the wait, once for all repeats
    for (const v of [undefined, 0, 15]) {
        r = rigN(); if (v !== undefined) r.n.onSetup(v);
        assert.strictEqual(r.n.phone(), null);
        await r.want(); await r.wait(500); await r.want(); await r.wait(700); await r.want(); await r.wait(9000);
        assert.deepStrictEqual([r.asks, r.coms, r.taken], [3, [WAIT_MS], 1], String(v));
    }
    // CarPlay came; it is in front unreported; the driver went on: a key, the knob, the touch screen; COM is there already
    const during = { came: () => { r.owner = 'PROJECTED'; }, unreported: () => { r.app = 'CARPLAY'; }, key: () => r.key(SHORT), knob: () => r.knob(2), tilt: () => r.knob(1, 'WEST_KURZ_GEDRUECKT'), touch: () => { r.front = 222; }, com: () => { r.front = COM.visibleContext; }, off: () => { r.on = false; } };
    for (const k of Object.keys(during)) { r = rigN(); r.key(IDLE); r.knob(1); await r.want(); await r.wait(2000); during[k](); await r.wait(9000); assert.deepStrictEqual(r.coms, [], k); }
    // the press's own release, a tilt let go, the car's own screen coming late, a screen that can't be read: COM all the same
    r = rigN(); r.key(SHORT); r.knob(1, 'WEST_KURZ_GEDRUECKT'); await r.want(); r.key(IDLE); r.knob(1); await r.wait(900); r.front = 333; await r.wait(9000); assert.strictEqual(r.coms.length, 1);
    r = rigN({ blind: true }); await r.want(); await r.wait(9000); assert.strictEqual(r.coms.length, 1);
    // both values seen: the signal is believed
    r = rigN(); r.n.onSetup(15); r.n.onSetup(0); assert.deepStrictEqual([r.seen, r.n.phone()], [3, false]);
    await r.want(); await r.wait(9000);
    assert.deepStrictEqual([r.asks, r.coms, r.taken], [0, [0], 1], 'at once, CarPlay not asked');
    r = rigN({ seen: 3 }); r.n.onSetup(0); await r.want(); await r.wait(900); r.front = 333; await r.wait(9000);
    assert.deepStrictEqual(r.coms, [0, 1200], 'BMW\'s map came late over it: once more');
    r = rigN({ seen: 3 }); r.n.onSetup(0); await r.want(); await r.wait(300); r.knob(1); r.knob(2); r.front = 333; await r.wait(9000);
    assert.deepStrictEqual(r.coms, [0], 'the driver turned the knob: left alone');
    r.front = 444; assert.strictEqual(await r.n.shown(() => 'x'), false); r.front = COM.visibleContext; assert.strictEqual(await r.n.shown(() => 'x'), true);
    // a phone is there: slow CarPlay is no reason for COM; the provider gone: the last value counts for nothing; CarPlay on the screen wins over the signal
    r = rigN({ seen: 3 }); r.n.onSetup(15); await r.want(); await r.wait(9000); assert.deepStrictEqual([r.asks, r.coms], [1, []]); assert.strictEqual(await r.n.shown(() => 'x'), 'x');
    r.up = false; await r.want(); await r.wait(9000); assert.strictEqual(r.coms.length, 1);
    r = rigN({ seen: 3, owner: 'PROJECTED' }); r.n.onSetup(0); await r.want(); await r.wait(9000); assert.deepStrictEqual([r.asks, r.coms], [1, []]);
});

testAsync('noPhone in the app: NAV, a key and a tilt open COM without an iPhone, nothing brings CarPlay back; with one, CarPlay', async () => {
    const os = require('os'), S = fs.mkdtempSync(path.join(os.tmpdir(), 'admo_np_'));
    for (const f of fs.readdirSync(APP)) if (/\.js$/.test(f)) fs.copyFileSync(path.join(APP, f), path.join(S, f));
    fs.mkdirSync(path.join(S, 'kit'));
    fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__admoNp = a; } };\n');
    KIT_QR(S);
    require(path.join(S, 'main'));
    const wait = (ms) => new Promise((res) => setTimeout(res, ms)), IDLE = 'KEINE_BETAETIGUNG', SHORT = 'TASTE_KURZ_GEDRUECKT';
    const boot = async (over) => {
        const cfg = {}, r = { calls: [], h: {}, on: {}, front: 20140, cfg };
        spec.settings.forEach((s) => { cfg[s.key] = s.default; });
        Object.assign(cfg, { keys: true, noPhone: true, navCarplay: true, menuHold: '200', knobHold: '300', com: 'carplay', knobLeft: 'carplay' }, over);
        const signals = { set: async () => ({}), on: async (p, n, fn) => { r.on[n] = fn; },
            watch: async (i, n, x) => { Object.assign(r.h, x || {}); return { available: true, proxy: { iface: i, isAvailable: () => true, getValue: async (f) => (f === 'currentGraphicalContext' ? { visibleContext: r.front } : 'HOME') } }; },
            call: async (p, m, a) => { r.calls.push(a.context ? a.context.visibleContext : a.url ? 'carplay ' + a.url : 'carplay'); if (a.context) r.front = a.context.visibleContext; return a.context ? { errorCode: 'OK' } : { RequestProjectedScreenError: 'NO_ERROR' }; } };
        global.__admoNp.background({ settings: { get: (k) => cfg[k], set: (k, v) => { cfg[k] = v; }, onChange() {} }, signals, spec, dataDir: S, log: QUIET });
        await wait(40);
        r.key = async (n, ms) => { const v = (s) => { const o = {}; for (let i = 1; i < 8; i++) o['frontOperationButton' + i] = i === n ? s : IDLE; return o; }; r.h.statusPushButtonsState(v(SHORT)); await wait(ms); r.h.statusPushButtonsState(v(IDLE)); };
        r.tilt = async (ms) => { const v = (d) => ({ frontRotaryEncoderOperation: 1, frontRotaryEncoderPushButton: IDLE, frontRotaryEncoderDeflection: d }); r.h.statusRotaryEncoderState(v('MITTELSTELLUNG')); r.h.statusRotaryEncoderState(v('WEST_KURZ_GEDRUECKT')); await wait(ms); r.h.statusRotaryEncoderState(v('MITTELSTELLUNG')); };
        return r;
    };
    const known = async (n) => { const r = await boot({ _phoneSeen: 3 }); r.h.entryButtonSetup(n); return r; };
    await Promise.all([
        (async () => { const r = await known(0); await r.key(6, 100); await wait(3200); assert.deepStrictEqual(r.calls, [20003], 'NAV'); })(),
        (async () => { const r = await known(0); await r.key(4, 260); await wait(3200); assert.deepStrictEqual(r.calls, [20003], 'COM held'); })(),
        (async () => { const r = await known(0); await r.tilt(1400); r.front = 1; await wait(3200); assert.deepStrictEqual(r.calls, [20003, 20003], 'a tilt, its release left COM: once more'); })(),
        (async () => { const r = await known(15); await r.key(4, 260); await wait(3500); assert.ok(r.calls.length && r.calls.every((c) => c === 'carplay'), 'an iPhone is there'); })(),
        (async () => { const r = await boot(); await r.key(6, 100); await wait(3400); assert.strictEqual(r.calls.pop(), 20003); assert.ok(r.calls.length && r.calls.every((c) => c === 'carplay'), 'not known: CarPlay first'); })(),
        (async () => { const r = await boot(); await r.key(6, 100); await wait(300); r.on.onScreenChange({ screenOwner: 'PROJECTED' }); await wait(3200); assert.ok(r.calls.every((c) => c === 'carplay'), 'CarPlay came'); })(),
        (async () => { const r = await boot({ noPhone: false, _phoneSeen: 3 }); r.h.entryButtonSetup(0); await r.key(6, 100); await wait(3400); assert.deepStrictEqual(r.calls, [], 'off and no iPhone: CarPlay not asked (0.4.3), BMW keeps the key'); })(),
        (async () => { const r = await boot(); r.h.entryButtonSetup(0); r.h.entryButtonSetup(15); assert.strictEqual(r.cfg._phoneSeen, 3); })(),
    ]);
});

testAsync('Mobile devices (20214) on a short press and without an iPhone; the gate for iDrive Buttons Service', async () => {
    const os = require('os'), S = fs.mkdtempSync(path.join(os.tmpdir(), 'admo_mob_'));
    for (const f of fs.readdirSync(APP)) if (/\.js$/.test(f)) fs.copyFileSync(path.join(APP, f), path.join(S, f));
    fs.mkdirSync(path.join(S, 'kit'));
    fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__admoMob = a; } };\n');
    KIT_QR(S);
    require(path.join(S, 'main'));
    const wait = (ms) => new Promise((res) => setTimeout(res, ms)), IDLE = 'KEINE_BETAETIGUNG', SHORT = 'TASTE_KURZ_GEDRUECKT';
    let n = 0;
    const boot = async (over) => {
        const cfg = {}, r = { calls: [], h: {}, on: {}, front: 20140, cfg, file: path.join(S, 'gate' + (n++)) };
        spec.settings.forEach((s) => { cfg[s.key] = s.default; });
        Object.assign(cfg, { keys: true, menuHold: '200' }, over);
        const signals = { set: async () => ({}), on: async (p, x, fn) => { r.on[x] = fn; },
            watch: async (i, x, h) => { Object.assign(r.h, h || {}); return { available: true, proxy: { iface: i, isAvailable: () => true, getValue: async (f) => (f === 'currentGraphicalContext' ? { visibleContext: r.front } : 'HOME') } }; },
            call: async (p, m, a) => { r.calls.push(a.context ? a.context.visibleContext : a.url ? 'carplay ' + a.url : 'carplay'); if (a.context) r.front = a.context.visibleContext; return a.context ? { errorCode: 'OK' } : { RequestProjectedScreenError: 'NO_ERROR' }; } };
        process.env.MGU_NBG_GATE = r.file;
        global.__admoMob.background({ settings: { get: (k) => cfg[k], set: (k, v) => { cfg[k] = v; }, onChange() {} }, signals, spec, dataDir: S, log: QUIET });
        delete process.env.MGU_NBG_GATE;
        await wait(40);
        r.key = async (k, ms) => { const v = (x) => { const o = {}; for (let i = 1; i < 8; i++) o['frontOperationButton' + i] = i === k ? x : IDLE; return o; }; r.h.statusPushButtonsState(v(SHORT)); await wait(ms); r.h.statusPushButtonsState(v(IDLE)); };
        r.gate = () => { try { return fs.readFileSync(r.file, 'utf8'); } catch (e) { return null; } };
        r.age = () => Date.now() - fs.statSync(r.file).mtimeMs;
        return r;
    };
    // the old checkboxes become choices
    let r = await boot({ navCarplay: true, mapCarplay: false, noPhone: true });
    assert.deepStrictEqual([r.cfg.navCarplay, r.cfg.mapCarplay, r.cfg.noPhone], ['carplay', 'bmw', 'com']);
    r = await boot({ noPhone: false });
    assert.strictEqual(r.cfg.noPhone, 'none');
    // a short press of NAV set to Mobile devices: that screen, once; no CarPlay; hidden from the car, also without an iPhone
    r = await boot({ navCarplay: 'mobile' });
    await wait(250);
    assert.strictEqual(r.gate(), 'nav', 'Mobile devices: always the app\'s');
    await r.key(6, 120); await wait(2600);
    assert.deepStrictEqual(r.calls, [20214]);
    r.calls.length = 0; await r.key(6, 1500); await wait(300);
    assert.deepStrictEqual(r.calls, [20214], 'hidden from the car: up to 2 s it is still the app\'s press');
    r.cfg.keys = false; await wait(250);
    const age = r.age(); await wait(300);
    assert.ok(r.age() >= age + 250, 'buttons off: the gate is no longer touched');
    // CarPlay: the gate only with an iPhone there (or a screen for none); "+" when the key has its own hold
    r = await boot({ navCarplay: 'carplay', mapCarplay: 'carplay', mapHold: 'apps' });
    await wait(250);
    assert.strictEqual(r.gate(), null, 'iPhone not known: the car keeps its keys');
    r.h.entryButtonSetup(15); await wait(250);
    assert.strictEqual(r.gate(), 'nav map+');
    r.h.entryButtonSetup(0); await wait(250);
    const old = r.age(); await wait(300);
    assert.ok(r.age() >= old + 250, 'no iPhone and nothing for none: not touched');
    r.cfg.noPhone = 'mobile'; await wait(250);
    assert.strictEqual(r.gate(), 'nav map+');
    r.calls.length = 0; r.cfg._phoneSeen = 3; await r.key(6, 100); await wait(2000);
    assert.deepStrictEqual(r.calls, [20214], 'no iPhone: Mobile devices instead of CarPlay');
    // a hidden NAV held 1.2 s still opens CarPlay; not hidden (no gate), that is BMW's long press
    r = await boot({ navCarplay: 'carplay' }); r.h.entryButtonSetup(15); await wait(250);
    await r.key(6, 1200); await wait(200);
    assert.ok(r.calls.length && r.calls.every((c) => c === 'carplay'), 'gated: up to 2 s');
    r = await boot({ navCarplay: 'carplay' }); await wait(250);
    await r.key(6, 1200); await wait(2500);
    assert.deepStrictEqual(r.calls, [], 'not gated: 0.7 s as before');
    // 0.4.2: every screen of the holds on a short press, hidden from the car; COM menu everywhere
    for (const [k, id] of [['com', 20003], ['apps', 20588], ['trip', 20711]]) {
        r = await boot({ navCarplay: k, mapCarplay: 'carplay', mapHold: 'com' }); await wait(250);
        assert.strictEqual(r.gate(), 'nav', k + ': always the app\'s');
        await r.key(6, 120); await wait(2600);
        assert.deepStrictEqual(r.calls, [id], k);
        r.calls.length = 0; r.h.entryButtonSetup(15); await r.key(7, 700); await wait(300);
        assert.ok(r.calls.indexOf(20003) >= 0, 'MAP held: COM menu');
        r.cfg.keys = false;            // Trip data's focus is read every 2 s while it is chosen: off, the test can end
    }
    // CarPlay on press and hold (word "nav+"): a hidden press of 1.2 s is still short
    r = await boot({ navCarplay: 'carplay', navHold: 'carplay' }); r.h.entryButtonSetup(15); await wait(250);
    assert.strictEqual(r.gate(), 'nav+');
    await r.key(6, 1200); await wait(200);
    assert.ok(r.calls.length && r.calls.every((c) => c === 'carplay'), 'nav+: up to 2 s');
    // "No iPhone: works on" Hold only: without an iPhone a short NAV press is BMW's (not hidden, nothing in CarPlay's place),
    // a hold still opens the screen
    r = await boot({ navCarplay: 'carplay', mapCarplay: 'carplay', mapHold: 'carplay', noPhone: 'mobile', noPhoneWhen: 'hold', _phoneSeen: 3 });
    r.h.entryButtonSetup(0); await wait(250);
    assert.strictEqual(r.gate(), null, 'hold only, no iPhone: the car keeps its keys');
    await r.key(6, 100); await wait(3500);
    assert.ok(r.calls.indexOf(20214) < 0, 'hold only: no Mobile devices for a press: ' + r.calls);
    r.calls.length = 0; r.cfg.menu = 'carplay'; await r.key(1, 300); await wait(300);
    assert.ok(r.calls.indexOf(20214) >= 0, 'hold only: a hold opens Mobile devices: ' + r.calls);
    r.cfg.noPhoneWhen = 'both'; await wait(250);
    assert.strictEqual(r.gate(), 'nav map+', 'press and hold: hidden again');
    r.h.entryButtonSetup(15); r.cfg.noPhoneWhen = 'hold'; await wait(250);
    assert.strictEqual(r.gate(), 'nav map+', 'with an iPhone: as always');
    r.cfg.keys = false;                // Mobile devices' focus is read every 2 s while it is chosen: off, the test can end
    // 0.4.3: the iPhone gone right after CarPlay was asked for by a hold: no more requests, BMW's Home screen asked for
    r = await boot({ menu: 'carplay', _phoneSeen: 3 }); r.h.entryButtonSetup(15); await wait(50);
    r.key(1, 700); await wait(250);
    assert.deepStrictEqual(r.calls, ['carplay'], 'MENU held: CarPlay');
    r.h.entryButtonSetup(0); await wait(700);
    assert.deepStrictEqual(r.calls, ['carplay'], 'gone: not asked again');
    await wait(1200);
    assert.deepStrictEqual(r.calls, ['carplay', 20000], 'then BMW\'s Home');
    // the car says there is no iPhone: CarPlay is not asked for (nothing set for none); a hold later on is nothing
    r.calls.length = 0; await r.key(1, 400); await wait(800);
    assert.deepStrictEqual(r.calls, [], 'no iPhone: nothing asked');
    // the same with a short hold, and with "No iPhone: open" set: that screen
    r = await boot({ menu: 'carplay', _phoneSeen: 3 }); r.h.entryButtonSetup(15); await r.key(1, 300); await wait(200);
    r.calls.length = 0; r.h.entryButtonSetup(0); await wait(1800);
    assert.ok(r.calls.indexOf(20000) >= 0, 'within 10 s: Home');
    r = await boot({ menu: 'carplay', noPhone: 'com', _phoneSeen: 3 }); r.h.entryButtonSetup(15); await r.key(1, 300); await wait(200);
    r.calls.length = 0; r.h.entryButtonSetup(0); await wait(1800);
    assert.deepStrictEqual(r.calls, [20003], 'No iPhone: open COM menu: that one instead of Home');
    // 0.4.4: a short press of COM / MEDIA by its own setting, hidden from the car like NAV / MAP; BMW's menu by default
    r = await boot({});
    r.h.entryButtonSetup(15); await wait(250);
    assert.strictEqual(r.gate(), null, 'nothing set: the car keeps COM and MEDIA');
    await r.key(4, 100); await r.key(5, 100); await wait(300);
    assert.deepStrictEqual(r.calls, [], 'BMW\'s own menus');
    r.cfg.keys = false;
    r = await boot({ comPress: 'cpphone', mediaPress: 'cpnow', media: 'apps' });
    r.h.entryButtonSetup(15); await wait(250);
    assert.strictEqual(r.gate(), 'com media+', 'MEDIA has a hold of its own: "+"');
    await r.key(4, 100); await wait(300);
    assert.ok(r.calls.length && r.calls.every((c) => c === 'carplay mobilephone:'), 'COM: CarPlay calls on the release: ' + r.calls);
    await wait(2600); r.calls.length = 0; await r.key(5, 100); await wait(300);
    assert.ok(r.calls.length && r.calls.every((c) => c === 'carplay nowplaying:'), 'MEDIA: now playing: ' + r.calls);
    await wait(2600); r.calls.length = 0; await r.key(5, 400); await wait(300);
    assert.deepStrictEqual(r.calls, [20588], 'MEDIA held: Apps only, no press on the release');
    await wait(2600); r.calls.length = 0; await r.key(4, 1200); await wait(300);
    assert.ok(r.calls.length && r.calls.every((c) => c === 'carplay mobilephone:'), 'hidden from the car: up to 2 s it is still the press: ' + r.calls);
    r.cfg.keys = false;
    // a screen of the car: always the app's, also without an iPhone; the second press setting is for NAV / MAP only
    r = await boot({ comPress: 'apps', mediaPress: 'mobile', carplaySecond: true });
    await wait(250);
    assert.strictEqual(r.gate(), 'com media');
    await r.key(4, 100); await wait(300);
    assert.deepStrictEqual(r.calls, [20588]);
    await wait(2600); r.calls.length = 0; await r.key(5, 100); await wait(300);
    assert.deepStrictEqual(r.calls, [20214]);
    r.cfg.keys = false;
    // CarPlay on COM without an iPhone: nothing asked, not hidden (nothing set for none)
    r = await boot({ comPress: 'carplay', _phoneSeen: 3 }); r.h.entryButtonSetup(0); await wait(250);
    assert.strictEqual(r.gate(), null);
    await r.key(4, 100); await wait(300);
    assert.deepStrictEqual(r.calls, []);
    r.cfg.keys = false;
    // 0.6.7: one app of maps, on a press, a hold and the joystick; refused: the iPhone's own maps
    r = await boot({ navCarplay: 'waze', navHold: 'google', menu: 'apple', knobUp: 'waze' }); r.h.entryButtonSetup(15); await wait(250);
    await r.key(6, 100); await wait(300);
    assert.ok(r.calls.length && r.calls.every((c) => c === 'carplay waze://'), 'NAV: Waze, the repeats too: ' + r.calls);
    await wait(2600); r.calls.length = 0; await r.key(6, 700); await wait(300);
    assert.ok(r.calls.indexOf('carplay comgooglemaps://') >= 0 && r.calls.indexOf('carplay waze://') < 0, 'NAV held: Google Maps: ' + r.calls);
    await wait(2600); r.calls.length = 0; await r.key(1, 500); await wait(300);
    assert.ok(r.calls.indexOf('carplay map://') >= 0, 'MENU held: Apple Maps: ' + r.calls);
    r.cfg.keys = false;
    // 0.4.3: an app of CarPlay (NAV Probe 0.5.3 found the urls): on a press and on a hold, hidden like CarPlay
    r = await boot({ navCarplay: 'cpmaps', mapCarplay: 'cpnow', menu: 'cpphone', mapHold: 'cpmusic' }); r.h.entryButtonSetup(15); await wait(250);
    assert.strictEqual(r.gate(), 'nav map+');
    await r.key(6, 100); await wait(300);
    assert.strictEqual(r.calls[0], 'carplay maps:', 'NAV: CarPlay maps');
    assert.ok(r.calls.every((c) => c === 'carplay maps:'), 'the repeats too: ' + r.calls);
    await wait(2600); r.calls.length = 0; await r.key(7, 100); await wait(300);
    assert.ok(r.calls.length && r.calls.every((c) => c === 'carplay nowplaying:'), 'MAP: now playing: ' + r.calls);
    await wait(2600); r.calls.length = 0; await r.key(7, 700); await wait(300);
    assert.ok(r.calls.indexOf('carplay music:') >= 0, 'MAP held: CarPlay audio: ' + r.calls);
    r.calls.length = 0; await r.key(1, 400); await wait(300);
    assert.ok(r.calls.indexOf('carplay mobilephone:') >= 0, 'MENU held: CarPlay calls: ' + r.calls);
    r.cfg.keys = false;
    // no iPhone and nothing set for none: none of them is asked for
    r = await boot({ navCarplay: 'cpmaps', menu: 'cpmusic', _phoneSeen: 3 }); r.h.entryButtonSetup(0); await wait(250);
    assert.strictEqual(r.gate(), null);
    await r.key(6, 100); await wait(300); await r.key(1, 400); await wait(300);
    assert.deepStrictEqual(r.calls, [], 'no iPhone: no CarPlay app asked for');
    r.cfg.keys = false;
    // CarPlay's window (21238) in front with CarPlay saying NATIVE: black; 2 s later BMW's Home. With CarPlay on it: left alone
    r = await boot({}); r.on.onScreenChange({ screenOwner: 'NATIVE' });
    r.h.currentGraphicalContext({ visibleContext: 21238, focusIndex: 0, listIndex: 1 }); await wait(1500);
    assert.deepStrictEqual(r.calls, [], 'not yet');
    await wait(700); assert.deepStrictEqual(r.calls, [20000], 'empty CarPlay window: Home');
    r.calls.length = 0; r.h.currentGraphicalContext({ visibleContext: 21238 }); await wait(500); r.h.currentGraphicalContext({ visibleContext: 20000 }); await wait(2000);
    assert.deepStrictEqual(r.calls, [], 'left in time: nothing');
    r.on.onScreenChange({ screenOwner: 'PROJECTED' }); r.h.currentGraphicalContext({ visibleContext: 21238 }); await wait(2300);
    assert.deepStrictEqual(r.calls, [], 'CarPlay on the screen: nothing');
    r = await boot({}); r.h.currentGraphicalContext({ visibleContext: 21238 }); await wait(2300);
    assert.deepStrictEqual(r.calls, [], 'CarPlay\'s owner not known: nothing');
    // gate.js alone: a write when the words change, a touch otherwise; a failure logged once
    const { createGate } = require(path.join(APP, 'gate.js'));
    const ops = [], logs = [];
    let words = ['nav'], fail = null, tick = null;
    const g = createGate({ file: 'F', words: () => words, write: (f, t) => { if (fail) throw fail; ops.push('w ' + t); }, touch: () => { if (fail) throw fail; ops.push('t'); },
        setTimeout: (fn) => { tick = fn; return {}; }, log: (l) => logs.push(l) });
    g.start(); tick(); words = ['nav', 'map+']; tick(); words = []; tick(); tick();
    fail = Object.assign(new Error('x'), { code: 'EACCES' }); words = ['map']; tick(); tick(); fail = null; tick();
    assert.deepStrictEqual(ops, ['w nav', 't', 'w nav map+', 'w map']);
    assert.deepStrictEqual(logs, ['gate: nav', 'gate: nav map+', 'gate: off', 'gate: map', 'gate: cannot write F: EACCES', 'gate: written again']);
});

console.log(passed + ' tests passed');

test('down equal to or above up: no back and forth at that speed, the low mode 1 km/h under it', () => {
    [[30, 30, 2], [30, 30, 0], [30, 40, 2], [1, 1, 0]].forEach(([up, down, delay]) => {
        const r = rig({ up, down, delay });
        r.drive();
        r.speed(up); r.wait(60000);
        assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL'], up + '/' + down + ' delay ' + delay);
        r.speed(up - 1); r.wait(60000);
        assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL', 'PHEV_HYBRID_STANDARD'], up + '/' + down + ' under it');
    });
});

test('Switch down at 0: a standing car that reports 0.4 km/h counts as stopped (whole km/h, as shown)', () => {
    const r = rig({ down: 0 });
    r.drive();
    r.speed(40); r.wait(2100);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
    r.speed(3); r.wait(2100); r.speed(0.6); r.wait(2100);      // 0.6 shows as 1 km/h: still moving
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
    r.speed(0.4); r.wait(2100);                                 // shows as 0: stopped
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL', 'PHEV_HYBRID_STANDARD']);
});

test('the speed rule compares whole km/h: 29.6 is 30 (up at 30)', () => {
    const r = rig();
    r.drive();
    r.speed(29.6); r.wait(2100);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
});

test('delay: steps 0, 0.3, 0.5, 0.8, 1, then every half second to 5 (the old values stay valid); half a second works as half a second', () => {
    const by = {}; spec.settings.forEach((s) => { by[s.key] = s; });
    assert.deepStrictEqual(by.delay.steps, [0, 0.3, 0.5, 0.8, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]);
    [0, 0.5, 1, 1.5, 2, 3, 4, 5].forEach((v) => assert.ok(by.delay.steps.indexOf(v) >= 0, v));
    assert.ok(by.delay.steps.indexOf(by.delay.default) >= 0);
    const r = rig({ delay: 0.5 });
    r.drive();
    r.speed(40); r.wait(400);
    assert.deepStrictEqual(r.sent, []);               // not yet
    r.wait(200);
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
    const s = rig({ delay: 1.5 });
    s.drive();
    s.speed(40); s.wait(1400);
    assert.deepStrictEqual(s.sent, []);
    s.wait(200);
    assert.deepStrictEqual(s.sent, ['PHEV_SPORT_INDIVIDUAL']);
});

test('a car that is moving right after the start does not wait for the start step', () => {
    const r = rig();
    r.state(2); r.mode('PHEV_HYBRID_STANDARD'); r.speed(0); r.state(8); r.state(10);
    r.wait(500); r.speed(40);                         // under 3 s after the start: already moving
    r.wait(2100);                                     // the delay only
    assert.deepStrictEqual(r.sent, ['PHEV_SPORT_INDIVIDUAL']);
});

test('standing at the start: the start step still runs (low mode set, nothing to the high mode)', () => {
    const r = rig({ low: 'PHEV_ELECTRIC_STANDARD' });
    r.drive();
    assert.deepStrictEqual(r.sent, ['PHEV_ELECTRIC_STANDARD']);
});

testAsync('the long press switched off: CarPlay on the press, asked again when the car puts its map over it, twice at most', async () => {
    const cp = require(path.join(APP, 'carplay.js'));
    const IDLE = 'KEINE_BETAETIGUNG', DOWN = 'TASTE_KURZ_GEDRUECKT';
    const st = (n, v) => { const o = {}; for (let i = 1; i <= 8; i++) o['frontOperationButton' + i] = i === n ? v : IDLE; return o; };
    // without the requests repeated by the clock (BLIND_MS): drive() below tests them
    const make = (over, reply) => {
        const cfg = Object.assign({ hold: false, delay: 0 }, over), q = { asks: 0 };
        let t = 100000, timers = [];
        q.c = cp.createController({ get: (k) => cfg[k], now: () => t, request: () => { q.asks++; return Promise.resolve(reply || { RequestProjectedScreenError: 'NO_ERROR' }); },
            setTimeout: (fn, ms) => { const x = { fn, at: t + ms }; if (cp.BLIND_MS.indexOf(ms) < 0) timers.push(x); return x; }, clearTimeout: (x) => { timers = timers.filter((y) => y !== x); } });
        q.go = async (ms) => { t += ms; const due = timers.filter((x) => x.at <= t); timers = timers.filter((x) => x.at > t); due.forEach((x) => x.fn()); await new Promise((res) => setImmediate(res)); };
        return q;
    };
    const q = make();
    q.c.onButtons(st(6, DOWN)); await q.go(0);
    assert.strictEqual(q.asks, 1, 'on the press');
    q.c.onScreen('PROJECTED'); await q.go(200);
    q.c.onScreen('NATIVE'); await q.go(0);
    assert.strictEqual(q.asks, 2, 'the map came over CarPlay');
    q.c.onScreen('PROJECTED'); await q.go(2000);
    q.c.onButtons(st(6, 'TASTE_LANG_GEDRUECKT')); q.c.onScreen('NATIVE'); await q.go(0);
    assert.strictEqual(q.asks, 3, 'again at 2 s, the key still down');
    q.c.onScreen('PROJECTED'); q.c.onScreen('NATIVE'); await q.go(0);
    assert.strictEqual(q.asks, 3, 'no fight for the screen');
    q.c.onButtons(st(0)); await q.go(5000);
    assert.strictEqual(q.asks, 3, 'nothing on the release');
    // CarPlay was on the screen already: not asked, but asked back when the map covers it
    q.c.onScreen('PROJECTED'); await q.go(5000);
    q.c.onButtons(st(7, DOWN)); await q.go(0);
    assert.strictEqual(q.asks, 3);
    await q.go(150); q.c.onScreen('NATIVE'); await q.go(0);
    assert.strictEqual(q.asks, 4, 'asked back');
    // the driver goes on to MENU: the screen is left alone
    q.c.onScreen('PROJECTED'); q.c.onButtons(st(0)); q.c.onButtons(st(1, DOWN)); q.c.onScreen('NATIVE'); await q.go(0);
    assert.strictEqual(q.asks, 4, 'MENU ends it');
    // the other key, left to BMW: its map stays; MENU before CarPlay's answer came: the same
    const o = make({ map: false });
    o.c.onButtons(st(6, DOWN)); await o.go(0); o.c.onButtons(st(0)); o.c.onScreen('PROJECTED');
    o.c.onButtons(st(7, DOWN)); o.c.onScreen('NATIVE'); await o.go(0);
    assert.strictEqual(o.asks, 1, 'MAP is BMW\'s own');
    const e = make();
    e.c.onButtons(st(6, DOWN)); const g = e.go(0); e.c.onButtons(st(1, DOWN)); await g; e.c.onScreen('NATIVE'); await e.go(0);
    assert.strictEqual(e.asks, 1, 'MENU at once');
    // after the window the driver's own way back to BMW's screens
    const w = make();
    w.c.onButtons(st(6, DOWN)); await w.go(0); w.c.onButtons(st(0)); w.c.onScreen('PROJECTED');
    await w.go(cp.RETRY_MS + 1); w.c.onScreen('NATIVE'); await w.go(0);
    assert.strictEqual(w.asks, 1);
    // no CarPlay: refused, not asked again; the delay counts from the press; a key switched off does nothing
    const n = make({ delay: 300 }, { RequestProjectedScreenError: 'NOT_CONNECTED' });
    n.c.onButtons(st(6, DOWN)); await n.go(200);
    assert.strictEqual(n.asks, 0);
    await n.go(100); n.c.onScreen('NATIVE'); await n.go(0);
    assert.strictEqual(n.asks, 1);
    const f = make({ nav: false });
    f.c.onButtons(st(6, DOWN)); await f.go(0); f.c.onButtons(st(0)); await f.go(2000);
    assert.strictEqual(f.asks, 0);
});

/* a car for carplay.js: every press puts BMW's map on the screen `lag` ms later (after = false: reported to the app before the press is),
 * a request brings CarPlay 300 ms later, one sent less than `deaf` ms after the map took the screen from CarPlay is lost; `mute`: the car does not report its map, nor CarPlay's return after it */
async function drive(cfg, presses, o) {
    const cp = require(path.join(APP, 'carplay.js'));
    const N = { nav: 6, map: 7, menu: 1, media: 2 }, seen = [];
    let t = 0, id = 0, q = [], screen = 'NATIVE', told = false, asks = 0, mapAt = -Infinity;
    const at = (fn, ms) => { q.push({ id: ++id, t: t + ms, fn }); return id; };
    const show = (s) => { if (s === screen) return; screen = s; if (s === 'NATIVE') mapAt = t; if (o.mute && (s === 'NATIVE' || told)) return; told = true; c.onScreen({ screenOwner: s }); };
    const c = cp.createController({ now: () => t, setTimeout: at, clearTimeout: (i) => { q = q.filter((x) => x.id !== i); },
        get: (k) => (k in cfg ? cfg[k] : k === 'delay' ? 0 : true),
        request: () => { asks++; if (t - mapAt >= (o.deaf || 0)) at(() => show('PROJECTED'), 300); return Promise.resolve({ RequestProjectedScreenError: 'NO_ERROR' }); } });
    const st = (k, v) => ({ ['frontOperationButton' + N[k]]: v });
    presses.forEach(([ms, k, held]) => {
        at(() => show('NATIVE'), Math.max(0, ms + o.lag));
        at(() => c.onButtons(st(k, 'TASTE_KURZ_GEDRUECKT')), ms);
        at(() => c.onButtons(st(k, 'KEINE_BETAETIGUNG')), ms + (held || 200));
        at(() => {}, ms);
    });
    const ends = presses.map((p, i) => (i + 1 < presses.length ? presses[i + 1][0] - 200 : p[0] + 9000));
    ends.forEach((e) => at(() => seen.push(screen === 'PROJECTED' ? 'CarPlay' : 'BMW'), e));
    while (q.length) { q.sort((a, b) => a.t - b.t || a.id - b.id); const x = q.shift(); t = x.t; x.fn(); await new Promise((r) => setImmediate(r)); }
    drive.asks = asks;
    return seen;
}
const LAGS = [-100, 0, 50, 150, 250, 400, 800];

testAsync('every press leaves CarPlay on the screen: a late map, quick presses, a map the car does not report', async () => {
    for (const hold of [true, false]) for (const lag of LAGS) for (const mute of lag > 400 ? [false] : [false, true]) for (const gap of [600, 1000, 1400, 3000, 10000]) {
        const seen = await drive({ hold, second: false }, [[1000, 'nav'], [1000 + gap, 'nav'], [1000 + 2 * gap, 'map']], { lag, mute });
        assert.strictEqual(seen[2], 'CarPlay', JSON.stringify({ hold, lag, mute, gap, seen }));
        if (gap >= 3000) assert.deepStrictEqual(seen, ['CarPlay', 'CarPlay', 'CarPlay'], JSON.stringify({ hold, lag, mute, gap }));
    }
});

testAsync('a request sent right after the map came is lost (0.2.9 in the car: CarPlay, BMW, CarPlay): still CarPlay', async () => {
    for (const hold of [true, false]) for (const lag of [50, 150, 400, 800]) for (const deaf of [100, 500, 1000]) for (const gap of [3000, 10000]) {
        const say = JSON.stringify({ hold, lag, deaf, gap }), p = [[1000, 'nav'], [1000 + gap, 'nav'], [1000 + 2 * gap, 'nav']];
        assert.deepStrictEqual(await drive({ hold, second: false }, p, { lag, deaf }), ['CarPlay', 'CarPlay', 'CarPlay'], say);
        assert.deepStrictEqual(await drive({ hold, second: true }, p, { lag, deaf }), ['CarPlay', 'BMW', 'CarPlay'], say);
    }
});

testAsync('trace.js: the rows of the check screen; CarPlay\'s screen by its number only when it did not come back', async () => {
    const { createTrace, SHOW_MS } = require(path.join(APP, 'trace.js'));
    const make = (over) => {
        const q = Object.assign({ shows: [], ctx: 100, app: 'HOME', keep: true, hold: false }, over);
        let t = 0, timers = [];
        q.t = createTrace({ now: () => t, setTimeout: (fn, ms) => { timers.push({ fn, at: t + ms }); }, keep: () => q.keep, hold: () => q.hold,
            read: () => Promise.resolve({ app: q.app, context: { visibleContext: q.ctx, focusIndex: 1, listIndex: 2 } }), show: (c) => { q.shows.push(c); return Promise.resolve({ errorCode: 'OK' }); } });
        q.go = async (ms) => { const end = t + ms; for (;;) { const x = timers.filter((y) => y.at <= end).sort((a, b) => a.at - b.at)[0]; if (!x) break; timers = timers.filter((y) => y !== x); t = x.at; x.fn(); await new Promise((r) => setImmediate(r)); } t = end; await new Promise((r) => setImmediate(r)); };
        q.key = (n, v) => q.t.onButtons({ ['frontOperationButton' + n]: v ? 'TASTE_KURZ_GEDRUECKT' : 'KEINE_BETAETIGUNG' });
        return q;
    };
    const first = async (q) => { q.key(6, 1); q.t.asked(Promise.resolve({ RequestProjectedScreenError: 'NO_ERROR' })); await q.go(200); q.key(6, 0); q.app = 'CARPLAY'; q.ctx = 200; q.t.onScreen({ screenOwner: 'PROJECTED' }); await q.go(5000); };
    const q = make();
    await first(q);
    assert.strictEqual(q.t.learned(), 200);
    assert.deepStrictEqual(q.t.rows().slice(0, 2), ['1 NAV was ? | ask 0 ok | P 200', 'HMI 100 HOME 100, 400 CARP 200']);
    assert.deepStrictEqual(q.shows, [], 'CarPlay came');
    q.key(7, 1); q.app = 'NAVIGATION'; q.ctx = 300; await q.go(120); q.t.onScreen('NATIVE'); q.t.asked(Promise.reject(new Error('timeout'))).catch(() => {}); await q.go(80); q.key(7, 0); await q.go(SHOW_MS);
    assert.deepStrictEqual(q.shows, [{ visibleContext: 200, focusIndex: 1, listIndex: 2 }]);
    assert.deepStrictEqual(q.t.rows().slice(2, 4), ['2 MAP was P | ask 120 timeout | show 2700 ok | N 120', 'HMI 100 NAVI 300']);
    // not with the second press on BMW, after a long press, or once another key was pressed
    for (const [over, then] of [[{ keep: false }], [{ hold: true }, 'long'], [{}, 'menu']]) {
        const r = make(over);
        await first(r);
        r.key(6, 1); r.ctx = 300; await r.go(then === 'long' ? 900 : 200); r.key(6, 0);
        if (then === 'menu') { r.key(1, 1); r.key(1, 0); }
        await r.go(9000);
        assert.deepStrictEqual(r.shows, [], JSON.stringify([over, then]));
    }
    // the check screen left the menu in 0.3.4
    assert.deepStrictEqual(spec.screens.map((x) => x.name), ['MAIN', 'MENU', 'LOG', 'QR']);
    assert.ok(!/BTN_CHECK|CHECK_0/.test(JSON.stringify(spec) + fs.readFileSync(path.join(APP, 'main.js'), 'utf8')));
});

testAsync('the second press opens BMW\'s map, the third CarPlay again', async () => {
    for (const hold of [true, false]) for (const lag of LAGS) for (const mute of lag > 250 ? [false] : [false, true]) for (const gap of [3000, 10000]) {
        const say = JSON.stringify({ hold, lag, mute, gap });
        const p = [0, 1, 2, 3].map((i) => [1000 + i * gap, i % 2 ? 'map' : 'nav']);
        assert.deepStrictEqual(await drive({ hold, second: true }, p, { lag, mute }), ['CarPlay', 'BMW', 'CarPlay', 'BMW'], say);
        for (const k of ['menu', 'media']) assert.deepStrictEqual(await drive({ hold, second: true }, [[1000, 'nav'], [1000 + gap, k], [1000 + 2 * gap, 'nav']], { lag, mute }), ['CarPlay', 'BMW', 'CarPlay'], k + ' between: CarPlay ' + say);
    }
    // quick presses: the last one decides
    for (const hold of [true, false]) for (const lag of [50, 150, 250]) for (const gap of [600, 1000, 1400]) {
        const two = await drive({ hold, second: true }, [[1000, 'nav'], [1000 + gap, 'nav']], { lag });
        assert.strictEqual(two[1], 'BMW', JSON.stringify({ hold, lag, gap }));
        const three = await drive({ hold, second: true }, [[1000, 'nav'], [1000 + gap, 'nav'], [1000 + 2 * gap, 'nav']], { lag });
        assert.strictEqual(three[2], 'CarPlay', JSON.stringify({ hold, lag, gap }));
    }
    // a long press stays BMW's; the next short one opens CarPlay
    assert.deepStrictEqual(await drive({ hold: true, second: true }, [[1000, 'nav'], [5000, 'nav', 900], [9000, 'nav']], { lag: 50 }), ['CarPlay', 'BMW', 'CarPlay']);
});

testAsync('0.3.5 -> 0.3.6: the saved settings stay, the buttons switch comes on only for whoever has set a button; off = the buttons are ignored', async () => {
    const os = require('os');
    const S = fs.mkdtempSync(path.join(os.tmpdir(), 'admo_up_'));
    for (const f of fs.readdirSync(APP)) if (/\.js$/.test(f)) fs.copyFileSync(path.join(APP, f), path.join(S, f));
    fs.mkdirSync(path.join(S, 'kit'));
    fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__admoUp = a; } };\n');
    KIT_QR(S);
    require(path.join(S, 'main'));
    const app = global.__admoUp;
    // the kit's own Settings class, on a real settings.json
    const kit = fs.readFileSync(path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit', 'runtime', 'mgu.js'), 'utf8').replace(/\r\n/g, '\n');
    const cls = kit.match(/class Settings[\s\S]*?\n}\n/)[0];
    const open = (dir) => new (new Function('fs', 'path', 'DATA_DIR', 'log', cls + '\nreturn Settings;')(fs, path, dir, { warn() {}, error() {} }))(spec.settings);
    const defaults = {}; spec.settings.forEach((s) => { if (s.key !== 'keys') defaults[s.key] = s.default; });
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const boot = async (dir) => {
        const h = {}, calls = [], settings = open(dir);
        const signals = { watch: async (i, n, x) => { Object.assign(h, x || {}); return { available: true, proxy: { iface: i, getValue: async () => ({}) } }; }, on: async () => {},
            call: async (p, m) => { calls.push(m); return {}; }, set: async () => ({}) };
        const bg = await app.background({ settings, signals, spec, dataDir: dir, log: QUIET });
        const vis = {};
        await app.start({ loop() {}, settings, background: bg, dataDir: dir, spec, ui: { text: async () => {}, onClick() {}, onVisible() {}, isVisible: () => false, visible: async (n, on) => { if (n === 'LAST') assert.strictEqual(on, false, 'nothing switched yet: no second line'); else vis[n] = on; } } });
        await wait(30);
        return { settings, h, calls, vis };
    };
    const saved = (v) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'admo_set_')); if (v) fs.writeFileSync(path.join(d, 'settings.json'), JSON.stringify(v)); return d; };
    const holdMenu = async (r) => { const b = (x) => r.h.statusPushButtonsState({ frontOperationButton1: x }); b('KEINE_BETAETIGUNG'); b('TASTE_KURZ_GEDRUECKT'); await wait(260); b('KEINE_BETAETIGUNG'); };

    // the owner's kind of file: own speeds and buttons
    const mine = Object.assign({}, defaults, { low: 'PHEV_HYBRID_ECO', up: 45, down: 17, delay: 0.5, manual: false, navCarplay: true, mapCarplay: true, carplayDelay: 100, navHold: 'carplay',
        menu: 'apps', com: 'tyres', media: 'sport', menuHold: '200', knobUp: 'trip', knobHold: '900', _reset_knobHold: 1 });
    const dir = saved(mine);
    // the numbers of the three screens, read by 0.3.5 (unknown ones would be looked for every 2 s)
    const nums = JSON.stringify({ sport: { visibleContext: 21093, focusIndex: 1, listIndex: 0 }, tyres: { visibleContext: 20398, focusIndex: 1, listIndex: 0 }, trip: { visibleContext: 20711, focusIndex: 1, listIndex: 0 } });
    fs.writeFileSync(path.join(dir, 'auto_drive_mode-screens.json'), nums);
    let r = await boot(dir);
    const onDisk = () => JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
    const moved = { navCarplay: 'carplay', mapCarplay: 'carplay' };             // the checkboxes of 0.4.0 as choices
    assert.deepStrictEqual(onDisk(), Object.assign({}, mine, moved, { keys: true, _keysV: 1 }), 'every value as it was');
    { const p = Object.keys(r.vis).filter((k) => r.vis[k] === false); assert.strictEqual(p.length, 15, 'the touchpad is off'); p.forEach((k) => { delete r.vis[k]; }); }
    assert.strictEqual(Object.keys(r.vis).length, 21, 'the rows of the buttons and the reset');
    assert.ok(Object.keys(r.vis).every((k) => r.vis[k] === true));
    await holdMenu(r);
    assert.deepStrictEqual(r.calls, ['requestGraphicalContext']);
    // switched off by hand: hidden, ignored, kept off after a restart, the values still there
    r.settings.set('keys', false);
    assert.ok(Object.keys(r.vis).every((k) => r.vis[k] === false), 'hidden at once');
    await holdMenu(r);
    r.h.statusRotaryEncoderState({ frontRotaryEncoderDeflection: 'NORD_KURZ_GEDRUECKT' });
    await wait(950);
    assert.strictEqual(r.calls.length, 1, 'off: nothing is asked for');
    r = await boot(dir);
    assert.deepStrictEqual(onDisk(), Object.assign({}, mine, moved, { keys: false, _keysV: 1 }));
    r.settings.set('keys', true);
    { const p = Object.keys(r.vis).filter((k) => r.vis[k] !== true); assert.strictEqual(p.length, 15, 'shown at once, all but the touchpad\'s'); assert.strictEqual(r.vis.BTN_RESET_KEYS, true); }
    r.calls.length = 0;
    await holdMenu(r);
    assert.deepStrictEqual(r.calls, ['requestGraphicalContext'], 'on again: the old choice works at once, without a restart');

    // each button setting alone is enough
    const list = spec.screens.find((x) => x.name === 'MENU').settings;
    for (const k of list.slice(list.indexOf('keys') + 1, list.indexOf('pad')).filter((x) => typeof x === 'string')) {
        const s = spec.settings.find((x) => x.key === k), other = s.type === 'bool' ? true : (s.options ? s.options.map((x) => x[0]) : s.steps).find((x) => x !== s.default);
        assert.strictEqual((await boot(saved(Object.assign({ _reset_knobHold: 1 }, defaults, { [k]: other })))).settings.get('keys'), true, k);
    }
    // only speeds changed, and a new install: off
    for (const v of [Object.assign({ _reset_knobHold: 1 }, defaults, { up: 40 }), null]) {
        const n = await boot(saved(v));
        assert.strictEqual(n.settings.get('keys'), false);
        assert.ok(Object.keys(n.vis).length === 36 && Object.keys(n.vis).every((k) => n.vis[k] === false));
    }
});

testAsync('tracks.js: PRESS and RELEASE to the player that is on; the radio nothing; not known: the one that plays, else CarPlay', async () => {
    const { createTracks, PLAYERS } = require(path.join(APP, 'tracks.js'));
    const make = (x) => {
        const r = { sent: [], log: [], h: null, players: [] };
        r.t = createTracks(Object.assign({ watch: async (h) => { r.h = h; }, setTimeout: (fn, ms) => setTimeout(fn, ms / 20), log: (l) => r.log.push(l),
            player: async (i) => { r.players.push(i); return { call: async (m, a) => { r.sent.push([i, m, a.button, a.action].join(' ')); }, get: async () => ((x || {})[i] || 'PLAYER_STATE_PAUSE') }; } }, (x || {}).o || {}));
        return r;
    };
    const S = [{ sourceId: 'phone of X\0', instanceId: 'ExternalDeviceBtA\0' }, { sourceId: 'cp', instanceId: 'CarPlayMedia' }, { sourceId: 'fm', instanceId: '' }];
    const two = (i, b) => [i + ' sendButtonEvent ' + b + ' PRESS', i + ' sendButtonEvent ' + b + ' RELEASE'];
    let r = make();
    await r.t.play('ITEM_NEXT');
    assert.deepStrictEqual(r.sent, two('CarPlayMedia', 'ITEM_NEXT'), 'nothing known, nothing plays: CarPlay');
    // paused, MediaSource silent (the owner's car): the player that played last, as heard or as seen on a press; after a start the paused one
    const st = {}, hear = {}, STOP = 'PLAYER_STATE_STOP', paused = () => { r = make({ o: { player: async (i) => ({ call: async (m, a) => { r.sent.push([i, m, a.button, a.action].join(' ')); }, get: async () => st[i] || STOP, on: async (f, fn) => { hear[i] = fn; } }) } }); };
    paused(); st.CarPlayMedia = st.ExternalDeviceUsbFrontA = 'PLAYER_STATE_PAUSE'; r.t.start(); await new Promise((res) => setTimeout(res, 20));
    hear.CarPlayMedia({ value: 1 }); hear.ExternalDeviceUsbFrontA('PLAYER_STATE_PLAY'); hear.ExternalDeviceUsbFrontA('PLAYER_STATE_PAUSE'); hear.CarPlayMedia(2);
    await r.t.play('ITEM_NEXT');
    assert.deepStrictEqual(r.sent, two('ExternalDeviceUsbFrontA', 'ITEM_NEXT'), 'paused: the one that played last'); assert.ok(/played last, state "PLAYER_STATE_PAUSE"/.test(r.log.join()));
    paused(); st.CarPlayMedia = STOP; st.ExternalDeviceUsbFrontA = 'PLAYER_STATE_PLAY'; await r.t.play('ITEM_NEXT'); st.ExternalDeviceUsbFrontA = STOP; r.sent.length = 0;
    await r.t.play('ITEM_PREV'); assert.deepStrictEqual(r.sent, two('ExternalDeviceUsbFrontA', 'ITEM_PREV'), 'seen on the press before');
    paused(); st.ExternalDeviceBtA = { value: 2 }; await r.t.play('ITEM_NEXT'); assert.deepStrictEqual(r.sent, two('ExternalDeviceBtA', 'ITEM_NEXT'), 'nothing heard yet: the paused one');
    r = make({ ExternalDeviceUsbFrontA: { value: 1 } });
    await r.t.play('ITEM_PREV');
    assert.deepStrictEqual(r.sent, two('ExternalDeviceUsbFrontA', 'ITEM_PREV'), 'the one that plays');
    r = make({ CarPlayMedia: 'PLAYER_STATE_PLAY' });
    r.t.start(); r.t.start(); await new Promise((res) => setTimeout(res, 20));
    assert.deepStrictEqual(r.players, PLAYERS, 'connected ahead, once');
    r.h.sources(S); r.h.activeSourceId('phone of X');
    await Promise.all([r.t.play('ITEM_NEXT'), r.t.play('ITEM_NEXT')]);
    assert.deepStrictEqual(r.sent, two('ExternalDeviceBtA', 'ITEM_NEXT').concat(two('ExternalDeviceBtA', 'ITEM_NEXT')), 'as MediaSource says; one after the other');
    assert.ok(!/phone of X/.test(r.log.join()), 'no phone name in the log');
    r.h.activeSourceId({ activeSourceId: 'fm' }); r.sent.length = 0;
    await r.t.play('ITEM_NEXT');
    assert.deepStrictEqual(r.sent, [], 'the radio');
    // refused, no connection: logged, the RELEASE sent all the same, the next one goes on
    const calls = [];
    r = make({ o: { player: async (i) => ({ call: async (m, a) => { calls.push(a.action); if (a.action === 'PRESS') throw new Error('REFUSED'); }, get: async () => 0 }) } });
    await r.t.play('ITEM_NEXT'); await r.t.play('ITEM_NEXT');
    assert.deepStrictEqual(calls, ['PRESS', 'RELEASE', 'PRESS', 'RELEASE']); assert.deepStrictEqual(r.log, ['ITEM_NEXT failed: REFUSED', 'ITEM_NEXT failed: REFUSED']);
    r = make({ o: { player: () => Promise.reject(new Error('no')) } });
    await r.t.play('ITEM_NEXT'); assert.deepStrictEqual(r.log, ['ITEM_NEXT failed: no']);
    // a hold (0.5.0; time runs 20 times faster): let go soon a track; held on FAST_FWD until let go, to the same player though
    // the source changed; the next track waits for it
    const T = require(path.join(APP, 'tracks.js')), later = (ms) => new Promise((res) => setTimeout(res, ms));
    const FAST = 'PLAYER_STATE_FAST_FORWARD', gate = () => { const g = {}; g.p = new Promise((res) => { g.go = res; }); return g; };
    r = make({ ExternalDeviceBtA: FAST, o: { clearTimeout } }); r.t.start(); await later(20); r.h.sources(S); r.h.activeSourceId('phone of X');
    let g = gate(), w = r.t.play('ITEM_NEXT', g.p); await later(10); assert.deepStrictEqual(r.sent, [], 'not known yet which'); g.go(); await w;
    assert.deepStrictEqual(r.sent, two('ExternalDeviceBtA', 'ITEM_NEXT'), 'let go at once: a track'); r.sent.length = 0;
    g = gate(); w = r.t.play('ITEM_NEXT', g.p); const after = r.t.play('ITEM_PREV');
    await later(250); assert.deepStrictEqual(r.sent, two('ExternalDeviceBtA', 'FAST_FWD').slice(0, 1), 'held on: pressed'); assert.ok(r.log.some((l) => /^FAST_FWD: ExternalDeviceBtA, state .*FAST_FORWARD/.test(l)));
    r.h.activeSourceId('cp'); g.go(); await w; assert.deepStrictEqual(r.sent.slice(0, 2), two('ExternalDeviceBtA', 'FAST_FWD'));
    await after; assert.deepStrictEqual(r.sent.slice(2), two('CarPlayMedia', 'ITEM_PREV'));
    // the player goes on playing: the other name is tried, each one let go
    r = make({ CarPlayMedia: 'PLAYER_STATE_PLAY', o: { clearTimeout } }); g = gate(); w = r.t.play('ITEM_PREV', g.p); await later(400); g.go(); await w;
    assert.deepStrictEqual(r.sent, two('CarPlayMedia', 'FAST_BWD').concat(two('CarPlayMedia', 'SCAN_PREV')));
    // refused: the other name too
    r = make({ o: { clearTimeout, player: async () => ({ call: async (m, a) => { r.sent.push(a.button + ' ' + a.action); if (a.action === 'PRESS') throw new Error('REFUSED'); }, get: async () => null }) } });
    g = gate(); w = r.t.play('ITEM_NEXT', g.p); await later(400); g.go(); await w;
    assert.deepStrictEqual(r.sent, ['FAST_FWD PRESS', 'FAST_FWD RELEASE', 'SCAN_NEXT PRESS', 'SCAN_NEXT RELEASE']); assert.ok(/refused: REFUSED/.test(r.log[0]));
    // never let go: WIND_MS; a refused RELEASE is sent again; the next track goes on
    const acts = []; let no = 2;
    r = make({ o: { clearTimeout, setTimeout: (fn, ms) => setTimeout(fn, ms / 200), player: async () => ({ call: async (m, a) => { acts.push(a.button + ' ' + a.action); if (a.action === 'RELEASE' && no-- > 0) throw new Error('REFUSED'); }, get: async () => 4 }) } });
    await r.t.play('ITEM_NEXT', new Promise(() => {}));
    assert.strictEqual(T.WIND_MS, 60000); assert.deepStrictEqual(acts, ['FAST_FWD PRESS', 'FAST_FWD RELEASE', 'FAST_FWD RELEASE', 'FAST_FWD RELEASE']); assert.ok(r.log.some((l) => /held 60 s/.test(l)) && !/failed/.test(r.log.join()));
});

testAsync('0.4.7: tracks on a press and on a hold, no screen asked for; the voice key\'s word in the gate only with an iPhone', async () => {
    const os = require('os'), S = fs.mkdtempSync(path.join(os.tmpdir(), 'admo_trk_'));
    for (const f of fs.readdirSync(APP)) if (/\.js$/.test(f)) fs.copyFileSync(path.join(APP, f), path.join(S, f));
    fs.mkdirSync(path.join(S, 'kit'));
    fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__admoTrk = a; } };\n');
    KIT_QR(S);
    require(path.join(S, 'main'));
    const wait = (ms) => new Promise((res) => setTimeout(res, ms)), IDLE = 'KEINE_BETAETIGUNG', SHORT = 'TASTE_KURZ_GEDRUECKT', LONG = 'TASTE_LANG_GEDRUECKT';
    let n = 0;
    const boot = async (over, state) => {
        const cfg = {}, r = { calls: [], h: {}, watched: [], up: true, cfg, file: path.join(S, 'gate' + (n++)) };
        spec.settings.forEach((s) => { cfg[s.key] = s.default; });
        Object.assign(cfg, { keys: true, menuHold: '300', knobHold: '300' }, over);
        const track = (i) => ({ iface: i, isAvailable: () => true, getValue: async () => state || 'PLAYER_STATE_PAUSE' });
        const signals = { set: async () => ({}), on: async () => {}, proxy: async (i, inst) => track(inst),
            watch: async (i, inst, x) => { r.watched.push(i); Object.assign(r.h, x || {}); return { available: true, proxy: { iface: i, isAvailable: () => r.up, getValue: async (f) => (f === 'currentGraphicalContext' ? { visibleContext: 20003 } : 'HOME') } }; },
            call: async (p, m, a) => { r.calls.push(m === 'sendButtonEvent' ? a.button + ' ' + a.action : m); return m === 'requestGraphicalContext' ? { errorCode: 'OK' } : {}; } };
        const before = process.env.MGU_NBG_GATE;            // the tests run side by side: put back at once
        process.env.MGU_NBG_GATE = r.file;
        let changed = () => {};
        r.set = (k, v) => { cfg[k] = v; changed(k, v); };
        r.bg = global.__admoTrk.background({ settings: { get: (k) => cfg[k], set: r.set, onChange(fn) { changed = fn; } }, signals, spec, dataDir: S, log: QUIET });
        if (before === undefined) delete process.env.MGU_NBG_GATE; else process.env.MGU_NBG_GATE = before;
        await wait(40);
        const v = (k, s) => { const o = {}; for (let i = 1; i < 8; i++) o['frontOperationButton' + i] = i === k ? s : IDLE; return o; };
        r.key = async (k, ms) => { r.h.statusPushButtonsState(v(k, SHORT)); await wait(ms); if (ms >= 2000) r.h.statusPushButtonsState(v(k, LONG)); r.h.statusPushButtonsState(v(k, IDLE)); };
        r.tilt = async (ms) => { const t = (d) => ({ frontRotaryEncoderOperation: 1, frontRotaryEncoderPushButton: IDLE, frontRotaryEncoderDeflection: d }); r.h.statusRotaryEncoderState(t('MITTELSTELLUNG')); r.h.statusRotaryEncoderState(t('WEST_KURZ_GEDRUECKT')); await wait(ms); r.h.statusRotaryEncoderState(t('MITTELSTELLUNG')); };
        r.gate = () => { try { return fs.readFileSync(r.file, 'utf8'); } catch (e) { return null; } };
        return r;
    };
    const NEXT = ['ITEM_NEXT PRESS', 'ITEM_NEXT RELEASE'], PREV = ['ITEM_PREV PRESS', 'ITEM_PREV RELEASE'], FWD = ['FAST_FWD PRESS', 'FAST_FWD RELEASE'], BWD = ['FAST_BWD PRESS', 'FAST_BWD RELEASE'], FF = 'PLAYER_STATE_FAST_FORWARD', SRC = 'de.bmw.infotainment.entertainment.mediasource.MediaSource';
    await Promise.all([
        (async () => { const r = await boot({ mediaPress: 'next' }); assert.strictEqual(r.gate(), 'media'); assert.ok(r.watched.indexOf(SRC) >= 0);
            await r.key(5, 80); await wait(500); await r.key(5, 80); await wait(2600); assert.deepStrictEqual(r.calls, NEXT.concat(NEXT), 'each press one track, no repeats after it'); })(),
        (async () => { const r = await boot({ mediaPress: 'next', media: 'prev' }); assert.strictEqual(r.gate(), 'media+'); await r.key(5, 500); await wait(2600); assert.deepStrictEqual(r.calls, PREV, 'held: only the hold'); })(),
        (async () => { const r = await boot({ mediaPress: 'next' }); await r.key(5, 2050); await wait(400); assert.deepStrictEqual(r.calls, [], 'held 2 s: BMW\'s'); })(),
        (async () => { const r = await boot({ navHold: 'next' }); await r.key(6, 400); await wait(2600); assert.deepStrictEqual(r.calls, NEXT, 'NAV held: no screen looked at or asked again'); })(),
        (async () => { const r = await boot({ knobLeft: 'prev' }); assert.strictEqual(r.gate(), 'tw300', 'BMW does not get this tilt'); await r.tilt(400); await wait(1200); assert.deepStrictEqual(r.calls, PREV, 'the knob'); })(),
        // 0.5.0: wind. The knob held on: pressed until let go; also let go by the reset, the switch and another key
        (async () => { const r = await boot({ knobLeft: 'prev', windHold: true }, FF); const t = r.tilt(2600); await wait(2300); assert.deepStrictEqual(r.calls, BWD.slice(0, 1), 'still held'); await t; await wait(100); assert.deepStrictEqual(r.calls, BWD); })(),
        (async () => { const r = await boot({ knobLeft: 'prev', windHold: true }, FF); r.tilt(400); await wait(1500); assert.deepStrictEqual(r.calls, PREV, 'let go soon: a track'); })(),
        (async () => { const r = await boot({ knobLeft: 'prev', windHold: true }, FF); r.tilt(4000); await wait(2300); r.set('keys', false); await wait(300); assert.deepStrictEqual(r.calls, BWD, 'the buttons switched off'); })(),
        (async () => { const r = await boot({ knobLeft: 'prev', windHold: true }, FF); r.tilt(4000); await wait(2300); r.bg.resetKeys('test'); await wait(300); assert.deepStrictEqual(r.calls, BWD, 'reset'); assert.strictEqual(r.cfg.windHold, false); })(),
        (async () => { const r = await boot({ knobLeft: 'prev', windHold: true }, FF); r.tilt(4000); await wait(2300); await r.key(1, 80); await wait(300); assert.deepStrictEqual(r.calls, BWD, 'another key'); })(),
        (async () => { const r = await boot({ navHold: 'next', windHold: true }, FF); const k = r.key(6, 1950); await wait(1700); assert.deepStrictEqual(r.calls, FWD.slice(0, 1)); await k; await wait(600); assert.deepStrictEqual(r.calls, FWD, 'a key'); })(),
        (async () => { const r = await boot({ knobUp: 'apps', knobDown: 'carplay', knobRight: 'next', knobHold: '700', navHold: 'apps' }); assert.strictEqual(r.gate(), 'tn700 te700 ts700', 'every tilt with an action'); })(),
        (async () => { const r = await boot({ mediaPress: 'next', comPress: 'apps' }); await r.key(4, 80); await wait(100); await r.key(5, 80); await wait(600); assert.deepStrictEqual(r.calls.slice().sort(), NEXT.concat(['requestGraphicalContext']), 'a screen on another key still works'); })(),
        (async () => { const r = await boot({ voiceKey: 'siri' });
            assert.ok(r.watched.indexOf(SRC) < 0, 'no track set: the players are not connected');
            assert.strictEqual(r.gate(), null, 'the iPhone not known: BMW');
            r.h.entryButtonSetup(15); await wait(260); assert.strictEqual(r.gate(), 'voice');
            r.h.projectedSpeechActive(true); await wait(260); assert.strictEqual(r.gate(), 'speech', 'Siri is on: the key is the car\'s own');
            r.h.projectedSpeechActive(false); await wait(260); assert.strictEqual(r.gate(), 'voice');
            r.h.projectedSpeechActive({ value: true }); r.h.entryButtonSetup(0); r.h.entryButtonSetup(15); await wait(260); assert.strictEqual(r.gate(), 'voice', 'the iPhone went away: not on any more');
            const old = fs.statSync(r.file).mtimeMs; await wait(260); assert.ok(fs.statSync(r.file).mtimeMs > old, 'kept fresh');
            r.h.entryButtonSetup(0); await wait(260); const a = fs.statSync(r.file).mtimeMs; await wait(300); assert.strictEqual(fs.statSync(r.file).mtimeMs, a, 'no iPhone: goes old');
            r.h.entryButtonSetup(15); await wait(260); assert.ok(fs.statSync(r.file).mtimeMs > a);
            r.set('voiceKey', 'bmw'); await wait(260); const b = fs.statSync(r.file).mtimeMs; await wait(300); assert.strictEqual(fs.statSync(r.file).mtimeMs, b, 'Standard');
            r.set('mediaPress', 'next'); await wait(260); assert.strictEqual(r.gate(), 'media'); assert.ok(r.watched.indexOf(SRC) >= 0, 'set later: connected then'); })(),
        (async () => { const r = await boot({ voiceKey: 'siri', keys: false, _keysV: 1 }); r.h.entryButtonSetup(15); await wait(260); assert.strictEqual(r.gate(), null, 'the buttons off'); })(),
        (async () => { const r = await boot(); r.h.entryButtonSetup(15); await wait(260); assert.strictEqual(r.gate(), null, 'the default: the original'); })(),
    ]);
});

test('keyreset.js: MENU held 25 s resets once; let go earlier nothing; repeats, the car\'s "held" and other keys change nothing', () => {
    const { createKeyReset, HOLD_MS } = require(path.join(APP, 'keyreset.js'));
    assert.strictEqual(HOLD_MS, 25000, 'the owner\'s 25 s');
    let t = 0, timers = [], n = 0;
    const k = createKeyReset({ setTimeout: (fn, ms) => { const x = { fn, at: t + ms }; timers.push(x); return x; }, clearTimeout: (x) => { timers = timers.filter((y) => y !== x); }, reset: () => n++ });
    const run = (ms) => { const end = t + ms; for (;;) { const x = timers.filter((y) => y.at <= end).sort((a, b) => a.at - b.at)[0]; if (!x) break; timers = timers.filter((y) => y !== x); t = x.at; x.fn(); } t = end; };
    const m = (s) => k.onButtons({ frontOperationButton1: s, frontOperationButton4: 'KEINE_BETAETIGUNG' });
    k.onButtons(null); k.onButtons({ frontOperationButton6: 'TASTE_KURZ_GEDRUECKT' }); run(30000);
    assert.strictEqual(n, 0, 'another key held: nothing');
    m('TASTE_KURZ_GEDRUECKT'); run(24900); m('KEINE_BETAETIGUNG'); run(5000);
    assert.strictEqual(n, 0, '24.9 s: nothing');
    m('TASTE_KURZ_GEDRUECKT'); run(2000); m('TASTE_LANG_GEDRUECKT'); for (let i = 0; i < 50; i++) { run(400); m('TASTE_LANG_GEDRUECKT'); k.onButtons({ frontOperationButton5: 'KEINE_BETAETIGUNG' }); }
    run(3100); assert.strictEqual(n, 1, '25 s after it went down, whatever the car repeated');
    run(60000); assert.strictEqual(n, 1, 'once for a hold');
    m('KEINE_BETAETIGUNG'); m('TASTE_KURZ_GEDRUECKT'); run(25000); assert.strictEqual(n, 2, 'the next hold again');
});

testAsync('0.4.4: "Reset buttons" asks first, then puts the button settings back (drive mode kept); MENU held 25 s does it without asking, MENU\'s own hold on the way', async () => {
    const os = require('os');
    const S = fs.mkdtempSync(path.join(os.tmpdir(), 'admo_rst_'));
    for (const f of fs.readdirSync(APP)) if (/\.js$/.test(f)) fs.copyFileSync(path.join(APP, f), path.join(S, f));
    fs.mkdirSync(path.join(S, 'kit'));
    fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__admoRst = a; } };\n');
    KIT_QR(S);
    require(path.join(S, 'main'));
    const app = global.__admoRst;
    const kit = fs.readFileSync(path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit', 'runtime', 'mgu.js'), 'utf8').replace(/\r\n/g, '\n');
    const cls = kit.match(/class Settings[\s\S]*?\n}\n/)[0];
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'admo_rset_'));
    const mine = { low: 'PHEV_HYBRID_ECO', up: 45, down: 17, delay: 0.5, keys: true, _keysV: 1, navCarplay: 'cpmaps', mapCarplay: 'apps', comPress: 'cpphone', mediaPress: 'mobile',
        navHold: 'carplay', menu: 'apps', com: 'tyres', media: 'sport', menuHold: '200', knobUp: 'trip', knobHold: '900', noPhone: 'com', noPhoneWhen: 'hold', carplaySecond: true };
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(mine));
    const settings = new (new Function('fs', 'path', 'DATA_DIR', 'log', cls + '\nreturn Settings;')(fs, path, dir, { warn() {}, error() {} }))(spec.settings);
    const h = {}, calls = [], clicks = {}, texts = [];
    const signals = { watch: async (i, n, x) => { Object.assign(h, x || {}); return { available: true, proxy: { iface: i, getValue: async () => ({ visibleContext: 20000 }) } }; }, on: async () => {},
        call: async (p, m, a) => { calls.push(a && a.context ? a.context.visibleContext : m); return { errorCode: 'OK' }; }, set: async () => ({}) };
    const bg = await app.background({ settings, signals, spec, dataDir: dir, log: QUIET });
    await app.start({ loop() {}, settings, background: bg, dataDir: dir, spec, ui: { text: async (n, t) => { if (n === 'BTN_RESET_KEYS') texts.push(t); }, onClick(n, fn) { clicks[n] = fn; }, onVisible() {}, isVisible: () => false, visible: async () => {} } });
    await wait(50);
    const keyRows = fs.readFileSync(path.join(APP, 'main.js'), 'utf8').match(/const KEY_ROWS = \[([\s\S]*?)\]/)[1].match(/\w+/g);
    const def = {}; spec.settings.forEach((s) => { def[s.key] = s.default; });
    const drive = ['low', 'up', 'down', 'delay'];
    // the menu's row: the first press only asks; nothing changes when the second does not come in 5 s
    await clicks.BTN_RESET_KEYS();
    assert.deepStrictEqual(texts, ['Press again to reset']);
    assert.strictEqual(settings.get('navCarplay'), 'cpmaps', 'not yet');
    await wait(5200);
    assert.deepStrictEqual(texts, ['Press again to reset', 'Reset buttons'], 'back after 5 s');
    await clicks.BTN_RESET_KEYS(); await wait(300); await clicks.BTN_RESET_KEYS();
    assert.strictEqual(texts[texts.length - 1], 'Buttons reset');
    keyRows.forEach((k) => assert.strictEqual(settings.get(k), def[k], k + ' back to its default'));
    drive.forEach((k) => assert.strictEqual(settings.get(k), mine[k], k + ' kept'));
    assert.strictEqual(settings.get('keys'), true, 'the switch stays on');
    const disk = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
    assert.strictEqual(disk.comPress, 'bmw', 'saved');
    // MENU held 25 s: MENU's own hold (Apps at 0.2 s) does not stop the count
    Object.assign(settings.values, { menu: 'apps', menuHold: '200', navCarplay: 'carplay', mediaPress: 'apps' });
    const b = (x) => h.statusPushButtonsState({ frontOperationButton1: x });
    b('KEINE_BETAETIGUNG'); b('TASTE_KURZ_GEDRUECKT'); await wait(2100); b('TASTE_LANG_GEDRUECKT');
    assert.deepStrictEqual(calls.filter((c) => c === 20588), [20588], 'Apps at 0.2 s');
    await wait(10000); b('TASTE_LANG_GEDRUECKT');
    assert.strictEqual(settings.get('navCarplay'), 'carplay', '12 s: not yet');
    await wait(13100);
    assert.strictEqual(settings.get('navCarplay'), 'bmw'); assert.strictEqual(settings.get('mediaPress'), 'bmw'); assert.strictEqual(settings.get('menu'), 'none');
    drive.forEach((k) => assert.strictEqual(settings.get(k), mine[k], k + ' kept'));
    b('KEINE_BETAETIGUNG');
    settings.set('keys', false);
});


testAsync('the log: each step of the start with its time, a missing or failing signal named, and the Log screen', async () => {
    const os = require('os'), applog = require(path.join(APP, 'applog.js'));
    const S = fs.mkdtempSync(path.join(os.tmpdir(), 'admo_log_'));
    for (const f of fs.readdirSync(APP)) if (/\.js$/.test(f)) fs.copyFileSync(path.join(APP, f), path.join(S, f));
    fs.mkdirSync(path.join(S, 'kit'));
    fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__admoLog = a; } };\n');
    fs.writeFileSync(path.join(S, 'kit', 'i18n.js'), "module.exports = { getLanguage: () => global.__admoLang };\n");
    KIT_QR(S);
    require(path.join(S, 'main'));
    const app = global.__admoLog, file = path.join(S, 'auto_drive_mode.log'), h = {};
    const line = (lvl) => (m) => fs.appendFileSync(file, new Date().toISOString() + ' ' + lvl + ' ' + m + '\n');
    const log = { info: line('INFO'), warn: line('WARN'), error: line('ERROR'), debug() {} };
    const cfg = {}; spec.settings.forEach((s) => { cfg[s.key] = s.default; });
    Object.assign(cfg, { keys: true, media: 'apps', menuHold: '200' });
    const settings = { get: (k) => cfg[k], set: (k, v) => { cfg[k] = v; }, onChange() {} };
    const signals = { on: async () => {}, set: async () => ({}), call: async () => { throw new Error('NOT_POSSIBLE'); },
        watch: async (i, n, x) => { Object.assign(h, x || {}); return /CarPlay/.test(i) ? { available: false, proxy: null, error: 'no provider' } : { available: !/HMIControl/.test(i), proxy: { getValue: async () => ({}) } }; } };
    const bg = await app.background({ settings, signals, spec, dataDir: S, log, app: { startReason: 'AUTOSTART' } });
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    await wait(50);
    h.statusCarSpeed2({ speedVehicleCentreOfGravity: 0 }); h.statusCarSpeed2({ speedVehicleCentreOfGravity: 64 });
    h.statusFESVehicleDynamicSwitchHMI(MODE('PHEV_HYBRID_STANDARD'));
    h.VehicleCondition({ statusConditionVehicle: 'FAHREN' });
    h.statusPushButtonsState({ frontOperationButton5: 'TASTE_KURZ_GEDRUECKT' }); await wait(260);
    h.statusPushButtonsState({ frontOperationButton5: 'KEINE_BETAETIGUNG' }); await wait(30);
    const quiet = log.warn, codes = []; log.warn = (m) => codes.push(m);
    signals.call = async () => ({ errorCode: 'BUSY' });
    h.statusPushButtonsState({ frontOperationButton5: 'TASTE_KURZ_GEDRUECKT' }); await wait(260);
    h.statusPushButtonsState({ frontOperationButton5: 'KEINE_BETAETIGUNG' }); await wait(30);
    assert.deepStrictEqual(codes, ['hold: apps failed: BUSY'], 'a refusal in the answer'); log.warn = quiet;
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(['connected: car state', 'connected: buttons', 'connected: screen control', 'connected: current screen'].every((x) => text.indexOf(x) >= 0 && text.indexOf(x) < text.indexOf('not connected: carplay')), 'nothing waits for CarPlay');
    [/INFO start: reason AUTOSTART, the head unit is up \d+ s \(\+[\d.]+ s\)/, /connected: speed \(\+[\d.]+ s\)/, /not connected: carplay: no provider \(\+/, /connected: screen control, no answer yet \(\+/,
        /all connected \(\+/, /first value: driving mode \(\+/, /car state 10/, /drive cycle: start/, /hold: apps asked/, /WARN hold: apps failed: NOT_POSSIBLE/].forEach((re) => assert.ok(re.test(text), re + '\n' + text));
    assert.strictEqual(text.match(/first value: speed/g).length, 1, 'the first one only: the speed is not logged as it comes');
    // the screen
    const clicks = {}, shown = {}, vis = {}, opened = [];
    const ui = { text: async (n, t) => { shown[n] = t; }, visible: async (n, on) => { vis[n] = on; }, onClick: (n, fn) => { clicks[n] = fn; }, open: async (n) => opened.push(n) };
    const drawn = [], images = [];
    ui.image = async (n) => images.push(n);
    ui.comp = (n) => ({ updateResources: async () => { opened.push('rows ' + n); } });
    const loops = {};
    const writes = [], onVis = []; let menuOpen = false;
    { const put = ui.text; ui.text = (n, x) => { if (n === 'STATUS' || n === 'LAST') writes.push(n); return put(n, x); }; }
    ui.isVisible = (n) => n === 'MENU' && menuOpen; ui.onVisible = (fn) => onVis.push(fn);
    let focus = true; const onFoc = []; ui.hasFocus = () => focus; ui.onFocus = (fn) => onFoc.push(fn);
    const cv = { clear() { drawn.length = 0; }, fillRect() {}, text: (s) => drawn.push(s) };
    await app.start({ settings, background: bg, ui, dataDir: S, spec, canvas: () => cv, theme: () => ({}), loop: (n, fps, fn) => { loops[n] = fn; } });
    // the status goes to the HMI only while the menu is on the screen (the start's one write aside), a changed line only
    await wait(5); assert.deepStrictEqual(writes.splice(0), ['STATUS', 'LAST']);
    for (let i = 1; i < 60; i++) h.statusCarSpeed2({ speedVehicleCentreOfGravity: 64 * (i % 14) });
    await wait(5); assert.strictEqual(writes.length, 0, 'the menu is closed: nothing goes to the HMI');
    menuOpen = true; onVis.forEach((fn) => fn('MENU', true)); await wait(5);
    assert.deepStrictEqual(writes.splice(0), ['STATUS', 'LAST']);
    for (let i = 1; i < 60; i++) h.statusCarSpeed2({ speedVehicleCentreOfGravity: 64 * (i % 14) });
    await wait(5); assert.ok(writes.length > 0 && writes.length <= 4, 'one write at a time, the newest last: ' + writes.length);
    assert.strictEqual(vis.LAST, !!shown.LAST, 'the second line only with a text: ' + shown.LAST);
    // a drop-down open (the menu lost its focus): nothing goes to the HMI; written when the focus is back
    await wait(5); writes.length = 0;
    focus = false; onFoc.forEach((fn) => fn('MENU', false));
    for (let i = 1; i < 30; i++) h.statusCarSpeed2({ speedVehicleCentreOfGravity: 64 * (i % 14) });
    await wait(5); assert.strictEqual(writes.length, 0, 'a drop-down open: nothing goes to the HMI');
    focus = true; onFoc.forEach((fn) => fn('MENU', true)); await wait(5);
    assert.ok(writes.length > 0, 'the focus back: the lines are written');
    menuOpen = false;
    const names = spec.screens.find((x) => x.name === 'LOG').items.map((x) => x[1]);
    assert.deepStrictEqual(names, ['BTN_LOG_REFRESH', 'BTN_LOG_START', 'BTN_LOG_QR'].concat(Array.from({ length: applog.ROWS }, (x, i) => 'LOG_' + i)));
    global.__admoLang = 'ru';
    await clicks.BTN_LOG();
    assert.deepStrictEqual(opened, ['LOG']);
    assert.ok(/время по UTC/.test(shown.LOG_0));
    const all = Object.keys(shown).filter((k) => /^LOG_/.test(k) && vis[k]).map((k) => shown[k]);
    [/Нажато: MEDIA/, /Отпущено: MEDIA/, /Удержание: открываю Apps/, /! Удержание: не открылось Apps: NOT_POSSIBLE/].forEach((re) => assert.ok(all.some((x) => re.test(x)), re + '\n' + all.join('\n')));
    assert.ok(all.some((x) => /НЕ подключено: CarPlay: no provider/.test(x)) && all.some((x) => /Машина: готова ехать/.test(x)));
    assert.ok(all.every((x) => x.length <= applog.WIDTH + 6) && vis['LOG_' + (applog.ROWS - 1)] === false);
    global.__admoLang = 'en';
    await clicks.BTN_LOG_REFRESH();
    assert.ok(Object.keys(shown).some((k) => /! hold: apps failed/.test(shown[k])));
    line('INFO')('starting auto_drive_mode 0.3.7'); line('INFO')('car state 8'); line('INFO')('car state 10');
    await clicks.BTN_LOG_START();
    assert.deepStrictEqual([shown.LOG_1, shown.LOG_2, shown.LOG_3].map((x) => x.slice(9)), ['starting auto_drive_mode 0.3.7', 'car state 8', 'car state 10']);
    assert.strictEqual(vis.LOG_4, false);
    // QR codes for a phone: the log is in them, every button of the page works
    loops.QR(); assert.strictEqual(images.length, 0, 'nothing to draw before it was opened');
    await clicks.BTN_LOG_QR();
    // the screen's rows go to the HMI before it opens, or it opens empty (seen in the car, 0.3.7)
    assert.deepStrictEqual([opened.slice(-2), images.length], [['rows QR', 'QR'], 1]);
    await loops.QR(); assert.strictEqual(images.pop(), 'QR_GFX');
    assert.ok(drawn.indexOf('Page 1 of 1') >= 0, drawn.join('|'));
    const { createQrPage } = require(path.join(S, 'qrpage.js')), pg = createQrPage({ file, version: '0.3.7' });
    pg.open();
    const code = pg.codes()[0], nl = code.indexOf(10);
    assert.ok(/^MGULOG2 d1 auto_drive_mode 0\.3\.7 1\/1$/.test(code.slice(0, nl)));
    assert.ok(/hold: apps failed/.test(require('zlib').inflateRawSync(code.slice(nl + 1), { dictionary: fs.readFileSync(path.join(S, 'kit', 'qrlog-dict-1.txt')) }).toString()));
    for (const b of spec.screens.find((x) => x.name === 'QR').buttons) await clicks[b[0]]();
    assert.strictEqual(images.length, 4);
    // no file; a crash with its stack; BMW's own chatter left out; more lines than rows
    const none = require(path.join(S, 'applog.js')).rows(path.join(S, 'none.log'));
    assert.deepStrictEqual(none, ['The log is empty']);
    const p = applog.parse('2026-12-24T10:00:00.000Z FATAL uncaught: Error: x\n    at y\n2026-12-24T10:00:01.000Z SDK_WARN z\n2026-12-24T10:00:01.000Z SDK_ERROR AnalyticsServiceImpl::sendPlatformEvent Works as designed\n2026-12-24T10:00:02.000Z INFO click BTN_LOG\n');
    assert.deepStrictEqual(p, [{ day: '24.12', time: '10:00:00', bad: true, msg: 'uncaught: Error: x' }]);
    const big = path.join(S, 'big.log');
    fs.writeFileSync(big, Array.from({ length: 5000 }, (x, i) => '2026-12-24T10:00:00.000Z INFO car state ' + i + '\n').join(''));
    const r = applog.rows(big);
    assert.ok(r.length === applog.ROWS && /car state 4999$/.test(r[1]));
    // kept small: a long run stays under the limit with the newest lines, the kit's older copy goes
    const small = path.join(S, 'small.log'); fs.writeFileSync(small + '.1', 'old');
    const w = applog.createLog({ info: (x) => fs.appendFileSync(small, '2026-12-24T10:00:00.000Z INFO ' + x + '\n') }, { file: small });
    for (let i = 0; i < 6000; i++) { w.info('car state ' + i); if (i % 500 === 0) assert.ok(fs.statSync(small).size < applog.MAX_BYTES + 5000); }
    assert.ok(!fs.existsSync(small + '.1') && /car state 5999$/.test(applog.rows(small)[1]));
    assert.ok(/^2026-/.test(fs.readFileSync(small, 'utf8')) && fs.statSync(small).size > 30000);
    // the same fault many times a second: one line a minute
    let t = 0; const got = [], l = applog.createLog({ info() {}, error() {}, warn: (x) => got.push(x) }, { now: () => t });
    for (; t < 120000; t += 100) l.warn('speed: x');
    assert.strictEqual(got.length, 2);
});

test('wake.js: after a start and after the car wakes the keys, the interfaces and a standstill go to the log, for two minutes', () => {
    const { createWake, WINDOW_MS } = require(path.join(APP, 'wake.js'));
    let t = 0, timer = null; const got = [], up = { buttons: false };
    const w = createWake({ now: () => t, setTimeout: (fn, ms) => { timer = { fn, at: t + ms }; return 1; }, log: (l) => got.push(l), up: () => up });
    const run = (ms) => { const end = t + ms; while (timer && timer.at <= end) { const x = timer; timer = null; t = x.at; x.fn(); } t = end; };
    const press = (on) => w.onButtons({ frontOperationButton1: on ? 'TASTE_KURZ_GEDRUECKT' : 'KEINE_BETAETIGUNG' });
    w.open(); run(1500); up.buttons = true; run(1000);
    press(true); press(true); press(false); w.onKnob({ frontRotaryEncoderDeflection: 'NORD_KURZ' }); w.onKnob({ frontRotaryEncoderDeflection: 'KEINE' });
    assert.deepStrictEqual(got.splice(0), ['not available: buttons', 'available: buttons', 'key menu down', 'key menu up', 'key up down', 'key up up']);
    { const x = timer; timer = null; t = x.at + 5000; x.fn(); }
    assert.deepStrictEqual(got.splice(0), ['the app stood still for 5.0 s']);
    run(WINDOW_MS + 5000);
    assert.strictEqual(timer, null, 'no timer after it');
    press(true); press(false); w.onState(10); w.onState(1); w.onState(3);
    assert.deepStrictEqual([got.length, timer], [0, null]);
    w.onState(5); press(true); press(false);
    assert.deepStrictEqual(got, ['key menu down', 'key menu up']);
});

test('every line logic.js writes has its Russian text', () => {
    const { russian, modes } = require(path.join(APP, 'applog.js'));
    assert.ok(LOGGED.size > 20);
    LOGGED.forEach((l) => assert.ok(/[а-я]/i.test(russian(modes(l))), l));
    ['key menu down', 'key up up', 'available: buttons', 'not available: carplay', 'the app stood still for 5.0 s', 'hold: apps answered after 0.3 s', 'text STATUS: no answer from HMI after 4 s', 'nav: CarPlay asked', 'map: CarPlay asked again', 'nav: CarPlay refused X', 'starting auto_drive_mode 0.3.7', 'registered active', 'exit code 0 rss=40MB', 'initialized (start reason AUTOSTART)'].forEach((l) => assert.ok(/[а-я]/i.test(russian(l)), l));
});
