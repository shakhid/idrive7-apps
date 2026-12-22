'use strict';
/**
 * test/idrive_buttons_test.js - iDrive Buttons: NAV / MAP open CarPlay. The logic on a fake clock (short presses
 * only, on the release; long ones left to the car; one more request when the car takes its map back; each key's setting, the delay, CarPlay that kept the screen, a burst of presses, a refusal), main.js with a
 * stand-in car (the one request, its url), and app.json, the words and the font.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'apps', 'idrive_buttons');
const logic = require(path.join(APP, 'logic.js'));
const view = require(path.join(APP, 'view.js'));
const spec = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));

let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const IDLE = 'KEINE_BETAETIGUNG', SHORT = 'TASTE_KURZ_GEDRUECKT', LONG = 'TASTE_LANG_GEDRUECKT';
const keys = (over) => Object.assign({ frontOperationButton1: IDLE, frontOperationButton2: IDLE, frontOperationButton3: IDLE, frontOperationButton4: IDLE,
    frontOperationButton5: IDLE, frontOperationButton6: IDLE, frontOperationButton7: IDLE, frontOperationButton8: 'SIGNAL_UNBEFUELLT' }, over || {});
const NAV = (s) => keys({ frontOperationButton6: s || SHORT }), MAP = (s) => keys({ frontOperationButton7: s || SHORT }), MENU = () => keys({ frontOperationButton1: SHORT });

/* a controller on a fake clock: asks = the requests sent; reply = what the car answers. The requests repeated by the clock
 * (BLIND_MS) are left out unless blind is set: they have a test of their own, and more in auto_drive_mode_test.js */
function rig(cfg, reply, blind) {
    const c = Object.assign({ enabled: true, nav: true, map: true, delay: 300 }, cfg);
    let t = 1000000;
    const timers = [], asks = [];
    const r = { asks, cfg: c, reply: reply || (() => Promise.resolve({ RequestProjectedScreenError: 'NO_ERROR' })) };
    r.c = logic.createController({
        get: (k) => c[k], now: () => t, log: () => {},
        setTimeout: (fn, ms) => { const x = { fn, at: t + ms, live: blind || logic.BLIND_MS.indexOf(ms) < 0 }; timers.push(x); return x; },
        clearTimeout: (x) => { if (x) x.live = false; },
        request: () => { asks.push(t); return r.reply(); },
    });
    r.advance = async (ms) => {
        const end = t + ms;
        for (;;) {
            const due = timers.filter((x) => x.live && x.at <= end).sort((a, b) => a.at - b.at)[0];
            if (!due) break;
            t = due.at; due.live = false; due.fn();
            await new Promise((res) => setImmediate(res));
        }
        t = end;
        await new Promise((res) => setImmediate(res));
    };
    r.press = async (v) => { r.c.onButtons(v); await r.advance(150); r.c.onButtons(keys()); };
    return r;
}

test('a short NAV or MAP press asks CarPlay once, on the release (after the delay); MENU and others do not', async () => {
    const r = rig({ delay: 0 });
    r.c.onButtons(keys());
    r.c.onButtons(NAV());
    await r.advance(500);
    assert.strictEqual(r.asks.length, 0, 'not while the key is down');
    r.c.onButtons(NAV());                 // the same state again: still down
    await r.advance(100);
    assert.strictEqual(r.asks.length, 0);
    r.c.onButtons(keys());                // let go after 0.6 s: a short press
    await r.advance(0);
    assert.strictEqual(r.asks.length, 1, 'at once on the release');
    r.c.onButtons(keys());                // idle again: nothing
    await r.advance(2000);
    assert.strictEqual(r.asks.length, 1);
    await r.press(MENU());
    await r.advance(2000);
    assert.strictEqual(r.asks.length, 1, 'MENU leaves it');
    await r.press(MAP());
    await r.advance(10);
    assert.strictEqual(r.asks.length, 2, 'MAP too');
    const st = r.c.status();
    assert.strictEqual(st.last.key, 'map');
    assert.strictEqual(st.last.result, 'ok');
    const q = rig({ delay: 300 });
    await q.press(NAV());
    await q.advance(299);
    assert.strictEqual(q.asks.length, 0, 'the delay counts from the release');
    await q.advance(1);
    assert.strictEqual(q.asks.length, 1);
});

