'use strict';
/**
 * test/auto_drive_mode_pages_test.js - the drawn screen of Auto Drive Mode X (screen.js, pages.js and its pages): what is on the tabs,
 * every setting reachable, the still speed scale, the reset, and that nothing is drawn, connected or kept while the screen is closed.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..'), APP = path.join(ROOT, 'apps', 'auto_drive_mode');
const KIT = path.join(ROOT, 'third_party', 'cauliflowermossgrape-idrive7-apps', 'kit', 'runtime');
const xspec = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
const FILES = ['screen.js', 'draw.js', 'pages.js', 'pagemodes.js', 'pagebuttons.js', 'pagesettings.js', 'pagelog.js', 'pagepad.js', 'pageparts.js', 'pagemaps.js', 'pagesigns.js'];
const OWN = FILES.slice(7);                               // the touchpad's: only in Auto Drive Mode X for now
const PADS = ['pad', 'when', 'padMaps', 'bmwMap', 'map', 'panBy', 'pan', 'speed', 'glide', 'tap2', 'mapBack', 'mapBackAfter', 'signMap', 'signs', 'signMs', 'signPlace'];
const S = fs.mkdtempSync(path.join(os.tmpdir(), 'admx_pages_'));
process.on('exit', () => fs.rmSync(S, { recursive: true, force: true }));
fs.readdirSync(APP).filter((f) => /\.js$/.test(f)).forEach((f) => fs.copyFileSync(path.join(APP, f), path.join(S, f)));
fs.cpSync(KIT, path.join(S, 'kit'), { recursive: true });

let passed = 0;
async function test(name, fn) {
    try { await fn(); open.splice(0).forEach((r) => r.screen.hide()); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
}
const open = [];
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
let lang = 'en';
require(path.join(S, 'kit', 'i18n')).getLanguage = () => lang;                // before the pages take it
const { Recorder } = require(path.join(S, 'kit', 'record')), themes = require(path.join(S, 'kit', 'themes'));
const { createScreen, forget, CLOSE_MS } = require(path.join(S, 'screen'));
const PAGE_FILES = ['pages', 'pagemodes', 'pagebuttons', 'pagesettings', 'pagelog', 'draw', 'pagepad', 'pageparts', 'pagemaps', 'pagesigns'].map((f) => path.join(S, f + '.js'));
const main = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
const inside = () => PAGE_FILES.filter((f) => require.cache[f]).length;

function make(over, own, service) {
    const spec = own || xspec;
    const r = { cfg: {}, warns: [], frames: 0, resets: 0, gcs: 0, opened: [], invalid: false, modes: [], ls: [] };
    spec.settings.forEach((s) => { r.cfg[s.key] = s.default; });
    Object.assign(r.cfg, over);
    r.d = { focusKey: null, sheet: null, gpu: null, keepTimer: null, last: {}, recorders: new Map([[1, 1]]), own: () => true, active: () => !!r.d.gpu, _focus() {},
        _mode() { r.modes.push(process.env.MGU_RENDERER); r.d.gpu = process.env.MGU_RENDERER === 'auto' && !r.noGpu ? {} : null; },
        openSheet(s) { r.d.sheet = s; return true; } };
    const ctx = { ui: { image: async () => { r.frames++; }, onClick() {}, _invalidate() { r.invalid = true; } }, display: r.d, spec, theme: () => themes.theme(),
        settings: { get: (k) => r.cfg[k], set(k, v) { r.cfg[k] = v; r.ls.forEach((f) => f(k, v)); }, onChange: (f) => r.ls.push(f) },
        log: { info() {}, warn: (m) => r.warns.push(m), error: (m) => r.warns.push(m) },
        onTab(f) { r.tab = f; }, onTap(f) { r.tap = f; }, onScroll(f) { r.scroll = f; }, onLayout(f) { r.layout = f; }, hideButton() {}, canvas: () => new Recorder(1600, 520, {}) };
    r.screen = createScreen({ ctx, load: () => { if (r.broken) throw new Error('no pages'); return require(path.join(S, 'pages')); }, failed: () => r.opened.push('MENU'),
        pages: { reset: () => { r.resets++; }, logFile: path.join(S, 'none.log'), service }, gc: () => { r.gcs++; },
        unload: () => { forget(PAGE_FILES, require.cache); require(path.join(S, 'kit', 'gauges')).drop(); } });
    r.state = r.screen.state;
    r.draw = (tab) => { if (tab === 'log') { tab = 'settings'; r.state.section = 'log'; } if (!r.pages) { r.screen.show(); r.pages = r.screen.pages(); } if (tab) r.pages.go(tab); r.cv = new Recorder(1600, 520, {}); r.pages.draw(r.cv); r.keys = r.cv.targets.map((t) => t.key); r.targets = r.cv.targets; return r.keys; };
    open.push(r);
    r.press = (key) => { const t = r.targets.find((x) => x.key === key); assert.ok(t, 'on the page: ' + key); t.run(); };
    return r;
}

const spec = xspec;
(async () => {
    await test('every page is drawn in any state, in English and in Russian, and inside the picture', () => {
        ['en', 'ru'].forEach((l) => {
            lang = l; assert.strictEqual(require(path.join(S, 'view')).tr('a', 'b'), l === 'en' ? 'a' : 'b');
            [{}, { enabled: false }, { up: 10, down: 0 }, { up: 160, down: 150 }, { up: 120, down: 0 }, { low: 'ECO_PRO_INDIVIDUAL', high: 'PHEV_SPORT_PLUS' }].forEach((cfg) => [true, false].forEach((keys) => {
                const r = make(Object.assign({ keys }, cfg));
                ['modes', 'buttons', 'settings', 'log', 'log:qr'].forEach((tab) => {
                    if (tab === 'log:qr') { r.press(tab); r.draw(); } else r.draw(tab);
                    r.targets.forEach((t) => assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.w <= 1600 && t.y + t.h <= 520, tab + ' ' + t.key));
                });
                assert.deepStrictEqual(r.warns, []); r.screen.hide();
            }));
        });
        lang = 'en';
    });

    await test('the Settings page has every setting of the menu, each once; with the buttons off only their switch', () => {
        const r = make({ keys: true }); r.draw('settings'); const { SECTIONS, sections } = require(path.join(S, 'pagesettings'));
        assert.deepStrictEqual([].concat(...SECTIONS.map((s) => s.keys)).filter((k) => k[0] !== '*').concat('keys').sort(), spec.settings.map((s) => s.key).filter((k) => k === 'pad' || k === 'when' || PADS.indexOf(k) < 0).sort(), 'the touchpad: only its switch and when it works, the rest on its own tab');
        assert.deepStrictEqual(sections(r.pages.helpers).map((s) => s.id), SECTIONS.map((s) => s.id));
        r.cfg.keys = false;
        assert.deepStrictEqual(sections(r.pages.helpers).map((s) => [s.id, s.keys.length]), [['mode', 8], ['keys', 1], ['pad', 2], ['log', 0], ['about', 3]]); r.screen.hide();
    });

    await test('the buttons switched off on their own page: the tab goes, the app is in Settings beside the switch, the choices stay', () => {
        const r = make({ keys: true, nav: 'apps', navCarplay: 'carplay' });
        r.draw('buttons'); assert.ok(r.keys.indexOf('navCarplay') >= 0 && r.keys.indexOf('knobDown') >= 0);
        r.press('keys');
        assert.strictEqual(r.cfg.keys, false); assert.strictEqual(r.state.tab, 'settings'); assert.strictEqual(r.cfg.navCarplay, 'carplay');
        r.draw(); assert.ok(r.keys.indexOf('keys') >= 0 && r.keys.indexOf('navCarplay') < 0);
        r.tab(0); r.tab(1); assert.strictEqual(r.state.tab, 'settings', 'the second tab is Settings now: the touchpad is off too');
        r.draw(); r.press('keys'); r.tab(1); assert.strictEqual(r.state.tab, 'buttons');
    });

    await test('all the settings of the buttons are on the Buttons page', () => {
        const r = make({ keys: true }), has = r.draw('buttons').join(' ');
        spec.settings.map((s) => s.key).filter((k) => ['enabled', 'low', 'high', 'up', 'down', 'delay', 'manual', 'atStart', 'language'].concat(PADS).indexOf(k) < 0)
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
        const r = make({ keys: true }); r.draw('buttons');
        r.pages.helpers.reset(); assert.strictEqual(r.resets, 0); assert.strictEqual(r.pages.helpers.armed(), true);
        r.pages.helpers.reset(); assert.strictEqual(r.resets, 1); assert.strictEqual(r.pages.helpers.armed(), false);
    });

    await test('the language: the car\'s, or the one chosen in the app; at once, after a start too, and only in an app with the setting', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'own_lang_')), seen = [];
        fs.mkdirSync(path.join(dir, 'kit'));
        fs.copyFileSync(path.join(ROOT, 'ru', 'auto_language', 'auto-language.js'), path.join(dir, 'auto-language.js'));
        fs.writeFileSync(path.join(dir, 'auto-language.json'), JSON.stringify({ defaultLanguage: 'en', languages: { en: {}, ru: { Log: 'Лог' } } }));
        fs.writeFileSync(path.join(dir, 'kit', 'locale.json'), '{}');
        fs.writeFileSync(path.join(dir, 'kit', 'i18n.js'), 'exports.setLanguage = (l) => { exports.now = l; exports.n = (exports.n || 0) + 1; };');
        const boot = (saved, withSetting) => {
            Object.keys(require.cache).filter((k) => k.indexOf(dir) >= 0 || k.indexOf(fs.realpathSync(dir)) >= 0).forEach((k) => delete require.cache[k]);
            const auto = require(path.join(dir, 'auto-language.js')), i18n = require(path.join(dir, 'kit', 'i18n')), ls = [], cfg = { language: saved };
            const settings = { get: (k) => cfg[k], set(k, v) { cfg[k] = v; ls.forEach((f) => f(k, v)); }, onChange: (f) => ls.push(f) };
            const ctx = { settings, spec: withSetting ? spec : { settings: [] }, signals: { watch: (i, n, h) => { seen.push(h); return Promise.resolve(null); } }, log: {} };
            auto.attach({ settings, spec: ctx.spec, signals: ctx.signals }); auto.attach(ctx);
            return { auto, i18n, ls, settings };
        };
        let r = boot('car', true);
        assert.strictEqual(r.ls.length, 1, 'one listener for the background and the screen');
        assert.strictEqual(r.auto.getLanguage(), 'en'); r.auto.setLanguage('RUSSISCH'); assert.strictEqual(r.auto.getLanguage(), 'ru');
        r.auto.setLanguage('DEUTSCH'); assert.strictEqual(r.auto.getLanguage(), 'en', 'any other language of the car: English');
        r.settings.set('language', 'ru'); assert.strictEqual(r.i18n.now, 'ru', 'at once');
        const n = r.i18n.n; r.settings.set('up', 40); r.auto.setLanguage('DEUTSCH'); r.auto.setLanguage('RUSSISCH'); assert.strictEqual(r.i18n.n, n, 'nothing done when nothing changes');
        r.settings.set('language', 'en'); assert.strictEqual(r.i18n.now, 'en'); r.settings.set('language', 'car'); assert.strictEqual(r.i18n.now, 'ru', 'what the car told meanwhile');
        r = boot('ru', true); assert.strictEqual(r.i18n.now, 'ru', 'saved: before the car has told'); r.auto.setLanguage('ENGLISCH_UK'); assert.strictEqual(r.auto.getLanguage(), 'ru');
        r = boot('ru', false); assert.strictEqual(r.ls.length, 0); assert.strictEqual(r.auto.getLanguage(), 'en', 'the translated apps follow the car');
        [APP, path.join(ROOT, 'apps', 'auto_drive_mode_basic'), path.join(ROOT, 'apps', 'idrive_buttons'), path.join(ROOT, 'third_party', 'asloocod-mgu-apps', 'apps', 'vr_hud_turn')].forEach((a) => {
            const s = JSON.parse(fs.readFileSync(path.join(a, 'app.json'), 'utf8')).settings.find((q) => q.key === 'language');
            assert.deepStrictEqual([s.default, s.options.map((q) => q[0])], ['car', ['car', 'ru', 'en']], a);
        });
        fs.rmSync(dir, { recursive: true, force: true });
    });

    await test('the scale stands still: nothing of the car reaches the pages, and the same settings make the same picture', () => {
        FILES.forEach((f) => assert.ok(!/\bstatus\(\)|statusLines|ctrl\b/.test(fs.readFileSync(path.join(APP, f), 'utf8').replace(/state: \(\).*/, '')), f));
        assert.ok(/bgx\.setListener\(show\);/.test(main), 'a new speed goes to the status lines of the car\'s own menu only');
        const r = make({ up: 30, down: 25 }), words = () => Buffer.from(r.cv.words().slice().buffer).toString('base64');
        r.draw('modes'); const a = words(); r.draw(); assert.strictEqual(words(), a);
        r.cfg.up = 40; r.draw(); assert.notStrictEqual(words(), a); r.screen.hide();
    });

    await test('closed: no renderer, no frame, no timer, and the pages, fonts and pictures are let go; it opens again where it was', async () => {
        await wait(CLOSE_MS + 100);                                          // the screens of the tests above
        process.env.MGU_RENDERER = 'software';
        const timers = () => (process._getActiveHandles ? process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length : 0);
        const r = make({ keys: true }), t0 = timers();
        for (let i = 0; i < 50; i++) r.ls.forEach((f) => f('up', i));
        await wait(50); assert.deepStrictEqual([r.frames, r.modes, inside(), timers()], [0, [], 0, t0], 'never opened');
        r.screen.show(); assert.deepStrictEqual([r.modes, r.frames], [['auto'], 1]);
        r.screen.go('buttons'); assert.strictEqual(r.frames, 2); assert.ok(require(path.join(S, 'kit', 'record')).atlasList.length > 0);
        for (let i = 0; i < 50; i++) r.ls.forEach((f) => f('up', i));
        await wait(50); assert.strictEqual(r.frames, 3, 'fifty changes, one frame');
        await wait(2100); assert.ok(r.frames >= 4 && r.frames <= 6, 'the sign of life, once a second: ' + r.frames);
        r.screen.pages().helpers.reset();
        r.d.keepTimer = setInterval(() => {}, 1000);
        r.screen.hide(); r.ls.forEach((f) => f('up', 1));
        await wait(CLOSE_MS - 500); r.screen.show(); assert.deepStrictEqual(r.modes, ['auto'], 'opened again at once: the same connection'); r.screen.hide();
        const n = r.frames; await wait(CLOSE_MS + 200);
        const rec = require(path.join(S, 'kit', 'record'));
        assert.deepStrictEqual([r.frames, r.modes, r.d.keepTimer, r.d.last, r.d.recorders.size, r.invalid, r.gcs, inside(), rec.atlasList.length, rec.layerById.size, timers(), r.resets],
            [n, ['auto', 'software'], null, null, 0, true, 1, 0, 0, 0, t0, 0]);
        Object.keys(require.cache).forEach((k) => require.cache[k].children.forEach((c) => assert.ok(PAGE_FILES.indexOf(c.filename) < 0, k + ' still holds ' + c.filename)));
        r.ls.forEach((f) => f('keys', true)); r.tap(5, 5); r.tab(1); assert.strictEqual(r.scroll(50), false); await wait(50); assert.strictEqual(r.frames, n);
        r.screen.show(); assert.strictEqual(r.state.tab, 'buttons'); assert.strictEqual(r.frames, n + 1);
        // every glyph atlas named by the picture and its layers is there again to be sent
        const cv = new Recorder(1600, 520, {}); r.screen.pages().draw(cv);
        const need = new Set(cv.atlases); cv.layersUsed.forEach((id) => { const L = rec.layerById.get(id); assert.ok(L); L.atlases.forEach((x) => need.add(x)); });
        need.forEach((id) => assert.ok(rec.atlasById(id), 'atlas ' + id));
        r.screen.hide(); await wait(CLOSE_MS + 100); assert.deepStrictEqual(r.warns, []);
    });

    await test('without the renderer a frame comes a little later and seldom; pages that do not load: the car\'s own menu; an error on a page is only logged', async () => {
        const r = make({}); r.noGpu = true; r.screen.show(); assert.strictEqual(r.frames, 0);
        await wait(800); assert.strictEqual(r.frames, 1);
        for (let i = 0; i < 10; i++) { r.ls.forEach((f) => f('up', i)); await wait(20); }
        assert.strictEqual(r.frames, 1); await wait(1500); assert.strictEqual(r.frames, 2); r.screen.hide();
        const b = make({}); b.broken = true; b.screen.show(); assert.deepStrictEqual([b.opened, b.frames, b.screen.visible()], [['MENU'], 0, false]);
        const e = make({}); e.screen.show(); delete e.cfg.low; e.screen.pages().draw = () => { throw new Error('x'); }; e.screen.go('modes'); assert.ok(/screen draw/.test(e.warns[0])); e.screen.hide();
    });

    await test('main.js: the renderer off before the kit, the pages only when the screen opens; nothing newer than the car\'s Node 8', () => {
        assert.ok(main.indexOf("process.env.MGU_RENDERER = 'software'") < main.indexOf("require('./kit/mgu')"));
        assert.ok(/load: \(\) => require\('\.\/pages'\)/.test(main)); assert.strictEqual(main.match(/require\('\.\/pages'\)/g).length, 1);
        assert.deepStrictEqual(main.match(/const PAGE_FILES = \[(.*?)\]/)[1].replace(/['\s]/g, '').split(','), PAGE_FILES.map((f) => path.basename(f, '.js')));
        const used = new Set(); const look = (f) => { if (used.has(f)) return; used.add(f); (fs.readFileSync(path.join(APP, f + '.js'), 'utf8').match(/require\('\.\/([a-z]+)'\)/g) || []).forEach((q) => look(/\.\/([a-z]+)/.exec(q)[1])); };
        look('pages'); ['view', 'applog', 'padlog', 'actions', 'signs'].forEach((k) => used.delete(k));           // the background uses these two
        assert.deepStrictEqual(Array.from(used).sort(), PAGE_FILES.map((f) => path.basename(f, '.js')).sort(), 'every page file is forgotten when the screen closes');
        FILES.concat('main.js').forEach((f) => {
            const s = fs.readFileSync(path.join(APP, f), 'utf8');
            [/\?\.[a-z([]/i, /\?\?/, /catch \{/, /\{ ?\.\.\.(?!args)/, /\.flat(Map)?\(/, /fromEntries|matchAll|replaceAll|\.at\(/, /[^\w.]\d[\d_]*n\b/].forEach((re) => assert.ok(!re.test(s), f + ' ' + re));
        });
    });
    await test('the plain Auto Drive Mode and iDrive Buttons have the same page files and the tabs of their own settings; the switch of iDrive Buttons is "enabled"', () => {
        [['auto_drive_mode_basic', ['modes', 'settings'], ['mode', 'log', 'about'], 'pagebuttons.js'], ['idrive_buttons', ['buttons', 'settings'], ['keys', 'hold', 'knob', 'phone', 'pad', 'log', 'about'], 'pagemodes.js']].forEach((a) => {
            const dir = path.join(ROOT, 'apps', a[0]), own = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')), m = fs.readFileSync(path.join(dir, 'main.js'), 'utf8');
            const none = a[0] === 'idrive_buttons' ? [] : OWN;          // the touchpad: X, and since 0.4.0 iDrive Buttons
            none.forEach((f) => assert.ok(!fs.existsSync(path.join(dir, f)), f));
            FILES.filter((f) => f !== a[3] && none.indexOf(f) < 0).forEach((f) => assert.strictEqual(fs.readFileSync(path.join(dir, f), 'utf8'), fs.readFileSync(path.join(APP, f), 'utf8'), a[0] + '/' + f));
            assert.ok(!fs.existsSync(path.join(dir, a[3])));
            assert.deepStrictEqual(m.match(/const PAGE_FILES = \[(.*?)\]/)[1].replace(/['\s]/g, '').split(',').sort(), FILES.filter((f) => f !== a[3] && f !== 'screen.js' && none.indexOf(f) < 0).map((f) => f.slice(0, -3)).sort());
            assert.ok(m.indexOf("process.env.MGU_RENDERER = 'software'") < m.indexOf("require('./kit/mgu')")); assert.ok(!/'MAIN'\) \{ written|isVisible\('MAIN'\) \|\|/.test(m));
            assert.deepStrictEqual(own.screens.map((s) => s.name), ['MAIN', 'MENU', 'LOG', 'QR']);
            ['en', 'ru'].forEach((l) => {
                lang = l;
                const service = a[0] === 'idrive_buttons' ? { rows: () => ['27.12 10:00:00 start 1', '28.12 11:00:00 nav hidden'], qr: () => ['x'] } : undefined;
                const r = make({}, own, service); r.draw(a[1][0]);
                const { sections } = require(path.join(S, 'pagesettings'));
                assert.deepStrictEqual(r.pages.tabs(), a[1]); assert.deepStrictEqual(sections(r.pages.helpers).map((s) => s.id), a[2]);
                assert.deepStrictEqual([].concat(...sections(r.pages.helpers).map((s) => s.keys)).filter((k) => k[0] !== '*').sort(), own.settings.map((s) => s.key).filter((k) => ['padMaps', 'bmwMap', 'map', 'panBy', 'pan', 'speed', 'glide', 'tap2', 'mapBack', 'mapBackAfter', 'signMap', 'signs', 'signMs', 'signPlace'].indexOf(k) < 0).sort(), 'the rest is on the page Touchpad');
                a[1].concat('log').forEach((tab) => { r.draw(tab); r.targets.forEach((q) => assert.ok(q.x >= 0 && q.y >= 0 && q.x + q.w <= 1600 && q.y + q.h <= 520, tab + ' ' + q.key)); });
                if (service) {
                    r.press('log:service'); r.draw(); assert.deepStrictEqual([r.pages.log.state().svc, r.pages.log.state().rows], [true, 3]); r.press('log:qr'); r.draw(); assert.ok(r.pages.log.state().qr);
                    r.draw('buttons'); r.press('enabled'); assert.strictEqual(r.cfg.enabled, false); assert.strictEqual(r.state.tab, 'settings'); assert.deepStrictEqual(r.pages.tabs(), ['settings']);
                    r.draw(); assert.ok(r.keys.indexOf('enabled') >= 0 && r.keys.indexOf('navHold') < 0);
                } else { assert.ok(!r.keys.some((k) => k === 'log:service')); r.cfg.enabled = false; r.ls.forEach((f) => f('enabled', false)); assert.strictEqual(r.state.tab, 'settings', 'nothing goes'); }
                assert.deepStrictEqual(r.warns, []);
            });
            lang = 'en';
        });
    });

    console.log(passed + ' passed' + (process.exitCode ? ', FAILED' : ''));
    process.exit(process.exitCode || 0);
})();
