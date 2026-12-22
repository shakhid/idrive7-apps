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
assert(services({ 'de.bmw.a.B': { available: true }, 'de.bmw.a.C': null }).join().includes('B: available'));

/* ---------- app.json: read only, autostart; the Russian words cover every English one, the font has them ---------- */
assert.strictEqual(spec.id, 'nav_probe');
assert.strictEqual(spec.version, '0.3.0');
assert.strictEqual(spec.autostart, true);
assert.strictEqual(spec.screens[0].kind, 'canvas');
Object.keys(spec.signals).forEach((k) => Object.keys(spec.signals[k]).filter((f) => !/^_/.test(f)).forEach((f) => assert.strictEqual(spec.signals[k][f], 'rs', k + '.' + f)));
// the one request: requestProjectedScreen, and no other method anywhere
const ms = Object.keys(spec.signals).map((k) => (spec.signals[k]._methods || []).map((x) => k.split('.').pop() + '.' + x));
assert.deepStrictEqual([].concat(...ms), ['CarPlayManager.requestProjectedScreen']);
const mainSrc = fs.readFileSync(path.join(APP_SRC, 'main.js'), 'utf8');
assert.strictEqual((mainSrc.match(/signals\.call\(/g) || []).length, 1, 'one call in the code');
assert(!/signals\.set\(/.test(mainSrc), 'nothing set');
assert(spec.description.indexOf('•') < 0, 'no bullet in the Store text');
const words = JSON.parse(execFileSync('python3', ['-c', 'import sys, json; sys.path.insert(0, "ru"); import app_words as a; print(json.dumps(a.APP_WORDS["nav_probe"]))'], { cwd: ROOT, encoding: 'utf8' }));
const english = [spec.title, spec.description].concat(spec.screens[0].buttons.map((b) => b[1]),
    ['Events', 'Methods', 'Interfaces', 'Details', 'Types', 'Services', 'QR events', 'QR catalog', 'Apps search', 'QR apps', 'Page', 'Size', 'Auto', 'on', 'off', 'large', 'medium', 'small',
        'Easiest: press Auto and film the screen', 'for one round (every page, 3 s each).', 'Or photograph every page.', 'Size: large is the easiest to scan,', 'small holds the most text per code.']);
english.forEach((e) => assert.ok(words[e], 'ru: ' + e));
const atlas = JSON.parse(fs.readFileSync(path.join(KIT_ROOT, 'localization', 'fonts', 'cyrillic-ru.json'), 'utf8'));
const glyphs = new Set();
atlas.sizes.forEach((s) => Object.keys(s.glyphs).forEach((g) => glyphs.add(Number(g))));
Object.keys(words).forEach((k) => [...words[k]].forEach((ch) => assert.ok(ch.codePointAt(0) < 128 || glyphs.has(ch.codePointAt(0)), 'font: ' + ch)));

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
    const signals = {
        watch: async (iface, inst, h) => { watched.push(iface + '/' + inst); Object.keys(h).forEach((f) => { handlers[iface.split('.').pop() + '.' + f] = h[f]; }); return { available: true, proxy: { iface } }; },
        set: () => { writes++; },
        call: async (p, method, args) => { sent.push([p.iface, method, args]); return { accepted: true }; },
        proxy: async (iface, inst) => ({ iface, getValue: async (f) => (f === 'useCaseIds' ? ['uc.' + inst, 'uc.apps'] : null) }),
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
        'de.bmw.infotainment.navigation.guiding.Guidance/Main_Instance', 'de.bmw.infotainment.hmi.hmicontext.HMIContext/HMI_CID']);
    assert.deepStrictEqual(Object.keys(events), ['CarPlayManager.onScreenChange']);
    events['CarPlayManager.onScreenChange']({ owner: 'CONNECTED' });
    handlers['HMIContext.currentActiveApplication']('NAVIGATION');
    handlers['FrontCCU.statusPushButtonsState']({ button: 'PRESSED', id: 7 });
    handlers['FrontCCU.statusPushButtonsState']({ button: 'PRESSED', id: 7 });     // the same again: once
    handlers['FrontCCU.statusPushButtonsState']({ button: 'RELEASED', id: 7 });
    bg.mark();
    handlers['CarPlayManager.projectedGuidanceActive'](true);
    handlers['Guidance.guidingProvider']('CAR_PLAY');
    const ev = bg.events().join('\n');
    assert.strictEqual((ev.match(/BTN\.statusPushButtonsState \{"button":"PRESSED","id":7\}/g) || []).length, 1, ev);
    assert(/RELEASED/.test(ev) && /---- mark 1 /.test(ev) && /CP\.projectedGuidanceActive true/.test(ev) && /NAV\.guidingProvider "CAR_PLAY"/.test(ev), ev);
    assert(/^==== start 0\.3\.0 /.test(bg.events()[0]));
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
    const loops = {}, shown = {}, clicks = {};
    const ctx = {
        spec, log: quiet, background: bg,
        ui: { image: async (name, rec) => { shown[name] = rec; }, onClick: (id, fn) => { clicks[id] = fn; }, open: async (n) => { opened.push(n); } },
        loop: (name, fps, fn) => { loops[name] = fn; return { stop() {}, kick() {} }; },
        canvas: (w, h) => new Recorder(w, h, { textScale: 1 }),
        theme: () => ({ bg: [0, 0, 0, 255], text: '#ffffff', dim: '#999999', accent: '#33aaff', tick: '#333333' }),
    };
    await app.start(ctx);
    await new Promise((res) => setTimeout(res, 10));
    assert.ok(shown.MAIN_GFX, 'the page is drawn');
    assert.deepStrictEqual(Object.keys(clicks).sort(), ['BTN_AUTO', 'BTN_HOLD', 'BTN_MARK', 'BTN_MODE', 'BTN_NEXT', 'BTN_OPEN', 'BTN_PREV', 'BTN_SIZE']);
    assert.strictEqual(sent.length, 0, 'nothing sent before the button');
    await clicks.BTN_OPEN();
    assert.deepStrictEqual(sent, [[CP, 'requestProjectedScreen', { reason: 'USER', screen: { main: true, reason: 'USER' }, n: 0, url: '' }]], 'one request, the catalog\'s arguments');
    const ev2 = bg.events().join('\n');
    assert(/OPEN requestProjectedScreen sent \{"reason":"USER"/.test(ev2) && /OPEN answer \{"accepted":true\}/.test(ev2), ev2);
    for (let i = 0; i < 10; i++) { await clicks.BTN_MODE(); await clicks.BTN_NEXT(); await clicks.BTN_SIZE(); }   // every section and size draws
    await clicks.BTN_AUTO();
    await loops.MAIN();
    assert(/useCaseIds UC1 \["uc\.UC1","uc\.apps"\]/.test(bg.apps().join('\n')) && /useCaseIds UC2/.test(bg.apps().join('\n')), 'the use cases: ' + bg.apps().join('\n'));
    // MENU held: logged always, opens this app's screen only with the test on, and only for a long hold
    const realNow = Date.now;
    let skew = 0;
    Date.now = () => realNow() + skew;
    const hold = async (ms) => { key({ frontOperationButton1: 'TASTE_KURZ_GEDRUECKT' }); skew += ms; key({ frontOperationButton1: 'KEINE_BETAETIGUNG' }); await new Promise((res) => setTimeout(res, 5)); };
    await hold(1200);
    assert.deepStrictEqual(opened, [], 'the test is off at start');
    assert(/MENU held 1[23]\d\d ms/.test(bg.events().join('\n')));
    await clicks.BTN_HOLD();
    await hold(200);
    assert.deepStrictEqual(opened, [], 'a short press is left alone');
    await hold(1200);
    assert.deepStrictEqual(opened, ['MAIN']);
    assert(/HOLD: asked/.test(bg.events().join('\n')));
    Date.now = realNow;
    // the QR texts read back to the events and the catalog
    const qrlog = require(path.join(S, 'kit', 'qrlog'));
    const zlib = require('zlib');
    const dict = fs.readFileSync(path.join(S, 'kit', 'qrlog-dict-1.txt'));
    const back = (buf) => { const nl = buf.indexOf(10); return zlib.inflateRawSync(buf.slice(nl + 1), { dictionary: dict }).toString('utf8'); };
    assert(/CP\.projectedGuidanceActive true/.test(back(qrlog.pages(bg.events().join('\n'), 'medium', 'nav_probe 0.1.0 events')[0])));
    assert.strictEqual(writes, 0, 'nothing set');
    assert.strictEqual(sent.length, 1, 'only the one press sent anything');
    delete process.env.MGU_SOMEIP_CATALOG;
}

mainTest().then(() => console.log('nav probe: ok'), (e) => { console.error(e); process.exit(1); });