test('a long press is left to the car (BMW navigation): held past 0.7 s, or reported long', async () => {
    const r = rig({ delay: 0 });
    r.c.onButtons(NAV());
    await r.advance(logic.LONG_MS);
    r.c.onButtons(keys());
    await r.advance(2000);
    assert.strictEqual(r.asks.length, 0, 'held 0.7 s');
    r.c.onButtons(NAV());
    await r.advance(300);
    r.c.onButtons(NAV(LONG));
    await r.advance(100);
    r.c.onButtons(keys());
    await r.advance(2000);
    assert.strictEqual(r.asks.length, 0, 'TASTE_LANG_GEDRUECKT');
    r.c.onButtons(NAV(LONG));             // long from the start, let go: still long
    r.c.onButtons(keys());
    await r.advance(2000);
    assert.strictEqual(r.asks.length, 0);
    r.c.onButtons(keys());                // a release with no press seen (the app started with the key down)
    await r.advance(2000);
    assert.strictEqual(r.asks.length, 0);
    await r.press(NAV());                 // and a short press after all that works
    await r.advance(10);
    assert.strictEqual(r.asks.length, 1);
});

test('with "hold" off CarPlay opens on the press, held or not (more in auto_drive_mode_test.js); a key switched off stays BMW\'s', async () => {
    assert.strictEqual(spec.settings.find((x) => x.key === 'hold').default, true, 'as before by default');
    const r = rig({ delay: 0, hold: false, map: false });
    r.c.onButtons(NAV());
    await r.advance(0);
    assert.strictEqual(r.asks.length, 1, 'the key still down');
    await r.advance(2000);
    r.c.onButtons(NAV(LONG));
    await r.advance(1000);
    r.c.onButtons(keys());
    await r.advance(10);
    assert.strictEqual(r.asks.length, 1, 'nothing more on the release');
    await r.advance(2000);
    r.c.onButtons(MAP());
    await r.advance(1000);
    r.c.onButtons(keys());
    await r.advance(10);
    assert.strictEqual(r.asks.length, 1, 'MAP is off');
});

test('each key and the whole app can be switched off; the delay is the setting', async () => {
    const r = rig({ map: false, delay: 0 });
    await r.press(MAP());
    await r.advance(1000);
    assert.strictEqual(r.asks.length, 0, 'MAP off');
    await r.press(NAV());
    await r.advance(0);
    assert.strictEqual(r.asks.length, 1, 'NAV on, no delay');
    r.cfg.enabled = false;
    await r.advance(2000);
    await r.press(NAV());
    await r.advance(1000);
    assert.strictEqual(r.asks.length, 1, 'all off');
    assert.strictEqual(spec.settings.find((x) => x.key === 'delay').default, 0, 'no delay by default');
});

test('CarPlay is asked for again by the clock after a press, once more while the map stays; not after a refusal or another key', async () => {
    const n = logic.BLIND_MS.length, end = 3000;
    const a = rig({ delay: 0 }, null, true);
    a.c.onScreen('PROJECTED'); await a.advance(5000);
    await a.press(NAV()); await a.advance(end);
    assert.strictEqual(a.asks.length, n - 1, 'CarPlay kept the screen, as far as the car says');
    a.c.onButtons(NAV()); a.c.onScreen('NATIVE'); await a.advance(150); a.c.onButtons(keys()); await a.advance(end);
    assert.strictEqual(a.asks.length, n - 1 + 1 + n, 'the map was reported and stayed: at once and every time');
    const b = rig({ delay: 0 }, () => Promise.resolve({ RequestProjectedScreenError: 'NOT_CONNECTED' }), true);
    await b.press(NAV()); await b.advance(end);
    assert.strictEqual(b.asks.length, 1, 'refused');
    const c = rig({ delay: 0 }, null, true);
    await c.press(NAV()); await c.advance(10); await c.press(MENU()); await c.advance(end);
    assert.strictEqual(c.asks.length, 1, 'MENU');
});

test('CarPlay that kept the screen is not asked again; one that lost it to the press is', async () => {
    const r = rig({ delay: 0 });
    r.c.onScreen({ screenOwner: 'PROJECTED' });
    await r.advance(5000);
    await r.press(NAV());
    await r.advance(500);
    assert.strictEqual(r.asks.length, 0, 'CarPlay stayed');
    assert.strictEqual(r.c.status().last.result, 'shown');
    await r.advance(5000);
    r.c.onButtons(NAV());
    await r.advance(100);
    r.c.onScreen({ screenOwner: 'NATIVE' });           // the HMI opened its map for the press
    await r.advance(100);
    r.c.onButtons(keys());
    await r.advance(10);
    assert.strictEqual(r.asks.length, 1, 'asked back');
    r.c.onScreen('PROJECTED');
    assert.strictEqual(r.c.status().owner, 'PROJECTED', 'the bare value too');
    r.c.onScreen({ screenOwner: 'x' });
    assert.strictEqual(r.c.status().owner, 'PROJECTED', 'nonsense ignored');
});

