'use strict';
/**
 * test/idrive_touchpad_test.js - iDrive Touchpad: what a finger on the knob does (touch.js and hand.js on a fake clock: the drags and
 * their directions, the zooms, the map's own buttons in CarPlay, the knob being turned, touch mode on only when allowed and never a
 * fight), main.js with a stand-in car, the drawn pages in both languages, and app.json, the words and the font.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..'), APP = path.join(ROOT, 'apps', 'idrive_touchpad');
const KIT = path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit');
const spec = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
const FILES = fs.readdirSync(APP).filter((f) => /\.js$/.test(f));
const S = fs.mkdtempSync(path.join(os.tmpdir(), 'idtp_'));
process.on('exit', () => fs.rmSync(S, { recursive: true, force: true }));
FILES.forEach((f) => fs.copyFileSync(path.join(APP, f), path.join(S, f)));
fs.cpSync(path.join(KIT, 'runtime'), path.join(S, 'kit'), { recursive: true });
fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__idtp = a; } };\n');
const { createTouch, CARPLAY, BMW_MAP, MAX_ASKS } = require(path.join(S, 'touch'));
const { createHand, MAPS } = require(path.join(S, 'hand'));

let passed = 0;
const tests = [], test = (name, fn) => tests.push([name, fn]);
const flush = () => new Promise((res) => setImmediate(res));
const defaults = () => { const c = {}; spec.settings.forEach((s) => { c[s.key] = s.default; }); return c; };

/** a PDU back to its fingers */
function fingers(b) {
    const d = Buffer.alloc(48);
    for (let w = 0; w < 12; w++) b.copy(d, 4 * w, 20 + 8 * w, 24 + 8 * w);
    return Array.from({ length: d[17] }, (x, i) => ({ x: d.readUInt16BE(18 + 6 * i), y: d.readUInt16BE(20 + 6 * i), ev: d[23 + 6 * i] >> 4, id: d[23 + 6 * i] & 15 }));
}
function rig(cfg, screen) {
    const r = { cfg: Object.assign(defaults(), cfg), screen: screen || 20022, parked: true, sent: [], modes: [], logs: [], flags: [], mode: 3 };
    let t = 1000;
    const timers = [], setT = (fn, ms) => { timers.push({ fn, at: t + ms }); };
    r.hand = createHand({ now: () => t, setTimeout: setT, send: (b) => r.sent.push(fingers(b)), log() {}, middle: () => 960, gain: () => r.cfg.speed / 100, coast: () => r.cfg.glide });
    r.t = createTouch({ now: () => t, setTimeout: setT, hand: r.hand, log: (l) => r.logs.push(l), get: (k) => r.cfg[k], screen: () => r.screen, parked: () => r.parked,
        setMode: (on) => { r.modes.push(on); return r.fail ? Promise.reject(new Error('no')) : Promise.resolve(); }, flag: (on) => r.flags.push(on) });
    r.advance = async (ms) => {
        const end = t + ms;
        for (;;) {
            timers.sort((a, b) => a.at - b.at);
            if (!timers.length || timers[0].at > end) break;
            const q = timers.shift(); t = Math.max(t, q.at); q.fn(); await flush();
        }
        t = end; await flush();
    };
    r.sample = (a, b) => r.t.feed({ statusSystemModeFrontSide: r.mode, touchCoordinatesX1FrontSide: a ? a[0] : 0, touchCoordinatesY1FrontSide: a ? a[1] : 0,
        touchCcoordinatesX2FrontSide: b ? b[0] : 0, touchCoordinatesY2FrontSide: b ? b[1] : 0, touchCoordinatesZ1FrontSide: a ? 1 : 2 });
    /* from -> to in n samples of 20 ms; two fingers when from2 is there; then up */
    r.stroke = async (from, to, from2, to2, keep) => {
        const n = 15, mid = (a, b, i) => a.map((v, k) => Math.round(v + (b[k] - v) * i / n));
        for (let i = 0; i <= n; i++) { r.sample(mid(from, to, i), from2 && mid(from2, to2, i)); await r.advance(20); }
        if (!keep) { r.sample(null); await r.advance(400); }
    };
    r.start = async () => { await r.t.update(); await flush(); r.sample(null); r.sent.length = 0; return r; };
    /* where one finger went on the screen: [dx, dy], and that it came up again */
    r.went = () => {
        const f = [].concat(...r.sent).filter((q) => q.id === 0);
        r.sent.length = 0;
        if (!f.length) return null;
        assert.deepStrictEqual([f[0].ev, f[f.length - 1].ev], [1, 3], 'down first, up last');
        return [f[f.length - 1].x - f[0].x, f[f.length - 1].y - f[0].y];
    };
    /* the presses: every finger down and up on the spot */
    r.presses = () => { const f = [].concat(...r.sent).filter((q) => q.ev === 1).map((q) => [q.x, q.y]); r.sent.length = 0; return f; };
    return r;
}
const RIGHT = [[100, 230], [350, 230]], UP = [[230, 100], [230, 350]];
const at = (p) => [p.x, p.y];

