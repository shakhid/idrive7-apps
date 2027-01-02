'use strict';
/**
 * test/idrive_buttons_test.js - iDrive Buttons: NAV / MAP open CarPlay. The logic on a fake clock (short presses
 * only, on the release; long ones left to the car; one more request when the car takes its map back; each key's setting, the delay, CarPlay that kept the screen, a burst of presses, a refusal), main.js with a
 * stand-in car (the old settings, presses, holds, the reset, the gate), and app.json, the words and the font.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'apps', 'idrive_buttons');
const logic = require(path.join(APP, 'carplay.js'));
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
    ['navHold', 'mapHold'].forEach((k) => assert.strictEqual(spec.settings.find((s) => s.key === k).default, 'bmw'));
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
    assert.ok(!spec.settings.some((x) => x.key === 'delay'), 'no delay row');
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

test('the screen lines', () => {
    const line = (press, held) => view.statusLines({ on: true, press, held })[0];
    assert.deepStrictEqual(view.statusLines({ on: false, press: ['nav'], held: [] }), ['Off']);
    assert.strictEqual(line(['nav', 'map'], []), 'On: press: NAV, MAP');
    assert.strictEqual(line(['nav', 'com', 'media'], ['menu', 'up', 'left']), 'On: press: NAV, COM, MEDIA; holding: MENU, joystick');
    assert.strictEqual(line([], ['nav']), 'On: holding: NAV');
    assert.strictEqual(line([], []), "All buttons are the car's own");
    assert.deepStrictEqual(spec.screens[1].items.map((x) => x[1]), ['STATUS'], 'one line on the screen');
});

/* main.js with a stand-in car */
function car(over, saved) {
    const os = require('os');
    const S = fs.mkdtempSync(path.join(os.tmpdir(), 'idbt_'));
    for (const f of fs.readdirSync(APP)) fs.copyFileSync(path.join(APP, f), path.join(S, f));
    fs.mkdirSync(path.join(S, 'kit'));
    const RT = path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit', 'runtime');
    fs.readdirSync(RT).filter((f) => /\.(js|txt|json)$/.test(f) && f !== 'mgu.js').forEach((f) => fs.copyFileSync(path.join(RT, f), path.join(S, 'kit', f)));
    fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__idbt = a; } };\n');
    require(path.join(S, 'main'));
    const app = global.__idbt, h = {}, on = {}, calls = [], cfg = {}, listeners = [];
    spec.settings.forEach((x) => { cfg[x.key] = x.default; });
    Object.assign(cfg, saved, over);
    const r = { app, h, on, calls, cfg, S, gate: path.join(S, 'gate') };
    r.settings = { get: (k) => cfg[k], set: (k, v) => { cfg[k] = v; listeners.forEach((fn) => fn(k)); }, onChange: (fn) => listeners.push(fn) };
    r.signals = {
        watch: async (iface, inst, x) => { Object.assign(h, x || {}); return { available: true, proxy: { iface, inst, isAvailable: () => true, getValue: async () => ({ visibleContext: 20588 }) } }; },
        on: async (p, name, fn) => { on[name] = fn; },
        call: async (p, m, a) => { calls.push(a.context ? a.context.visibleContext : a.url ? 'carplay ' + a.url : 'carplay'); return a.context ? { errorCode: 'OK' } : { RequestProjectedScreenError: 'NO_ERROR' }; },
        set: () => { throw new Error('nothing is set'); },
    };
    r.start = async (signals) => {
        process.env.MGU_NBG_GATE = r.gate;
        r.bg = app.background({ settings: r.settings, signals: signals || r.signals, spec, dataDir: S, log: { info() {}, warn() {}, error() {} } });
        delete process.env.MGU_NBG_GATE;
        await wait(40);
        return r;
    };
    r.key = async (n, ms) => { h.statusPushButtonsState(keys({ ['frontOperationButton' + n]: SHORT })); await wait(ms); h.statusPushButtonsState(keys()); };
    r.words = () => { try { return fs.readFileSync(r.gate, 'utf8'); } catch (e) { return null; } };
    return r;
}
const wait = (ms) => new Promise((res) => setTimeout(res, ms));

