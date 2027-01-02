'use strict';
/**
 * test/hud_turn_pages_test.js - the drawn screen of HUD Signals (screen.js, pages.js and what it loads): every tab in both languages,
 * every setting reachable, the picture of the HUD follows a change at once, and a closed screen costs nothing: no frame, no
 * renderer, no page in memory.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..'), BASE = path.join(ROOT, 'third_party', 'asloocod-mgu-apps'), APP = path.join(BASE, 'apps', 'vr_hud_turn');
const spec = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
const S = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hud_pages_')));
const copy = (from, to) => { fs.mkdirSync(to); fs.readdirSync(from).forEach((f) => { const a = path.join(from, f), b = path.join(to, f); if (fs.statSync(a).isDirectory()) copy(a, b); else fs.copyFileSync(a, b); }); };
const drop = (dir) => { fs.readdirSync(dir).forEach((f) => { const a = path.join(dir, f); if (fs.statSync(a).isDirectory()) drop(a); else fs.unlinkSync(a); }); fs.rmdirSync(dir); };
process.on('exit', () => drop(S));
fs.readdirSync(APP).filter((f) => /\.js$|^gearfont/.test(f)).forEach((f) => fs.copyFileSync(path.join(APP, f), path.join(S, f)));
copy(path.join(BASE, 'kit', 'runtime'), path.join(S, 'kit'));

let passed = 0;
async function test(name, fn) {
    try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
}
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
let lang = 'en';
require(path.join(S, 'kit', 'i18n')).getLanguage = () => lang;                // before the pages take it
const record = require(path.join(S, 'kit', 'record')), themes = require(path.join(S, 'kit', 'themes'));
const { Recorder } = record;
const { createScreen, forget, CLOSE_MS, HOLD_MS, RUN_MS } = require(path.join(S, 'screen'));
const { Display } = require(path.join(S, 'kit', 'display'));
const { wireMenu } = require(path.join(S, 'menu'));
const main = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
const PAGE_FILES = eval(/const PAGE_FILES = (\[[^\]]*\])/.exec(main)[1]).map((f) => path.join(S, f + '.js'));

const TABS = ['arrows', 'middle', 'fuel', 'tacho', 'blind', 'lane', 'doors', 'extra', 'settings'];
function make(over, replies) {
    const r = { cfg: {}, warns: [], frames: 0, modes: [], ls: [], opened: [], sent: [], clicks: {}, gcs: 0 };
    spec.settings.forEach((s) => { r.cfg[s.key] = s.default; });
    Object.assign(r.cfg, over);
    const d = r.d = { focusKey: null, sheet: null, gpu: null, keepTimer: null, last: 1, recorders: new Map([[1, 1]]), own: () => !!d.gpu, active: () => !!d.gpu, _focus() {},
        _mode() { r.modes.push(process.env.MGU_RENDERER); d.gpu = process.env.MGU_RENDERER === 'auto' && !r.noGpu ? {} : null; },
        openSheet(s) { r.sheet = s; return true; } };
    const ui = { image: () => { r.frames++; return Promise.resolve(); }, onClick: (n, f) => { r.clicks[n] = f; }, open: (n) => r.opened.push(n), text: () => {}, visible: () => {}, _invalidate() { r.invalid = true; } };
    const settings = { schema: spec.settings, get: (k) => r.cfg[k], set(k, v) { r.cfg[k] = v; r.ls.forEach((f) => f(k, v)); }, onChange: (f) => r.ls.push(f),
        shown: (s) => !s.hidden && Object.keys(s.when || {}).every((k) => s.when[k].indexOf(r.cfg[k]) >= 0) };
    const log = { info() {}, warn: (m) => r.warns.push(m), error: (m) => r.warns.push(m) };
    const ctx = { ui, display: d, spec, settings, log, theme: () => themes.theme(), onTab(f) { r.tab = f; }, onTap(f) { r.tap = f; }, onLayout(f) { r.layout = f; }, hideButton() {},
        canvas: () => (r.cv = new Recorder(1600, 520, {})) };
    r.menu = wireMenu({ ui, settings, log, setTimeout, clearTimeout, changed: () => { if (r.screen) r.screen.later(); },
        request: (l) => { r.sent.push(l); return Promise.resolve((replies || {})[l] || (l === 'state' ? 'off' : l === 'rec status' ? 'rec off 0 0' : 'ok normal')); } });
    r.screen = createScreen({ ctx, menu: r.menu, load: r.load || (() => (r.broken ? require(path.join(S, 'nothing')) : require(path.join(S, 'pages')))), failed: () => r.opened.push('MENU'),
        unload: () => { forget(PAGE_FILES, require.cache); record.drop(); }, gc: () => { r.gcs++; } });
    r.look = () => { r.targets = r.cv.targets; r.keys = r.targets.map((t) => t.key); return r.keys; };
    r.go = (tab) => { r.screen.go(tab); return r.look(); };
    r.press = (key) => { const t = r.targets.find((x) => x.key === key); assert.ok(t, 'on the page: ' + key + ' in ' + r.keys); t.run(); };
    r.words = () => Buffer.from(r.cv.words().slice().buffer).toString('base64');
    return r;
}
const close = async (r) => { r.screen.hide(); await wait(CLOSE_MS + 100); };

(async () => {
    process.env.MGU_RENDERER = 'software';

    await test('every tab is drawn with any choice, in English and in Russian, and its fields are inside the picture, none over another', async () => {
        const items = require(path.join(APP, 'extras')).ITEMS;
        const choices = [{}, { fuel: true, bottom: 'petrol' }, { blind: false, ghost: 'off' }, { top: 'off', bottom: 'off', fuel: true, fuel_look: 'bare' }, { blind_place: 'free', blind_look: 'bar', text_color: 'arrows', color: 'violet' },
            { top: 'range', bottom: 'electric', layout: 'one', top_scale: 160, bottom_scale: 160, up: -120, shift: 250, fuel: true, fuel_look: 'cluster', fuel_long: 200, fuel_thick: 200 }]
            .concat([{ tacho: true }, { tacho: true, tacho_look: 'arc', temps_layout: 'row', temps_marks: 'icons', tacho_scale: 200 }, { tacho: true, tacho_look: 'dial', temps_marks: 'none', temps_hide: false, temps_up: -200 }, { tacho: true, tacho_look: 'wings', temps_oil: false, temps_coolant: false, tacho_scale: 40, tacho_lights: false, tacho_up: -200 }])
            .concat(items.map((id, i) => ({ extra_1: id, extra_2: items[(i + 1) % items.length], extra_3: items[(i + 2) % items.length], extra_4: items[(i + 3) % items.length], extra_layout: i % 2 ? 'row' : 'column', extra_scale: 50 + i * 10, extra_color: i % 3 ? 'arrows' : 'gray', fuel_look: i % 2 ? 'bare' : 'scale' })))
            .concat(spec.settings.find((s) => s.key === 'text_level').options.map((o) => ({ text_level: o[0], bottom: 'average', fuel: true, fuel_look: 'pointer', color: 'white' })));
        for (const l of ['en', 'ru']) {
            lang = l;
            for (const c of choices) {
                const r = make(c); r.screen.show();
                TABS.forEach((tab) => (tab === 'settings' ? ['arrows', 'rows', 'text', 'fuel', 'blind', 'lane', 'doors', 'tacho', 'tacho_show', 'tacho_engine', 'temps', 'extra', 'extra_look', 'log', 'about'] : tab === 'tacho' ? [0, 1, 2, 3] : [null]).forEach((section) => {
                    r.screen.state.section = section; r.screen.state.tacho = section; r.go(tab);
                    const what = l + ' ' + tab + ' ' + section + ' ' + JSON.stringify(c);
                    assert.strictEqual(new Set(r.keys).size, r.keys.length, 'one key, one field ' + what);
                    r.targets.forEach((t, i) => {
                        assert.ok(t.x >= 0 && t.y >= 38 && t.x + t.w <= 1600 && t.y + t.h <= 520, what + ' ' + t.key);
                        r.targets.slice(i + 1).forEach((q) => assert.ok(t.x + t.w <= q.x + 0.01 || q.x + q.w <= t.x + 0.01 || t.y + t.h <= q.y + 0.01 || q.y + q.h <= t.y + 0.01, what + ': ' + t.key + ' over ' + q.key));
                    });
                }));
                assert.deepStrictEqual(r.warns, []);
                r.screen.hide();
            }
        }
        lang = 'en';
    });

    await test('the third look of the doors: in the list of "Settings" only, not on the page; the picture follows it', () => {
        const r = make({ doors: true }); r.screen.show(); const on = r.go('doors'); assert.deepStrictEqual(on.filter((k) => /^doors_look/.test(k)), ['doors_look:car', 'doors_look:metal']);
        r.screen.state.section = 'doors'; r.go('settings'); r.press('doors_look'); assert.ok(r.sheet); r.sheet.move(1); r.sheet.move(1); r.sheet.press(); r.sheet.onClose(); assert.strictEqual(r.cfg.doors_look, 'line'); assert.deepStrictEqual(r.warns, []); r.screen.hide();
    });

    await test('every setting is in the list of "Settings" once, and on the page of its own', () => {
        const { SECTIONS } = require(path.join(S, 'pagesettings'));
        assert.deepStrictEqual([].concat(...SECTIONS.map((s) => s.keys)).filter((k) => k[0] !== '*').sort(), spec.settings.filter((s) => !s.hidden && s.key !== 'lang').map((s) => s.key).sort());
        const on = new Set();
        [{ fuel: true, bottom: 'petrol' }, { fuel: true, fuel_look: 'bare' }, { blind_place: 'free' }, { extra_marks: 'words' }, { lane: true }, { doors: true, belts: true }, { tacho: true }].forEach((c) => {
            const r = make(c); r.screen.show();
            ['arrows', 'middle', 'fuel', 'blind', 'lane', 'doors', 'extra'].forEach((tab) => r.go(tab).forEach((k) => on.add(k)));
            [0, 1, 2, 3].forEach((i) => { r.go('tacho'); r.press('part:' + i); r.go('tacho').forEach((k) => on.add(k)); });
            r.screen.hide();
        });
        const has = Array.from(on);
        spec.settings.filter((s) => !s.hidden && ['lang', 'language'].indexOf(s.key) < 0).forEach((s) => assert.ok(has.some((k) => k === s.key || k === s.key + '1' || k.indexOf(s.key + ':') === 0 || k.indexOf(s.key + '=') === 0), s.key + ' in ' + has.join(' ')));
    });

    await test('the picture follows a change at once: colour, place, size, look', async () => {
        const r = make({ bottom: 'petrol', fuel: true }); r.screen.show(); r.go('arrows');
        for (const [k, v] of [['color', 'orange'], ['up', 60], ['shift', 100], ['scale', 160], ['ghost_brightness', 100], ['fuel_look', 'blocks'], ['text_level', 'under'], ['top_scale', 150], ['extra_2', 'cabin'], ['extra_4', 'cabin'], ['extra_3', 'hold'], ['extra_1', 'soc'], ['extra_layout', 'column'], ['extra_up', 60], ['extra_color', 'blue'],
            ['tacho', true], ['tacho_look', 'arc'], ['tacho_look', 'ramp'], ['tacho_up', 100], ['tacho_shift', -60], ['tacho_scale', 90], ['tacho_digits', 200], ['tacho_brightness', 60], ['tacho_light_tall', 50], ['tacho_light_tall', 150], ['tacho_body', 50], ['tacho_body', 150], ['tacho_max', 7000], ['tacho_red', 6000], ['tacho_engine', 'diesel'], ['tacho_cold', false], ['tacho_light_look', 'race'], ['tacho_shift_at', 4000], ['tacho_mode_scale', 200], ['tacho_mode', false], ['tacho_gear', false], ['tacho_peak', false], ['tacho_power', 'off'], ['tacho_lights', false],
            ['temps_coolant', false], ['temps_hide', false], ['temps_coolant', true], ['temps_layout', 'row'], ['temps_up', 4], ['temps_shift', 8], ['temps_marks', 'icons'], ['temps_scale', 120], ['temps_mark_scale', 130], ['temps_brightness', 70], ['temps_mark_brightness', 90], ['temps_oil', false]]) {
            const was = r.words(), n = r.frames;
            r.cfg[k] = v; r.ls.forEach((f) => f(k, v));
            await wait(15);
            assert.ok(r.frames > n && r.words() !== was, k);
        }
        assert.deepStrictEqual(r.warns, []); r.screen.hide();
    });

    await test('the picture is the same on every tab; the close-up lies off the arrows and the marks, or is left out', () => {
        const r = make({ bottom: 'petrol', fuel: true, up: 100, shift: 170 }); r.screen.show(); r.go('arrows');
        const hud = require(path.join(S, 'hudview')), draw = hud.draw, seen = [];
        hud.draw = (cv, b, app, o) => { seen.push(JSON.stringify([b, app, o])); return draw(cv, b, app, o); };
        TABS.filter((t) => t !== 'tacho').forEach((t) => r.go(t));        // there the close-up is of the scale
        hud.draw = draw;
        assert.ok(seen.length >= 5); seen.forEach((x) => assert.strictEqual(x, seen[0]));
        assert.deepStrictEqual(r.warns, []); r.screen.hide();
        const B = { x: 36, y: 100, w: 616, h: 338 }, k = B.w / 800; let frames = 0, none = 0;
        for (const up of [-120, -60, 0, 60, 150]) for (const top_scale of [70, 160]) for (const text_level of ['above', 'both', 'under']) for (const high of [-220, -110, 0, 110, 220]) for (const apart of [60, 300, 760]) {
            const app = Object.assign({}, r.cfg, { up, top_scale, bottom_scale: top_scale, text_level, blind_place: 'free', blind_high: high, blind_apart: apart }), boxes = [], cv = new Recorder(1600, 520, {}), stroke = cv.strokeRoundRect;
            cv.strokeRoundRect = function (x, y, w, h) { if (w === 340) boxes.push({ x, y, w, h }); return stroke.apply(this, arguments); };
            hud.draw(cv, B, app, { left: true, marks: true });
            if (!boxes.length) { none++; continue; }
            frames++;
            const q = boxes[0], s = hud.scene(app), m = s.marks, Y = (y) => B.y + B.h / 2 + (y - 240) * k, what = JSON.stringify([up, top_scale, text_level, high, apart, q]);
            assert.ok(q.y >= B.y && q.y + q.h <= B.y + B.h, what);
            assert.ok(Y(s.p.y + s.p.size / 2) <= q.y || Y(s.p.y - s.p.size / 2) >= q.y + q.h, 'off the arrows ' + what);
            [m.xl, m.xr].forEach((x) => assert.ok(Math.abs(B.x + x * k - q.x - q.w / 2) >= (q.w + m.w * k) / 2 || Math.abs(Y(m.y) - q.y - q.h / 2) >= (q.h + m.h * k) / 2, 'off the marks ' + what));
        }
        assert.ok(frames > 100 && none > 0, frames + ' ' + none);
    });

    await test('+ and –: one step, "Auto" goes on from the size there is, the ends hold; a list opens and sets', () => {
        const r = make({}); r.screen.show(); r.go('arrows');
        r.press('up1'); assert.strictEqual(r.cfg.up, 1); r.press('up-1'); r.press('up-1'); assert.strictEqual(r.cfg.up, -1);
        for (let i = 0; i < 200; i++) r.press('up1');
        assert.strictEqual(r.cfg.up, Math.max.apply(null, spec.settings.find((s) => s.key === 'up').steps));
        r.press('scale1'); assert.ok(r.cfg.scale > 100 && r.cfg.scale <= 200, String(r.cfg.scale));
        r.press('gap-1'); assert.ok(r.cfg.gap > 0, String(r.cfg.gap));
        r.press('ghost'); assert.ok(r.sheet); r.screen.hide();
    });

    await test('a colour of one\'s own: every row of colours has it, by finger and with the controller; an old colour stays as it was', () => {
        const color = require(path.join(S, 'pagecolor')), config = require(path.join(S, 'config')), hud = require(path.join(S, 'hudview')), th = themes.theme();
        const draw = (r) => r.sheet.draw(new Recorder(1600, 520, {}), th);
        const closed = (r, v) => { assert.strictEqual(v, 'close'); const sh = r.sheet; r.sheet = null; sh.onClose(); };
        for (const l of ['en', 'ru']) for (const [tab, key] of [['arrows', 'color'], ['middle', 'text_color'], ['extra', 'extra_color']]) {
            lang = l;
            const r = make({ extra_1: 'oil', [key]: 'amber' }); r.screen.show(); r.go(tab);
            assert.ok(color.isOwn(key, 'amber') && color.ownOf({ get: (k) => r.cfg[k] }, key) === 'amber');
            // nothing moved: the old shade itself
            r.press(key + ':own'); assert.ok(r.sheet, tab);
            let t = draw(r); closed(r, t[t.length - 1].act()); assert.strictEqual(r.cfg[key], 'amber');
            // back: nothing changes
            r.press(key + ':own'); t = draw(r); t[3].act(); closed(r, draw(r)[0].act()); assert.strictEqual(r.cfg[key], 'amber');
            // a ready colour: the own one stays on its button
            r.press(key + ':orange'); assert.deepStrictEqual([r.cfg[key], r.cfg['own_' + key]], ['orange', 'amber']);
            // a finger on the strips, then + and -
            r.go(tab); r.press(key + ':own'); t = draw(r);
            assert.strictEqual(t.length, 8); t.forEach((q) => assert.ok(q.x >= 0 && q.y >= 40 && q.x + q.w <= 1600 && q.y + q.h <= 520));
            const at = (q, f) => { r.d.downAt = { x: q.x + q.w * f, y: q.y + 9 }; q.act(); t = draw(r); };
            at(t[3], (52 + 0.5) / 72); at(t[6], 0.55); t[2].act(); t = draw(r); t[1].act(); t[1].act(); t[5].act();
            closed(r, t[t.length - 1].act());
            assert.deepStrictEqual([r.cfg[key], r.cfg['own_' + key]], ['h255s7', 'h255s7']);
            // the controller: hue, press, saturation, press; left goes a step back
            r.go(tab); r.d.gpu = {}; r.d.focusKey = 'tgt:' + key + ':own'; r.press(key + ':own'); const sh = r.sheet; assert.ok(sh.controller);
            sh.move(-3); sh.press(); assert.strictEqual(sh.back(), undefined); sh.move(1); sh.press(); sh.move(9); draw(r); closed(r, sh.press());
            assert.strictEqual(r.cfg[key], 'h245s10');
            // in the list of "Settings": the ready ones and the own one, which opens the same sheet
            r.screen.state.section = { color: 'arrows', text_color: 'text', extra_color: 'extra_look' }[key]; r.go('settings'); r.press(key);
            t = draw(r); assert.ok(t.length >= 6); r.sheet.focus = color.READY[key].length;
            const list = r.sheet; r.sheet = null; assert.strictEqual(list.press(), 'close'); list.onClose(); assert.ok(r.sheet && r.sheet !== list); draw(r);
            assert.deepStrictEqual(r.warns, []); r.screen.hide();
        }
        lang = 'en';
        // the hue goes round; every cell is a colour and comes back as itself; a ready one lies near its cell
        for (let h = 0; h < 72; h++) for (let s = 1; s <= 10; s++) {
            const n = color.nameOf(h, s), c = config.ownColor(n); assert.ok(c && c.every((v) => v >= 0 && v <= 1) && Math.max.apply(null, c) === 1, n);
            assert.deepStrictEqual(color.cellsOf(hud.colorOf(n, {})), { h, s }, n);
        }
        assert.deepStrictEqual([color.nameOf(0, 10), color.nameOf(24, 10), color.nameOf(48, 5)].map(config.ownColor), [[1, 0, 0], [0, 1, 0], [0.5, 0.5, 1]]);
    });

    const PLACES = spec.settings.filter((s) => / px$/.test(s.label) && s.key !== 'fuel_room');
    await test('a place: 1 px a press on every tab, both ways; the list behind it has the tens and the value there is', () => {
        const r = make({ tacho: true, lane: true, doors: true, belts: true, extra_1: 'temp', temps_shift: -105 }), seen = new Set(); r.screen.show();
        const look = (tab, part) => {
            r.screen.state.tacho = part; r.go(tab);
            PLACES.filter((s) => r.keys.indexOf(s.key + '1') >= 0).forEach((s) => {
                seen.add(s.key);
                const set = (v) => { r.cfg[s.key] = v; r.go(tab); }, own = s.steps.filter((v) => !(s.key === 'gap' && v < 0)), lo = Math.min.apply(null, own), hi = Math.max.apply(null, own);
                if (hi - lo < 30) { set(0); r.press(s.key + '1'); assert.strictEqual(r.cfg[s.key], 1); r.press(s.key + '-1'); r.press(s.key + '-1'); assert.strictEqual(r.cfg[s.key], -1); set(hi); r.press(s.key + '1'); assert.strictEqual(r.cfg[s.key], hi); set(lo); r.press(s.key + '-1'); assert.strictEqual(r.cfg[s.key], lo); return; }       // the scale's numbers: every px is in the list
                set(lo + 25); r.press(s.key + '1'); assert.strictEqual(r.cfg[s.key], lo + 26, s.key); r.press(s.key + '-1'); r.press(s.key + '-1'); assert.strictEqual(r.cfg[s.key], lo + 24, s.key);
                set(hi); r.press(s.key + '1'); assert.strictEqual(r.cfg[s.key], hi); set(lo); r.press(s.key + '-1'); assert.strictEqual(r.cfg[s.key], lo);
                set(lo + 25); r.press(s.key); assert.strictEqual(r.sheet.focus, own.length - (s.key === 'gap' ? 2 : 3), s.key + ' ' + r.sheet.focus);
                r.sheet.move(1); r.sheet.press(); r.sheet.onClose(); assert.strictEqual(r.cfg[s.key], lo + 20, s.key);
            });
        };
        look('arrows'); look('blind'); r.cfg.blind_place = 'free'; look('blind'); look('lane'); look('doors'); [0, 1, 2, 3].forEach((i) => look('tacho', i)); look('extra');
        assert.deepStrictEqual(PLACES.map((s) => s.key).filter((k) => !seen.has(k)), []);
        const n = (key, v) => { r.cfg[key] = v; return r.screen.pages().helpers.number(key).value; };
        assert.deepStrictEqual([n('up', 7), n('up', -7), n('up', 0), n('gap', 77), n('gap', -1), n('blind_apart', 481)], ['+7', '–7', '0', '77', 'Auto', '481']);
        r.screen.hide();
    });
    await test('– and + held with a finger: the value runs until the finger lifts or slides off, and stops at its end; a tap stays one step', async () => {
        const r = make({ tacho: true, extra_1: 'temp' }), d = r.d;
        // the kit's own touch handling
        Object.assign(d, { place: { scale: 1, ox: 0, oy: 0, x: 0, h: 600 }, barH: () => 0, buttons: () => [], barOff: 0, tabs: [], _repaint() {}, _touch: Display.prototype._touch, log: { error: (n, e) => r.warns.push(String(e)) }, onTap: (x, y) => r.tap(x, y) });
        const s2 = createScreen({ ctx: { ui: { image: () => Promise.resolve(), onClick() {} }, display: d, spec, settings: { get: (k) => r.cfg[k], set: (k, v) => { r.cfg[k] = v; }, onChange() {}, shown: () => true, schema: spec.settings }, log: { warn: (m) => r.warns.push(m), error: (m) => r.warns.push(m) },
            theme: () => themes.theme(), onTab() {}, onTap(f) { r.tap = f; }, onLayout() {}, canvas: () => (r.cv = new Recorder(1600, 520, {})) }, menu: r.menu, load: () => require(path.join(S, 'pages')), failed() {}, unload() {}, gc() {} });
        s2.state.tab = 'tacho'; s2.show(); s2.go('tacho'); d.pageTargets = r.cv.targets;
        const at = (key) => { const t = r.cv.targets.find((q) => q.key === key); return [t.x + t.w / 2, t.y + t.h / 2]; };
        const down = (k) => d._touch(1, at(k)[0], at(k)[1]), up = (k) => d._touch(3, at(k)[0], at(k)[1]);
        down('tacho_up1'); up('tacho_up1'); assert.strictEqual(r.cfg.tacho_up, 81, 'a tap');
        await wait(HOLD_MS + 3 * RUN_MS); assert.strictEqual(r.cfg.tacho_up, 81, 'nothing after it');
        down('tacho_shift-1'); await wait(HOLD_MS + 12 * RUN_MS); up('tacho_shift-1');
        const v = r.cfg.tacho_shift; assert.ok(v < -114 && v > -140, 'it runs, faster and faster ' + v);
        await wait(4 * RUN_MS); assert.strictEqual(r.cfg.tacho_shift, v, 'the finger is up: no step more');
        down('tacho_scale1'); await wait(HOLD_MS + 5 * RUN_MS); up('tacho_scale1'); assert.ok(r.cfg.tacho_scale >= 90 && r.cfg.tacho_scale <= 105, 'a size too ' + r.cfg.tacho_scale);
        // off the button: it stops, and the number beside it is not tapped
        down('tacho_up1'); await wait(HOLD_MS + 3 * RUN_MS); d._touch(2, 5, 5); const w = r.cfg.tacho_up; assert.ok(w > 81); await wait(3 * RUN_MS); assert.strictEqual(r.cfg.tacho_up, w); up('tacho_up'); await wait(5); assert.strictEqual(r.sheet, undefined);
        r.cfg.tacho_up = 228; down('tacho_up1'); await wait(HOLD_MS + 6 * RUN_MS); up('tacho_up1'); assert.strictEqual(r.cfg.tacho_up, 230, 'the end');
        // closed meanwhile
        down('tacho_up-1'); await wait(HOLD_MS + RUN_MS); s2.hide(); const z = r.cfg.tacho_up; await wait(4 * RUN_MS); assert.strictEqual(r.cfg.tacho_up, z);
        assert.deepStrictEqual(r.warns, []);
    });

    await test('the buttons do what those of the car\'s menu do: show, log, reset on a second press', async () => {
        const r = make({ up: 50 }, { share: 'share http://1.2.3.4:8471/', toggle: 'ok normal' }); r.screen.show(); r.go('arrows'); await wait(5);
        r.press('show'); await wait(5); assert.ok(r.sent.indexOf('toggle') >= 0 && r.menu.isShown());
        assert.strictEqual(r.menu.showText(), 'Remove from HUD');
        r.go('settings'); r.press('sec:log'); r.go('settings'); r.press('rec:share'); await wait(5); assert.strictEqual(r.menu.status().url, 'http://1.2.3.4:8471/'); assert.strictEqual(r.menu.recording(), -1);
        r.screen.state.section = 'about'; r.go('settings');
        r.press('reset'); assert.strictEqual(r.cfg.up, 50); assert.ok(r.menu.armed());
        r.press('reset'); assert.strictEqual(r.cfg.up, 0); assert.ok(!r.menu.armed());
        r.screen.hide();
    });

    await test('closed: no renderer, no frame, no timer, and the pages, fonts and pictures are let go; it opens again where it was', async () => {
        await wait(CLOSE_MS + 100);                                          // the screens of the tests above
        process.env.MGU_RENDERER = 'software';
        const inside = () => PAGE_FILES.filter((f) => require.cache[f]).length;
        const r = make({});
        r.cfg.up = 20; r.ls.forEach((f) => f('up', 20)); await wait(50);
        assert.deepStrictEqual([r.frames, r.modes, inside()], [0, [], 0], 'never opened');
        r.screen.show(); assert.deepStrictEqual([r.modes, r.frames, inside()], [['auto'], 1, PAGE_FILES.length]);
        r.screen.go('fuel');
        for (let i = 0; i < 50; i++) r.ls.forEach((f) => f('up', i));
        await wait(50); assert.strictEqual(r.frames, 3, 'fifty changes, one frame');
        await wait(2100); assert.ok(r.frames >= 4 && r.frames <= 6, 'the sign of life, once a second: ' + r.frames);
        r.d.keepTimer = setInterval(() => {}, 1000);
        r.screen.hide(); r.ls.forEach((f) => f('up', 1));
        await wait(CLOSE_MS - 500); r.screen.show(); assert.deepStrictEqual(r.modes, ['auto'], 'opened again at once: the same connection'); r.screen.hide();
        const n = r.frames; await wait(CLOSE_MS + 200);
        assert.deepStrictEqual([r.frames, r.modes, r.d.keepTimer, r.d.last, r.d.recorders.size, r.invalid, r.gcs, inside()], [n, ['auto', 'software'], null, null, 0, true, 1, 0]);
        Object.keys(require.cache).forEach((k) => require.cache[k].children.forEach((c) => assert.ok(PAGE_FILES.indexOf(c.filename) < 0, k + ' still holds ' + c.filename)));
        r.ls.forEach((f) => f('up', 5)); r.tap(5, 5); r.tab(1); await wait(50); assert.strictEqual(r.frames, n);
        r.screen.show(); assert.strictEqual(r.screen.state.tab, 'fuel'); assert.strictEqual(r.frames, n + 1);
        await close(r); assert.deepStrictEqual(r.warns, []);
    });

    await test('without the renderer a frame comes a little later and seldom; pages that do not load: the car\'s own menu', async () => {
        const r = make({}); r.noGpu = true; r.screen.show(); assert.strictEqual(r.frames, 0);
        await wait(800); assert.strictEqual(r.frames, 1);
        for (let i = 0; i < 10; i++) { r.ls.forEach((f) => f('up', i)); await wait(20); }
        assert.strictEqual(r.frames, 1); await wait(1500); assert.strictEqual(r.frames, 2); await close(r);
        const b = make({}); b.broken = true; b.screen.show(); assert.deepStrictEqual([b.opened, b.frames, b.screen.visible()], [['MENU'], 0, false]);
    });

    await test('main.js: the renderer off before the kit, the pages only when the screen opens; nothing newer than the car\'s Node 8', () => {
        assert.ok(main.indexOf("process.env.MGU_RENDERER = 'software'") < main.indexOf("require('./kit/mgu')"));
        assert.ok(/load: \(\) => require\('\.\/pages'\)/.test(main)); assert.strictEqual(main.match(/require\('\.\/pages'\)/g).length, 1);
        assert.ok(!/noexpose/.test(main), 'switched off again, the next collection stops the program (checked on Node 8)');
        const used = new Set(); const look = (f) => { if (used.has(f)) return; used.add(f); (fs.readFileSync(path.join(APP, f + '.js'), 'utf8').match(/require\('\.\/([a-z0-9]+)'\)/g) || []).forEach((q) => look(/\.\/([a-z0-9]+)/.exec(q)[1])); };
        look('pages'); used.delete('request');
        assert.deepStrictEqual(Array.from(used).sort(), PAGE_FILES.map((f) => path.basename(f, '.js')).sort(), 'every page file is forgotten when the screen closes');
        fs.readdirSync(APP).filter((f) => /\.js$/.test(f)).forEach((f) => {
            const s = fs.readFileSync(path.join(APP, f), 'utf8');
            [/\?\.[a-z([]/i, /\?\?/, /catch \{/, /\{ ?\.\.\.(?!args)/, /\.flat(Map)?\(/, /fromEntries|matchAll|replaceAll|\.at\(/, /[^\w.#]\d[\d_]*n\b/].forEach((re) => assert.ok(!re.test(s), f + ' ' + re));
        });
    });
    console.log(passed + ' passed' + (process.exitCode ? ', FAILED' : ''));
    process.exit(process.exitCode || 0);
})();