test('one finger, each direction as chosen: BMW\'s menu with the finger, lists as on a phone, both the other way round', async () => {
    const r = await rig().start();
    await r.stroke(...RIGHT); let w = r.went(); assert.ok(w[0] < -200 && Math.abs(w[1]) < 20, 'BMW: the view goes right with the finger: ' + w);
    await r.stroke(...UP); w = r.went(); assert.ok(w[1] < -200 && Math.abs(w[0]) < 20, 'a list as on a phone: ' + w);
    r.cfg.bmwSide = 'reverse'; r.cfg.lists = 'reverse';
    await r.stroke(...RIGHT); assert.ok(r.went()[0] > 200);
    await r.stroke(...UP); assert.ok(r.went()[1] > 200);
    r.screen = CARPLAY;
    await r.stroke(...RIGHT); assert.ok(r.went()[0] > 200, 'CarPlay pages as on a phone');
    r.cfg.pages = 'reverse'; await r.stroke(...RIGHT); assert.ok(r.went()[0] < -200);
    r.cfg.lists = 'phone'; await r.stroke(...UP); assert.ok(r.went()[1] < -200);
    r.screen = BMW_MAP;
    await r.stroke(...RIGHT); assert.ok(r.went()[0] < -200); await r.stroke(...UP); assert.ok(r.went()[1] > 200, 'the map goes with the finger both ways');
    r.cfg.pan = 'reverse'; await r.stroke(...UP); assert.ok(r.went()[1] < -200);
});

test('the switches of BMW, CarPlay and BMW\'s map; a tap, a rest and an unknown screen touch nothing', async () => {
    const r = await rig({ bmw: false, carplay: false, bmwMap: false }).start();
    for (const s of [20022, CARPLAY, BMW_MAP]) { r.screen = s; await r.stroke(...RIGHT); assert.strictEqual(r.went(), null, String(s)); }
    r.screen = BMW_MAP; await r.stroke([200, 230], [100, 230], [260, 230], [360, 230]); assert.strictEqual(r.sent.length, 0, 'no zoom either');
    Object.assign(r.cfg, defaults());
    await r.stroke([200, 200], [210, 205]); assert.strictEqual(r.went(), null);
    r.screen = 0; await r.stroke(...RIGHT); assert.strictEqual(r.went(), null);
    r.screen = 20022; await r.stroke(...RIGHT); assert.ok(r.went());
});

test('the speed and the glide', async () => {
    const dist = async (cfg) => { const r = await rig(Object.assign({ glide: false }, cfg)).start(); await r.stroke([100, 230], [250, 230]); return Math.abs(r.went()[0]); };
    const a = await dist(), b = await dist({ speed: 200 }), c = await dist({ glide: true });
    assert.ok(a > 190 && a < 215, String(a)); assert.ok(b > 1.8 * a, a + ' ' + b); assert.ok(c > a + 20, a + ' ' + c);
});

test('BMW\'s map: two fingers apart or together are two on the screen, also when the second came late; elsewhere a late one is no zoom', async () => {
    const r = await rig({}, BMW_MAP).start();
    await r.stroke([200, 230], [100, 230], [260, 230], [360, 230]);
    assert.ok(r.sent.some((f) => f.length === 2)); const last = r.sent.filter((f) => f.length === 2 && f.every((q) => q.ev === 2)).pop();
    assert.ok(Math.abs(last[0].x - last[1].x) > 300 && r.sent[r.sent.length - 1].length === 0, 'apart, and all up in the end');
    assert.ok(/^finger: zoom 60 > 260, map 20027, \d+ ms$/.test(r.logs[r.logs.length - 1]), r.logs.join('\n'));
    const late = async (s) => { r.screen = s; r.sent.length = 0; await r.stroke([100, 230], [200, 230], null, null, true); await r.stroke([200, 230], [100, 230], [260, 230], [360, 230]); return r.sent.some((f) => f.length === 2 && f.every((q) => q.ev !== 3)); };
    assert.strictEqual(await late(BMW_MAP), true); assert.strictEqual(await late(20022), false);
});