test('what 0.2.2 and older saved is kept under today\'s names', async () => {
    const cases = [
        [{}, { navCarplay: 'carplay', mapCarplay: 'carplay', carplaySecond: false, navHold: 'bmw' }],
        [{ nav: true, map: false, second: true, delay: 300, navHold: 'apps', menu: 'sport', com: 'tyres', menuHold: '600', knobUp: 'trip', enabled: true },
            { navCarplay: 'carplay', mapCarplay: 'bmw', carplaySecond: true, navHold: 'apps', menu: 'sport', com: 'tyres', menuHold: '600', knobUp: 'trip' }],
        [{ nav: false, map: false }, { navCarplay: 'bmw', mapCarplay: 'bmw' }],
        [{ hold: false, menu: true }, { navCarplay: 'carplay', navHold: 'carplay', mapHold: 'carplay', menu: 'apps' }],
        [{ hold: false, map: false, menuHold: '1500' }, { navHold: 'carplay', mapHold: 'bmw', mapCarplay: 'bmw', menuHold: '1000' }],
    ];
    for (const [old, now] of cases) {
        const r = car(null, old);
        await r.start();
        Object.keys(now).forEach((k) => assert.strictEqual(r.cfg[k], now[k], JSON.stringify(old) + ': ' + k));
        // once: a later choice stays
        r.cfg.navCarplay = 'apps';
        await r.start();
        assert.strictEqual(r.cfg.navCarplay, 'apps');
        r.cfg.enabled = false;
    }
});

test('0.2.5: tracks on a press and a held joystick; the voice key and the tilts in the gate, "speech" while Siri is on', async () => {
    const r = car({ navCarplay: 'bmw', mapCarplay: 'bmw', mediaPress: 'next', knobLeft: 'prev', knobHold: '300', voiceKey: 'siri' });
    const sent = [], call = r.signals.call;
    r.signals.proxy = async (i, inst) => ({ inst, isAvailable: () => true, getValue: async () => 'PLAYER_STATE_PAUSE' });
    const on = r.signals.on;
    r.signals.on = async (p, f, fn, log) => { if (f !== 'playerState') return on && on(p, f, fn, log); (r.heard = r.heard || {})[p.inst] = fn; };
    r.signals.call = async (p, m, a) => { if (m !== 'sendButtonEvent') return call(p, m, a); sent.push(p.inst + ' ' + a.button + ' ' + a.action); return {}; };
    await r.start(); await wait(250);
    assert.strictEqual(r.words(), 'media tw300', 'no iPhone yet: the voice key is BMW\'s');
    r.h.entryButtonSetup(15); await wait(250);
    assert.strictEqual(r.words(), 'media tw300 voice');
    r.h.projectedSpeechActive(true); await wait(250);
    assert.strictEqual(r.words(), 'media tw300 speech');
    r.h.projectedSpeechActive(false); await wait(250);
    assert.strictEqual(r.words(), 'media tw300 voice');
    await r.key(5, 100); await wait(900);
    const tilt = (d) => r.h.statusRotaryEncoderState({ frontRotaryEncoderOperation: 1, frontRotaryEncoderPushButton: IDLE, frontRotaryEncoderDeflection: d });
    tilt('MITTELSTELLUNG'); tilt('WEST_KURZ_GEDRUECKT'); await wait(400); tilt('MITTELSTELLUNG'); await wait(900);
    assert.deepStrictEqual([sent, r.calls], [['CarPlayMedia ITEM_NEXT PRESS', 'CarPlayMedia ITEM_NEXT RELEASE', 'CarPlayMedia ITEM_PREV PRESS', 'CarPlayMedia ITEM_PREV RELEASE'], []], 'tracks only, no screen');
    // 0.2.7: paused, nothing plays: the player that played last
    assert.ok(r.heard, 'the players are listened to'); r.heard.ExternalDeviceUsbFrontA('PLAYER_STATE_PLAY'); sent.length = 0;
    await r.key(5, 100); await wait(900);
    assert.deepStrictEqual(sent, ['ExternalDeviceUsbFrontA ITEM_NEXT PRESS', 'ExternalDeviceUsbFrontA ITEM_NEXT RELEASE'], 'paused: the one that played last');
    r.cfg.enabled = false;
});

