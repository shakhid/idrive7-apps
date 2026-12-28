'use strict';
/**
 * test/auto_drive_mode_basic_test.js - Auto Drive Mode without the iDrive buttons (apps/auto_drive_mode_basic): the files it
 * shares with Auto Drive Mode X are the same (their logic is tested in auto_drive_mode_test.js), nothing of the buttons, CarPlay
 * or the service is in it, and its main.js reads the speed, asks for a mode and works the menu.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'apps', 'auto_drive_mode_basic'), X = path.join(ROOT, 'apps', 'auto_drive_mode');
const read = (d, f) => fs.readFileSync(path.join(d, f), 'utf8');
const spec = JSON.parse(read(APP, 'app.json')), xspec = JSON.parse(read(X, 'app.json'));
const rel = JSON.parse(read(ROOT, 'release/extra_components.json')).components;
const SHARED = ['logic.js', 'vehiclestate.js', 'view.js', 'applog.js', 'qrpage.js', 'screen.js', 'pages.js', 'pagemodes.js', 'pagesettings.js', 'pagelog.js', 'draw.js'];

let passed = 0;
async function test(name, fn) {
    try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
}
const wait = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
    await test('the shared files are those of Auto Drive Mode X, and there are no others but its own', () => {
        SHARED.forEach((f) => assert.strictEqual(read(APP, f), read(X, f), f));
        assert.deepStrictEqual(fs.readdirSync(APP).sort(), SHARED.concat('app.json', 'icon.png', 'main.js').sort());
    });

    await test('app.json: its own id and names, X\'s drive mode settings, no signal of the buttons', () => {
        assert.deepStrictEqual([spec.id, spec.title, spec.version], ['auto_drive_mode_basic', 'Auto Drive Mode', '0.5.5']);
        assert.notStrictEqual(spec.loggingId, xspec.loggingId); assert.ok(/^[A-Z0-9]{4}$/.test(spec.loggingId));
        assert.strictEqual(spec.autostart, true);
        const keys = ['enabled', 'low', 'high', 'up', 'down', 'delay', 'manual', 'atStart'], own = keys.concat('language');
        assert.deepStrictEqual(spec.settings, xspec.settings.filter((s) => own.indexOf(s.key) >= 0));
        assert.deepStrictEqual(spec.screens[1].settings, [['header', 'HDR_MODE', 'Drive mode']].concat(keys, [['button', 'BTN_LOG', 'Log']]));
        assert.deepStrictEqual(spec.screens.slice(2), xspec.screens.slice(2), 'the log and its QR codes');
        const sig = ['de.bmw.infotainment.vehicle.Vehicle2', 'de.bmw.infotainment.drivingexcitement.FES', 'de.bmw.infrastructure.VehicleCondition'];
        assert.deepStrictEqual(Object.keys(spec.signals), sig);
        sig.forEach((s) => assert.deepStrictEqual(spec.signals[s], xspec.signals[s]));
        assert.ok(!/FrontCCU|CarPlay|HMIControl|createButtons|createWake|signals\.call/.test(read(APP, 'main.js').replace(/\/\*[\s\S]*?\*\//, '')));
    });

    await test('release: the renderer for the drawn screen, no service of the buttons with it, the descriptions say which to install, the warning only in X', () => {
        const c = rel.find((x) => x.id === 'auto_drive_mode_basic'), x = rel.find((y) => y.id === 'auto_drive_mode');
        assert.strictEqual(c.title, 'Auto Drive Mode'); assert.strictEqual(x.title, 'Auto Drive Mode X');
        assert.deepStrictEqual(c.requires, { 'idrive7-renderd': '2.1.7', 'mgu-inputgate': '1.0.0' }); assert.ok(x.requires['nav-buttongate']);
        assert.strictEqual(c.description, spec.description);
        assert.strictEqual(c.description, 'Switches the drive mode by speed.'); assert.ok(/^Want 2 in 1\? Install X: .* get in each other's way\./.test(x.description));
        assert.ok(!/install/.test(rel.find((y) => y.id === 'idrive_buttons').description));
        assert.ok(read(ROOT, 'ru/app_words.py').indexOf(spec.description) >= 0);
    });

    await test('main.js: the car is read, the mode is asked for over the threshold, the menu shows it and opens the log', async () => {
        const S = fs.mkdtempSync(path.join(os.tmpdir(), 'admb_'));
        fs.readdirSync(APP).filter((f) => /\.js$/.test(f)).forEach((f) => fs.copyFileSync(path.join(APP, f), path.join(S, f)));
        fs.mkdirSync(path.join(S, 'kit'));
        const KIT = path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit', 'runtime');
        ['qr.js', 'qrlog.js', 'qrlog-dict-1.txt'].forEach((f) => fs.copyFileSync(path.join(KIT, f), path.join(S, 'kit', f)));
        fs.writeFileSync(path.join(S, 'kit', 'sheet.js'), 'module.exports = {};\n');
        fs.writeFileSync(path.join(S, 'kit', 'mgu.js'), 'module.exports = { run: (a) => { global.__admb = a; } };\n');
        require(path.join(S, 'main'));
        const app = global.__admb, h = {}, seen = [], sets = [], cfg = {}, warns = [];
        spec.settings.forEach((s) => { cfg[s.key] = s.default; });
        cfg.delay = 0;
        const settings = { get: (k) => cfg[k], set: (k, v) => { cfg[k] = v; }, onChange() {} };
        const log = { info() {}, debug() {}, warn: (l) => warns.push(l), error: (l) => warns.push(l) };
        const signals = {
            watch: async (iface, inst, x) => { seen.push(iface); Object.assign(h, x); return { available: true, proxy: { iface } }; },
            set: async (p, name, v) => { sets.push([p.iface, name, v.operationTargetModeDrivingExperience]); },
        };
        const bg = app.background({ settings, signals, spec, log, dataDir: S, app: { startReason: 'test' } });
        await wait(50);
        assert.deepStrictEqual(seen.filter((i) => !spec.signals[i]), [], 'only the interfaces of app.json');
        assert.ok(h.statusCarSpeed2 && h.statusFESVehicleDynamicSwitchHMI);
        h.statusFESVehicleDynamicSwitchHMI({ actualValueModeDrivingExperience: 'PHEV_HYBRID_STANDARD' });
        bg.ctrl.onState(10);
        h.statusCarSpeed2({ speedVehicleCentreOfGravity: 40 * 64 });
        await wait(20);
        assert.deepStrictEqual(sets[0], ['de.bmw.infotainment.drivingexcitement.FES', 'fesVehicleDynamicSwitchHMI', 'PHEV_SPORT_INDIVIDUAL']);
        const texts = {}, clicks = {}, opened = [];
        const ui = { isVisible: (n) => n === 'MENU', visible: async () => {}, text: async (n, v) => { texts[n] = v; }, onVisible() {}, onFocus() {}, onClick: (n, fn) => { clicks[n] = fn; }, open: async (n) => { opened.push(n); }, comp: () => null, image: async () => {} };
        await app.start({ ui, background: bg, settings, spec, log, dataDir: S, loop() {}, theme: () => ({}), canvas: () => ({}) });
        await wait(20);
        assert.strictEqual(texts.STATUS, 'Mode: Hybrid, 40 km/h');
        await clicks.BTN_LOG(); assert.deepStrictEqual(opened, ['LOG']);
        assert.deepStrictEqual(Object.keys(clicks).sort(), ['BTN_LOG', 'BTN_LOG_QR', 'BTN_LOG_REFRESH', 'BTN_LOG_START', 'BTN_MENU', 'BTN_QR_NEXT', 'BTN_QR_PREV', 'BTN_QR_SIZE']);
        assert.deepStrictEqual(warns, []);
        assert.strictEqual(cfg._kind, 'hybrid');
        bg.ctrl.stop();
        // another BMW: Comfort instead of Hybrid, in the settings too
        delete cfg._kind;
        const b2 = app.background({ settings, signals, spec, log, dataDir: S, app: { startReason: 'test' } });
        await wait(50);
        h.statusFESVehicleDynamicSwitchHMI({ actualValueModeDrivingExperience: 4 });
        b2.ctrl.onState(10);
        await wait(8100);
        assert.deepStrictEqual([cfg._kind, cfg.low, cfg.high], ['ordinary', 'COMFORT', 'PHEV_SPORT_INDIVIDUAL']);
        sets.length = 0;
        h.statusCarSpeed2({ speedVehicleCentreOfGravity: 40 * 64 });
        await wait(20);
        assert.strictEqual(sets[0][2], 'SPORT_INDIVIDUAL');
        b2.ctrl.stop();
        fs.rmSync(S, { recursive: true });
    });

    console.log(passed + ' passed');
    process.exit(process.exitCode || 0);
})();
