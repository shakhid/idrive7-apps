'use strict';
/* NAV Probe: the catalog reading (finder.js), the app's spec and Russian words, and main.js with a stand-in kit and car. */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP_SRC = path.join(ROOT, 'apps', 'nav_probe');
const KIT_ROOT = path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit');
const KIT = path.join(KIT_ROOT, 'runtime');
const spec = JSON.parse(fs.readFileSync(path.join(APP_SRC, 'app.json'), 'utf8'));
const { scan, detail, shape, eventLines, services, packed, calls, buildArgs, openers } = require(path.join(APP_SRC, 'finder'));

function copyDir(a, b) {
    fs.mkdirSync(b, { recursive: true });
    for (const n of fs.readdirSync(a)) {
        const s = path.join(a, n), d = path.join(b, n);
        if (fs.statSync(s).isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
    }
}

const CP = 'de.bmw.infotainment.a4a.carplay.CarPlayManager', CCU = 'de.bmw.infotainment.controlelements.FrontCCU';
const UCR = 'de.bmw.infotainment.hmi.usecasemanagement.UseCaseRegistry';
const db = {
    interfaces: {
        [CP]: { fields: { projectedGuidanceActive: { getter: 1, notifier: 1, dataRef: 'X.Bool' }, sessionState: { getter: 1, notifier: 1, dataRef: 'X.Session' }, requestedScreen: { setter: 1 } }, methods: [{ name: 'requestUI' }, { name: 'requestProjectedScreen', in: [{ name: 'reason', dataRef: 'X.Reason' }, { name: 'screen', dataRef: 'X.Screen' }, { name: 'n', dataRef: 'X.UInt8' }, { name: 'url', dataRef: 'Utf8D' }] }], events: [{ name: 'onScreenOwner' }, { name: 'onScreenChange', out: [{ name: 'owner', dataRef: 'X.Session' }] }] },
        [CCU]: { fields: { statusPushButtonsState: { getter: 1, notifier: 1, dataRef: 'X.Buttons' }, statusRotaryEncoderState: { notifier: 1 } } },
        'de.bmw.infotainment.navigation.guiding.Guidance': { fields: { guidingProvider: { getter: 1, notifier: 1, dataRef: 'X.Provider' }, guidanceState: { notifier: 1 } } },
        'de.bmw.infotainment.hmi.hmicontext.HMIContext': { fields: { currentDisplayLanguage: { getter: 1, notifier: 1 } }, methods: {} },
        [UCR]: { fields: { useCaseIds: { getter: 1, dataRef: 'X.Ids' } }, methods: [{ name: 'getProvider', inputs: [{ name: 'useCaseId', dataRef: 'Utf8D' }], outputs: [{ name: 'provider', dataRef: 'X.Session' }] }], events: [{ name: 'registryUpdate' }] },
        'de.bmw.infotainment.vehicle.Seat': { methods: [{ name: 'openSeatMenu' }, { name: 'heat' }] },
        'de.bmw.infotainment.vehicle.Vehicle2': { fields: { statusCarSpeed2: { getter: 1 } } },
    },
    instanceIDs: { [CP]: { CarPlayManagerInst1: 1 }, [UCR]: { UC1: 1, UC2: 2 } },
    types: {
        Buttons: { members: [{ name: 'button', dataRef: 'X.State' }, { name: 'id', dataRef: 'X.Id' }] },
        State: { items: ['PRESSED', 'RELEASED'] },
        Session: { items: ['IDLE', 'CONNECTED'] },
        Provider: { items: ['BMW', 'CAR_PLAY'] },
        Reason: { items: ['USER', 'SYSTEM'] },
        Screen: { members: [{ name: 'main', dataRef: 'X.Bool' }, { name: 'reason', dataRef: 'X.Reason' }] },
    },
};

/* ---------- finder.js ---------- */
const r = scan(db);
assert.strictEqual(r.total, 7);
const il = r.ifaces.join('\n'), cl = r.core.join('\n');
assert(/a4a\.carplay\.CarPlayManager 3f 1w 2m 2e/.test(il), 'CarPlay with its counts: ' + il);
assert(/navigation\.guiding\.Guidance 2f 0w 0m 0e/.test(il) && /hmi\.hmicontext\.HMIContext/.test(il), 'guidance and the HMI context listed');
assert(!/Vehicle2/.test(il + cl), 'no noise');
assert(/# a4a\.carplay\.CarPlayManager \[CarPlayManagerInst1\]/.test(cl), 'CarPlay whole, with its instance');
assert(/F projectedGuidanceActive:rs sessionState:rs requestedScreen:w/.test(cl) && /M requestUI requestProjectedScreen/.test(cl) && /E onScreenOwner onScreenChange/.test(cl), 'fields, methods, events: ' + cl);
assert(/# controlelements\.FrontCCU/.test(cl) && /statusPushButtonsState:rs/.test(cl), 'the controller whole');
assert(!/# navigation\.guiding\.Guidance/.test(cl), 'guidance only counted');
const ty = detail(db).join('\n').replace(/\n  /g, '');
assert(/# FrontCCU\.statusPushButtonsState rs : Buttons/.test(ty) && /T Buttons struct button:State, id:Id/.test(ty) && /T State enum PRESSED,RELEASED/.test(ty), 'the buttons type: ' + ty);
assert(/# CarPlayManager\.sessionState rs : Session/.test(ty) && /T Session enum IDLE,CONNECTED/.test(ty), 'every CarPlay field');
assert(/T Provider enum BMW,CAR_PLAY/.test(ty), 'who guides');
assert(/AndroidAutoProjectedManager/.test(ty) === false, 'an interface the catalog lacks is left out');
assert(/interfaces: 7/.test(shape(db).join('')) && /keys: interfaces,instanceIDs,types/.test(shape(db)[0]));
const op = openers(db).join('\n').replace(/\n  /g, '');
assert(/vehicle\.Seat: openSeatMenu/.test(op) && !/heat/.test(op), 'methods that open: ' + op);
assert(/# hmi\.usecasemanagement\.UseCaseRegistry \[UC1,UC2\]/.test(op) && /F useCaseIds:r:Ids/.test(op) && /M getProvider\(useCaseId:Utf8D\) -> provider:Session/.test(op) && /E registryUpdate\(\)/.test(op) && /T Session enum IDLE,CONNECTED/.test(op), op);
assert(openers(null).length && openers({ interfaces: { [UCR]: null } }).length, 'an empty catalog is fine');
assert.deepStrictEqual(shape(null), ['catalog: object']);
assert.deepStrictEqual(scan(null).ifaces, []);
assert.deepStrictEqual(scan({ interfaces: { [CP]: null } }).core, ['# a4a.carplay.CarPlayManager']);
assert.deepStrictEqual(detail(null), ['(none of those fields in the catalog)']);
assert(packed('F', Array.from({ length: 40 }, (_, i) => 'field' + i)).every((l) => l.length <= 84), 'lines fit the screen');
assert(eventLines('12:00:00.000', 'x', { a: 1 }).join('').indexOf('{"a":1}') > 0);
const ca = calls(db).join('\n').replace(/\n  /g, '');
assert(/# CarPlayManager\.requestProjectedScreen \(methods\) \{"name":"requestProjectedScreen","in":/.test(ca) && /T Reason enum USER,SYSTEM/.test(ca) && /T Screen struct main:Bool, reason:Reason/.test(ca), 'the call and its types: ' + ca);
assert(/# CarPlayManager\.onScreenChange \(events\)/.test(ca) && /requestNativeScreen \(methods\): not in the catalog/.test(ca) && /am\.carplay\.CarPlay: not in the catalog/.test(ca));
assert.deepStrictEqual(buildArgs(db, CP, 'requestProjectedScreen'), { ok: true, value: { reason: 'USER', screen: { main: true, reason: 'USER' }, n: 0, url: '' } });
assert.deepStrictEqual(buildArgs(db, CP, 'requestUI'), { ok: true, value: {} });
assert(!buildArgs(db, CP, 'nope').ok && !buildArgs(null, CP, 'requestUI').ok);
// 0.5.4: the voice key's field, and every interface that may start Siri
const { voice } = require(path.join(APP_SRC, 'finder'));
const vo = voice({ interfaces: { 'de.bmw.infotainment.controlelements.SteeringWheelPushButton': { fields: { statusPTTButton1: { notifier: { id: 32771 } } } }, 'de.bmw.x.speech.Y': { methods: [{ name: 'start', in: [{ name: 'a', dataRef: 'Bool' }] }] }, 'de.bmw.x.Z': { methods: { requestSiri: {}, other: {} } } } }).join('\n');
assert(/statusPTTButton1 \(fields\) .*32771/.test(vo) && /x\.speech\.Y M start\(a:Bool\)/.test(vo) && /x\.Z M requestSiri\(\)/.test(vo) && !/other/.test(vo) && voice(null).length, vo);
assert(services({ 'de.bmw.a.B': { available: true }, 'de.bmw.a.C': null }).join().includes('B: available'));

/* ---------- app.json: read only, autostart; the Russian words cover every English one, the font has them ---------- */
assert.strictEqual(spec.id, 'nav_probe');
assert.strictEqual(spec.version, '0.6.3');
assert.strictEqual(spec.autostart, true);
assert.strictEqual(spec.screens[0].kind, 'canvas');
Object.keys(spec.signals).forEach((k) => Object.keys(spec.signals[k]).filter((f) => !/^_/.test(f)).forEach((f) => assert.strictEqual(spec.signals[k][f], f === 'ccsControlTouchCCU' ? 'w' : /VehicleInformation$/.test(k) ? 's' : 'rs', k + '.' + f)));
// requests: show a screen (CarPlay, an HMI context) and the diagnosis status job, nothing else; never executeFunction
const ms = Object.keys(spec.signals).map((k) => (spec.signals[k]._methods || []).map((x) => k.split('.').pop() + '.' + x));
assert.deepStrictEqual([].concat(...ms).sort(), ['CarPlayManager.requestProjectedScreen', 'DiagHMI.StatusGraphicalContext', 'HMIControl.requestGraphicalContext', 'HMIControl2.requestGraphicalContext', 'MediaPlayer.sendButtonEvent', 'MediaPlayer.sendTouchEvent']);
const mainSrc = fs.readFileSync(path.join(APP_SRC, 'main.js'), 'utf8');
assert.deepStrictEqual((mainSrc.match(/signals\.call\(\w+(\.\w+)?, ('\w+'|\w+)/g) || []).map((x) => x.split(', ')[1]).sort(), ["'StatusGraphicalContext'", "'requestGraphicalContext'", 'OPEN', 'm'], 'the calls in the code');
assert.deepStrictEqual(Array.from(new Set(fs.readFileSync(path.join(APP_SRC, 'media.js'), 'utf8').match(/p\.call\('\w+'/g))), ["p.call('sendButtonEvent'"]);
assert(!/executeFunction/.test(mainSrc) && !/Steuern/.test(mainSrc));
assert(spec.screens[0].buttons.slice(0, 5).map((b) => b[0]).join() === 'BTN_WAZE,BTN_GOOGLE,BTN_APPLE,BTN_SCROLL,BTN_QR', 'the ones needed first: the car shows four or five (0.6.1: the three maps)');
assert.deepStrictEqual(mainSrc.match(/signals\.set\(\w+, '\w+'/g), ["signals.set(p, 'ccsControlTouchCCU'"], 'only touch mode of the pad is set');
assert(spec.description.indexOf('•') < 0, 'no bullet in the Store text');
const words = JSON.parse(execFileSync('python3', ['-c', 'import sys, json; sys.path.insert(0, "ru"); import app_words as a; print(json.dumps(a.APP_WORDS["nav_probe"]))'], { cwd: ROOT, encoding: 'utf8' }));
const english = [spec.title, spec.description].concat(spec.screens[0].buttons.map((b) => b[1]),
    ['Screens', 'Buttons', 'Events', 'Methods', 'Interfaces', 'Details', 'Types', 'Services', 'QR events', 'QR catalog', 'Apps search', 'Open Apps and wait 5 seconds', 'Page', 'Size', 'Auto', 'on', 'off', 'large', 'medium', 'small',
        'Easiest: press Auto and film the screen', 'for one round (every page, 3 s each).', 'Or photograph every page.', 'Size: large is the easiest to scan,', 'small holds the most text per code.', 'Voice key', 'Siri', 'BMW assistant', 'Voice key, track keys on the wheel, then QR codes', 'Track keys', 'Track', 'Player', 'Sensor']);
english.forEach((e) => assert.ok(words[e], 'ru: ' + e));
const atlas = JSON.parse(fs.readFileSync(path.join(KIT_ROOT, 'localization', 'fonts', 'cyrillic-ru.json'), 'utf8'));
const glyphs = new Set();
atlas.sizes.forEach((s) => Object.keys(s.glyphs).forEach((g) => glyphs.add(Number(g))));
Object.keys(words).forEach((k) => [...words[k]].forEach((ch) => assert.ok(ch.codePointAt(0) < 128 || glyphs.has(ch.codePointAt(0)), 'font: ' + ch)));

// the language overlay of the build keeps the fields the app reads itself (0.3.1 lost currentGraphicalContext there)
const merged = JSON.parse(execFileSync('python3', ['-c', `import sys, json; sys.path.insert(0, "ru/auto_language"); import auto_language as a
m = {"proxies": {a.HMI_CONTEXTS[0][0]: {"instances": "HMI_CID", "attributes": {"currentGraphicalContext": "rs"}, "methods": ["x"]}}}
a.add_language_field(m); print(json.dumps(m["proxies"]))`], { cwd: ROOT, encoding: 'utf8' }));
assert.deepStrictEqual(merged, {
    'de.bmw.infotainment.hmi.hmicontext.HMIContext': { instances: 'HMI_CID', attributes: { currentGraphicalContext: 'rs', currentDisplayLanguage: 'rs' }, methods: ['x'] },
    'de.bmw.infotainment.hmi.hmicontext2.HMIContext2': { instances: '1', attributes: { currentDisplayLanguage: 'rs' } },
});

/* ---------- context.js: other sources, refusals ---------- */
async function contextTest() {
    const { createContexts } = require(path.join(APP_SRC, 'context'));
    const log = [], asked = [];
    const mk = (extra) => createContexts(Object.assign({ log: (l) => log.push(l), now: () => 0, setTimeout: () => 1, clearTimeout() {},
        sources: [{ name: 'A', read: () => Promise.reject(new Error('timeout')), request: () => Promise.resolve() },
            { name: 'B', read: async () => ({ VisualContext: { a: 1 } }), request: async (who) => { asked.push(who); if (who === 'SPEECH') throw new Error('no'); return { errorCode: who === 'A4A' ? 'E_REQUEST_NOT_SUPPORTED' : 'E_OK' }; } }] }, extra));
    const c = mk();
    assert.strictEqual(await c.show(), false, 'nothing learned, nothing asked');
    assert.strictEqual(asked.length, 0);
    await c.learn();
    assert(c.learning() && /CTX A error: timeout/.test(log.join()) && /CTX B/.test(log.join()));
    await c.learn();
    assert(!c.learning() && c.target() === null && /no other screen/.test(log.join()), 'stopped by hand with nothing learned');
    assert.strictEqual(await mk({ target: { source: 'B', context: { VisualContext: 9 } } }).show(), true);
    assert.deepStrictEqual(asked, ['SPEECH', 'A4A', 'HMI_HU'], 'one after another until E_OK');
    const none = mk({ sources: [] });
    await none.learn();
    assert(!none.learning());
}

/* ---------- media.js: next / previous track (0.5.5) ---------- */
async function mediaTest() {
    const { createMedia } = require(path.join(APP_SRC, 'media'));
    const calls = [], log = [];
    let song = 1, fail = false, skips = true;
    const m = createMedia({ setTimeout: (fn) => setImmediate(fn), log: (l) => log.push(l), player: async (inst) => ({
        call: async (name, a) => { calls.push([inst, name, a.button, a.action].join(' ')); if (fail && a.action === 'PRESS') throw new Error('timeout'); if (skips && a.action === 'RELEASE') song++; return { SendButtonEventError: 'OK' }; },
        get: async () => ({ title: 'Secret ' + song }) }) });
    assert.strictEqual(m.instance(), 'CarPlayMedia', 'until the car names one');
    assert.strictEqual(await m.next(), 'ITEM_NEXT CarPlayMedia: song changed');
    assert.deepStrictEqual(calls.splice(0), ['CarPlayMedia sendButtonEvent ITEM_NEXT PRESS', 'CarPlayMedia sendButtonEvent ITEM_NEXT RELEASE']);
    m.onSources([{ sourceId: 'bt', instanceId: 'ExternalDeviceBtA\0', displayText: 'Phone of X' }, { sourceId: 'fm', instanceId: '' }]);
    m.onActive({ activeSourceId: 'bt' }); skips = false;
    assert.strictEqual(await m.prev(), 'ITEM_PREV ExternalDeviceBtA: sent, the same song');
    calls.length = 0; fail = true;
    assert.strictEqual(await m.next(), 'ITEM_NEXT ExternalDeviceBtA: error timeout');
    assert.strictEqual(calls.length, 2, 'released after an error too');
    calls.length = 0; m.onActive('fm');
    assert(/not sent/.test(await m.next()) && !calls.length, 'the radio: nothing sent');
    fail = false; m.onActive('bt'); const two = [m.next(), m.next()]; await Promise.all(two);
    assert.strictEqual(calls.length, 2, 'a second press while one runs: once');
    assert(!/Secret|Phone of X/.test(log.join()), 'no song or phone name in the log');
}

/* ---------- pad.js: the touchpad on the knob (0.5.6) ---------- */
async function padTest() {
    const { createPad, kind, thin } = require(path.join(APP_SRC, 'pad'));
    assert.strictEqual(kind([[100, 100], [102, 101]], 120), 'tap');
    assert.strictEqual(kind([[100, 100], [200, 105], [300, 100]], 300), 'right1');
    assert.strictEqual(kind([[200, 100], [205, 300]], 300), 'up1', 'the pad\'s Y grows upwards');
    assert.strictEqual(kind([[100, 100], [150, 300], [200, 100]], 600), 'drawn', 'a letter');
    assert.strictEqual(kind([[100, 100], [250, 250]], 300), 'drawn', 'a diagonal is no swipe');
    assert.deepStrictEqual([thin([1, 2, 3, 4, 5], 3), thin([1], 3)], [[1, 3, 5], [1]]);
    let now = 0, scr = 7, place = 'own', parked = true, setFails = false, goes = true;
    const set = [], went = [], log = [], flags = [], timers = [], sent = [], dots = [];
    const { createHand, pdu, listening, speed } = require(path.join(APP_SRC, 'hand'));
    // what the HMI reads: the second half of each 8 bytes, 6 bytes a finger
    const read = (b) => { const d = Buffer.concat(Array.from({ length: 12 }, (_, w) => b.slice(20 + 8 * w, 24 + 8 * w))); return Array.from({ length: d[17] & 31 }, (_, i) => [d[23 + 6 * i] >> 4, d.readUInt16BE(18 + 6 * i), d.readUInt16BE(20 + 6 * i), d[23 + 6 * i] & 15]); };
    const hand = createHand({ now: () => now, setTimeout: (fn) => { timers.push(fn); }, log: (l) => log.push(l), send: (b) => sent.push(read(b)), middle: () => (place === 'carplay' ? 1200 : 960) });
    // the glide's own frames: ms of time, 20 at a time
    const frames = (ms) => { for (let i = 0; i < ms; i += 20) { now += 20; timers.splice(0).forEach((f) => f()); } };
    const label = { show: (n) => { if (dots[dots.length - 1] !== n) dots.push(n); }, hide: () => dots.push('hide') };
    const mk = (x) => createPad(Object.assign({ hand, label, now: () => now, setTimeout: (fn) => { timers.push(fn); }, setMode: async (v) => { set.push(v); if (setFails) throw new Error('refused'); }, view: () => 'frames 3', go: (w) => { went.push(w); if (goes) place = { map: 'carplay', music: 'carplay', menu: 'bmw', own: 'own' }[w]; },
        parked: () => parked, place: () => place, screen: () => scr, log: (l) => log.push(l), flag: (v) => flags.push(v) }, x));
    const settle = async () => { for (let i = 0; i < 40; i++) { await new Promise((r2) => setImmediate(r2)); timers.splice(0).forEach((f) => f()); } };
    const at = (x, y, m, more) => Object.assign({ statusSystemModeFrontSide: m === undefined ? 3 : m, touchCoordinatesX1FrontSide: x, touchCoordinatesY1FrontSide: y, touchCcoordinatesX2FrontSide: 0, touchCoordinatesY2FrontSide: 0, touchCoordinatesZ1FrontSide: 0 }, more);
    const p = mk();
    await settle();
    assert.deepStrictEqual(set, [], 'nothing written before the page shows');
    p.feed(at(9, 9)); assert.strictEqual(p.trace().one.length, 0, 'not listened to while off');
    p.show(true); p.show(true); await settle();
    assert.deepStrictEqual(set, [true], 'once');
    [[100, 100], [100, 100], [200, 100], [300, 100]].forEach((q) => { now += 40; p.feed(at(q[0], q[1])); });
    assert.strictEqual(p.trace().one.length, 3, 'each sample comes twice');
    p.feed(at(300, 100, 3, { touchCoordinatesZ1FrontSide: 2 }));
    assert(/PAD own 7 right 120 ms 3 pts: 100,100 200,100 300,100/.test(log.join('\n')), log.join('\n'));
    assert(/PAD view frames 3/.test(log.join('\n')), 'the picture\'s state, after a stroke here');
    p.feed(at(50, 50, 3, { touchCcoordinatesX2FrontSide: 90, touchCoordinatesY2FrontSide: 90 })); now += 500; p.tick();       // gone quiet = lifted
    assert.strictEqual(p.page('en').rows[0].text, 'strokes: 2, two fingers');
    assert.deepStrictEqual([p.page('ru').last, p.page('ru').rows[2].text], ['Последнее: два пальца', 'не проверено']);
    // over BMW's screens: on without the page, BMW switches it off: asked again, at most 5 times
    parked = false; p.startScroll(); assert.strictEqual(p.testing(), null, 'only in P'); parked = true;
    p.startScroll(); p.show(false); place = 'bmw'; await settle();
    assert.deepStrictEqual(set, [true], 'still on');
    for (let i = 0; i < 20; i++) { now += 2000; p.feed(at(0, 0, 1)); }
    await settle();
    assert.strictEqual(set.filter((v) => v).length, 6, 'the page one time, the test five: never a fight with BMW');
    assert(/BMW switched it off: 1/.test(p.page('en').rows[1].text));
    // the display's touch, byte by byte; the second finger lies across two words
    const pd = pdu([{ x: 100, y: 200, ev: 1 }]); assert.deepStrictEqual([pd.length, pd.readUInt32BE(0), pd.readUInt32BE(4), pd[28], pd[53], pd.readUInt16BE(54), pd.readUInt16BE(60), pd[62], pd[63]], [112, 0xB0048002, 96, 0x80, 1, 100, 200, 50, 0x10]);
    assert.deepStrictEqual(read(pdu([{ x: 1000, y: 300, ev: 2 }, { x: 1300, y: 310, ev: 1, id: 1 }])), [[2, 1000, 300, 0], [1, 1300, 310, 1]]);
    // scroll: a moving finger drags over the screen, a tap or a resting hand touches nothing, every finger comes up
    now += 40; p.feed(at(100, 100)); now += 80; p.feed(at(104, 100)); p.feed(at(0, 0)); assert.strictEqual(sent.length, 0, 'a tap presses nothing');
    const ys = () => sent.filter((x) => x.length).map((x) => x[0][2]), lifts = () => sent.filter((x) => x.length && x[0][0] === 3).length, ev0 = (k) => sent.reduce((a1, x) => a1 + x.filter((f) => f[0] === k).length, 0);
    // the places come in clumps, 4 every 60 ms: the drag moves evenly all the same, and catches up
    for (let i = 0; i <= 5; i++) { for (let k = 0; k < 4; k++) p.feed(at(200, 100 + 15 * (4 * i + k))); frames(60); }
    assert.deepStrictEqual(sent[0], [[1, 960, 610, 0]], 'a finger up: from below the middle upwards');
    const jumps = ys().slice(6).map((y, i) => ys()[i + 5] - y);
    assert(jumps.length > 8 && jumps.every((d) => d > 10 && d < 50), 'even steps: ' + jumps);
    const before = ys().pop(); p.feed(at(0, 0)); assert.strictEqual(lifts(), 0, 'it glides on'); frames(200);
    assert(before - ys().pop() > 100 && lifts() === 1, 'past the finger, then up while it moves: ' + before + ' ' + ys().pop()); assert.deepStrictEqual(sent[sent.length - 1], []);
    assert(/HAND lift, glide .*-1\.4 px\/ms, longest wait for a place 60 ms/.test(log.join('\n')), log.slice(-4).join('\n'));
    // a finger that rests before it leaves: no glide; while it rests it is repeated
    sent.length = 0; for (let i = 0; i < 10; i++) { p.feed(at(200, 400 - 15 * i)); frames(20); } frames(200); const rest = sent.length; p.tick(); frames(80); p.tick(); assert(sent.length > rest);
    const y0 = ys().pop(); assert(Math.abs(y0 - 299) <= 3, y0); p.feed(at(0, 0)); frames(200); assert(Math.abs(ys().pop() - y0) <= 2 && lifts() === 1); assert.strictEqual(sent[0][0][2], 110, 'down: from above');
    // a stroke from the car's log that rolls sideways first (269,183 ... 400,416): up, not right
    sent.length = 0; [[269, 183], [279, 182], [285, 185], [290, 192], [294, 202], [301, 215], [321, 249], [344, 298], [361, 330]].forEach((q) => { p.feed(at(q[0], q[1])); frames(20); });
    assert.deepStrictEqual(sent[0], [[1, 960, 610, 0]]);
    // the next stroke takes over from a glide, with a lift between
    p.feed(at(0, 0)); frames(20); for (let i = 0; i < 6; i++) { p.feed(at(200, 100 + 20 * i)); frames(20); } assert.strictEqual(lifts(), 1); assert.strictEqual(sent.filter((x) => x.length && x[0][0] === 1).length, 2);
    p.feed(at(0, 0)); frames(200);
    assert.strictEqual(speed([[0, 0, 0], [20, 30, 0]], 20), null, 'too short to know'); assert.deepStrictEqual(speed([[0, 0, 0], [60, 600, 0]], 60), [3, 0], 'never faster than 3'); assert.strictEqual(speed([[0, 0, 0], [60, 90, 0], [120, 60, 0], [180, 20, 0], [240, -40, 0]], 240)[0], -1, 'there and back: the way back');
    // two fingers over a BMW screen: moved the same way they scroll like one, apart or together they are two on the display
    const both = (x1, y1, x2, y2) => at(x1, y1, 3, { touchCcoordinatesX2FrontSide: x2, touchCoordinatesY2FrontSide: y2 });
    sent.length = 0; for (let i = 0; i < 8; i++) { p.feed(both(300 + 4 * i, 160 + 20 * i, 90, 140 + 20 * i)); frames(20); } p.feed(at(0, 0)); frames(200);
    assert(sent.every((x) => x.length < 2) && lifts() === 1, 'a scroll with two fingers');
    sent.length = 0; for (let i = 0; i < 8; i++) { p.feed(both(300 + 15 * i, 200, 200 - 15 * i, 200)); frames(20); } frames(200); p.tick();
    const two = sent.filter((x) => x.length === 2), apart = two.map((x) => x[0][1] - x[1][1]);
    assert.deepStrictEqual([sent[0].length, two[0].map((q) => q[0])], [1, [2, 1]], 'one comes down after the other');
    assert(apart.every((d, i) => !i || d >= apart[i - 1]) && apart[0] < 200 && Math.abs(apart[apart.length - 1] - 1.4 * 310) < 5, 'they move apart: ' + apart);
    assert(two.every((x) => x[0][2] === 360 && Math.abs(x[0][1] + x[1][1] - 1920) <= 2), 'around the middle');
    // one of them goes first: both come up on the screen, and the other drags nothing
    p.feed(at(400, 200)); frames(20); p.feed(at(300, 200)); p.feed(at(200, 200)); frames(200);
    assert.deepStrictEqual(sent.slice(-2).map((x) => x.map((q) => q[0])), [[3, 3], []]); p.feed(at(0, 0)); frames(100); assert.deepStrictEqual(sent[sent.length - 1], []);
    sent.length = 0; for (let i = 0; i < 8; i++) { p.feed(at(200, 100 + 20 * i)); frames(20); } assert.strictEqual(sent[0][0][0], 1, 'the next stroke drags again'); p.feed(at(0, 0)); frames(200);
    // 0.6.3, which way: BMW's screens with the finger sideways, as before up and down (above); its map with the finger both ways, past it too
    const first = (list) => { sent.length = 0; list.forEach((q) => { p.feed(at(q[0], q[1])); frames(20); }); const a = sent[0][0]; p.feed(at(0, 0)); frames(200); const e = sent.filter((x) => x.length).pop()[0]; return [a[1], a[2], Math.sign(e[1] - a[1]), Math.sign(e[2] - a[2])]; };
    const line = (dx, dy) => [0, 1, 2, 3, 4, 5].map((i) => [200 + dx * i, 200 + dy * i]);
    assert.deepStrictEqual(first(line(30, 0)), [1300, 360, -1, 0], 'to the right in a BMW menu'); assert.deepStrictEqual(first(line(-30, 0)), [620, 360, 1, 0]);
    scr = 20027; assert.deepStrictEqual(first(line(30, 0)), [1300, 360, -1, 0]); assert.deepStrictEqual(first(line(0, 30)), [960, 110, 0, 1], 'up on BMW\'s map'); assert.deepStrictEqual(first(line(0, -30)), [960, 610, 0, -1]);
    // a zoom from the car's log that had begun as a drag: on the map the second finger takes it over, on a list it goes on as a drag
    const late = () => { sent.length = 0; [[143, 286], [121, 277], [98, 269]].forEach((q) => { p.feed(at(q[0], q[1])); frames(20); }); [[88, 270, 380, 346], [71, 271, 385, 362], [52, 274, 408, 390], [33, 278, 438, 406], [27, 282, 449, 408]].forEach((q) => { p.feed(both(...q)); frames(20); }); frames(100); const n = sent.filter((x) => x.length === 2 && x.every((q) => q[0] !== 3)).length; p.feed(at(0, 0)); frames(200); return n; };
    assert(late() > 3, 'a late second finger zooms'); assert.deepStrictEqual(sent[sent.length - 1], []); assert.strictEqual(ev0(1), ev0(3), 'every finger comes up');
    scr = 7; assert.strictEqual(late(), 0);
    sent.length = 0; place = 'own'; [100, 200].forEach((x1) => { now += 40; p.feed(at(x1, 100)); }); p.feed(at(0, 0)); assert.strictEqual(sent.length, 0, 'never on our own page');
    place = 'carplay'; [100, 200].forEach((x1) => { now += 40; p.feed(at(x1, 100)); });
    assert.deepStrictEqual(sent[0], [[1, 860, 360, 0]], 'to the right: from the left, beside the panel of Apple Maps');
    p.tick(); now += 90000; p.tick(); await settle();
    assert.deepStrictEqual(sent.slice(-2).map((x) => x.map((f) => f[0])), [[3], []], 'the end lifts the finger');
    assert.strictEqual(p.page('en').rows[3].text, 'BMW: 13, CarPlay: 1');
    assert.strictEqual(set[set.length - 1], false, 'off after the test'); assert.strictEqual(flags[flags.length - 1], false);
    assert.strictEqual(p.testing(), null);
    // a second press leaves a test alone, Clear stops it
    parked = true; place = 'bmw'; p.startScroll(); p.startScroll(); p.startAuto('waze'); assert.strictEqual(p.testing(), 'scroll'); p.clear(); assert.strictEqual(p.testing(), null);
    // a map's test: opens it, presses its buttons with a number each, then 90 s for the fingers on the knob
    let during = null, map = 'waze';
    const auto = async (from) => { sent.length = dots.length = went.length = 0; now = from; place = 'own'; p.startAuto(map); for (; p.testing() && now < from + 200000; now += 50) { p.tick(); if (during) during(now - from); await new Promise((r2) => setImmediate(r2)); timers.splice(0).forEach((f) => f()); } await settle(); return now - from; };
    const downs = () => sent.filter((x) => x.length && x[0][0] === 1).map((x) => x[0].slice(1, 3).join());
    const ev = (k) => sent.reduce((a1, x) => a1 + x.filter((f) => f[0] === k).length, 0);
    const PLUS = '1864,560', MINUS = '1864,664', PAN = '322,52', DONE = '1812,56', FIRST = [PAN, PLUS, MINUS, DONE];
    parked = false; p.startAuto('waze'); assert.strictEqual(p.testing(), null, 'only in P'); parked = true;
    await settle(); set.length = 0; const took = await auto(5e5);
    assert(took > 110000 && took < 120000, 'under two minutes: ' + took);
    assert.deepStrictEqual(went, ['map', 'own']);
    assert.deepStrictEqual(downs(), FIRST, 'arrows, +, -, Done; nothing in the 90 s without fingers'); assert.strictEqual(ev(3), 4, 'every finger comes up');
    assert.deepStrictEqual(dots.filter((x) => x !== 'hide').slice(0, 4), ['1', '2', '3', '4']); assert(dots.includes('90') && dots[dots.length - 1] === 'hide');
    assert.deepStrictEqual(set, [true, false], 'touch mode only for the 90 s');
    assert.strictEqual(p.page('ru').rows[4].text, 'показано 4 из 4,  +0  –0');
    // the person's two fingers: 130 apart is two +, together again two -; one finger drags the map; elsewhere nothing
    const pads = { 60000: [200, 0], 60050: [260, 0], 60100: [330, 0], 63000: [0], 64000: [330, 0], 64050: [200, 0], 67000: [0], 68000: [100], 68050: [200], 68100: [300], 68150: [0] };
    during = (ms) => { const v = pads[ms]; if (v) p.feed(v.length > 1 ? at(100, 100, 3, { touchCcoordinatesX2FrontSide: 100 + v[0], touchCoordinatesY2FrontSide: 100 }) : at(v[0], v[0] ? 100 : 0)); else if ((ms > 60100 && ms < 63000) || (ms > 64050 && ms < 67000)) p.feed(at(100, 100, 3, { touchCcoordinatesX2FrontSide: ms < 63000 ? 430 : 300, touchCoordinatesY2FrontSide: 100 })); };
    await auto(6e5);
    assert.deepStrictEqual(downs(), FIRST.concat([PAN, PLUS, PLUS, DONE, PAN, MINUS, MINUS, '1540,360', DONE]), downs().join(' '));
    assert.deepStrictEqual([ev(1), ev(3)], [13, 13]); assert(dots.includes('+') && dots.includes('–'));
    assert(/PAD pinch carplay 200 > 330 \(200\.\.330\), presses 2/.test(log.join('\n')) && /two .*\| second: 300,100/.test(log.join('\n')), log.slice(-20).join('\n'));
    assert.strictEqual(p.page('en').rows[4].text, 'shown 4 of 4,  +2  –2');
    // Google Maps opens its mode elsewhere, Apple Maps has the buttons without one
    map = 'google'; await auto(6.5e5); assert.deepStrictEqual(downs(), ['1864,668', PLUS, MINUS, DONE, '1864,668', PLUS, PLUS, DONE, '1864,668', MINUS, MINUS, '1540,360', DONE], downs().join(' '));
    map = 'apple'; await auto(7e5); assert.deepStrictEqual(downs(), ['1864,580', '1864,668', '1864,580', '1864,580', '1864,668', '1864,668', '1540,360'], downs().join(' ')); map = 'waze';
    during = (ms) => { place = ms > 30000 ? 'bmw' : place; if (ms > 60000 && ms < 62000) p.feed(at(100, 100, 3, { touchCcoordinatesX2FrontSide: 150 + (ms - 60000) / 10, touchCoordinatesY2FrontSide: 100 })); };
    await auto(8e5); assert.deepStrictEqual(downs(), FIRST, 'nothing pressed outside CarPlay');
    const END = took + 100;
    // the time ends right after a gesture: the mode is closed before the page comes back
    during = (ms) => { if (ms > END - 1500 && ms < END + 500) p.feed(at(100, 100, 3, { touchCcoordinatesX2FrontSide: 200 + (ms - END + 1500) / 10, touchCoordinatesY2FrontSide: 100 })); };
    await auto(10e5);  assert.deepStrictEqual(downs().slice(4), [PAN, DONE]); during = null;
    // the map does not open: every step is left out, no finger goes down
    goes = false; await auto(12e5); assert.strictEqual(sent.length, 0); assert(/PAD not opened: map/.test(log.join('\n')) && /step 1 pan skipped/.test(log.join('\n'))); goes = true;
    // leaving P in the middle of a gesture: the finger comes up
    sent.length = 0; now = 14e5; place = 'own'; p.startAuto(map); for (; !sent.length; now += 50) { p.tick(); await new Promise((r2) => setImmediate(r2)); }
    parked = false; p.tick(); await settle(); assert.deepStrictEqual(sent.slice(-2).map((x) => x.map((f) => f[0])), [[3], []]); assert.strictEqual(p.testing(), null); assert.strictEqual(p.page('en').head, 'Only in P');
    parked = true; p.show(false); await settle();
    assert(listening('  sl  local\n  12: 00000000:7767 00000000:0000 07') && !listening('  12: 00000000:7768 00000000:0000 07'));
    // after a crash: off at the start; a refusal is said on the page
    set.length = 0; setFails = true; const q = mk({ wasOn: true }); await q.boot;
    assert.deepStrictEqual(set, [false]); assert.strictEqual(q.page('en').last, 'error: refused');
}

/* ---------- main.js with a stand-in kit and car ---------- */
async function mainTest() {
    const S = fs.mkdtempSync(path.join(os.tmpdir(), 'nav_probe_'));
    copyDir(APP_SRC, S);
    copyDir(KIT, path.join(S, 'kit'));
    fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), "module.exports = { run: (a) => { global.__app = a; } };\n");
    const cat = path.join(S, 'catalog.json');
    fs.writeFileSync(cat, JSON.stringify(db));
    process.env.MGU_SOMEIP_CATALOG = cat;
    require(path.join(S, 'main'));
    const app = global.__app;
    const { Recorder } = require(path.join(S, 'kit', 'record'));
    const handlers = {}, watched = [];
    let writes = 0;
    const sent = [], events = {};
    let screen = { visibleContext: 5, focusIndex: 0, listIndex: 0 };
    const signals = {
        watch: async (iface, inst, h) => { watched.push(iface + '/' + inst); Object.keys(h).forEach((f) => { handlers[iface.split('.').pop() + '.' + f] = h[f]; }); return { available: true, proxy: { iface } }; },
        set: () => { writes++; },
        call: async (p, method, args) => { sent.push([p.iface, method, args]); return method === 'requestGraphicalContext' ? { errorCode: 'E_OK' } : { accepted: true }; },
        proxy: async (iface, inst) => ({ iface, getValue: async (f) => (f === 'currentGraphicalContext' ? screen : f === 'useCaseIds' ? ['uc.' + inst, 'uc.apps'] : null) }),
        onAvailable: async (p, fn) => { fn(true); },
        on: async (p, name, fn) => { events[p.iface.split('.').pop() + '.' + name] = fn; },
        loadConfig: (iface) => ({ methods: { requestProjectedScreen: { in: [{ name: 'reason' }] } }, broadcasts: { onScreenChange: {} } }),
    };
    const quiet = { info() {}, warn() {}, error() {}, debug() {} };
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'nav_probe_data_'));
    const bg = app.background({ log: quiet, signals, spec, dataDir: data, settings: { get() {}, onChange() {} } });
    await new Promise((res) => setTimeout(res, 20));
    assert.deepStrictEqual(watched, [CCU + '/1', CP + '/CarPlayManagerInst1',
        'de.bmw.infotainment.sdi.aap.androidautoprojectedmanager.AndroidAutoProjectedManager/AndroidAutoProjectedManagerInst1',
        'de.bmw.infotainment.navigation.guiding.Guidance/Main_Instance', 'de.bmw.infotainment.hmi.hmicontext.HMIContext/HMI_CID',
        'de.bmw.infotainment.controlelements.SteeringWheelPushButton/1', 'de.bmw.infotainment.speech.dialog.Dialog/HMISpeechHU', 'de.bmw.infotainment.ControllerElements/1', 'de.bmw.infrastructure.VehicleInformation/1', 'de.bmw.infotainment.vehicle.Vehicle2/1', 'de.bmw.infotainment.entertainment.mediasource.MediaSource/1']);
    assert.deepStrictEqual(Object.keys(events), ['CarPlayManager.onScreenChange']);
    events['CarPlayManager.onScreenChange']({ owner: 'CONNECTED' });
    handlers['HMIContext.currentActiveApplication']('NAVIGATION');
    handlers['FrontCCU.statusPushButtonsState']({ button: 'PRESSED', id: 7 });
    handlers['FrontCCU.statusPushButtonsState']({ button: 'PRESSED', id: 7 });     // the same again: once
    handlers['FrontCCU.statusPushButtonsState']({ button: 'RELEASED', id: 7 });
    bg.mark();
    handlers['CarPlayManager.projectedGuidanceActive'](true);
    handlers['Guidance.guidingProvider']('CAR_PLAY');
    handlers['FrontCCU.statusRotaryEncoderState']({ frontRotaryEncoderDeflection: 'NORD_KURZ_GEDRUECKT' });
    handlers['FrontCCU.statusRotaryEncoderState']({ frontRotaryEncoderDeflection: 'MITTELSTELLUNG' });
    assert(/^Knob up: held/.test(bg.buttons.page('en').rows[0].big) && !/statusRotaryEncoderState/.test(bg.events().join('\n')), 'the knob: shown, not logged');
    const ev = bg.events().join('\n');
    assert.strictEqual((ev.match(/BTN\.statusPushButtonsState \{"button":"PRESSED","id":7\}/g) || []).length, 1, ev);
    assert(/RELEASED/.test(ev) && /---- mark 1 /.test(ev) && /CP\.projectedGuidanceActive true/.test(ev) && /NAV\.guidingProvider "CAR_PLAY"/.test(ev), ev);
    assert(/^==== start 0\.6\.3 /.test(bg.events()[0]));
    assert(/CP\.projectedGuidanceActive true/.test(fs.readFileSync(path.join(data, 'nav_probe-events.txt'), 'utf8')), 'kept in the data folder');
    assert(/now CP\.projectedGuidanceActive true/.test(bg.live().join('\n')), 'the latest values on top');
    assert(/CP\.onScreenChange! \[\{"owner":"CONNECTED"\}\]/.test(bg.events().join('\n')) && /HMI\.currentActiveApplication "NAVIGATION"/.test(bg.events().join('\n')), 'events and the HMI');
    assert.strictEqual(writes + sent.length, 0, 'nothing sent before the button');
    assert(/installed methods\.requestProjectedScreen/.test(bg.installed().join('\n')));
    const key = handlers['FrontCCU.statusPushButtonsState'];      // the first run's (a second one replaces it below)
    // a second run keeps the first one's events
    const bg2 = app.background({ log: quiet, signals, spec, dataDir: data, settings: { get() {}, onChange() {} } });
    assert(/CP\.projectedGuidanceActive true/.test(bg2.events().join('\n')) && /==== start/.test(bg2.events().slice(-1)[0]));

    const opened = [];
    let front = true;
    const loops = {}, shown = {}, clicks = {};
    const ctx = {
        spec, log: quiet, background: bg,
        ui: { image: async (name, rec) => { shown[name] = rec; }, onClick: (id, fn) => { clicks[id] = fn; }, open: async (n) => { opened.push(n); }, isVisible: () => front },
        loop: (name, fps, fn) => { loops[name] = fn; return { stop() {}, kick() {} }; },
        canvas: (w, h) => new Recorder(w, h, { textScale: 1 }),
        theme: () => ({ bg: [0, 0, 0, 255], text: '#ffffff', dim: '#999999', accent: '#33aaff', tick: '#333333' }),
    };
    await app.start(ctx);
    await new Promise((res) => setTimeout(res, 10));
    assert.ok(shown.MAIN_GFX, 'the page is drawn');
    // 0.5.4: the voice key, Siri and BMW's assistant on the first page, and in the short QR text
    handlers['SteeringWheelPushButton.statusPTTButton1']({ operationPushButtonPTTSteeringWheel: 'TASTER_GEDRUECKT' });
    handlers['SteeringWheelPushButton.statusPTTButton1']({ operationPushButtonPTTSteeringWheel: 'TASTER_GEDRUECKT' });      // the same again: once
    handlers['CarPlayManager.projectedSpeechActive'](true);
    handlers['CarPlayManager.entryButtonSetup'](BigInt(3));
    handlers['Dialog.dialogState']('ACTIVE');
    assert.deepStrictEqual(bg2.said().map((x) => x.slice(1)), [['Voice key', 'TASTER_GEDRUECKT'], ['Siri', 'true'], ['BMW assistant', 'ACTIVE']]);
    const ve = bg2.voiceEvents().join('\n');
    assert(/WHEEL\.statusPTTButton1/.test(ve) && /VOICE\.dialogState "ACTIVE"/.test(ve) && /CP\.entryButtonSetup 3/.test(ve) && !/BTN\.|HMI\./.test(ve), ve);
    await loops.MAIN();
    await clicks.BTN_QR(); await clicks.BTN_VOICE();
    await clicks.BTN_TNEXT();
    assert.deepStrictEqual(sent.splice(0).map((x) => [x[0].split('.').pop(), x[1], x[2]]), [['MediaPlayer', 'sendButtonEvent', { button: 'ITEM_NEXT', action: 'PRESS' }], ['MediaPlayer', 'sendButtonEvent', { button: 'ITEM_NEXT', action: 'RELEASE' }]]);
    assert(/TRACK ITEM_NEXT CarPlayMedia: sent/.test(bg.voiceEvents().join('\n')) && bg.said().some((x) => x[1] === 'Track'));
    assert.deepStrictEqual(Object.keys(clicks).sort(), ['BTN_APPLE', 'BTN_APPS', 'BTN_AUTO', 'BTN_FIND', 'BTN_FINDMAP', 'BTN_GOOGLE', 'BTN_HOLD', 'BTN_KEYS', 'BTN_MARK', 'BTN_MODE', 'BTN_NEXT', 'BTN_OPEN', 'BTN_PADNEW', 'BTN_PREV', 'BTN_QR', 'BTN_REC', 'BTN_SCROLL', 'BTN_SHOW', 'BTN_SIZE', 'BTN_TNEXT', 'BTN_TPREV', 'BTN_VOICE', 'BTN_WAZE']);
    assert.strictEqual(sent.length, 0, 'nothing sent before the button');
    await clicks.BTN_OPEN();
    assert.deepStrictEqual(sent, [[CP, 'requestProjectedScreen', { reason: 'USER', screen: { main: true, reason: 'USER' }, n: 0, url: '' }]], 'one request, the catalog\'s arguments');
    // 0.5.2: each press the next url, round and round
    for (const u of ['maps:', 'music:', 'nowplaying:', 'mobilephone:', '']) { sent.length = 0; await clicks.BTN_OPEN(); assert.strictEqual(sent[0][2].url, u); }
    const ev2 = bg.events().join('\n');
    assert(/OPEN requestProjectedScreen sent \{"reason":"USER"/.test(ev2) && /OPEN answer \{"accepted":true\}/.test(ev2), ev2);
    for (let i = 0; i < 11; i++) { await clicks.BTN_MODE(); await clicks.BTN_NEXT(); await clicks.BTN_SIZE(); }   // every section and size draws
    await clicks.BTN_AUTO();
    await loops.MAIN();
    assert(/useCaseIds UC1 \["uc\.UC1","uc\.apps"\]/.test(bg.apps().join('\n')) && /useCaseIds UC2/.test(bg.apps().join('\n')), 'the use cases: ' + bg.apps().join('\n'));
    // MENU held: logged always; with the test on it opens this app's screen while still held, and only for a long hold
    const down = () => key({ frontOperationButton1: 'TASTE_KURZ_GEDRUECKT', frontOperationButton2: 'KEINE_BETAETIGUNG' });
    const up = () => key({ frontOperationButton1: 'KEINE_BETAETIGUNG', frontOperationButton2: 'KEINE_BETAETIGUNG' });
    const wait = (n) => new Promise((res) => setTimeout(res, n));
    down(); await wait(800); up();
    assert.deepStrictEqual(opened, [], 'the test is off at start');
    assert(/MENU held (79\d|[89]\d\d) ms/.test(bg.events().join('\n')) && /statusPushButtonsState \{"frontOperationButton1":"TASTE_KURZ_GEDRUECKT"\}/.test(bg.events().join('\n').replace(/\n  /g, '')), 'only the pressed ones');
    await clicks.BTN_HOLD();
    down(); await wait(200); up(); await wait(700);
    assert.deepStrictEqual(opened, [], 'a short press is left alone');
    down(); await wait(800);
    assert.deepStrictEqual(opened, ['MAIN'], 'opened while still held');
    up();
    await clicks.BTN_FIND();
    assert(bg.contexts.learning());
    screen = { visibleContext: 77, focusIndex: 2, listIndex: 0 };
    await wait(4200);
    screen = { visibleContext: 5, focusIndex: 0, listIndex: 0 };
    await wait(700);
    assert(!bg.contexts.learning() && bg.contexts.targetId() === '77', bg.events().slice(-8).join('\n'));
    down(); await wait(800); up();
    assert.deepStrictEqual(sent.slice(-1)[0], ['de.bmw.infotainment.hmi.hmicontrol.HMIControl', 'requestGraphicalContext', { initiator: 'SPEECH', context: { visibleContext: 77, focusIndex: 2, listIndex: 0 } }]);
    assert.deepStrictEqual(opened, ['MAIN'], 'Apps instead of the own screen');
    assert(/visibleContext":77/.test(fs.readFileSync(path.join(data, 'nav_probe-apps.json'), 'utf8')), 'kept for the next start');
    sent.length = 1;
    // the hold test: off at start; then holding a key that is not MENU, NAV or MAP asks for the Apps screen, once
    const com = (v) => key({ frontOperationButton1: 'KEINE_BETAETIGUNG', frontOperationButton3: v });
    com('TASTE_KURZ_GEDRUECKT'); await wait(500); com('KEINE_BETAETIGUNG');
    assert.strictEqual(sent.length, 1, 'the test is off: nothing asked');
    await clicks.BTN_KEYS();
    assert.strictEqual(bg.buttons.testing(), true);
    await clicks.BTN_HOLD();                                       // the MENU test off: MENU is not a key of this one
    down(); await wait(500); up(); assert.strictEqual(sent.length, 1);
    com('TASTE_KURZ_GEDRUECKT'); await wait(150); com('KEINE_BETAETIGUNG'); await wait(400);
    assert.strictEqual(sent.length, 1, 'a short press stays BMW\'s');
    com('TASTE_KURZ_GEDRUECKT'); await wait(500); com('TASTE_LANG_GEDRUECKT'); await wait(20); com('KEINE_BETAETIGUNG');
    assert.deepStrictEqual(sent.splice(1), [['de.bmw.infotainment.hmi.hmicontrol.HMIControl', 'requestGraphicalContext', { initiator: 'SPEECH', context: { visibleContext: 77, focusIndex: 2, listIndex: 0 } }]]);
    // Screens: a recorded screen is asked for with Open screen, and by the hold test instead of Apps
    await clicks.BTN_REC();
    await wait(100);
    front = false; screen = { visibleContext: 900, focusIndex: 4, listIndex: 1 };
    await wait(4300);
    front = true; screen = { visibleContext: 5, focusIndex: 0, listIndex: 0 };
    await clicks.BTN_REC();
    assert(!bg.screens.recording() && /^1\. screen 900  NAVIGATION/.test(bg.screens.page('en').rows[0].big), JSON.stringify(bg.screens.page('en')));
    const at900 = ['de.bmw.infotainment.hmi.hmicontrol.HMIControl', 'requestGraphicalContext', { initiator: 'SPEECH', context: { visibleContext: 900, focusIndex: 4, listIndex: 1 } }];
    await clicks.BTN_SHOW();
    assert.deepStrictEqual(sent.splice(1), [at900], 'once');
    assert(/NAV Probe stayed/.test(bg.screens.page('en').rows[0].small));
    com('TASTE_KURZ_GEDRUECKT'); await wait(500); com('KEINE_BETAETIGUNG');
    assert.deepStrictEqual(sent.splice(1), [at900], 'the hold');
    assert(/"visibleContext":900/.test(fs.readFileSync(path.join(data, 'nav_probe-screens.json'), 'utf8')), 'kept');
    await loops.MAIN();
    // the QR texts read back to the events and the catalog
    const qrlog = require(path.join(S, 'kit', 'qrlog'));
    const zlib = require('zlib');
    const dict = fs.readFileSync(path.join(S, 'kit', 'qrlog-dict-1.txt'));
    const back = (buf) => { const nl = buf.indexOf(10); return zlib.inflateRawSync(buf.slice(nl + 1), { dictionary: dict }).toString('utf8'); };
    assert(/CP\.projectedGuidanceActive true/.test(qrlog.pages(bg.events().join('\n'), 'medium', 'nav_probe 0.1.0 events').map(back).join('')));
    assert.strictEqual(writes, 0, 'nothing set');
    assert.strictEqual(sent.length, 1, 'only the one press sent anything');
    delete process.env.MGU_SOMEIP_CATALOG;
}

/* ---------- screens.js on a fake clock ---------- */
async function screensTest() {
    const { createScreens, KEEP } = require(path.join(APP_SRC, 'screens'));
    let now = 0, timers = [], saved = null, own = true, screen = 55, app = 'APPS', reply = { errorCode: 'OK' }, land = null;
    const asked = [], log = [];
    const ctxOf = (n) => ({ visibleContext: n, focusIndex: n + 1, listIndex: 0 });
    const mk = (extra) => createScreens(Object.assign({ read: async () => { if (screen === null) throw new Error('down'); return ctxOf(screen); },
        request: async (who, c) => { asked.push([who, c.visibleContext]); if (reply instanceof Error) throw reply; if (land !== null) screen = land; return reply; },
        app: () => app, own: () => own, boot: 'a', saved: null, save: (x) => { saved = JSON.parse(JSON.stringify(x)); }, log: (l) => log.push(l), changed() {},
        now: () => now, setTimeout: (fn, ms) => { const x = { fn, at: now + ms }; timers.push(x); return x; }, clearTimeout: (x) => { timers = timers.filter((y) => y !== x); } }, extra));
    const flush = () => new Promise((res) => setImmediate(res));
    const run = async (ms) => { for (const end = now + ms; now < end;) { now += 100; const due = timers.filter((x) => x.at <= now); timers = timers.filter((x) => x.at > now); due.forEach((x) => x.fn()); await flush(); } };
    const visit = async (n, ms, a) => { own = false; screen = n; app = a || 'X'; await run(ms); };
    const s = mk();
    assert.strictEqual(await s.show(), null, 'nothing recorded, nothing asked');
    assert.strictEqual(s.page('ru').rows[0].big, 'Пока ничего не записано');
    s.toggle(); await run(5000);
    assert.strictEqual(s.selected(), null, 'the own page is no row');
    await visit(20000, 5000); await visit(20588, 9000); await visit(111, 1500);
    assert.strictEqual(s.selected(), null, 'the menu, Apps and a short look are no rows');
    await visit(300, 5000, 'ONLINE'); await visit(20588, 1000); await visit(300, 5000, 'ONLINE'); await visit(700, 5000, 'VEHICLE');
    own = true; screen = 55; await run(4000); s.toggle();
    assert.strictEqual(timers.length, 0, 'nothing runs after the recording');
    assert.deepStrictEqual(saved.rows.map((x) => x.context.visibleContext), [300, 700], 'one row a number');
    assert(/NAV Probe is 55/.test(s.page('en').status), 'and its own number is shown');
    // the car answers OK, not E_OK: one request; the kit still says "visible" (own), the number counts
    s.next(); land = 700;
    let p = s.show(); await flush(); await run(2000);
    assert.strictEqual(await p, 'opened');
    assert.deepStrictEqual(asked, [['SPEECH', 700]]);
    // after a restart of the head unit: kept, marked, both results shown
    land = 20000; screen = 55;
    const s2 = mk({ boot: 'b', saved });
    p = s2.show(); await flush(); await run(2000);
    assert.strictEqual(await p, 'other');
    assert(/^\d\d:\d\d same number;  after a restart: \d\d:\d\d another screen 20000$/.test(s2.page('en').rows[1].small), s2.page('en').rows[1].small);
    land = null; screen = 55; reply = { errorCode: 'E_REQUEST_NOT_SUPPORTED' }; asked.length = 0;
    p = s2.show(); await flush(); await run(2000);
    assert.strictEqual(await p, 'refused');
    assert.strictEqual(asked.length, 3); assert.strictEqual(saved.rows[1].tries.length, 2);
    reply = new Error('no service'); p = s2.show(); await run(2000); assert.strictEqual(await p, 'refused');
    reply = 'OK'; p = s2.show(); await run(2000); assert.strictEqual(await p, 'stayed');
    own = false; screen = null; p = s2.show(); await run(2000); assert.strictEqual(await p, 'unknown');
    s2.toggle(); await run(2000); assert.strictEqual(log.filter((l) => /read: down/.test(l)).length, 1, 'logged once');
    // CarPlay's window by its number is black (0.5.3): recorded, never asked for
    await visit(21238, 5000, 'HOME'); own = true; screen = 55; await run(4000);     // (the recording is on)
    for (let i = 0; i < 20 && s2.selected() && s2.selected().context.visibleContext !== 21238; i++) s2.next();
    assert.strictEqual(s2.selected().context.visibleContext, 21238, 'recorded: ' + JSON.stringify(saved.rows.map((x) => x.context.visibleContext)));
    asked.length = 0; assert.strictEqual(await s2.show(), 'not asked'); assert.deepStrictEqual(asked, [], '21238 never asked for');
    s2.toggle();                       // (Open screen ended the recording: on again)
    for (let i = 0; i < KEEP + 2; i++) await visit(1000 + i, 4500);
    assert.strictEqual(saved.rows.length, KEEP);
    await run(11 * 60000); assert(!s2.recording() && !timers.length, 'stops by itself');
    [null, {}, { rows: [null, { context: null }], sel: 9 }].forEach((x) => assert.strictEqual(mk({ saved: x }).selected(), null));
}

function knobTest(createButtons) {
    let now = 0, asked = 0, changes = 0, timers = [];
    const b = createButtons({ now: () => now, setTimeout: (fn, ms) => { const x = { fn, at: now + ms }; timers.push(x); return x; }, clearTimeout: (x) => { timers = timers.filter((y) => y !== x); },
        ask() { asked++; }, changed() { changes++; }, log() {} });
    const to = (t) => { now = t; timers.filter((x) => x.at <= t).forEach((x) => { timers = timers.filter((y) => y !== x); x.fn(); }); };
    let turn = 0;
    const knob = (d) => b.onKnob({ frontRotaryEncoderOperation: turn++, frontRotaryEncoderPushButton: 'KEINE_BETAETIGUNG', frontRotaryEncoderDeflection: d });
    b.onKnob(null); b.onKnob({}); knob('SIGNAL_UNBEFUELLT');
    for (let i = 0; i < 50; i++) knob('MITTELSTELLUNG');
    assert.strictEqual(changes, 0, 'turning the knob does nothing');
    knob('NORD_KURZ_GEDRUECKT'); knob('NORD_KURZ_GEDRUECKT'); to(2000); knob('NORD_LANG_GEDRUECKT'); to(3000); knob('MITTELSTELLUNG');
    assert.deepStrictEqual(b.page('ru').rows, [{ big: 'Джойстик вверх: держали 3,0 с, долгое', small: 'BMW: экран не менялся' }]);
    // from one side straight to the other: two presses
    knob('OST_KURZ_GEDRUECKT'); to(3200); knob('WEST_KURZ_GEDRUECKT'); to(3500); knob('MITTELSTELLUNG');
    assert.deepStrictEqual(b.page('en').rows.slice(0, 2).map((x) => x.big), ['Knob left: held 0.3 s', 'Knob right: held 0.2 s']);
    assert.strictEqual(timers.length, 0, 'the test is off');
    b.toggle();
    knob('SUED_KURZ_GEDRUECKT'); to(4400); knob('MITTELSTELLUNG'); to(6000);
    assert.strictEqual(timers.length, 0);
    knob('SUED_KURZ_GEDRUECKT'); to(7000); to(9000); knob('MITTELSTELLUNG');
    return Promise.resolve().then(() => assert.strictEqual(asked, 1, 'once, only for the long tilt'));
}

function buttonsTest() {
    const { createButtons } = require(path.join(APP_SRC, 'buttons'));
    let now = 0;
    const b = createButtons({ now: () => now, setTimeout: () => 1, clearTimeout() {}, ask() {}, changed() {}, log() {} });
    const key = (n, v) => { const o = {}; for (let i = 1; i < 8; i++) o['frontOperationButton' + i] = i === n ? v : 'KEINE_BETAETIGUNG'; o.frontOperationButton8 = 'SIGNAL_UNBEFUELLT'; b.onButtons(o); };
    assert.deepStrictEqual(b.page('en').rows, [{ big: 'Press a button or tilt the knob', small: '' }]);
    b.onScreen({ visibleContext: 20000 }); b.onApp('HOME');
    key(3, 'TASTE_KURZ_GEDRUECKT');
    assert.strictEqual(b.page('en').rows[0].big, 'Button 3: pressed');
    now = 150; b.onScreen({ visibleContext: 111 }); b.onApp('TELEPHONE');
    now = 2000; key(3, 'TASTE_LANG_GEDRUECKT'); b.onScreen({ visibleContext: 222 }); b.onApp('SETTINGS');
    now = 3040; key(0);
    now = 9000; b.onScreen({ visibleContext: 333 });                   // long after: not this press's
    assert.deepStrictEqual(b.page('ru').rows, [{ big: 'Кнопка 3: держали 3,0 с, долгое', small: 'BMW: 0,1 с TELEPHONE 111;  2,0 с SETTINGS 222' }]);
    key(6, 'TASTE_KURZ_GEDRUECKT'); now = 9200; key(0);
    assert.deepStrictEqual(b.page('en').rows[0], { big: 'Button 6 (NAV): held 0.2 s', small: 'BMW: the screen did not change' });
    assert.strictEqual(b.page('en').test, 'Hold test is off');
    assert.strictEqual(b.toggle(), true);
    assert.strictEqual(b.page('en').test, 'Hold test is on: COM, MEDIA or a tilt held opens Apps');
    for (let i = 0; i < 9; i++) { key(1, 'TASTE_KURZ_GEDRUECKT'); key(0); }
    assert.strictEqual(b.page('en').rows.length, 7);
    assert.strictEqual(b.toggle(), false, 'off again');
    return knobTest(createButtons);
}

function hmilogTest() {
    const hmilog = require(path.join(APP_SRC, 'hmilog'));
    const t0 = new Date(2026, 11, 25, 10, 0, 0, 5).getTime();
    const text = [t0 + ' start nav-buttongate 0.1.0 pid 7 hook ok', (t0 + 1) + ' new 1234.8003 t02 i0001 len 1',
        (t0 + 2) + ' new b508.8001 t02 i0001 len 3: 01 00 00', (t0 + 900) + ' ccu b508.8001 t02 i0001 len 3: 00 00 06', '-- line limit reached', ''].join('\n');
    assert.deepStrictEqual(hmilog.lines({ read: () => text }), ['== HMI log (1 starts, 1 other services seen)', '10:00:00.005 start nav-buttongate 0.1.0 pid 7 hook ok',
        '10:00:00.007 new b508.8001 t02 i0001 len 3: 01 00 00', '10:00:00.905 ccu b508.8001 t02 i0001 len 3: 00 00 06', '-- line limit reached']);
    assert.strictEqual(hmilog.lines({ read: () => text, newest: 1 }).length, 2, 'only the newest');
    const missing = hmilog.lines({ read: () => { const e = new Error('x'); e.code = 'ENOENT'; throw e; } });
    assert(/not installed/.test(missing[0]), missing[0]);
    // 0.5.4: the wheel's lines only, with the starts
    const wt = [t0 + ' start nav-buttongate 0.2.3 pid 7 hook ok', t0 + ' new b505.8003 t02 i0001 len 1', t0 + ' new b508.8001 t02 i0001 len 1: 00', t0 + ' wheel b505.8003 t02 i0001 len 1: 01', t0 + ' ccu b508.8001 t02 i0001 len 1: 01'].join('\n');
    assert.deepStrictEqual(hmilog.lines({ read: () => wt, wheel: true }).map((x) => x.replace(/^\S+ /, '')), ['HMI log (1 starts, 0 other services seen)', 'start nav-buttongate 0.2.3 pid 7 hook ok', 'new b505.8003 t02 i0001 len 1', 'wheel b505.8003 t02 i0001 len 1: 01']);
    assert.strictEqual(hmilog.FILE, '/var/opt/nav-buttongate/log/hmi.log');
    assert.deepStrictEqual(spec.requires, { 'nav-buttongate': '0.2.3', 'idrive7-renderd': '2.1.7' }, 'the Store installs the tool with the app');
}

/** 0.5.8: the step's number through the kit's own renderer client and recorder (a stand-in label hid the crash of 0.5.7) */
async function labelTest() {
    const net = require('net');
    const { label, stepFrame, SIZE } = require(path.join(APP_SRC, 'hand'));
    const { RenderClient } = require(path.join(KIT, 'renderd')), { Recorder } = require(path.join(KIT, 'record'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-label-')), sock = path.join(dir, 's');
    const got = [], said = [], quiet = { info() {}, warn() {}, error() {} };
    const server = net.createServer((s) => {
        let buf = Buffer.alloc(0);
        s.on('error', () => {});
        s.on('data', (d) => { buf = Buffer.concat([buf, d]); while (buf.length >= 8 && buf.length >= 8 + buf.readUInt32LE(4)) { got.push([buf.readUInt32LE(0), buf.readUInt32LE(4)]); buf = buf.slice(8 + buf.readUInt32LE(4)); } });
        const ready = Buffer.alloc(24); [101, 16, 4, 1920, 720, 1].forEach((v, i) => ready.writeUInt32LE(v, 4 * i)); s.write(ready);
    });
    await new Promise((ok) => server.listen(sock, ok));
    const until = async (fn, what) => { for (let i = 0; i < 200 && !fn(); i++) await new Promise((ok) => setTimeout(ok, 10)); assert(fn(), what + ': ' + JSON.stringify(got)); };
    const frames = () => got.filter((m) => m[0] === 7 && m[1] > 40).length, sign = new Recorder(SIZE, SIZE);
    const l = label(() => new RenderClient('nav_probe_step', quiet, { socket: sock }), (n) => stepFrame(sign, n), (x) => said.push(x));
    l.show('1', 0);
    await until(() => frames() === 1, 'the first number is sent when the renderer is ready');
    assert(got.some((m) => m[0] === 2) && got.some((m) => m[0] === 3) && got.some((m) => m[0] === 4), 'placed, shown, with its font');
    l.show('1', 500); l.show('1', 1100); l.show('10', 1200);
    await until(() => frames() === 3, 'again each second and at a new number');
    l.hide(); l.show('2', 2000);
    await until(() => frames() === 4, 'and after a hide');
    l.hide();
    // a number that cannot be drawn says so once and ends nothing
    const bad = label(() => new RenderClient('nav_probe_step', quiet, { socket: sock }), () => 12, (x) => said.push(x));
    bad.show('1', 0);
    await until(() => said.some((x) => /number error/.test(x)), 'the error is in the log');
    bad.show('2', 100); bad.hide();
    assert.strictEqual(said.filter((x) => /number error/.test(x)).length, 1);
    await new Promise((ok) => server.close(ok));
}

Promise.resolve(hmilogTest()).then(buttonsTest).then(screensTest).then(contextTest).then(mediaTest).then(padTest).then(labelTest).then(mainTest).then(() => console.log('nav probe: ok'), (e) => { console.error(e); process.exit(1); });
