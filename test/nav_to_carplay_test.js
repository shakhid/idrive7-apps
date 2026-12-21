'use strict';
/**
 * test/nav_to_carplay_test.js - NAV to CarPlay: NAV / MAP open CarPlay. The logic on a fake clock (short presses
 * only, each key's setting, the delay, CarPlay that kept the screen, a burst of presses, a refusal), main.js with a
 * stand-in car (the one request, its url), and app.json, the words and the font.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'apps', 'nav_to_carplay');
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

/* a controller on a fake clock: asks = the requests sent; reply = what the car answers */
function rig(cfg, reply) {
    const c = Object.assign({ enabled: true, nav: true, map: true, delay: 300 }, cfg);
    let t = 1000000;
    const timers = [], asks = [];
    const r = { asks, urls: [], cfg: c, reply: reply || (() => Promise.resolve({ RequestProjectedScreenError: 'NO_ERROR' })) };
    r.c = logic.createController({
        get: (k) => c[k], now: () => t, log: () => {},
        setTimeout: (fn, ms) => { const x = { fn, at: t + ms, live: true }; timers.push(x); return x; },
        clearTimeout: (x) => { if (x) x.live = false; },
        request: (url) => { asks.push(t); r.urls.push(url); return r.reply(); },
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

test('a short NAV or MAP press asks CarPlay once, after the delay; MENU and others do not', async () => {
    const r = rig();
    r.c.onButtons(keys());
    r.c.onButtons(NAV());
    await r.advance(299);
    assert.strictEqual(r.asks.length, 0, 'not before the delay');
    await r.advance(1);
    assert.strictEqual(r.asks.length, 1);
    r.c.onButtons(NAV());                 // the same state again: not a new press
    await r.advance(2000);
    assert.strictEqual(r.asks.length, 1);
    r.c.onButtons(keys());
    await r.press(MENU());
    await r.advance(2000);
    assert.strictEqual(r.asks.length, 1, 'MENU leaves it');
    await r.press(MAP());
    await r.advance(400);
    assert.strictEqual(r.asks.length, 2, 'MAP too');
    const st = r.c.status();
    assert.strictEqual(st.last.key, 'map');
    assert.strictEqual(st.last.result, 'ok');
});

test('a long press is left to the car (BMW navigation)', async () => {
    const r = rig();
    await r.press(NAV(LONG));
    await r.advance(2000);
    assert.strictEqual(r.asks.length, 0);
});

test('each key and the whole app can be switched off; the delay is the setting', async () => {
    const r = rig({ map: false, delay: 0 });
    await r.press(MAP());
    await r.advance(1000);
    assert.strictEqual(r.asks.length, 0, 'MAP off');
    await r.press(NAV());
    assert.strictEqual(r.asks.length, 1, 'NAV on, no delay');
    r.cfg.enabled = false;
    await r.advance(2000);
    await r.press(NAV());
    await r.advance(1000);
    assert.strictEqual(r.asks.length, 1, 'all off');
});

test('CarPlay that kept the screen is not asked again; one that lost it to the press is', async () => {
    const r = rig();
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
    await r.advance(300);
    assert.strictEqual(r.asks.length, 1, 'asked back');
    r.c.onScreen('PROJECTED');
    assert.strictEqual(r.c.status().owner, 'PROJECTED', 'the bare value too');
    r.c.onScreen({ screenOwner: 'x' });
    assert.strictEqual(r.c.status().owner, 'PROJECTED', 'nonsense ignored');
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

test('the "open" setting is the url; anything else is CarPlay as it was', async () => {
    assert.deepStrictEqual(logic.OPEN, { last: '', maps: 'maps:', waze: 'waze://', google: 'comgooglemaps://' });
    for (const [open, url] of [[undefined, ''], ['last', ''], ['maps', 'maps:'], ['waze', 'waze://'], ['google', 'comgooglemaps://'], ['x', ''], ['toString', '']]) {
        const r = rig({ open });
        await r.press(NAV());
        await r.advance(400);
        assert.deepStrictEqual(r.urls, [url], String(open));
    }
});

test('the screen lines', () => {
    assert.deepStrictEqual(view.statusLines({ on: false, nav: true, map: true, last: null }), ['Off', 'Last switch: none yet']);
    assert.strictEqual(view.statusLines({ on: true, nav: true, map: false, last: null })[0], 'On: NAV open CarPlay');
    assert.strictEqual(view.statusLines({ on: true, nav: false, map: false, last: null })[0], 'NAV and MAP both off');
    const l = view.statusLines({ on: true, nav: true, map: true, last: { key: 'map', at: new Date(2026, 0, 1, 18, 5, 9).getTime(), result: 'refused' } })[1];
    assert.strictEqual(l, 'Last switch: 18:05:09, MAP, CarPlay refused');
    assert.strictEqual(view.statusLines({ on: true, nav: true, map: true, error: 'INVALID_ARGUMENT', last: { key: 'nav', at: new Date(2026, 0, 1, 18, 5, 9).getTime(), result: 'refused', open: 'maps' } })[1], 'Last switch: 18:05:09, NAV (maps), CarPlay refused: INVALID_ARGUMENT');
    assert(/error: x/.test(view.statusLines({ on: true, nav: true, map: true, error: 'x', last: { key: 'nav', at: 0, result: 'error' } })[1]));
});

test('main.js: background wiring, the one request and its url', async () => {
    const os = require('os');
    const S = fs.mkdtempSync(path.join(os.tmpdir(), 'nvcp_'));
    for (const f of fs.readdirSync(APP)) fs.copyFileSync(path.join(APP, f), path.join(S, f));
    fs.mkdirSync(path.join(S, 'kit'));
    fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__nvcp = a; } };\n');
    require(path.join(S, 'main'));
    const app = global.__nvcp;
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
    assert.deepStrictEqual(calls, [['de.bmw.infotainment.a4a.carplay.CarPlayManager', 'CarPlayManagerInst1', 'requestProjectedScreen', { url: '' }]]);
    cfg.open = 'maps';
    await new Promise((res) => setTimeout(res, 1600));
    handlers.statusPushButtonsState(keys({ frontOperationButton6: 'KEINE_BETAETIGUNG' }));
    handlers.statusPushButtonsState(NAV());
    await new Promise((res) => setTimeout(res, 20));
    assert.deepStrictEqual(calls[1][3], { url: 'maps:' }, 'the setting is the url');
    cfg.open = 'last';
    const texts = {};
    await app.start({ ui: { text: async (n, s) => { texts[n] = s; } }, background: bg, settings: { onChange() {} } });
    assert(/^On: NAV, MAP open CarPlay$/.test(texts.STATUS) && /NAV \(maps\), CarPlay opened/.test(texts.LAST), JSON.stringify(texts));
    const src = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
    assert.strictEqual((src.match(/signals\.call\(/g) || []).length, 1, 'one call in the code');
    assert(!/signals\.set\(/.test(src));
});

test('app.json: id, version, autostart, read-only keys, the one method; the words and the font', () => {
    assert.strictEqual(spec.id, 'nav_to_carplay');
    assert.strictEqual(spec.title, 'NAV to CarPlay');
    assert.strictEqual(spec.version, '0.1.1');
    assert.deepStrictEqual(spec.settings.find((x) => x.key === 'open').options.map((o) => o[0]), Object.keys(logic.OPEN));
    assert.strictEqual(spec.autostart, true);
    assert(spec.description.indexOf('•') < 0);
    assert.strictEqual(spec.signals['de.bmw.infotainment.controlelements.FrontCCU'].statusPushButtonsState, 'rs');
    const cp = spec.signals['de.bmw.infotainment.a4a.carplay.CarPlayManager'];
    assert.deepStrictEqual(cp._methods, ['requestProjectedScreen']);
    assert.deepStrictEqual(cp._broadcasts, ['onScreenChange']);
    assert.deepStrictEqual(spec.settings.map((s) => s.key), ['enabled', 'nav', 'map', 'open', 'delay']);
    const comp = JSON.parse(fs.readFileSync(path.join(ROOT, 'release', 'extra_components.json'), 'utf8')).components.find((c) => c.id === 'nav_to_carplay');
    assert(comp && comp.title === 'NAV to CarPlay' && /^English: .* Русский: /.test(comp.description) && comp.description.indexOf('•') < 0);
    const words = JSON.parse(execFileSync('python3', ['-c', 'import sys, json; sys.path.insert(0, "ru"); import app_words as a; print(json.dumps(a.APP_WORDS["nav_to_carplay"]))'], { cwd: ROOT, encoding: 'utf8' }));
    [spec.title, spec.description].concat(spec.settings.map((s) => s.label), ...spec.settings.filter((s) => s.options).map((s) => s.options.map((o) => o[1]))).forEach((e) => assert.ok(words[e], 'ru: ' + e));
    assert.strictEqual(words[spec.title], spec.title, 'the name stays English');
    const atlas = JSON.parse(fs.readFileSync(path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit', 'localization', 'fonts', 'cyrillic-ru.json'), 'utf8'));
    const glyphs = new Set();
    atlas.sizes.forEach((s) => Object.keys(s.glyphs).forEach((g) => glyphs.add(Number(g))));
    const ruLines = [view.statusLines, (st) => st].length && ['Выключено', 'NAV и MAP обе выключены', 'Включено: ', ' открывают CarPlay', 'Последнее переключение: ещё не было', 'открыт CarPlay', 'CarPlay уже был на экране', 'CarPlay отказал', 'ошибка'];
    Object.values(words).concat(ruLines).forEach((w) => [...w].forEach((ch) => assert.ok(ch.codePointAt(0) < 128 || glyphs.has(ch.codePointAt(0)), 'font: ' + ch)));
});

(async () => {
    for (const [name, fn] of tests) {
        try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
    }
    console.log('nav to carplay: ' + passed + '/' + tests.length);
})();
