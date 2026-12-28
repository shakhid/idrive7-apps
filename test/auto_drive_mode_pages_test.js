'use strict';
/**
 * test/auto_drive_mode_pages_test.js - the drawn screen of Auto Drive Mode X (pages.js and its pages): what is on the tabs, every
 * setting reachable, the flags of the speed scale, the reset, and that nothing is drawn or connected while the screen is closed.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..'), APP = path.join(ROOT, 'apps', 'auto_drive_mode');
const KIT = path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit', 'runtime');
const spec = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
const FILES = ['draw.js', 'pages.js', 'pagemodes.js', 'pagebuttons.js', 'pagesettings.js', 'pagelog.js'];
const S = fs.mkdtempSync(path.join(os.tmpdir(), 'admx_pages_'));
process.on('exit', () => fs.rmSync(S, { recursive: true, force: true }));
fs.readdirSync(APP).filter((f) => /\.js$/.test(f)).forEach((f) => fs.copyFileSync(path.join(APP, f), path.join(S, f)));
fs.cpSync(KIT, path.join(S, 'kit'), { recursive: true });

let passed = 0;
async function test(name, fn) {
    try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
}
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
let lang = 'en';
require(path.join(S, 'kit', 'i18n')).getLanguage = () => lang;                // before the pages take it
const { Recorder } = require(path.join(S, 'kit', 'record')), themes = require(path.join(S, 'kit', 'themes'));
const { createPages, CLOSE_MS } = require(path.join(S, 'pages'));

function make(over, status) {
    const r = { cfg: {}, warns: [], frames: 0, resets: 0, modes: [], ls: [] };
    spec.settings.forEach((s) => { r.cfg[s.key] = s.default; });
    Object.assign(r.cfg, over);
    r.d = { focusKey: null, sheet: null, gpu: null, keepTimer: null, own: () => true, active: () => !!r.d.gpu, _focus() {},
        _mode() { r.modes.push(process.env.MGU_RENDERER); r.d.gpu = process.env.MGU_RENDERER === 'auto' ? {} : null; },
        openSheet(s) { r.d.sheet = s; return true; } };
    const ctx = { ui: { image: async () => { r.frames++; }, onClick() {} }, display: r.d, spec, theme: () => themes.theme(),
        settings: { get: (k) => r.cfg[k], set(k, v) { r.cfg[k] = v; r.ls.forEach((f) => f(k, v)); }, onChange: (f) => r.ls.push(f) },
        log: { info() {}, warn: (m) => r.warns.push(m), error: (m) => r.warns.push(m) },
        onTab(f) { r.tab = f; }, onTap(f) { r.tap = f; }, onScroll() {}, onLayout(f) { r.layout = f; }, hideButton() {}, canvas: () => new Recorder(1600, 520, {}) };
    r.st = Object.assign({ on: true, mode: 'PHEV_SPORT_INDIVIDUAL', speed: 62, state: 10, missing: null, manual: false, last: null }, status);
    r.pages = createPages({ ctx, status: () => r.st, reset: () => { r.resets++; }, logFile: path.join(S, 'none.log') });
    r.draw = (tab) => { if (tab) r.pages.go(tab); const cv = new Recorder(1600, 520, {}); r.pages.page(cv); r.keys = cv.targets.map((t) => t.key); r.targets = cv.targets; return r.keys; };
    r.press = (key) => { const t = r.targets.find((x) => x.key === key); assert.ok(t, 'on the page: ' + key); t.run(); };
    return r;
}

(async () => {
    await test('every page is drawn in any state, in English and in Russian, and inside the picture', () => {
        ['en', 'ru'].forEach((l) => {
            lang = l; assert.strictEqual(require(path.join(S, 'view')).tr('a', 'b'), l === 'en' ? 'a' : 'b');
            [{}, { mode: null, speed: null, state: null }, { on: false }, { speed: 0, manual: true }, { speed: 300 }, { missing: ['speed'] }].forEach((st) => [true, false].forEach((keys) => {
                const r = make({ keys }, st);
                ['modes', 'buttons', 'settings', 'log'].forEach((tab) => {
                    r.draw(tab);
                    r.targets.forEach((t) => assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.w <= 1600 && t.y + t.h <= 520, tab + ' ' + t.key));
                });
                assert.deepStrictEqual(r.warns, []);
            }));
        });
        lang = 'en';
    });

    await test('the Settings page has every setting of the menu, each once; with the buttons off only their switch', () => {
        const { SECTIONS, sections } = require(path.join(S, 'pagesettings')), r = make({ keys: true });
        assert.deepStrictEqual([].concat(...SECTIONS.map((s) => s.keys)).filter((k) => k[0] !== '*').sort(), spec.settings.map((s) => s.key).sort());
        assert.deepStrictEqual(sections(r.pages.helpers).map((s) => s.id), SECTIONS.map((s) => s.id));
        r.cfg.keys = false;
        assert.deepStrictEqual(sections(r.pages.helpers).map((s) => [s.id, s.keys.length]), [['mode', 8], ['keys', 1], ['about', 2]]);
    });

    await test('the buttons switched off on their own page: the tab goes, the app is in Settings beside the switch, the choices stay', () => {
        const r = make({ keys: true, nav: 'apps', navCarplay: 'carplay' });
        r.draw('buttons'); assert.ok(r.keys.indexOf('navCarplay') >= 0 && r.keys.indexOf('knobDown') >= 0);
        r.press('keys');
        assert.strictEqual(r.cfg.keys, false); assert.strictEqual(r.pages.tab(), 'settings'); assert.strictEqual(r.cfg.navCarplay, 'carplay');
        r.draw(); assert.ok(r.keys.indexOf('keys') >= 0 && r.keys.indexOf('navCarplay') < 0);
        r.tab(1); assert.strictEqual(r.pages.tab(), 'settings', 'the second tab is Settings now');
        r.draw(); r.press('keys'); r.tab(1); assert.strictEqual(r.pages.tab(), 'buttons');
    });

    await test('all the settings of the buttons are on the Buttons page', () => {
        const r = make({ keys: true }), has = r.draw('buttons').join(' ');
        spec.settings.map((s) => s.key).filter((k) => ['enabled', 'low', 'high', 'up', 'down', 'delay', 'manual', 'atStart'].indexOf(k) < 0)
            .forEach((k) => assert.ok(new RegExp('(^| )' + k + '\\d?( |$)').test(has), k + ' in ' + has));
    });

    await test('the flags: the lower speed stays under the upper one, saved when left, nothing written before', () => {
        const r = make({ up: 30, down: 25 }); r.draw('modes');
        r.press('down'); for (let i = 0; i < 40; i++) r.d.sheet.move(1);
        assert.strictEqual(r.cfg.down, 25); r.d.sheet.onClose(); assert.ok(r.cfg.down < 30 && r.cfg.down > 25);
        r.press('up'); for (let i = 0; i < 40; i++) r.d.sheet.move(-1);
        r.d.sheet.onClose(); assert.ok(r.cfg.up > r.cfg.down);
        const steps = (k) => spec.settings.find((s) => s.key === k).steps;
        assert.ok(steps('up').indexOf(r.cfg.up) >= 0 && steps('down').indexOf(r.cfg.down) >= 0);
        const { flags } = require(path.join(S, 'pagemodes'));
        assert.ok(flags(10, 15) && flags(150, 160));
    });

    await test('the reset asks first', () => {
        const r = make({ keys: true }); r.pages.go('buttons');
        r.pages.helpers.reset(); assert.strictEqual(r.resets, 0); assert.strictEqual(r.pages.helpers.armed(), true);
        r.pages.helpers.reset(); assert.strictEqual(r.resets, 1); assert.strictEqual(r.pages.helpers.armed(), false);
    });

    await test('closed: no renderer, no frame, no timer; the renderer is let go a little after the screen', async () => {
        process.env.MGU_RENDERER = 'software';
        const r = make({});
        for (let i = 0; i < 50; i++) r.pages.status();
        await wait(300); assert.deepStrictEqual([r.frames, r.modes], [0, []], 'never opened');
        r.pages.show(); assert.deepStrictEqual(r.modes, ['auto']); assert.strictEqual(r.frames, 1);
        for (let i = 0; i < 50; i++) r.pages.status();
        await wait(300); assert.strictEqual(r.frames, 2, 'fifty speeds, one frame');
        await wait(1900); assert.ok(r.frames >= 3 && r.frames <= 5, 'the sign of life, once a second: ' + r.frames);
        r.d.keepTimer = setInterval(() => {}, 1000);
        r.pages.hide(); const n = r.frames; r.pages.status();
        await wait(CLOSE_MS - 500); r.pages.show(); r.pages.hide();
        assert.deepStrictEqual(r.modes, ['auto'], 'opened again at once: the same connection');
        const m = r.frames; await wait(CLOSE_MS + 200);
        assert.ok(m <= n + 1 && r.frames === m); assert.deepStrictEqual(r.modes, ['auto', 'software']); assert.strictEqual(r.d.keepTimer, null);
        assert.deepStrictEqual(r.warns, []);
    });

    await test('an error on a page is logged and goes no further', () => {
        const r = make({}); r.pages.show(); r.st = null;
        r.pages.helpers.paint(); assert.ok(/pages draw/.test(r.warns[0])); r.pages.hide();
    });

    await test('main.js loads the pages only when the screen opens; no syntax newer than the car\'s Node 8', () => {
        const main = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
        assert.strictEqual(main.match(/require\('\.\/pages'\)/g).length, 1); assert.ok(/const drawn = \(\) => \{[\s\S]{0,200}require\('\.\/pages'\)/.test(main));
        assert.ok(/process\.env\.MGU_RENDERER = 'software'/.test(main));
        FILES.concat('main.js').forEach((f) => {
            const s = fs.readFileSync(path.join(APP, f), 'utf8');
            [/\?\.[a-z([]/i, /\?\?/, /catch \{/, /\{ ?\.\.\./, /\.flat(Map)?\(/, /fromEntries|matchAll|replaceAll|\.at\(/, /[^\w.]\d[\d_]*n\b/].forEach((re) => assert.ok(!re.test(s), f + ' ' + re));
        });
    });
    console.log(passed + ' passed');
    process.exit(process.exitCode || 0);
})();