test('0.2.6: a held track winds until let go, only with its checkbox', async () => {
    const r = car({ navCarplay: 'bmw', mapCarplay: 'bmw', knobLeft: 'prev', knobHold: '300', windHold: true });
    const sent = [], call = r.signals.call;
    r.signals.proxy = async (i, inst) => ({ inst, isAvailable: () => true, getValue: async () => 'PLAYER_STATE_FAST_BACKWARD' });
    r.signals.call = async (p, m, a) => { if (m !== 'sendButtonEvent') return call(p, m, a); sent.push(a.button + ' ' + a.action); return {}; };
    await r.start(); await wait(100);
    const tilt = (d) => r.h.statusRotaryEncoderState({ frontRotaryEncoderOperation: 1, frontRotaryEncoderPushButton: IDLE, frontRotaryEncoderDeflection: d });
    tilt('MITTELSTELLUNG'); tilt('WEST_KURZ_GEDRUECKT'); await wait(1600);
    assert.deepStrictEqual(sent, ['FAST_BWD PRESS'], 'still held');
    tilt('MITTELSTELLUNG'); await wait(1000);
    assert.deepStrictEqual(sent.splice(0), ['FAST_BWD PRESS', 'FAST_BWD RELEASE']);
    r.cfg.windHold = false;
    tilt('WEST_KURZ_GEDRUECKT'); await wait(1300); tilt('MITTELSTELLUNG'); await wait(100);
    assert.deepStrictEqual(sent, ['ITEM_PREV PRESS', 'ITEM_PREV RELEASE'], 'off: a track');
    r.cfg.enabled = false;
});

test('main.js: a fresh install opens CarPlay on NAV and MAP; presses, holds, the gate for the service; "Enabled" off', async () => {
    const r = car();
    await r.start();
    r.h.entryButtonSetup(15); await wait(300);
    assert.strictEqual(r.words(), 'nav map', 'hidden from the car by the service');
    r.h.statusPushButtonsState(keys({ frontOperationButton6: SHORT })); await wait(100);
    assert.deepStrictEqual(r.calls, [], 'not while the key is down');
    r.h.statusPushButtonsState(keys()); await wait(100);
    assert.ok(r.calls.length && r.calls.every((c) => c === 'carplay'), 'NAV: CarPlay ' + r.calls);
    await wait(2600);
    Object.assign(r.cfg, { navCarplay: 'bmw', mapCarplay: 'cpmaps', comPress: 'apps', mediaPress: 'mobile', menu: 'com', menuHold: '200' });
    await wait(300);
    assert.strictEqual(r.words(), 'map com media');
    r.calls.length = 0; await r.key(7, 100); await wait(300);
    assert.ok(r.calls.length && r.calls.every((c) => c === 'carplay maps:'), 'MAP: CarPlay maps ' + r.calls);
    await wait(2600); r.calls.length = 0; await r.key(4, 100); await wait(300);
    assert.deepStrictEqual(r.calls, [20588], 'COM: Apps');
    await wait(2600); r.calls.length = 0; await r.key(5, 100); await wait(300);
    assert.deepStrictEqual(r.calls, [20214], 'MEDIA: Mobile devices');
    await wait(2600); r.calls.length = 0; await r.key(1, 400); await wait(300);
    assert.deepStrictEqual(r.calls, [20003], 'MENU held: the COM menu');
    assert.deepStrictEqual(r.bg.buttons.assigned(), { press: ['map', 'com', 'media'], held: ['menu'] });
    // no iPhone: nothing is asked of CarPlay, or the screen set for it opens
    r.h.entryButtonSetup(0); await wait(2600); r.calls.length = 0; await r.key(7, 100); await wait(300);
    assert.deepStrictEqual(r.calls.filter((c) => String(c).indexOf('carplay') === 0), [], 'no iPhone');
    r.cfg.enabled = false; await wait(2600);
    r.calls.length = 0; await r.key(4, 100); await r.key(1, 400); await wait(300);
    assert.deepStrictEqual([r.calls, r.bg.buttons.assigned()], [[], { press: [], held: [] }], 'the whole app off');
    const age = () => Date.now() - fs.statSync(r.gate).mtimeMs;
    const a = age(); await wait(300);
    assert.ok(age() >= a + 250, 'off: the gate is no longer touched');
});