test('CarPlay, two fingers together: the map moves (or it scrolls), and nothing is pressed', async () => {
    const r = await rig({}, CARPLAY).start(), two = () => r.stroke([100, 200], [300, 200], [160, 260], [360, 260]);
    await two(); let w = r.went(); assert.ok(w[0] < -150, 'the view goes with the fingers: ' + w);
    r.cfg.pan = 'reverse'; await two(); assert.ok(r.went()[0] > 150);
    r.cfg.pan = 'finger'; r.cfg.two = 'scroll'; await two(); assert.ok(r.went()[0] > 150, 'like one finger');
    r.cfg.carplay = false; await two(); assert.strictEqual(r.went(), null);
    r.cfg.two = 'map'; await two(); assert.ok(r.went(), 'the map moves with the lists off');
});

test('CarPlay, two fingers apart or together: presses of the chosen map\'s + and -; its mode is opened before and closed after', async () => {
    const r = await rig({}, CARPLAY).start(), W = MAPS.waze, A = MAPS.apple;
    const apart = () => r.stroke([200, 230], [140, 230], [260, 230], [320, 230]), closer = () => r.stroke([140, 230], [200, 230], [320, 230], [260, 230]);
    await apart(); await r.advance(6000);
    assert.deepStrictEqual(r.presses(), [at(W.pan), at(W.plus), at(W.plus), at(W.done)]);
    await closer(); await r.advance(6000);
    assert.deepStrictEqual(r.presses(), [at(W.pan), at(W.minus), at(W.minus), at(W.done)]);
    r.cfg.map = 'apple'; await apart(); await r.advance(6000);
    assert.deepStrictEqual(r.presses(), [at(A.plus), at(A.plus)], 'no mode there');
    r.cfg.map = 'google'; await apart(); r.screen = 20022; await r.advance(6000);
    assert.ok(r.presses().every((q) => q[0] !== MAPS.google.done.x), 'CarPlay left: nothing more is pressed');
    r.screen = CARPLAY; await r.advance(6000); assert.strictEqual(r.sent.length, 0);
});

test('the knob turned or pushed, or another screen: the stroke stops at once and does nothing more', async () => {
    const r = await rig().start(), knob = (n) => r.t.onKnob({ frontRotaryEncoderOperation: n, frontRotaryEncoderPushButton: 'KEINE_BETAETIGUNG', frontRotaryEncoderDeflection: 'MITTELSTELLUNG' });
    knob(1); knob(1);
    await r.stroke([100, 230], [200, 230], null, null, true); assert.ok(r.sent.length); knob(1); r.sent.length = 0;
    await r.stroke([200, 230], [260, 230], null, null, true); assert.ok(r.sent.length, 'the same message again is no turn');
    knob(2); assert.strictEqual(r.sent[r.sent.length - 2][0].ev, 3, 'up at once'); r.sent.length = 0;
    await r.stroke([260, 230], [100, 230]); assert.strictEqual(r.sent.length, 0);
    assert.ok(/^finger: scroll, stopped: the knob was used, bmw 20022, /.test(r.logs.pop()));
    await r.stroke(...RIGHT); assert.ok(r.went(), 'the next one works');
    await r.stroke([100, 230], [200, 230], null, null, true); r.screen = CARPLAY; r.sent.length = 0;
    await r.stroke([200, 230], [400, 230]); assert.ok(r.sent.every((f) => f.every((q) => q.ev === 3)));
});

test('a pad gone quiet: the finger comes up by itself', async () => {
    const r = await rig().start();
    await r.stroke([100, 230], [250, 230], null, null, true); await r.advance(1000);
    assert.ok(r.went()); const n = r.sent.length; await r.advance(5000); assert.strictEqual(r.sent.length, n, 'and nothing runs on');
});

