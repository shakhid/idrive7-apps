'use strict';
/**
 * test/hud_turn_x_test.js - «Поворотники на HUD» (сервис vr-hud-turn 0.2.7, приложение vr_hud_turn 0.1.10):
 * пока горит поворотник или аварийка, обе стрелки на HUD: мигающая зелёная поверх другой серой или белой (или без неё).
 * Сервис гоняется с поддельными часами, клиентом cluster-render и SOME/IP; проверяется ещё, что машине он только
 * подписывается (никаких записей в блоки) и что настройки и пакет согласованы.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TOOL = path.join(ROOT, 'third_party', 'asloocod-mgu-apps', 'tools', 'vr-hud-turn');
const APP = path.join(ROOT, 'third_party', 'asloocod-mgu-apps', 'apps', 'vr_hud_turn');
const main = require(path.join(TOOL, 'main.js'));
const config = require(path.join(TOOL, 'config.js'));
const appsettings = require(path.join(TOOL, 'appsettings.js'));
const arrow = require(path.join(TOOL, 'arrow.js'));

let passed = 0;
async function test(name, fn) {
    try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
}

/* the service on a fake clock; app: what the iDrive app set */
async function rig(app) {
    let now = 0;
    const timers = [];
    const uniforms = {};
    const log = [];
    const sets = [];
    let visible = 0;
    const client = {
        effect: (o) => { visible = o.visible; return 1; },
        uniform: (ref, name, v) => { uniforms[name] = v[0]; },
        set: (ref, o) => { sets.push(o); if (o.visible !== undefined) visible = o.visible; },
        on() {}, connect() {}, close() {},
    };
    const handlers = {};
    const someip = { watch: async (iface, inst, h) => { handlers[iface] = h; return { available: true, error: null }; } };
    const deps = {
        cfg: config.merge(config.DEFAULTS, {}), client, someip, now: () => now, log: (l) => log.push(l),
        setTimeout: (fn, ms) => { const t = { at: now + ms, fn }; timers.push(t); return t; },
        clearTimeout: (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); },
        appSettings: () => app,
    };
    const svc = await main.run(deps);
    const advance = (ms) => {
        const end = now + ms;
        for (;;) {
            timers.sort((a, b) => a.at - b.at);
            if (!timers.length || timers[0].at > end) break;
            const t = timers.shift();
            now = Math.max(now, t.at);
            t.fn();
        }
        now = end;
    };
    const light = (dir) => handlers['de.bmw.body.Light'].StatusFunctionsIndicators({ controlIndicateDirection: dir });
    const seen = () => ({ visible, left: uniforms.u_left, right: uniforms.u_right, ghost: uniforms.u_ghost,
        gr: uniforms.u_gr, gg: uniforms.u_gg, gb: uniforms.u_gb });
    return { svc, advance, light, seen, uniforms, log, handlers, sets };
}

const LEFT = 'DAUER_BLINKEN_LEFT_EIN'.replace('LEFT', 'LINKS');
const RIGHT = 'DAUER_BLINKEN_RECHTS_EIN';
const BOTH = 'BEIDSEITIGES_BLINKEN_EIN';
const OFF = 'BLINKEN_AUS';