test('the car takes its map back right after the request: asked once more, only once and only soon', async () => {
    const r = rig({ delay: 0 });
    await r.press(NAV());
    await r.advance(10);
    assert.strictEqual(r.asks.length, 1);
    r.c.onScreen('PROJECTED');
    await r.advance(200);
    r.c.onScreen('NATIVE');                            // the HMI's late switch to its map
    await r.advance(10);
    assert.strictEqual(r.asks.length, 2, 'once more');
    r.c.onScreen('PROJECTED');
    await r.advance(200);
    r.c.onScreen('NATIVE');
    await r.advance(10);
    assert.strictEqual(r.asks.length, 2, 'only once');
    await r.advance(5000);
    await r.press(MAP());
    await r.advance(logic.RETRY_MS + 100);
    r.c.onScreen('NATIVE');                            // the driver went to BMW's screens later
    await r.advance(10);
    assert.strictEqual(r.asks.length, 3, 'not after the window');
    await r.advance(5000);
    r.reply = () => Promise.resolve({ RequestProjectedScreenError: 'INVALID_ARGUMENT' });
    await r.press(NAV());
    await r.advance(10);
    r.c.onScreen('NATIVE');
    await r.advance(10);
    assert.strictEqual(r.asks.length, 4, 'a refusal is not asked again');
});

test('a burst of presses asks once; a refusal or an error is shown, not retried', async () => {
    const r = rig();
    for (let i = 0; i < 4; i++) await r.press(i % 2 ? MAP() : NAV());
    await r.advance(400);
    assert.strictEqual(r.asks.length, 1, 'the last press, once');
    await r.advance(2000);
    r.reply = () => Promise.resolve({ RequestProjectedScreenError: 'INVALID_ARGUMENT' });
    await r.press(NAV());
    await r.advance(400);
    assert.strictEqual(r.asks.length, 2);
    assert.strictEqual(r.c.status().last.result, 'refused');
    await r.advance(2000);
    r.reply = () => Promise.reject(new Error('timeout'));
    await r.press(NAV());
    await r.advance(400);
    assert.strictEqual(r.asks.length, 3);
    assert.strictEqual(r.c.status().last.result, 'error');
    assert.strictEqual(r.c.status().error, 'timeout');
    assert.strictEqual(r.asks.length, 3, 'not retried');
    r.c.onButtons(null);
    r.c.onButtons('x');
});

test('MENU held long enough asks for Apps once, while still down; short presses, the setting off and errors do nothing more', async () => {
    const { createMenuHold, HOLD_MS } = require(path.join(APP, 'menu.js'));
    const cfg = { menu: true }, log = [];
    let asks = 0, timer = null, reply = () => Promise.resolve({ errorCode: 'OK' });
    const m = createMenuHold({ get: (k) => cfg[k], log: (l) => log.push(l), request: () => { asks++; return reply(); },
        setTimeout: (fn, ms) => { assert.strictEqual(ms, HOLD_MS); timer = fn; return 1; }, clearTimeout: () => { timer = null; } });
    const fire = async () => { const f = timer; timer = null; if (f) f(); await new Promise((res) => setImmediate(res)); };
    m.onButtons(MENU()); m.onButtons(keys());
    assert.strictEqual(timer, null, 'a short press');
    m.onButtons(MENU()); await fire();
    assert.strictEqual(asks, 1, 'still down');
    m.onButtons(keys({ frontOperationButton1: LONG }));
    assert.strictEqual(timer, null, 'the car says long: the same hold');
    m.onButtons(keys());
    m.onButtons(NAV()); m.onButtons(keys());
    assert.strictEqual(timer, null, 'not for another key');
    m.onButtons(MENU()); cfg.enabled = false; await fire();
    assert.strictEqual(asks, 1, 'the whole app off');
    m.onButtons(keys()); cfg.enabled = true; reply = () => Promise.reject(new Error('timeout'));
    m.onButtons(MENU()); await fire(); m.onButtons(keys());
    assert.strictEqual(asks, 2);
    assert(/Apps asked, "OK"/.test(log[0]) && /timeout/.test(log[1]), log.join());
    m.onButtons(null);
});