test('main.js: "Reset buttons" and MENU held 25 s put every key back to the car\'s own; "Enabled" stays; the menu\'s line', async () => {
    const mine = { navCarplay: 'cpmaps', mapCarplay: 'apps', comPress: 'cpphone', mediaPress: 'mobile', navHold: 'carplay', menu: 'apps', com: 'tyres', menuHold: '200', knobUp: 'trip', noPhone: 'com', noPhoneWhen: 'hold', carplaySecond: true };
    const r = car(mine);
    await r.start();
    const texts = {}, clicks = {}, lines = [];
    let open = false, vis = null, focused = true;
    await r.app.start({ settings: r.settings, background: r.bg, spec, loop() {}, ui: { visible: async () => {}, text: async (n, t) => { texts[n] = t; if (n === 'STATUS') lines.push(t); }, onClick: (n, fn) => { clicks[n] = fn; }, isVisible: () => open, hasFocus: () => focused, onVisible: (fn) => { vis = fn; }, onFocus() {} } });
    assert.strictEqual(lines.length, 1, 'once at the start');
    r.cfg.navHold = 'apps'; r.settings.set('navHold', 'apps');
    assert.strictEqual(lines.length, 1, 'the menu is closed: nothing goes to the HMI');
    open = true; vis('MENU', true); assert.strictEqual(lines.length, 2);
    focused = false; r.settings.set('navHold', 'carplay'); assert.strictEqual(lines.length, 2, 'a drop-down covers the menu');
    focused = true;
    await clicks.BTN_RESET_KEYS();
    assert.strictEqual(texts.BTN_RESET_KEYS, 'Press again to reset'); assert.strictEqual(r.cfg.navCarplay, 'cpmaps');
    await clicks.BTN_RESET_KEYS();
    assert.strictEqual(texts.BTN_RESET_KEYS, 'Buttons reset');
    const own = (k) => (/Carplay$|Press$/.test(k) || /^(nav|map)Hold$/.test(k) ? 'bmw' : /^(menu|com|media|knobUp|noPhone)$/.test(k) ? 'none' : spec.settings.find((s) => s.key === k).default);
    Object.keys(mine).forEach((k) => assert.strictEqual(r.cfg[k], own(k), k));
    assert.strictEqual(r.cfg.enabled, true);
    Object.assign(r.cfg, { navCarplay: 'carplay', menu: 'apps', menuHold: '200' });
    r.h.statusPushButtonsState(MENU()); await wait(25600); r.h.statusPushButtonsState(keys());
    assert.deepStrictEqual([r.cfg.navCarplay, r.cfg.menu], ['bmw', 'none'], 'MENU held 25 s');
    r.cfg.enabled = false;
});

test('the gate file made by the other app (its time cannot be set): written again instead; CarPlay that never answers', async () => {
    const r = car({ comPress: 'apps', navCarplay: 'bmw', mapCarplay: 'bmw' });
    const slow = Object.assign({}, r.signals, { watch: (iface, inst, x) => (/CarPlay/.test(iface) ? new Promise(() => {}) : r.signals.watch(iface, inst, x)) });
    fs.writeFileSync(r.gate, 'old words of the other app');
    const real = fs.utimesSync;
    fs.utimesSync = () => { const e = new Error('EPERM'); e.code = 'EPERM'; throw e; };
    try {
        await r.start(slow);
        await wait(700);
        assert.strictEqual(r.words(), 'com', 'the gate works without CarPlay');
        assert.ok(Date.now() - fs.statSync(r.gate).mtimeMs < 450, 'still fresh');
        fs.utimesSync = real;
        fs.writeFileSync(r.gate, 'nav map');
        await wait(450);
        assert.strictEqual(r.words(), 'com', 'what the other app left is written over');
    } finally { fs.utimesSync = real; r.cfg.enabled = false; }
    const { writeGate } = require(path.join(APP, 'buttons.js'));
    const f = path.join(r.S, 'gate-new'); writeGate(f, 'nav');
    assert.strictEqual(fs.statSync(f).mode & 0o777, 0o666, 'the other app can write it');
    writeGate(f, 'map+'); writeGate(f, 'map'); assert.strictEqual(fs.readFileSync(f, 'utf8'), 'map');
});