(async () => {
    await test('поворотник выключен: слой скрыт, стрелок и подложки нет', async () => {
        const r = await rig({});
        assert.strictEqual(r.seen().visible, 0);
        assert.strictEqual(r.seen().left, 0);
        assert.strictEqual(r.seen().right, 0);
        assert.strictEqual(r.seen().ghost, 0);
    });

    await test('левый: вспышка = левая горит, правая серая, подложка включена', async () => {
        const r = await rig({});
        r.light(LEFT);
        const s = r.seen();
        assert.deepStrictEqual([s.visible, s.left, s.right, s.ghost], [1, 1, 0, 1]);
        assert.deepStrictEqual([s.gr, s.gg, s.gb], [0.45, 0.47, 0.48]);
    });

    await test('левый: пауза между вспышками — обе серые, слой остаётся; потом снова вспышка', async () => {
        const r = await rig({});
        r.light(LEFT);
        r.advance(330);
        let s = r.seen();
        assert.deepStrictEqual([s.visible, s.left, s.right, s.ghost], [1, 0, 0, 1], 'pause');
        r.advance(320);
        s = r.seen();
        assert.deepStrictEqual([s.visible, s.left, s.right, s.ghost], [1, 1, 0, 1], 'flash again');
    });

    await test('правый: мигает правая, левая серая', async () => {
        const r = await rig({});
        r.light(RIGHT);
        const s = r.seen();
        assert.deepStrictEqual([s.visible, s.left, s.right, s.ghost], [1, 0, 1, 1]);
    });

    await test('аварийка: обе мигают вместе, в паузе обе серые', async () => {
        const r = await rig({});
        r.light(BOTH);
        let s = r.seen();
        assert.deepStrictEqual([s.visible, s.left, s.right, s.ghost], [1, 1, 1, 1]);
        r.advance(330);
        s = r.seen();
        assert.deepStrictEqual([s.visible, s.left, s.right, s.ghost], [1, 0, 0, 1]);
    });

    await test('выключили поворотник: стрелок нет совсем (слой скрыт, подложка выключена)', async () => {
        const r = await rig({});
        r.light(LEFT);
        r.advance(100);
        r.light(OFF);
        const s = r.seen();
        assert.deepStrictEqual([s.visible, s.left, s.right, s.ghost], [0, 0, 0, 0]);
        r.advance(5000);
        assert.deepStrictEqual([r.seen().visible, r.seen().ghost], [0, 0]);
    });

    await test('белая подложка', async () => {
        const r = await rig({ ghost: 'white' });
        r.light(LEFT);
        const s = r.seen();
        assert.deepStrictEqual([s.ghost, s.gr, s.gg, s.gb], [1, 1, 1, 1]);
    });

    await test('подложка «Выключена»: мигает только одна стрелка, как раньше', async () => {
        const r = await rig({ ghost: 'off' });
        r.light(LEFT);
        const s = r.seen();
        assert.deepStrictEqual([s.visible, s.left, s.right, s.ghost], [1, 1, 0, 0]);
        r.advance(330);
        assert.deepStrictEqual([r.seen().left, r.seen().right, r.seen().ghost], [0, 0, 0]);
    });

    await test('своя яркость не мигающей стрелки; общая яркость её не трогает', async () => {
        let r = await rig({ ghost: 'white', ghost_brightness: 50 });
        r.light(RIGHT);
        let s = r.seen();
        assert.deepStrictEqual([s.gr, s.gg, s.gb], [0.5, 0.5, 0.5]);
        r = await rig({ ghost: 'white', brightness: 50 });
        r.light(RIGHT);
        s = r.seen();
        assert.deepStrictEqual([s.gr, s.gg, s.gb], [1, 1, 1], 'the general brightness is for the flashing arrow');
        assert.deepStrictEqual([r.uniforms.u_r, r.uniforms.u_g, r.uniforms.u_b], [0, 0.425, 0.15]);
    });

    await test('«Показать стрелки» из приложения: обе горят, подложка не нужна', async () => {
        const r = await rig({});
        const reply = await r.svc.handle('show');
        assert.strictEqual(reply, 'ok normal');
        const s = r.seen();
        assert.deepStrictEqual([s.visible, s.left, s.right, s.ghost], [1, 1, 1, 0]);
    });

    await test('конфиг: ghostLook (серый по умолчанию, белый, выкл, мусор = серый)', () => {
        assert.deepStrictEqual(config.ghostLook({}), [0.45, 0.47, 0.48]);
        assert.deepStrictEqual(config.ghostLook({ ghost: 'white' }), [1, 1, 1]);
        assert.strictEqual(config.ghostLook({ ghost: 'off' }), null);
        assert.deepStrictEqual(config.ghostLook({ ghost: 'pink' }), [0.45, 0.47, 0.48]);
        assert.deepStrictEqual(config.ghostLook({ ghost: 'gray', ghost_brightness: 50 }), [0.225, 0.235, 0.24]);
        assert.deepStrictEqual(config.ghostLook(null), [0.45, 0.47, 0.48]);
    });

    await test('настройки приложения: ghost проверяется, неверное значение = серый', () => {
        const mk = (s) => ({ readFileSync: () => JSON.stringify(s) });
        assert.strictEqual(appsettings.read('/x', mk({ ghost: 'white' })).ghost, 'white');
        assert.strictEqual(appsettings.read('/x', mk({ ghost: 'off' })).ghost, 'off');
        assert.strictEqual(appsettings.read('/x', mk({ ghost: 7 })).ghost, 'gray');
        assert.strictEqual(appsettings.read('/x', mk({ ghost_brightness: 40 })).ghost_brightness, 40);
        assert.strictEqual(appsettings.read('/x', mk({ ghost_brightness: 5 })).ghost_brightness, 100);
        assert.strictEqual(appsettings.read(null, mk({})).ghost, 'gray');
        assert.strictEqual(appsettings.APP_ID, 'vr_hud_turn');
    });

    await test('шейдер: подложка рисуется там, где стрелка не горит; прежние uniform на месте', () => {
        const sh = arrow.shader();
        ['u_ghost', 'u_gr', 'u_gg', 'u_gb', 'u_left', 'u_right', 'u_cx', 'u_size', 'u_r'].forEach((u) => assert.ok(sh.includes('uniform float ' + u + ';'), u));
        assert.ok(/u_ghost > 0\.5 && \(al \|\| ar\)/.test(sh));
        assert.ok(sh.includes('(l || r) ? vec4(u_r, u_g, u_b, 1.0)'));
        // скобки и фигурные скобки сбалансированы
        assert.strictEqual((sh.match(/\(/g) || []).length, (sh.match(/\)/g) || []).length);
        assert.strictEqual((sh.match(/\{/g) || []).length, (sh.match(/\}/g) || []).length);
    });

    await test('пути и имена прежние (настройки и сервис не меняются)', () => {
        const src = fs.readFileSync(path.join(TOOL, 'main.js'), 'utf8');
        assert.ok(/'\/var\/opt\/vr-hud-turn\/config.json'/.test(src));
        assert.ok(/'\/run\/vr-hud-turn\/ctl.sock'/.test(src));
        assert.ok(/new ClusterRender\('vr-hud-turn'\)/.test(src));
        assert.ok(/port: 8471/.test(src));
                const comp = JSON.parse(fs.readFileSync(path.join(TOOL, 'component.json'), 'utf8'));
        assert.strictEqual(comp.id, 'vr-hud-turn');
        assert.strictEqual(comp.version, '0.2.7');
        assert.strictEqual(comp.units[0].name, 'vr-hud-turn.service');
        assert.ok(fs.existsSync(path.join(TOOL, 'vr-hud-turn.service')));
        const app = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
        assert.strictEqual(app.id, 'vr_hud_turn');
        assert.strictEqual(app.version, '0.1.10');
        assert.strictEqual(app.versionRow, true, 'внизу меню строка с версией вместо строк авторов');
        assert.ok(!/ • /.test(app.description), 'в описании нет «•» (в Store он показывается как «?»)');
        assert.ok(/\/run\/vr-hud-turn\/ctl\.sock/.test(fs.readFileSync(path.join(APP, 'request.js'), 'utf8')));
        const g = app.settings.find((s) => s.key === 'ghost');
        assert.deepStrictEqual(g.options.map((o) => o[0]), ['gray', 'white', 'off']);
        assert.strictEqual(g.default, 'gray');
    });

    await test('машина только читается: SOME/IP — подписка и чтение, никаких записей и вызовов методов', () => {
        const forbidden = /\.(setValue|callMethod|invoke|sendRequest|writeValue|setField|fire)\s*\(/;
        fs.readdirSync(TOOL).filter((f) => f.endsWith('.js')).forEach((f) => {
            const text = fs.readFileSync(path.join(TOOL, f), 'utf8');
            assert.ok(!forbidden.test(text), f + ' calls the car');
        });
        const sm = fs.readFileSync(path.join(TOOL, 'someip.js'), 'utf8');
        // вызовы через прокси p / px (кроме методов промиса): только подписка и чтение
        const used = new Set(Array.from(sm.matchAll(/\b(?:p|px)\.(\w+)\(/g)).map((m) => m[1]).filter((n) => n !== 'then' && n !== 'catch'));
        const allowed = new Set(['init', 'getValue', 'isAvailable', 'subscribe', 'subscribeToAvailability']);
        used.forEach((n) => assert.ok(allowed.has(n), 'someip.js calls ' + n));
        ['init', 'getValue', 'subscribe'].forEach((n) => assert.ok(used.has(n), n + ' expected'));
        assert.ok(/binding\.buildProxy\(/.test(sm));
        // подписки сервиса: только эти два интерфейса; режим езды (FES) с 0.2.7 не читается
        const mj = fs.readFileSync(path.join(TOOL, 'main.js'), 'utf8');
        assert.ok(/const LIGHT = 'de\.bmw\.body\.Light'/.test(mj) && /const V2 = /.test(mj));
        assert.ok(!/FES|drivingexcitement|require\('\.\/mode'\)/.test(mj), 'режим езды не читается');
        assert.strictEqual((mj.match(/await watch\(/g) || []).length, 2);
    });

    await test('без Sport: одно место стрелок во всех режимах, «Выше / ниже в Sport» убрана', async () => {
        assert.ok(!fs.existsSync(path.join(TOOL, 'mode.js')));
        const comp = JSON.parse(fs.readFileSync(path.join(TOOL, 'component.json'), 'utf8'));
        assert.ok(!comp.files.some((f) => f.path === 'mode.js'));
        assert.ok(!/•/.test(comp.description));
        const app = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
        assert.ok(!app.settings.some((s) => s.key === 'up_sport'));
        // старое up_sport в settings.json больше ничего не меняет
        const a = appsettings.read('/x', { readFileSync: () => JSON.stringify({ up: 10, up_sport: 60 }) });
        assert.strictEqual(a.up_sport, undefined);
        const r = await rig({ up: 10, up_sport: 60 });
        assert.ok(!r.handlers['de.bmw.infotainment.drivingexcitement.FES'], 'на режим езды не подписан');
        assert.strictEqual(r.uniforms.u_y, config.placement(config.merge(config.DEFAULTS, {}), 'normal', { up: 10 }).y);
        const { commandFor } = require(path.join(APP, 'request.js'));
        assert.strictEqual(commandFor('up'), 'show');
        r.svc.onSpeed({ speedVehicleCentreOfGravity: 0 });
        assert.strictEqual(await r.svc.handle('show sport'), 'ok normal');
    });

    console.log(passed + ' passed' + (process.exitCode ? ', FAILED' : ''));
})();
