'use strict';
/**
 * test/auto_drive_mode_pad_test.js - the touchpad on the knob in Auto Drive Mode X (pad.js, pagepad.js): off after an install nothing of it runs; the switch;
 * MENU held; signs that press a button; the song paused by a tap; the order of the connections at the start. What the finger does is tested in
 * idrive_touchpad_test.js: the files are the same.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..'), APP = path.join(ROOT, 'apps', 'auto_drive_mode'), OLD = path.join(ROOT, 'apps', 'idrive_touchpad');
const KIT = path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit', 'runtime');
const spec = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
const S = fs.mkdtempSync(path.join(os.tmpdir(), 'admx_pad_'));
process.on('exit', () => fs.rmSync(S, { recursive: true, force: true }));
fs.readdirSync(APP).filter((f) => /\.js$/.test(f)).forEach((f) => fs.copyFileSync(path.join(APP, f), path.join(S, f)));
fs.cpSync(KIT, path.join(S, 'kit'), { recursive: true });
fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__admoPad = a; } };\n');
let lang = 'en';
require(path.join(S, 'kit', 'i18n')).getLanguage = () => lang;
require(path.join(S, 'main'));
const PADI = 'de.bmw.infotainment.ControllerElements', GEAR = 'de.bmw.infrastructure.VehicleInformation', CCU = 'de.bmw.infotainment.controlelements.FrontCCU';
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
let passed = 0, failed = 0;
const tests = [], test = (name, fn) => tests.push([name, fn]);

let n = 0;
async function boot(over, o) {
    const cfg = {}, dir = path.join(S, 'data' + (n++)), r = { cfg, dir, h: {}, watched: [], calls: [], log: [], state: {}, app: 'MEDIA' };
    fs.mkdirSync(dir);
    (o && o.signs ? [['auto_drive_mode-pad-signs.json', o.signs]] : []).concat(o && o.flag ? [['auto_drive_mode-pad.on', 1]] : []).forEach((f) => fs.writeFileSync(path.join(dir, f[0]), JSON.stringify(f[1])));
    spec.settings.forEach((s) => { cfg[s.key] = s.default; });
    Object.assign(cfg, over);
    const ls = [], say = (l) => r.log.push(l), log = { info: say, warn: say, error: say, mark: say };
    const proxy = (i, inst) => ({ iface: i, inst, isAvailable: () => true, getValue: async (f) => (f === 'currentGraphicalContext' ? { visibleContext: 20022 } : f === 'currentActiveApplication' ? r.app : f === 'playerState' ? r.state[inst] || 'PLAYER_STATE_STOP' : null) });
    const signals = {
        watch: async (i, inst, x) => { r.watched.push(i.split('.').pop()); await wait(o && o.slow || 0); Object.assign(r.h, x || {}); return { available: true, proxy: proxy(i, inst) }; },
        on: async () => {}, proxy: async (i, inst) => proxy(i, inst),
        set: async (p, f, v) => { r.calls.push(f + ' ' + (v && v.controlTouchActiveFrontSide)); return {}; },
        call: async (p, m, a) => { r.calls.push(m === 'sendButtonEvent' ? p.inst + ' ' + a.button + ' ' + a.action : m + ' ' + (a.url !== undefined ? a.url : a.context ? a.context.visibleContext : '')); return m === 'requestGraphicalContext' ? { errorCode: 'OK' } : {}; },
    };
    r.set = (k, v) => { cfg[k] = v; ls.slice().forEach((f) => f(k, v)); };
    const before = process.env.MGU_NBG_GATE; process.env.MGU_NBG_GATE = path.join(dir, 'gate');
    r.ctx = { settings: { get: (k) => cfg[k], set: r.set, onChange: (f) => ls.push(f) }, signals, spec, dataDir: dir, log };
    r.bg = global.__admoPad.background(r.ctx);
    if (before === undefined) delete process.env.MGU_NBG_GATE; else process.env.MGU_NBG_GATE = before;
    await wait(o && o.slow ? 0 : 60);
    r.front = (c) => r.h.currentGraphicalContext({ visibleContext: c });
    r.pad = (a, b) => r.h.ZBETouchFrontSide({ statusSystemModeFrontSide: 3, touchCoordinatesX1FrontSide: a ? a[0] : 0, touchCoordinatesY1FrontSide: a ? a[1] : 0, touchCcoordinatesX2FrontSide: b ? b[0] : 0, touchCoordinatesY2FrontSide: b ? b[1] : 0, touchCoordinatesZ1FrontSide: a ? 1 : 2 });
    r.touch = () => r.calls.filter((c) => /TouchCCU/.test(c)).map((c) => c.split(' ')[1]);
    return r;
}

test('the files of the touchpad are those of iDrive Touchpad', () => {
    ['touch.js', 'hand.js', 'signs.js', 'actions.js', 'knob.js', 'overlay.js', 'padlog.js', 'pageparts.js', 'pagescroll.js', 'pagemaps.js', 'pagesigns.js'].forEach((f) => assert.strictEqual(fs.readFileSync(path.join(APP, f), 'utf8'), fs.readFileSync(path.join(OLD, f), 'utf8'), f));
    ['pad.js'].forEach((f) => { const s = fs.readFileSync(path.join(APP, f), 'utf8'); [/\?\.[a-z([]/i, /\?\?/, /catch \{/, /\{ ?\.\.\.(?!args)/, /\.flat(Map)?\(/, /fromEntries|matchAll|replaceAll|\.at\(/].forEach((re) => assert.ok(!re.test(s), f + ' ' + re)); });
});

test('off after an install: no module of it loaded, nothing connected, nothing asked of the car; the gate rests too', async () => {
    const r = await boot({});
    assert.ok(r.watched.indexOf('ControllerElements') < 0 && r.watched.indexOf('VehicleInformation') < 0);
    ['touch', 'hand', 'signs', 'actions', 'knob', 'overlay', 'pagepad', 'pageparts'].forEach((f) => assert.ok(!require.cache[fs.realpathSync(path.join(S, f + '.js'))], f));
    r.front(21238); r.h.statusCarSpeed2({ speedVehicleCentreOfGravity: 0 }); r.h.entryButtonSetup(15);
    assert.strictEqual(r.bg.pad.parts(), null); assert.deepStrictEqual(r.calls, []);
    assert.ok(!fs.existsSync(path.join(r.dir, 'gate')));
});

test('switched on in P: two connections, touch mode on; off again: BMW has the pad, once more on; the last values are known', async () => {
    const r = await boot({}); r.front(21238);
    r.set('pad', true); await wait(60);
    assert.deepStrictEqual(r.watched.slice(-2), ['ControllerElements', 'VehicleInformation']); assert.deepStrictEqual(r.touch(), [], 'the gear is not known yet');
    r.h.statusGearboxDrive({ statusActualStageDrive: 1 }); await wait(20); assert.deepStrictEqual(r.touch(), ['TOUCH_AKTIV']);
    assert.ok(fs.existsSync(path.join(r.dir, 'auto_drive_mode-pad.on')));
    r.set('pad', false); await wait(20); assert.deepStrictEqual(r.touch(), ['TOUCH_AKTIV', 'TOUCH_NICHT_AKTIV']); assert.ok(!fs.existsSync(path.join(r.dir, 'auto_drive_mode-pad.on')));
    const k = r.watched.length; r.set('pad', true); await wait(30); assert.strictEqual(r.touch().length, 3); assert.strictEqual(r.watched.length, k, 'connected once');
    r.h.statusGearboxDrive({ statusActualStageDrive: 4 }); await wait(20); assert.strictEqual(r.touch().pop(), 'TOUCH_NICHT_AKTIV', 'D: off'); r.set('when', 'always'); await wait(20); assert.strictEqual(r.touch().pop(), 'TOUCH_AKTIV'); r.set('pad', false);
    const b = await boot({}, { flag: true }); await wait(60); assert.deepStrictEqual(b.touch(), ['TOUCH_NICHT_AKTIV'], 'left on by a start that ended badly');
});

test('MENU held 25 s switches the touchpad off, also with the buttons of the app off; its settings and signs stay', async () => {
    const { createPad } = require(path.join(S, 'pad')), cfg = { pad: true, signMs: 300, when: 'always' }, sent = [];
    let pad = null;
    const settings = { get: (k) => cfg[k], set: (k, v) => { cfg[k] = v; pad.changed(); } };
    pad = createPad({ settings, name: 'x', dataDir: S, menuMs: 60, log: { info() {}, warn() {} }, signals: { watch: async () => ({}), set: async (p, f, v) => { sent.push(v.controlTouchActiveFrontSide); }, call: async () => ({}) } });
    pad.use({ ccu: { proxy: {} } }); pad.start(); await wait(30); assert.deepStrictEqual(sent, ['TOUCH_AKTIV']);
    const b = (x) => pad.onButtons({ frontOperationButton1: x });
    b('KEINE_BETAETIGUNG'); b('TASTE_KURZ_GEDRUECKT'); await wait(20); b('KEINE_BETAETIGUNG'); await wait(80); assert.strictEqual(cfg.pad, true, 'let go before');
    b('TASTE_KURZ_GEDRUECKT'); b('TASTE_LANG_GEDRUECKT'); await wait(90); assert.deepStrictEqual(cfg, { pad: false, signMs: 300, when: 'always' }); assert.deepStrictEqual(sent, ['TOUCH_AKTIV', 'TOUCH_NICHT_AKTIV']);
    const m = fs.readFileSync(path.join(APP, 'main.js'), 'utf8'); assert.ok(/first\('buttons', \(v\) => \{ pad\.onButtons\(v\); if \(keysOn\(\)\)/.test(m) && !/menuMs/.test(m), '25 s in the app, and not behind the switch of the buttons');
});

test('a sign for a button: what the app has for that button, else BMW\'s own; the next and the previous track', async () => {
    const { createActions, KEYS, ACTS, name } = require(path.join(S, 'actions'));
    let asked = []; const a = createActions({ log() {}, phone: () => true, key: async (k, s) => { asked.push([k, s]); }, track: async (t) => { asked.push(t); } });
    for (const k of Object.keys(KEYS).concat('next', 'prev')) { assert.strictEqual(await a.open(k), 'ok'); assert.ok(ACTS.some((x) => x[0] === k)); }
    assert.deepStrictEqual(asked, [['menu', 'home'], ['map', 'bmwmap'], ['nav', 'bmwmap'], ['media', 'media'], ['com', 'com'], 'next', 'prev']);
    assert.strictEqual(a.title('bmap', (e, r) => r), 'Кнопка MAP'); assert.strictEqual(name('next', (e) => e), 'Next track');
    const r = await boot({ keys: true, navCarplay: 'cpmaps', comPress: 'sport', mediaPress: 'next' }); r.h.entryButtonSetup(15); r.state.CarPlayMedia = 'PLAYER_STATE_PLAY';
    const B = r.bg.buttons || null; assert.ok(B, 'the background gives its buttons');
    assert.strictEqual((await B.press('nav')).did, 'cpmaps'); assert.strictEqual((await B.press('com')).did, 'sport'); assert.strictEqual((await B.press('media')).did, 'next');
    assert.deepStrictEqual(r.calls, ['requestProjectedScreen maps:', 'requestGraphicalContext 21093', 'CarPlayMedia ITEM_NEXT PRESS', 'CarPlayMedia ITEM_NEXT RELEASE']);
    assert.strictEqual((await B.press('map')).did, 'bmw'); assert.strictEqual((await B.press('menu')).did, 'bmw'); r.set('keys', false); assert.strictEqual((await B.press('nav')).did, 'bmw', 'the buttons switched off'); assert.strictEqual(r.calls.length, 4);
    // no service here: the press is not written, BMW's screen comes by its number
    const { createKnob } = require(path.join(S, 'knob')); let out = '', wrote = [];
    const k = createKnob({ write: (f, t) => wrote.push(f.split('/').pop() + ' ' + t), tail: () => out, setTimeout: (f) => f(), now: () => 1798700000000, log() {} });
    out = '1798700000040 button: nav pressed for the app\n'; assert.strictEqual(await k.key('nav'), true); assert.strictEqual(await k.key('map'), false, 'another button'); out = '1798700000040 button: nav not pressed, a button is held\n'; assert.strictEqual(await k.key('nav'), false);
    out = ''; assert.strictEqual(await k.key('com'), false); assert.deepStrictEqual(wrote, ['key nav', 'key map', 'key nav', 'key com']);
});

test('a tap with two fingers in BMW\'s music pauses the song, the next one starts it again; elsewhere, or with the radio, nothing', async () => {
    const r = await boot({ pad: true, when: 'always' }), P = 'ExternalDeviceUsbFrontA', two = (b) => [P + ' ' + b + ' PRESS', P + ' ' + b + ' RELEASE'];
    r.h.ZBETouchFrontSide && r.front(20014); r.pad(null); r.calls.length = 0;
    const tap = async (ms) => { r.calls.length = 0; for (let i = 0; i < 5; i++) { r.pad([150, 230], [300, 230]); await wait(20); } r.pad(null); await wait(ms || 1500); return r.calls.slice(); };
    // what the player does with a button: { button: the state it brings }
    let does = { PAUSE: 'PLAYER_STATE_PAUSE', PLAY: 'PLAYER_STATE_PLAY' }; const push = r.calls.push; r.calls.push = function (l) { const b = /(\S+) PRESS$/.exec(l); if (b && does[b[1]]) r.state[P] = does[b[1]]; return push.call(this, l); };
    r.state[P] = 'PLAYER_STATE_PLAY'; assert.deepStrictEqual(await tap(), two('PAUSE'));
    assert.deepStrictEqual(await tap(), two('PLAY'));
    r.state[P] = 'PLAYER_STATE_PAUSE'; assert.deepStrictEqual(await tap(), two('PLAY'), 'paused by somebody else: on again');
    r.state[P] = 'PLAYER_STATE_STOP'; assert.deepStrictEqual(await tap(), [], 'the radio');
    // the owner's USB player: PAUSE is taken and nothing happens; what works is asked first the next time
    does = { STOP: 'PLAYER_STATE_STOP', PLAY: 'PLAYER_STATE_PLAY' }; r.state[P] = 'PLAYER_STATE_PLAY';
    assert.deepStrictEqual(await tap(4500), [].concat(two('PAUSE'), two('PLAY'), two('STOP'))); assert.deepStrictEqual(await tap(), two('PLAY')); assert.deepStrictEqual(await tap(), two('STOP'));
    does = {}; r.state[P] = 'PLAYER_STATE_PLAY'; await tap(4500); assert.ok(r.log.some((l) => /does not listen/.test(l))); does = { PAUSE: 'PLAYER_STATE_PAUSE' };
    r.state[P] = 'PLAYER_STATE_PLAY'; r.app = 'NAVIGATION'; assert.deepStrictEqual(await tap(), [], 'no music on the screen'); r.front(20032); assert.deepStrictEqual((await tap(4500)).slice(-2), two('PAUSE'), 'the MEDIA menu');
    r.set('tap2', 'off'); assert.deepStrictEqual(await tap(), []); r.set('pad', false);
});

test('the order at the start: the keys first, then speed, mode and state; the car\'s language after them', async () => {
    const r = await boot({}, { slow: 30 }); let lng = false; r.ctx.languageAfter.then(() => { lng = r.watched.length; });
    await wait(400); assert.deepStrictEqual(r.watched.slice(0, 4), ['FrontCCU', 'Vehicle2', 'FES', 'VehicleCondition']); assert.ok(lng >= 4 && lng <= 5, String(lng));
    assert.ok(/then\(\(\) => ctx\.languageAfter\)/.test(fs.readFileSync(path.join(ROOT, 'ru', 'auto_language', 'auto-language.js'), 'utf8')));
});

test('the gate: a timer only while a button can want something', () => {
    const { createGate } = require(path.join(S, 'gate')); let timers = [], words = [], rest = true, wrote = 0;
    const g = createGate({ words: () => words, rest: () => rest, write: () => { wrote++; }, touch() {}, setTimeout: (f) => { timers.push(f); return {}; }, log() {} }), step = () => { const t = timers; timers = []; t.forEach((f) => f()); };
    g.start(); assert.strictEqual(timers.length, 0); rest = false; g.start(); assert.strictEqual(timers.length, 1, 'no iPhone yet: looked at'); g.start(); assert.strictEqual(timers.length, 1);
    words = ['nav']; step(); assert.strictEqual(wrote, 1); rest = true; step(); assert.strictEqual(timers.length, 1, 'words are still there'); words = []; step(); assert.strictEqual(timers.length, 0);
});

test('the page: off, the tab is gone and its switch is in Settings; on, the three sections, every setting once, in both languages and inside the picture', () => {
    const { Recorder } = require(path.join(S, 'kit', 'record')), { createPages } = require(path.join(S, 'pages')), themes = require(path.join(S, 'kit', 'themes'));
    const cfg = {}; spec.settings.forEach((s) => { cfg[s.key] = s.default; });
    const parts = { signs: { list: () => [{ act: 'waze', draws: [[[0, 0], [0.3, 0.3]]] }, { act: 'bmap', draws: [[[0, 0], [0.3, 0.3]]] }], full: () => false, check() {}, add() {}, remove() {}, setAct() {} }, touch: { on: () => true, record() {} }, note() {} };
    const d = { focusKey: null, sheet: null, own: () => true, openSheet: () => true }, state = { tab: 'pad' };
    const ctx = { spec, display: d, theme: () => themes.theme('mtricolour'), settings: { get: (k) => cfg[k], set: (k, v) => { cfg[k] = v; } }, log: { info() {}, warn() {} } };
    const pages = createPages({ ctx, state, later() {}, reset() {}, logFile: '/dev/null', pad: { parts: () => (cfg.pad ? parts : null) } });
    const draw = () => { const cv = new Recorder(1600, 520, {}); pages.draw(cv); const t = cv.targets || []; return t.map ? t.map((x) => x.key) : []; };
    for (lang of ['en', 'ru']) {
        // off: no tab, as with the buttons; switched on in Settings the tab is there, switched off on its own page Settings are open at the switch
        cfg.pad = false; state.tab = 'settings'; state.section = 'mode'; assert.deepStrictEqual(pages.tabs(), ['modes', 'settings']); state.tab = 'pad'; let k = draw(); assert.strictEqual(state.tab, 'settings');
        state.section = 'pad'; k = draw(); assert.ok(k.indexOf('pad') >= 0 && k.indexOf('when') >= 0 && !k.some((x) => /^pad:/.test(x)));
        const press = (key) => { const cv = new Recorder(1600, 520, {}); pages.draw(cv); cv.targets.find((x) => x.key === key).run(); pages.setting(key); };
        press('pad'); assert.deepStrictEqual([cfg.pad, pages.tabs().join()], [true, 'modes,pad,settings']); assert.strictEqual(state.tab, 'settings', 'nothing jumps');
        state.tab = 'pad'; state.section = 'mode'; d.focusKey = 'tgt:pad'; press('pad'); assert.deepStrictEqual([cfg.pad, state.tab, state.section, d.focusKey], [false, 'settings', 'pad', 'tgt:pad']); d.focusKey = null;
        cfg.pad = true; state.tab = 'pad'; ['padScroll', 'padMaps', 'signs'].forEach((x, n) => { state.pad = ['scroll', 'maps', 'signs'][n]; press(x); assert.strictEqual(cfg[x], false); assert.strictEqual(state.tab, 'pad', 'one part off: the tab stays'); cfg[x] = true; });
        cfg.pad = false; pages.setting('pad'); assert.strictEqual(state.tab, 'settings', 'MENU held 25 s with the page open'); state.tab = 'pad';
        cfg.pad = true; let all = [];
        ['scroll', 'maps', 'signs'].forEach((s) => { state.pad = s; k = draw(); assert.ok(k.indexOf('pad') >= 0 && ['pad:scroll', 'pad:maps', 'pad:signs'].every((x) => k.indexOf(x) >= 0), s); all = all.concat(k); });
        ['bmwLists', 'cpPages', 'cpIcons', 'lists', 'pages', 'speed', 'glide', 'bmwMap', 'map', 'pan', 'tap2', 'signMap', 'signs', 'signMs', 'signPlace'].forEach((x) => assert.ok(all.some((q) => q === x || (q || '').indexOf(x) === 0), lang + ' ' + x));
    }
    lang = 'en';
});

(async () => {
    for (const t of tests) { try { await t[1](); passed++; console.log('ok   ' + t[0]); } catch (e) { failed++; console.error('FAIL ' + t[0] + '\n' + (e && e.stack || e)); } }
    console.log('auto drive mode x, touchpad: ' + passed + '/' + tests.length);
    process.exit(failed ? 1 : 0);
})();