test('touch mode: on only when allowed, off after with every finger up; asked again at most five times, no fight', async () => {
    const r = rig(); r.parked = false;
    await r.t.update(); assert.deepStrictEqual(r.modes, []); await r.stroke(...RIGHT); assert.strictEqual(r.sent.length, 0, 'not in P: nothing');
    r.parked = true; await r.t.update(); await r.t.update(); assert.deepStrictEqual(r.modes, [true]); assert.deepStrictEqual(r.flags, [true]);
    r.sample(null); await r.stroke([100, 230], [250, 230], null, null, true);
    r.parked = false; await r.t.update(); await flush(); assert.deepStrictEqual(r.modes, [true, false]); assert.strictEqual(r.flags.pop(), false);
    assert.ok(r.went(), 'the finger came up'); r.cfg.when = 'always'; await r.t.update(); assert.strictEqual(r.modes.pop(), true);
    r.cfg.enabled = false; await r.t.update(); assert.strictEqual(r.modes.pop(), false); r.cfg.enabled = true; r.modes.length = 0; await r.t.update();
    r.sample(null); r.mode = 1;
    for (let i = 0; i < 100; i++) { r.sample(null); await r.advance(500); }
    assert.strictEqual(r.modes.length, MAX_ASKS); assert.strictEqual(r.logs.filter((l) => l === 'BMW keeps touch mode off').length, 1);
    r.t.onScreen(); r.sample(null); await flush(); assert.strictEqual(r.modes.length, MAX_ASKS + 1, 'once more on another screen');
    r.mode = 3; r.sample(null); await r.advance(12000); r.sample(null); r.mode = 1; r.sample(null); await r.advance(2000); r.sample(null); await flush();
    assert.ok(r.modes.length > MAX_ASKS + 1, 'it held for a while: asked again');
    const f = rig(); f.fail = true; f.t.update(); await flush(); await f.advance(60000); assert.strictEqual(f.modes.length, MAX_ASKS, 'a refusal: a few more tries');
    const o = rig(); o.parked = false; await o.t.off(); assert.deepStrictEqual([o.modes, o.flags], [[false], [true, false]]);
});

const wait = (ms) => new Promise((res) => setTimeout(res, ms));
test('main.js: connects to the car, on in P and standing, off on leaving it, the flag file, the menu and its reset', async () => {
    const h = {}, sets = [], cfg = defaults(), ls = [], data = fs.mkdtempSync(path.join(S, 'data'));
    const settings = { get: (k) => cfg[k], set: (k, v) => { cfg[k] = v; ls.forEach((f) => f(k, v)); }, onChange: (f) => ls.push(f) };
    const signals = { watch: async (i, n, x) => { Object.assign(h, x); return { proxy: { i } }; }, set: async (p, f, v) => { sets.push([p.i, f, v]); } };
    fs.writeFileSync(path.join(data, 'idrive_touchpad-pad.on'), '1');
    require(path.join(S, 'main')); const app = global.__idtp;
    const bg = app.background({ settings, signals, spec, dataDir: data, log: { info() {}, warn(m) { throw new Error(m); }, error() {} } });
    await wait(40);
    const on = () => sets.map((x) => x[2].controlTouchActiveFrontSide), flag = () => fs.existsSync(path.join(data, 'idrive_touchpad-pad.on'));
    assert.deepStrictEqual(on(), ['TOUCH_NICHT_AKTIV'], 'left on by a crash: off'); assert.strictEqual(flag(), false);
    assert.strictEqual(sets[0][1], 'ccsControlTouchCCU');
    h.statusCarSpeed2({ speedVehicleCentreOfGravity: 0 }); h.statusGearboxDrive({ statusActualStageDrive: 1 }); await wait(10);
    assert.strictEqual(on().pop(), 'TOUCH_AKTIV'); assert.ok(flag()); assert.ok(sets[1][2].aliveControlTouchZBEFrontSide !== sets[0][2].aliveControlTouchZBEFrontSide);
    h.currentGraphicalContext({ visibleContext: 21238 });
    h.statusGearboxDrive({ statusActualStageDrive: 4 }); await wait(10); assert.strictEqual(on().pop(), 'TOUCH_NICHT_AKTIV'); assert.strictEqual(flag(), false);
    const texts = {}, clicks = {}, opened = [];
    await app.start({ settings, background: bg, dataDir: data, spec, log: { warn() {} }, loop() {}, theme: () => ({}), canvas: () => ({}),
        ui: { text: async (n, t) => { texts[n] = t; }, visible: async () => {}, open: async (n) => { opened.push(n); }, onClick: (n, fn) => { clicks[n] = fn; }, isVisible: () => false, onVisible() {}, onFocus() {} } });
    assert.strictEqual(texts.STATUS, 'Waits for P');
    cfg.speed = 150; cfg.map = 'apple'; clicks.BTN_RESET(); assert.strictEqual(cfg.speed, 150, 'the first press asks'); clicks.BTN_RESET();
    assert.deepStrictEqual(cfg, defaults());
    fs.writeFileSync(path.join(data, 'idrive_touchpad.log'), '2026-12-31T12:00:00.000Z INFO finger: zoom 100 > 220, carplay 21238, 640 ms\n');
    await clicks.BTN_LOG(); assert.deepStrictEqual(opened, ['LOG']); assert.ok(/finger: zoom/.test(texts.LOG_1));
    spec.screens.forEach((s) => (s.items || []).concat((s.buttons || []).map((b) => ['button', b[0]]), (s.settings || []).filter(Array.isArray)).filter((b) => b[0] === 'button' && /^BTN_/.test(b[1]) && b[1] !== 'BTN_PAGE').forEach((b) => assert.ok(clicks[b[1]], b[1])));
});

