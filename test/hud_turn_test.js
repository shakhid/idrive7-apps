'use strict';
/**
 * test/hud_turn_x_test.js - «Поворотники на HUD» (сервис vr-hud-turn 0.3.4, приложение vr_hud_turn 0.2.3):
 * пока горит поворотник или аварийка, обе стрелки на HUD: мигающая зелёная поверх другой серой или белой (или без неё).
 * Между стрелками время, температура, снежинка и знак Auto Hold отдельной картинкой.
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
const middle = require(path.join(TOOL, 'middle.js'));
const cardata = require(path.join(TOOL, 'cardata.js'));
const { middlePlace } = require(path.join(TOOL, 'hud.js'));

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
    const pic = { visible: 0, x: 0, y: 0, sent: 0, px: null };
    let refreshed = 0;
    const client = {
        effect: (o) => { visible = o.visible; return 1; },
        uniform: (ref, name, v) => { uniforms[name] = v[0]; },
        image: (o) => { Object.assign(pic, { iw: o.iw, ih: o.ih, visible: o.visible }); return 2; },
        pixels: (ref, rects, px) => { assert.strictEqual(ref, 2); assert.strictEqual(px.length, pic.iw * pic.ih * 4); pic.px = px; pic.sent++; },
        set: (ref, o) => { if (ref === 2) { Object.assign(pic, o); return; } sets.push(o); if (o.visible !== undefined) visible = o.visible; },
        on() {}, connect() {}, close() {},
    };
    const handlers = {};
    const someip = { watch: async (iface, inst, h) => { handlers[iface] = h; return { available: true, error: null, refresh: () => { refreshed++; } }; } };
    const deps = {
        cfg: config.merge(config.DEFAULTS, {}), client, someip, now: () => now, wall: () => now, log: (l) => log.push(l),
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
    const clock = (h, m, s) => handlers['de.bmw.infotainment.KombiIF'].statusShowTimeDate({ statusDisplayClockTimeDate: 1, displayHour: h, displayMinute: m, displaySecond: s || 0 });
    const temp = (raw) => handlers['de.bmw.infrastructure.EnvironmentalInformation'].ExteriorTemperature({ temperatureExterior: raw });
    const hold = (raw) => handlers['de.bmw.chassis.VehicleStabilizationManagement'].StandStillFunction({ statusAutoH: raw });
    return { svc, advance, light, seen, uniforms, log, handlers, sets, pic, clock, temp, hold, refreshed: () => refreshed };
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

    await test('запись лога: не больше 0,5 МБ и 15 минут, прежняя запись цела до новой', () => {
        const { createRecorder } = require(path.join(TOOL, 'recorder.js')), { RECORD_LIMITS } = require(path.join(TOOL, 'main.js'));
        assert.deepStrictEqual(RECORD_LIMITS, { maxBytes: 524288, maxMs: 900000 });
        const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'hud-rec-')), file = path.join(dir, 'record.log');
        let t = 1e12;
        const rec = createRecorder(file, fs, () => t, RECORD_LIMITS);
        try {
            fs.writeFileSync(file, 'x'.repeat(2 * 1024 * 1024));
            rec.write('not recording');
            assert.deepStrictEqual(rec.status(), { on: false, sec: 0, bytes: 2 * 1024 * 1024 });
            rec.start(['header']);
            assert.ok(fs.statSync(file).size < 200, 'a new recording starts afresh');
            for (let i = 0; i < 4000 && rec.status().on; i++) rec.write('ж'.repeat(300));
            const size = fs.statSync(file).size;
            assert.ok(!rec.status().on && size <= 524288 && size > 520000, 'size ' + size);
            assert.ok(/recording stopped \(size limit\)\n$/.test(fs.readFileSync(file, 'utf8')));
            rec.start([]);
            t += 899999;
            rec.write('almost');
            assert.ok(rec.status().on);
            t += 1;
            assert.ok(!rec.status().on);
            assert.ok(/almost\n.*recording stopped \(time limit\)\n$/.test(fs.readFileSync(file, 'utf8')));
        } finally { fs.unlinkSync(file); fs.rmdirSync(dir); }
    });

    await test('пути и имена прежние (настройки и сервис не меняются)', () => {
        const src = fs.readFileSync(path.join(TOOL, 'main.js'), 'utf8');
        assert.ok(/'\/var\/opt\/vr-hud-turn\/config.json'/.test(src));
        assert.ok(/'\/run\/vr-hud-turn\/ctl.sock'/.test(src));
        assert.ok(/new ClusterRender\('vr-hud-turn'\)/.test(src));
        assert.ok(/port: 8471/.test(src));
                const comp = JSON.parse(fs.readFileSync(path.join(TOOL, 'component.json'), 'utf8'));
        assert.strictEqual(comp.id, 'vr-hud-turn');
        assert.strictEqual(comp.version, '0.3.4');
        assert.strictEqual(comp.units[0].name, 'vr-hud-turn.service');
        assert.ok(fs.existsSync(path.join(TOOL, 'vr-hud-turn.service')));
        const app = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
        assert.strictEqual(app.id, 'vr_hud_turn');
        assert.strictEqual(app.version, '0.2.3');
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
        // подписки сервиса: Light, скорость и три необязательных (часы, температура, Auto Hold); режим езды (FES) с 0.2.7 не читается
        const mj = fs.readFileSync(path.join(TOOL, 'main.js'), 'utf8');
        assert.ok(/const LIGHT = 'de\.bmw\.body\.Light'/.test(mj) && /const V2 = /.test(mj));
        assert.ok(!/FES|drivingexcitement|require\('\.\/mode'\)/.test(mj), 'режим езды не читается');
        assert.strictEqual((mj.match(/await watch\(/g) || []).length, 2);
        assert.deepStrictEqual(mj.match(/await watchOptional\(\w+/g).map((x) => x.split('(')[1]), ['KOMBI', 'ENVIRONMENT', 'STABILITY']);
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

    /* ---- середина между стрелками ---- */
    const read = (s) => appsettings.read('/x', { readFileSync: () => JSON.stringify(s) });
    const lines = (app, data) => { const v = middle.viewOf(app, data); return v && middle.linesOf(v, 1).map((l) => l.parts.map((p) => p.text || p.kind).join('')); };
    const RAW = (c) => (c + 40) * 2;

    await test('температура: raw × 0,5 − 40, 255 и мусор = нет данных; знак всегда', () => {
        assert.strictEqual(cardata.tempOf({ temperatureExterior: 110 }), 15);
        assert.strictEqual(cardata.tempOf({ temperatureExterior: 80 }), 0);
        assert.strictEqual(cardata.tempOf({ temperatureExterior: 0 }), -40);
        assert.strictEqual(cardata.tempOf({ temperatureExterior: 87 }), 3.5);
        [{ temperatureExterior: 255 }, { temperatureExterior: '110' }, {}, null, undefined].forEach((v) => assert.strictEqual(cardata.tempOf(v), null));
        assert.deepStrictEqual([15, 0, -0.5, -7, 3.5, -12.5].map(middle.tempText), ['+15°', '+0°', '–1°', '–7°', '+4°', '–13°']);
        assert.strictEqual(middle.tempText(null), null);
    });

    await test('раскладка: две строки, одна строка, по отдельности, снежинка, выключено', () => {
        const d = { clock: '22:30', outside: 15 }, cold = { clock: '22:30', outside: 3 };
        assert.deepStrictEqual(lines({ middle: 'two' }, d), ['22:30', '+15°']);
        assert.deepStrictEqual(lines({ middle: 'two' }, cold), ['22:30', 'flake+3°']);
        assert.deepStrictEqual(lines({ middle: 'two', frost: false }, cold), ['22:30', '+3°']);
        assert.deepStrictEqual(lines({ middle: 'two' }, { clock: '22:30', outside: 3.5 }), ['22:30', '+4°']);
        assert.deepStrictEqual(lines({ middle: 'one' }, d), ['22:30 · +15°']);
        assert.deepStrictEqual(lines({ middle: 'time' }, cold), ['22:30']);
        assert.deepStrictEqual(lines({ middle: 'temp' }, d), ['+15°']);
        assert.deepStrictEqual(lines({ middle: 'frost' }, cold), ['flake']);
        assert.strictEqual(lines({ middle: 'frost' }, d), null);
        assert.strictEqual(lines({ middle: 'off' }, d), null);
        // нет сигнала температуры: строки температуры нет, разделителя тоже
        assert.deepStrictEqual(lines({ middle: 'two' }, { clock: '22:30', outside: null }), ['22:30', '']);
        assert.deepStrictEqual(lines({ middle: 'one' }, { clock: '22:30', outside: null }), ['22:30']);
    });

    /* the picture's drawn box, in canvas px */
    const box = (pic) => {
        let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
        for (let y = 0; y < pic.ih; y++) for (let x = 0; x < pic.iw; x++) if (pic.px[(y * pic.iw + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        return { x0: pic.x + x0, x1: pic.x + x1 + 1, y0: pic.y + y0, y1: pic.y + y1 + 1 };
    };
    await test('две строки по центру пары, стрелки 56, зазор до текста около 10 px; двигается вместе с парой', async () => {
        for (const app of [{}, { shift: 120, up: 60 }, { shift: 250, up: 150 }, { shift: -250, up: -120 }]) {
            const r = await rig(read(app));
            r.clock(20, 0); r.temp(RAW(15)); r.light(LEFT);
            const b = box(r.pic), u = r.uniforms, inner = u.u_margin + Math.round(56 * 0.55) + 28;
            assert.strictEqual(u.u_size, 56);
            assert.ok(Math.abs((b.x0 + b.x1) / 2 - u.u_cx) <= 2 ,  JSON.stringify([b, u]));
            assert.ok(b.x0 - inner >= 8 && b.x0 - inner <= 14, 'left gap ' + (b.x0 - inner));
            assert.ok(2 * u.u_cx - inner - b.x1 >= 8 && 2 * u.u_cx - inner - b.x1 <= 14, 'right gap');
            // время на уровне стрелок (цифры 27 px), температура под ним
            assert.ok(Math.abs((b.y0 + 13.5) - u.u_y) <= 2, 'the time is level with the arrows');
            assert.ok(b.y1 - u.u_y >= 42 && b.y1 - u.u_y <= 48, 'the temperature is under it: ' + (b.y1 - u.u_y));
        }
        assert.deepStrictEqual(middlePlace(780, 470, 400, 128), { x: 400, y: 352, dx: 180, dy: 54 });
        const cold = middle.linesOf(middle.viewOf({ middle: 'two' }, { clock: '07:45', outside: 2 }), { time: 1, temp: 1 });
        assert.deepStrictEqual([cold[0].parts[0].cold, cold[1].parts[1].cold, cold[1].parts[1].font], [false, true, 'regular'], 'the temperature in the snowflake colour, thinner');
        assert.ok(cold[1].size < cold[0].size);
    });

    await test('«Стрелки на уровне»: середина двух строк; без температуры и с одной строкой время на уровне стрелок', async () => {
        const mid = (b) => (b.y0 + b.y1) / 2;
        for (const app of [{}, { time_scale: 160, temp_scale: 160 }, { time_scale: 70, temp_scale: 160 }, { time_scale: 160, temp_scale: 70 }, { up: 60, shift: 120 }]) {
            const r = await rig(read(Object.assign({ text_level: 'both' }, app)));
            r.clock(20, 0); r.temp(RAW(15));
            const b = box(r.pic);
            assert.ok(Math.abs(mid(b) - r.uniforms.u_y) <= 1.5, JSON.stringify([app, b, r.uniforms.u_y]));
            const x = r.uniforms.u_margin;
            r.hold(2);
            assert.strictEqual(box(r.pic).y0, b.y0, 'Auto Hold does not move the time');
            assert.strictEqual(r.uniforms.u_margin, x);
        }
        const alone = await rig(read({ text_level: 'both' }));
        alone.clock(20, 0);
        assert.ok(Math.abs(mid(box(alone.pic)) - alone.uniforms.u_y) <= 1.5);
        const one = await rig(read({ text_level: 'both', middle: 'time' }));
        one.clock(20, 0);
        const y0 = box(one.pic).y0;
        one.hold(2);
        assert.strictEqual(box(one.pic).y0, y0);
        assert.strictEqual(read({ text_level: 'x' }).text_level, 'time');
    });

    await test('размер времени и температуры отдельно: ничего не наезжает и не обрезается при любых сочетаниях', () => {
        const S = [70, 100, 160], heights = {}, W = 800, H = 480;
        const temps = [{ outside: 15 }, { outside: 2 }, { outside: -28 }, { outside: null }];
        for (const m of middle.MODES.slice(0, 5)) for (const time_scale of S) for (const temp_scale of S) for (const t of temps) for (const hold of [false, true]) {
            for (const more of [{}, { text_level: 'both' }, { shift: 250, up: 150 }, { shift: -250, up: -120 }]) {
                if (more.text_level && m !== 'two') continue;
                const app = read(Object.assign({ middle: m, time_scale, temp_scale }, more)), d = Object.assign({ clock: '20:08', hold }, t), what = JSON.stringify([m, time_scale, temp_scale, d, more]);
                const view = middle.viewOf(app, d), w = middle.widthOf(app, d);
                if (!view) continue;
                const p = config.placement(config.DEFAULTS, 'normal', app, w), at = middlePlace(p.cx, p.y, middle.IW, middle.IH), px = middle.draw(app, view, at);
                const b = box({ px, iw: middle.IW, ih: middle.IH, x: at.x, y: at.y });
                const inner = p.margin + Math.round(p.size * 0.55) + Math.round(p.size * 0.5);
                assert.ok(b.x0 - inner >= 6 && 2 * p.cx - inner - b.x1 >= 6, 'off the arrows ' + what + JSON.stringify([b, p]));
                assert.ok(p.margin >= 0 && 2 * p.cx - p.margin <= W && b.y0 >= 0 && b.y1 <= H, 'on the canvas ' + what);
                // the picture's border columns stay empty: nothing is cut there
                for (let y = 0; y < middle.IH; y++) [0, middle.IW - 1].forEach((x) => assert.strictEqual(px[(y * middle.IW + x) * 4 + 3], 0, 'cut ' + what));
                const rows = [];
                for (let y = b.y0; y < b.y1; y++) { let on = false; for (let x = 0; x < middle.IW && !on; x++) on = px[((y - at.y) * middle.IW + x) * 4 + 3] > 40; rows.push(on); }
                const gaps = rows.join().split('true').filter((s) => /false/.test(s)).map((s) => s.split('false').length - 1);
                const two = middle.linesOf(view, { time: 1, temp: 1 }).filter((l) => l.parts.length).length === 2;
                if (two) assert.ok(gaps.length === 1 && gaps[0] >= 5, 'the lines apart ' + gaps + what);
                if (!more.up) heights[[m, time_scale, temp_scale, t.outside, hold, more.text_level]] = [b.x1 - b.x0, b.y1 - b.y0];
            }
        }
        const h = (m, a, b) => heights[[m, a, b, 15, false, undefined]];
        assert.ok(h('time', 70, 100)[1] < h('time', 100, 100)[1] && h('time', 100, 100)[1] < h('time', 160, 100)[1]);
        assert.deepStrictEqual(h('time', 100, 70), h('time', 100, 160), 'the time does not go by the temperature');
        assert.deepStrictEqual(h('temp', 70, 100), h('temp', 160, 100));
        assert.ok(h('temp', 100, 70)[1] < h('temp', 100, 160)[1]);
    });

    await test('размер по умолчанию прежний; общий размер из старых настроек переходит в оба', () => {
        const { moveTextScale } = require(path.join(APP, 'oldsettings.js'));
        const v = middle.viewOf({ middle: 'two' }, { clock: '22:30', outside: 15 });
        assert.deepStrictEqual(middle.linesOf(v, { time: 1, temp: 1 }).map((l) => l.size), [38, 26]);
        const sizes = (s) => { const a = read(s); return [a.time_scale, a.temp_scale]; };
        assert.deepStrictEqual(sizes({}), [100, 100]);
        assert.deepStrictEqual(sizes({ text_scale: 130 }), [130, 130]);
        assert.deepStrictEqual(sizes({ text_scale: 130, time_scale: 100, temp_scale: 80 }), [100, 80]);
        assert.deepStrictEqual(sizes({ text_scale: 'x', time_scale: 500 }), [100, 100]);
        const moved = (text) => { let out = null; const ok = moveTextScale('f', { readFileSync: () => { if (text === null) throw new Error('ENOENT'); return text; }, writeFileSync: (f, s) => { out = JSON.parse(s); } }); return [ok, out]; };
        assert.deepStrictEqual(moved('{"up":10,"text_scale":130}'), [true, { up: 10, text_scale: 130, time_scale: 130, temp_scale: 130 }]);
        assert.deepStrictEqual(moved('{"text_scale":130,"time_scale":100,"temp_scale":100}'), [false, null]);
        assert.deepStrictEqual([moved('{"up":10}'), moved('{'), moved(null)], [[false, null], [false, null], [false, null]]);
    });

    await test('старые сохранённые настройки: размер и расстояние прежние; расстояние растёт, только если текст не помещается', async () => {
        const old = { up: 10, shift: 30, gap: 0, scale: 100, color: 'green' };
        const before = config.placement(config.DEFAULTS, 'normal', { up: 10, shift: 30 });
        const at = (s) => { const a = read(s); return config.placement(config.DEFAULTS, 'normal', a, middle.widthOf(a, { clock: null, outside: 15 })); };
        assert.deepStrictEqual(at(old), before);
        assert.deepStrictEqual([before.size, before.margin], [40, 220]);
        const g = (p) => 2 * (p.cx - p.margin - Math.round(p.size * 0.55) - Math.round(p.size * 0.5));
        assert.strictEqual(g(at(Object.assign({}, old, { gap: 200 }))), 200);
        assert.ok(g(at(Object.assign({}, old, { gap: 20 }))) >= 82 + 8);
        assert.strictEqual(g(at(Object.assign({}, old, { gap: 20, middle: 'off' }))), 20);
        // середина выключена: всё как в 0.2.7
        assert.deepStrictEqual(at({ middle: 'off' }), config.placement(config.DEFAULTS, 'normal', {}));
        assert.strictEqual(read({ wide: 20 }).gap, 0);
        // свои size и margin в config.json остаются
        const mine = config.placement(config.merge(config.DEFAULTS, { size: 60, margin: 150 }), 'normal', read({}), 82);
        assert.deepStrictEqual([mine.size, mine.margin], [60, 150]);
        // без приложения выключить нечем: середины нет
        assert.strictEqual(appsettings.read(null, {}).middle, 'off');
    });

    await test('всегда: текст виден без поворотника, стрелки скрыты; картинка меняется раз в минуту', async () => {
        const r = await rig(read({}));
        assert.strictEqual(r.pic.visible, 0, 'nothing known yet');
        r.clock(22, 30, 15);
        assert.deepStrictEqual([r.pic.visible, r.pic.sent, r.seen().visible], [1, 1, 0]);
        r.advance(44000);
        assert.strictEqual(r.pic.sent, 1);
        r.advance(1500);
        assert.strictEqual(r.pic.sent, 2, 'at 22:31');
        r.advance(5 * 60000);
        assert.strictEqual(r.pic.sent, 7);
        r.light(LEFT); r.advance(5000); r.light(OFF);
        assert.strictEqual(r.pic.sent, 7, 'the flashing does not draw the text again');
        assert.strictEqual(r.refreshed(), 0);
        r.advance(6 * 60000);
        assert.strictEqual(r.refreshed(), 1, 'the car clock read again after 10 min');
    });

    await test('только во время мигания: до и после поворотника текста нет; «Показать стрелки» показывает и его', async () => {
        const r = await rig(read({ middle_when: 'turn' }));
        r.clock(22, 30); r.temp(RAW(15));
        assert.strictEqual(r.pic.visible, 0);
        r.light(RIGHT);
        assert.strictEqual(r.pic.visible, 1);
        r.advance(330);
        assert.strictEqual(r.pic.visible, 1, 'stays between the flashes');
        r.light(OFF);
        assert.strictEqual(r.pic.visible, 0);
        await r.svc.handle('show');
        assert.strictEqual(r.pic.visible, 1);
        r.advance(15100);
        assert.strictEqual(r.pic.visible, 0);
    });

    await test('Auto Hold: A вместо температуры, время остаётся; выключается; сырое значение в логе один раз', async () => {
        const HOLDS = 'AUTOH_AKTIVIERT_UND_HAELT_FAHRZEUG';
        assert.deepStrictEqual([HOLDS, HOLDS + '_NICHT', 2, 1, 0, 'X', undefined].map((x) => cardata.autoHoldOf({ statusAutoH: x })), ['holding', 'on', 'holding', 'on', null, null, null]);
        assert.deepStrictEqual(lines({ middle: 'two' }, { clock: '22:30', outside: 15, hold: true }), ['22:30', 'hold']);
        assert.deepStrictEqual(lines({ middle: 'one' }, { clock: '22:30', outside: 15, hold: true }), ['22:30 · hold']);
        assert.deepStrictEqual(lines({ middle: 'two' }, { clock: '22:30', outside: 1, hold: true }), ['22:30', 'hold'], 'no snowflake either');
        assert.deepStrictEqual(lines({ middle: 'two' }, { clock: '22:30', outside: null, hold: true }), ['22:30', 'hold']);
        assert.deepStrictEqual(lines({ middle: 'time' }, { clock: '22:30', outside: 15, hold: true }), ['22:30', 'hold'], 'under the time');
        assert.strictEqual(lines({ middle: 'frost' }, { clock: '22:30', outside: 15, hold: true }), null);
        // время и стрелки не сдвигаются; без температуры знаку хватает места
        const partsOf = (hold) => middle.linesOf(middle.viewOf({ middle: 'one' }, { clock: '22:30', outside: 15, hold }), { time: 1, temp: 1 })[0].parts.reduce((w, p) => w + p.w, 0);
        assert.ok(Math.abs(partsOf(true) - partsOf(false)) < 1e-9);
        ['two', 'one', 'time', 'temp'].forEach((m) => [15, -12, null].forEach((outside) => {
            const d = { clock: '22:30', outside, hold: true }, w = middle.widthOf({ middle: m }, d);
            if (outside !== null) assert.strictEqual(w, middle.widthOf({ middle: m }, Object.assign({}, d, { hold: false })), m + ' ' + outside);
            middle.linesOf(middle.viewOf({ middle: m }, d), { time: 1, temp: 1 }).forEach((l) => assert.ok(l.parts.reduce((s, p) => s + p.w, 0) <= w, m + ' fits'));
        }));
        assert.deepStrictEqual(lines({ middle: 'two', hold: false }, { clock: '22:30', outside: 15, hold: true }), ['22:30', '+15°']);
        assert.deepStrictEqual(lines({ middle: 'temp' }, { clock: '22:30', outside: 15, hold: true }), ['hold']);
        const r = await rig(read({}));
        r.clock(22, 30); r.temp(RAW(15));
        const green = () => { for (let i = 0; i < r.pic.px.length; i += 4) if (r.pic.px[i + 3] > 200 && r.pic.px[i] === 0 && r.pic.px[i + 1] === 217) return true; return false; };
        const where = r.uniforms.u_margin;
        [HOLDS + '_NICHT', HOLDS, HOLDS].forEach(r.hold);
        assert.ok(green());
        assert.strictEqual(r.uniforms.u_margin, where, 'the arrows do not move');
        [HOLDS + '_NICHT', HOLDS, HOLDS + '_NICHT'].forEach(r.hold);
        assert.ok(!green());
        assert.strictEqual(r.log.filter((l) => /^Auto Hold statusAutoH/.test(l)).length, 2);
    });

    await test('температура живёт 10 минут; часы: «--:--» и незаполненное не время', async () => {
        const r = await rig(read({ middle: 'temp' }));
        r.temp(RAW(15));
        assert.strictEqual(r.pic.visible, 1);
        r.advance(9 * 60000);
        r.temp(255);
        assert.strictEqual(r.pic.visible, 1);
        r.advance(61000);
        assert.strictEqual(r.pic.visible, 0);
        const t = { statusDisplayClockTimeDate: 1, displayHour: 23, displayMinute: 59, displaySecond: 30 };
        assert.strictEqual(cardata.clockOf(t), 86370);
        [{ statusDisplayClockTimeDate: 2 }, { statusDisplayClockTimeDate: 15 }, { displayHour: 255 }].forEach((x) => assert.strictEqual(cardata.clockOf(Object.assign({}, t, x)), null));
        let mono = 0, wall = 0;
        const c = cardata.createClock(() => mono, () => wall);
        assert.strictEqual(c.text(), null);
        c.set(t); mono = wall = 31000;
        assert.deepStrictEqual([c.text(), c.untilMinute(), c.doubtful()], ['00:00', 59000, false]);
        wall += 3600000;
        assert.deepStrictEqual([c.text(), c.doubtful()], ['00:00', true], 'the unit setting its clock does not move the time');
    });

    await test('вид текста: цвет и яркость свои; сервис не падает без необязательных сигналов', async () => {
        const bright = (app) => { const a = Object.assign({ middle: 'time' }, app), px = middle.draw(a, middle.viewOf(a, { clock: '22:30' }), { dx: 0, dy: 0 }, [0, 0.85, 0.3]);
            for (let i = 0; i < px.length; i += 4) if (px[i + 3] === 255) return Array.from(px.slice(i, i + 3)); return null; };
        assert.deepStrictEqual(bright({}), [255, 255, 255]);
        assert.deepStrictEqual(bright({ text_brightness: 40, brightness: 100 }), [102, 102, 102]);
        assert.deepStrictEqual(bright({ text_color: 'arrows' }), [0, 217, 77]);
        assert.deepStrictEqual(bright({ text_color: 'gray' }), [115, 120, 122]);
        const log = [];
        await main.run({ cfg: config.merge(config.DEFAULTS, {}), log: (l) => log.push(l), now: () => 0, setTimeout: () => 1, clearTimeout() {}, appSettings: () => read({}),
            client: { effect: () => 1, image: () => 2, uniform() {}, set() {}, pixels() {}, on() {}, connect() {} },
            someip: { watch: async (i) => ({ available: false, error: /Light|Vehicle2/.test(i) ? null : 'no config' }) } });
        assert.strictEqual(log.filter((l) => /\(optional\)$/.test(l)).length, 3);
    });

    await test('настройки программы и сервиса согласованы; файлы сервиса в component.json', () => {
        const app = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8')), d = {};
        app.settings.forEach((s) => { d[s.key] = s.default; });
        const got = read(d);
        assert.deepStrictEqual(Object.assign({}, got, { wide: undefined }), Object.assign({ wide: undefined }, d));
        const def = read({});
        assert.deepStrictEqual(got, def, 'the same defaults on both sides');
        app.settings.forEach((s) => (s.options ? s.options.map((o) => o[0]) : s.steps || [true, false]).forEach((v) => assert.strictEqual(read({ [s.key]: v })[s.key], v, s.key + ' ' + v)));
        assert.deepStrictEqual(app.settings[0].options.map((o) => o[0]), middle.MODES);
        const comp = JSON.parse(fs.readFileSync(path.join(TOOL, 'component.json'), 'utf8')), names = comp.files.map((f) => f.path);
        fs.readdirSync(TOOL).filter((f) => /\.(js|json)$/.test(f) && f !== 'component.json').forEach((f) => assert.ok(names.includes(f), f + ' is not installed'));
        const store = JSON.parse(fs.readFileSync(path.join(ROOT, 'release', 'extra_components.json'), 'utf8')).components;
        assert.strictEqual(store.find((c) => c.id === 'vr_hud_turn').requires['vr-hud-turn'], comp.version);
        assert.strictEqual(store.find((c) => c.id === 'vr-hud-turn').description, comp.description);
    });

    console.log(passed + ' passed' + (process.exitCode ? ', FAILED' : ''));
})();