test('the screen lines', () => {
    assert.deepStrictEqual(view.statusLines({ on: false, nav: true, map: true, last: null }), ['Off']);
    assert.strictEqual(view.statusLines({ on: true, nav: true, map: false, last: null })[0], 'On: NAV open CarPlay');
    assert.strictEqual(view.statusLines({ on: true, nav: false, map: false, last: null })[0], 'NAV and MAP both off');
    assert.deepStrictEqual(view.statusLines({ on: true, nav: true, map: true, last: { key: 'map', at: 0, result: 'ok' } }), ['On: NAV, MAP open CarPlay'], 'no last-switch line');
    assert.strictEqual(view.statusLines({ on: true, nav: true, map: true, menu: true })[0], 'On: NAV, MAP open CarPlay, MENU held opens Apps');
    assert.strictEqual(view.statusLines({ on: true, nav: false, map: false, menu: true })[0], 'On: MENU held opens Apps');
    assert.deepStrictEqual(spec.screens[0].items.map((x) => x[1]), ['STATUS'], 'one line on the screen');
});

test('main.js: background wiring, the one request and its url', async () => {
    const os = require('os');
    const S = fs.mkdtempSync(path.join(os.tmpdir(), 'idbt_'));
    for (const f of fs.readdirSync(APP)) fs.copyFileSync(path.join(APP, f), path.join(S, f));
    fs.mkdirSync(path.join(S, 'kit'));
    fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__idbt = a; } };\n');
    require(path.join(S, 'main'));
    const app = global.__idbt;
    const handlers = {}, calls = [], on = {};
    const signals = {
        watch: async (iface, inst, h) => { Object.assign(handlers, h); return { available: true, proxy: { iface, inst } }; },
        on: async (p, name, fn) => { on[name] = fn; },
        call: async (p, m, args) => { calls.push([p.iface, p.inst, m, args]); return { RequestProjectedScreenError: 'NO_ERROR' }; },
        set: () => { throw new Error('nothing is set'); },
    };
    const cfg = { enabled: true, nav: true, map: true, delay: 0 };
    const bg = app.background({ settings: { get: (k) => cfg[k], onChange() {} }, signals, spec, log: { info() {}, warn() {}, error() {} } });
    await new Promise((res) => setTimeout(res, 20));
    assert.ok(handlers.statusPushButtonsState && on.onScreenChange, 'keys and the screen owner');
    handlers.statusPushButtonsState(NAV());
    await new Promise((res) => setTimeout(res, 20));
    assert.deepStrictEqual(calls, [], 'not while the key is down');
    handlers.statusPushButtonsState(keys());
    await new Promise((res) => setTimeout(res, 20));
    assert.deepStrictEqual(calls, [['de.bmw.infotainment.a4a.carplay.CarPlayManager', 'CarPlayManagerInst1', 'requestProjectedScreen', { url: '' }]]);
    const texts = {}, clicks = {};
    await app.start({ ui: { text: async (n, s) => { texts[n] = s; }, isVisible: () => true, onClick: (n, fn) => { clicks[n] = fn; }, open: (n) => { clicks.opened = n; }, onVisible: (fn) => { clicks.visible = fn; } }, background: bg, settings: { onChange() {} } });
    assert(/^On: NAV, MAP open CarPlay$/.test(texts.STATUS) && !('LAST' in texts), JSON.stringify(texts));
    clicks.BTN_CHECK(); clicks.visible('CHECK', true);
    assert.strictEqual(clicks.opened, 'CHECK');
    assert(/^1 NAV was \? \| ask \d+ ok/.test(texts.CHECK_1), JSON.stringify(texts));
    assert.strictEqual(spec.screens[1].items.length, 7);
    assert.deepStrictEqual(spec.screens[0].settings.filter((x) => typeof x === 'string'), spec.settings.map((x) => x.key), 'every setting is in the menu');
    calls.length = 0;
    const holdMenu = async () => { handlers.statusPushButtonsState(MENU()); await new Promise((res) => setTimeout(res, 760)); handlers.statusPushButtonsState(keys()); };
    await holdMenu();
    assert.deepStrictEqual(calls, [], 'off by default');
    cfg.menu = true;
    await holdMenu();
    assert.deepStrictEqual(calls, [['de.bmw.infotainment.hmi.hmicontrol.HMIControl', 'HMI_CID', 'requestGraphicalContext', { initiator: 'SPEECH', context: { visibleContext: 20588, focusIndex: 23259, listIndex: 1 } }]]);
    calls.length = 0; cfg.menuHold = '1000';
    await holdMenu();
    assert.deepStrictEqual(calls, [], 'its own time');
    const src = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
    assert.strictEqual((src.match(/signals\.call\(/g) || []).length, 2, 'two calls in the code');
    assert(!/executeFunction/.test(src));
    assert(!/signals\.set\(/.test(src));
});