const words = JSON.parse(execFileSync('python3', ['-c', 'import sys, json; sys.path.insert(0, "ru"); import app_words as a; print(json.dumps(a.APP_WORDS["idrive_touchpad"]))'], { cwd: ROOT, encoding: 'utf8' }));
const glyphs = new Set();
JSON.parse(fs.readFileSync(path.join(KIT, 'localization', 'fonts', 'cyrillic-ru.json'), 'utf8')).sizes.forEach((s) => Object.keys(s.glyphs).forEach((g) => glyphs.add(Number(g))));

test('the pages: every setting is there once, both languages, inside the picture; the reset asks; the log in Russian', () => {
    const { Recorder } = require(path.join(S, 'kit', 'record')), themes = require(path.join(S, 'kit', 'themes')), i18n = require(path.join(S, 'kit', 'i18n')), D = require(path.join(S, 'draw'));
    const file = path.join(S, 'x.log'), seen = [], text = D.text;
    fs.writeFileSync(file, ['starting idrive_touchpad 0.1.0', 'gear P', 'touch mode on', 'touch mode off failed: x', 'BMW keeps touch mode off', 'the HMI listens for touches: no', 'finger: scroll, stopped: the knob was used, carplay 21238, 300 ms', 'finger: zoom 100 > 200, map 20027, 5 ms', 'all settings reset']
        .map((l) => '2026-12-31T12:00:00.000Z INFO ' + l).join('\n') + '\n');
    let lang = 'en';
    i18n.getLanguage = () => lang; i18n.t = (s) => (lang === 'ru' ? words[s] || s : s);
    D.text = function (cv, s) { seen.push(String(s)); return text.apply(null, arguments); };
    const pages = require(path.join(S, 'pages'));
    ['en', 'ru'].forEach((l) => {
        lang = l; seen.length = 0;
        const cfg = defaults(), state = {}; let resets = 0, sheet = null, keys = [];
        const pg = pages.createPages({ state, later() {}, reset() { resets++; }, logFile: file, ctx: { spec, log: { warn(m) { throw new Error(m); } }, theme: () => themes.theme(),
            settings: { get: (k) => cfg[k], set: (k, v) => { cfg[k] = v; } }, display: { own: () => true, openSheet: (s) => { sheet = s; return true; } } } });
        let targets;
        const draw = () => { const cv = new Recorder(1600, 520, {}); pg.draw(cv); targets = cv.targets; targets.forEach((q) => assert.ok(q.x >= 0 && q.y >= 0 && q.x + q.w <= 1600 && q.y + q.h <= 520, q.key)); return targets.map((q) => q.key); };
        const press = (k) => { draw(); targets.find((q) => q.key === k).run(); };
        pg.tabs().forEach((tab) => { pg.go(tab); keys = keys.concat(draw()); });
        pg.helpers.open('about', 'x'); keys = keys.concat(draw());
        assert.deepStrictEqual(Array.from(new Set(keys.filter((k) => !/^(sec:|reset$)/.test(k)).map((k) => k.replace(/-?1$/, '')))).sort(), spec.settings.map((s) => s.key).sort());
        pg.go('scroll'); press('bmw'); assert.strictEqual(cfg.bmw, false); press('speed1'); assert.strictEqual(cfg.speed, 110); press('speed-1'); assert.strictEqual(cfg.speed, 100);
        press('lists'); assert.ok(sheet); sheet.move(1); sheet.press(); sheet.onClose(); assert.strictEqual(cfg.lists, 'reverse');
        pg.go('settings'); pg.helpers.open('work', 'x'); press('reset'); assert.strictEqual(resets, 0); press('reset'); assert.strictEqual(resets, 1);
        pg.helpers.open('log', 'x'); draw(); press('log:qr'); draw(); pg.close();
        if (l === 'ru') seen.concat(require(path.join(S, 'applog')).rows(file)).forEach((s) => {
            [...s].forEach((ch) => assert.ok(ch.codePointAt(0) < 128 || glyphs.has(ch.codePointAt(0)), 'font: ' + s));
            assert.ok(!/[a-z]{4}/.test(s.replace(/idrive_touchpad|github\.com\S*|Waze|Google Maps|Apple Maps/g, '')), 'left in English: ' + s);
        });
    });
    D.text = text;
});