test('"Log": the app\'s log at most 128 KB as in Auto Drive Mode, the service\'s log there too, both in the QR codes', async () => {
    const applog = require(path.join(APP, 'applog.js'));
    assert.strictEqual(applog.MAX_BYTES, 128 * 1024);
    const r = car();
    const file = path.join(r.S, 'idrive_buttons.log'), svc = path.join(r.S, 'hmi.log');
    const stampLine = '2026-12-25T10:00:00.000Z INFO x' + 'y'.repeat(60) + '\n';
    fs.writeFileSync(file, stampLine.repeat(4000)); fs.writeFileSync(file + '.1', stampLine.repeat(10));
    fs.writeFileSync(svc, '1798192800000 start nav-buttongate 0.2.2 pid 1 hook ok\n1798192801000 new 1234.8003 t02\n1798192802000 nav hidden\n');
    process.env.MGU_NBG_LOG = svc;
    try {
        await r.start();
        assert.ok(fs.statSync(file).size <= applog.KEEP_BYTES + 4096 && !fs.existsSync(file + '.1'), 'cut on the start');
        const texts = {}, clicks = {}, opened = [];
        await r.app.start({ settings: r.settings, background: r.bg, dataDir: r.S, spec, log: { warn() {} }, loop() {}, theme: () => ({}), canvas: () => ({}),
            ui: { text: async (n, t) => { texts[n] = t; }, visible: async () => {}, open: async (n) => { opened.push(n); }, onClick: (n, fn) => { clicks[n] = fn; }, isVisible: () => false, onVisible() {}, onFocus() {} } });
        await clicks.BTN_LOG();
        assert.deepStrictEqual(opened, ['LOG']);
        await clicks.BTN_LOG_SERVICE();
        assert.ok(/ nav hidden$/.test(texts.LOG_0) && / start nav-buttongate/.test(texts.LOG_1), 'newest first, other services left out: ' + texts.LOG_0);
        assert.strictEqual(texts.LOG_2, '');
    } finally { delete process.env.MGU_NBG_LOG; r.cfg.enabled = false; }
    const buttons = spec.screens[2].items.map((x) => x[1]).concat(spec.screens[3].buttons.map((x) => x[0]), ['BTN_LOG']);
    const main = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
    buttons.filter((b) => /^BTN_/.test(b)).forEach((b) => assert.ok(main.indexOf("ui.onClick('" + b + "'") >= 0, b + ' is wired'));
});