test('app.json: id, version, autostart, read-only keys, the one method; the words and the font', () => {
    assert.strictEqual(spec.id, 'idrive_buttons');
    assert.strictEqual(spec.title, 'iDrive Buttons');
    assert.strictEqual(spec.version, '0.1.9');
    const png = fs.readFileSync(path.join(APP, 'icon.png'));
    assert.strictEqual(png.readUInt32BE(16), 140, 'icon 140 px');
    assert.strictEqual(png.readUInt32BE(20), 140);
    assert.strictEqual(spec.autostart, true);
    assert(spec.description.indexOf('•') < 0);
    assert.strictEqual(spec.signals['de.bmw.infotainment.controlelements.FrontCCU'].statusPushButtonsState, 'rs');
    const cp = spec.signals['de.bmw.infotainment.a4a.carplay.CarPlayManager'];
    assert.deepStrictEqual(cp._methods, ['requestProjectedScreen']);
    assert.deepStrictEqual(cp._broadcasts, ['onScreenChange']);
    assert.deepStrictEqual(spec.settings.map((s) => s.key), ['enabled', 'nav', 'map', 'delay', 'hold', 'second', 'menu', 'menuHold']);
    assert.strictEqual(spec.settings.find((s) => s.key === 'second').default, false);
    assert.strictEqual(spec.settings.find((s) => s.key === 'menu').default, false, 'MENU is opt-in');
    const adm = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', 'auto_drive_mode', 'app.json'), 'utf8'));
    const mh = (x) => { const s = x.settings.find((y) => y.key === 'menuHold'); return [s.default, s.options]; };      // the label differs: only MENU here
    assert.deepStrictEqual(mh(spec), mh(adm), 'the same hold times as Auto Drive Mode');
    assert.deepStrictEqual(spec.signals['de.bmw.infotainment.hmi.hmicontrol.HMIControl']._methods, ['requestGraphicalContext']);
    const comp = JSON.parse(fs.readFileSync(path.join(ROOT, 'release', 'extra_components.json'), 'utf8')).components.find((c) => c.id === 'idrive_buttons');
    assert(comp && comp.title === 'iDrive Buttons' && /^English: .* Русский: /.test(comp.description) && comp.description.indexOf('•') < 0);
    const words = JSON.parse(execFileSync('python3', ['-c', 'import sys, json; sys.path.insert(0, "ru"); import app_words as a; print(json.dumps(a.APP_WORDS["idrive_buttons"]))'], { cwd: ROOT, encoding: 'utf8' }));
    [spec.title, spec.description].concat(spec.settings.map((s) => s.label), ['400 (recommended)', 'NAV/MAP check']).forEach((e) => assert.ok(words[e], 'ru: ' + e));
    assert.strictEqual(words[spec.title], spec.title, 'the name stays English');
    const atlas = JSON.parse(fs.readFileSync(path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit', 'localization', 'fonts', 'cyrillic-ru.json'), 'utf8'));
    const glyphs = new Set();
    atlas.sizes.forEach((s) => Object.keys(s.glyphs).forEach((g) => glyphs.add(Number(g))));
    const ruLines = [view.statusLines, (st) => st].length && ['Выключено', 'NAV и MAP обе выключены', 'Включено: ', ' открывают CarPlay', ', удержание MENU открывает Apps', 'Последнее переключение: ещё не было', 'открыт CarPlay', 'CarPlay уже был на экране', 'CarPlay отказал', 'ошибка'];
    Object.values(words).concat(ruLines).forEach((w) => [...w].forEach((ch) => assert.ok(ch.codePointAt(0) < 128 || glyphs.has(ch.codePointAt(0)), 'font: ' + ch)));
});

(async () => {
    for (const [name, fn] of tests) {
        try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
    }
    console.log('idrive buttons: ' + passed + '/' + tests.length);
})();