test('app.json, the Store, the words; closed pages are forgotten; nothing newer than the car\'s Node 8', () => {
    assert.deepStrictEqual([spec.id, spec.title, spec.autostart, spec.settings[1].default], ['idrive_touchpad', 'iDrive Touchpad', true, 'park']);
    const png = fs.readFileSync(path.join(APP, 'icon.png')); assert.deepStrictEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [140, 140]);
    const comp = JSON.parse(fs.readFileSync(path.join(ROOT, 'release', 'extra_components.json'), 'utf8')).components.find((c) => c.id === spec.id);
    assert.strictEqual(comp.title, spec.title); assert.strictEqual(comp.description, spec.description); assert.ok(!/[•а-я]/i.test(spec.description) && spec.description.length < 1000);
    assert.deepStrictEqual(comp.requires, { 'idrive7-renderd': '2.1.7', 'mgu-inputgate': '1.0.0' });
    assert.deepStrictEqual(spec.screens[1].settings.filter((x) => typeof x === 'string'), spec.settings.map((x) => x.key).filter((k) => k !== 'language'));
    const lang = spec.settings.find((s) => s.key === 'language'); assert.deepStrictEqual([lang.default, lang.options.map((q) => q[0])], ['car', ['car', 'ru', 'en']]);
    const shown = [spec.title, spec.description, 'Reset everything', 'Log'];
    spec.screens[2].items.forEach((x) => { if (x[2]) shown.push(x[2]); }); spec.screens[3].buttons.forEach((x) => shown.push(x[1]));
    spec.settings.forEach((s) => { shown.push(s.label); (s.options || []).forEach((q) => { if (/[a-z]/.test(q[1])) shown.push(q[1]); }); });
    shown.forEach((e) => assert.ok(words[e], 'ru: ' + e)); assert.strictEqual(words[spec.title], spec.title);
    ['screen.js', 'draw.js'].forEach((f) => assert.strictEqual(fs.readFileSync(path.join(APP, f), 'utf8'), fs.readFileSync(path.join(ROOT, 'apps', 'auto_drive_mode', f), 'utf8'), f + ' = apps/auto_drive_mode/' + f));
    const main = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
    assert.ok(main.indexOf("process.env.MGU_RENDERER = 'software'") < main.indexOf("require('./kit/mgu')"));
    const used = new Set(), look = (f) => { if (used.has(f)) return; used.add(f); (fs.readFileSync(path.join(APP, f + '.js'), 'utf8').match(/require\('\.\/([a-z]+)'\)/g) || []).forEach((q) => look(/\.\/([a-z]+)/.exec(q)[1])); };
    look('pages'); ['view', 'applog'].forEach((k) => used.delete(k));
    assert.deepStrictEqual(Array.from(used).sort(), main.match(/const PAGE_FILES = \[(.*?)\]/)[1].replace(/['\s]/g, '').split(',').sort());
    FILES.forEach((f) => { const s = fs.readFileSync(path.join(APP, f), 'utf8');
        [/\?\.[a-z([]/i, /\?\?/, /catch \{/, /\{ ?\.\.\.(?!args)/, /\.flat(Map)?\(/, /fromEntries|matchAll|replaceAll|\.at\(/, /[^\w.]\d[\d_]*n\b/].forEach((re) => assert.ok(!re.test(s), f + ' ' + re)); });
});

(async () => {
    for (const [name, fn] of tests) {
        try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
    }
    console.log('idrive touchpad: ' + passed + '/' + tests.length);
    process.exit(process.exitCode || 0);
})();