test('app.json: id, version, autostart; the rows and files are Auto Drive Mode\'s; the service is required; the words and the font', () => {
    assert.strictEqual(spec.id, 'idrive_buttons');
    assert.strictEqual(spec.title, 'iDrive Buttons');
    assert.strictEqual(spec.version, '0.4.0');
    const png = fs.readFileSync(path.join(APP, 'icon.png'));
    assert.strictEqual(png.readUInt32BE(16), 140, 'icon 140 px');
    assert.strictEqual(png.readUInt32BE(20), 140);
    assert.strictEqual(spec.autostart, true);
    assert(spec.description.indexOf('•') < 0);
    const ADM = path.join(ROOT, 'apps', 'auto_drive_mode');
    ['applog.js', 'qrpage.js', 'buttons.js', 'carplay.js', 'holds.js', 'nophone.js', 'gate.js', 'keyreset.js', 'screens.js', 'trace.js', 'tracks.js'].forEach((f) =>
        assert.strictEqual(fs.readFileSync(path.join(APP, f), 'utf8'), fs.readFileSync(path.join(ADM, f), 'utf8'), f + ' = apps/auto_drive_mode/' + f));
    const adm = JSON.parse(fs.readFileSync(path.join(ADM, 'app.json'), 'utf8'));
    const rows = fs.readFileSync(path.join(ADM, 'main.js'), 'utf8').match(/const KEY_ROWS = \[([\s\S]*?)\]/)[1].match(/\w+/g);
    const pads = ['pad'].concat(fs.readFileSync(path.join(ADM, 'main.js'), 'utf8').match(/const PAD_ROWS = \[([\s\S]*?)\]/)[1].match(/\w+/g));
    assert.ok(pads.length === 16 && ['low', 'high', 'atStart'].every((k) => !spec.settings.some((s) => s.key === k)), 'the touchpad, no driving modes (the owner, 2027-01-02)');
    assert.deepStrictEqual(spec.settings.map((s) => s.key), ['enabled'].concat(rows, pads, 'language'));
    assert.deepStrictEqual(spec.screens[1].settings.filter((x) => typeof x === 'string'), spec.settings.map((x) => x.key).filter((k) => k !== 'language'), 'every setting is in the menu but the language: that menu is in the car\'s');
    assert.deepStrictEqual(spec.screens[1].settings.filter((x) => typeof x !== 'string'), [['button', 'BTN_RESET_KEYS', 'Reset buttons'], ['button', 'BTN_LOG', 'Log']]);
    spec.settings.slice(1).forEach((x) => { const y = Object.assign({}, adm.settings.find((z) => z.key === x.key)); delete y.reset;
        if (x.key === 'navCarplay' || x.key === 'mapCarplay') { assert.strictEqual(x.default, 'carplay', x.key + ': a fresh install, as before'); y.default = 'carplay'; }
        assert.deepStrictEqual(x, y, 'as in Auto Drive Mode: ' + x.key); });
    Object.keys(spec.signals).forEach((i) => { const a = Object.assign({}, adm.signals[i]); if (/Vehicle2/.test(i)) a._optional = spec.signals[i]._optional; assert.deepStrictEqual(spec.signals[i], a, i); });
    const comps = JSON.parse(fs.readFileSync(path.join(ROOT, 'release', 'extra_components.json'), 'utf8')).components;
    const comp = comps.find((c) => c.id === 'idrive_buttons');
    assert(comp && comp.title === 'iDrive Buttons' && comp.description === spec.description, 'short, English only');
    assert.deepStrictEqual(comp.requires, { 'nav-buttongate': '0.2.7', 'idrive7-renderd': '2.1.7', 'mgu-inputgate': '1.0.0' });
    assert.ok(comps.find((c) => c.id === 'auto_drive_mode').requires['nav-buttongate'], 'kept while either app is installed');
    const words = JSON.parse(execFileSync('python3', ['-c', 'import sys, json; sys.path.insert(0, "ru"); import app_words as a; print(json.dumps(a.APP_WORDS["idrive_buttons"]))'], { cwd: ROOT, encoding: 'utf8' }));
    const shown = [spec.title, spec.description, 'Reset buttons', 'Log'];
    spec.screens[2].items.forEach((x) => { if (x[2]) shown.push(x[2]); }); spec.screens[3].buttons.forEach((x) => shown.push(x[1]));
    spec.settings.forEach((s) => { shown.push(s.label); (s.options || []).forEach((o) => { if (/[a-z]/.test(o[1])) shown.push(o[1]); }); });
    shown.forEach((e) => assert.ok(words[e], 'ru: ' + e));
    assert.strictEqual(words[spec.title], spec.title, 'the name stays English');
    const atlas = JSON.parse(fs.readFileSync(path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit', 'localization', 'fonts', 'cyrillic-ru.json'), 'utf8'));
    const glyphs = new Set();
    atlas.sizes.forEach((s) => Object.keys(s.glyphs).forEach((g) => glyphs.add(Number(g))));
    const ruLines = ['Выключено', 'Все кнопки как у BMW', 'Включено: ', 'нажатие: ', 'удержание: ', 'джойстик', 'Сбросить кнопки', 'Кнопки сброшены', 'Нажмите ещё раз для сброса', 'Лога сервиса нет: поставьте сервис и перезапустите машину'];
    Object.values(words).concat(ruLines).forEach((w) => [...w].forEach((ch) => assert.ok(ch.codePointAt(0) < 128 || glyphs.has(ch.codePointAt(0)), 'font: ' + ch)));
});

(async () => {
    for (const [name, fn] of tests) {
        try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
    }
    console.log('idrive buttons: ' + passed + '/' + tests.length);
})();
