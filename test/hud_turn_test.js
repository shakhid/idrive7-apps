'use strict';
/**
 * test/hud_turn_x_test.js - «Поворотники на HUD» (HUD Signals: сервис vr-hud-turn 0.4.2, приложение vr_hud_turn 0.3.1):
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
const extras = require(path.join(TOOL, 'extras.js'));
const extradraw = require(path.join(TOOL, 'extradraw.js'));
const { middlePlace } = require(path.join(TOOL, 'hud.js'));

const app0 = () => JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
let passed = 0;
async function test(name, fn) {
    try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
}

/* the service on a fake clock; app: what the iDrive app set */
async function rig(app, readDid) {
    let now = 0;
    const timers = [];
    const uniforms = {};
    const log = [];
    const sets = [];
    let visible = 0;
    const pic = { visible: 0, x: 0, y: 0, sent: 0, px: null }, more = { made: 0, dropped: 0, pic: null };        // more: the extra items' picture
    const layers = { '-3': { made: 0, dropped: 0, pic: null }, '-2': { made: 0, dropped: 0, pic: null }, '-4': { made: 0, dropped: 0, pic: null }, '2': { made: 0, dropped: 0, pic: null }, '3': { made: 0, dropped: 0, pic: null }, '4': { made: 0, dropped: 0, pic: null } }, of = (ref) => Object.keys(layers).map((z) => layers[z]).find((q) => q.pic && q.pic.ref === ref);       // the rev scale, its temperatures; 2: the lane sign, 3: the doors, 4: the belts
    let refreshed = 0;
    const client = {
        effect: (o) => { visible = o.visible; return 1; },
        uniform: (ref, name, v) => { uniforms[name] = v[0]; },
        image: (o) => {
            if (o.z === 1) { Object.assign(pic, { iw: o.iw, ih: o.ih, visible: o.visible }); return 2; }
            if (layers[o.z]) {
                const q = layers[o.z];
                assert.ok(!q.pic && o.klass === 'overlay' && o.w === o.iw && o.h === o.ih && o.w <= 800 && o.h <= 480);
                q.pic = { ref: 1000 * -o.z + q.made++, x: o.x, y: o.y, iw: o.iw, ih: o.ih, visible: o.visible, sent: 0, px: Buffer.alloc(o.iw * o.ih * 4), bytes: 0 };
                return q.pic.ref;
            }
            assert.ok(!more.pic && o.klass === 'overlay' && o.z === -1 && o.w === o.iw && o.h === o.ih && o.w <= 800 && o.h <= 480);
            more.pic = { ref: 3 + more.made++, x: 0, y: 0, iw: o.iw, ih: o.ih, visible: o.visible, sent: 0 }; return more.pic.ref;
        },
        drop: (ref) => { const q = of(ref); if (q) { q.pic = null; q.dropped++; return; } assert.strictEqual(ref, more.pic.ref); more.pic = null; more.dropped++; },
        pixels: (ref, rects, px) => { const q = of(ref);
            if (q) {
                // as cluster-render-client keeps it
                const p = q.pic, list = rects || [{ x: 0, y: 0, w: p.iw, h: p.ih }];
                let at = 0;
                assert.ok(Buffer.isBuffer(px) && list.length <= 16);
                list.forEach((b) => { assert.ok(b.x >= 0 && b.y >= 0 && b.w > 0 && b.h > 0 && b.x + b.w <= p.iw && b.y + b.h <= p.ih); for (let y = b.y; y < b.y + b.h; y++) { px.copy(p.px, (y * p.iw + b.x) * 4, at, at + b.w * 4); at += b.w * 4; } });
                assert.strictEqual(at, px.length);
                p.sent++; p.bytes += px.length;
                return;
            }
            if (more.pic && ref === more.pic.ref) { assert.strictEqual(px.length, more.pic.iw * more.pic.ih * 4); more.pic.px = px; more.pic.sent++; return; } assert.strictEqual(ref, 2); assert.strictEqual(px.length, pic.iw * pic.ih * 4); pic.px = px; pic.sent++; },
        set: (ref, o) => { const q = of(ref); if (q) { Object.assign(q.pic, o); return; } if (more.pic && ref === more.pic.ref) { Object.assign(more.pic, o); return; } if (ref === 2) { Object.assign(pic, o); return; } sets.push(o); if (o.visible !== undefined) visible = o.visible; },
        on(name, fn) { if (name === 'target') client.target = fn; }, connect() {}, close() {},
    };
    const handlers = {};
    const avail = {};
    const someip = { watch: async (iface, inst, h, a) => { const all = handlers[iface] = handlers[iface] || {}; Object.keys(h).forEach((k) => { const old = all[k]; all[k] = old ? (v) => { old(v); h[k](v); } : h[k]; }); const was = avail[iface]; avail[iface] = was && a ? (v) => { was(v); a(v); } : a || was; return { available: true, error: null, refresh: () => { refreshed++; } }; } };
    const deps = {
        cfg: config.merge(config.DEFAULTS, {}), client, someip, now: () => now, wall: () => now, log: (l) => log.push(l),
        setTimeout: (fn, ms) => { const t = { at: now + ms, fn }; timers.push(t); return t; },
        clearTimeout: (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); },
        appSettings: () => app, readDid, catalog: () => ({}), prepare() {},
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
    const kombi = (field, v) => handlers['de.bmw.infotainment.KombiIF'][field](v);
    return { more, layers, client, reload: (o) => { app = Object.assign({}, app, o); return svc.handle('reload'); }, avail, svc, advance, light, seen, uniforms, log, handlers, sets, pic, clock, temp, hold, kombi, refreshed: () => refreshed };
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
        assert.deepStrictEqual([s.gr, s.gg, s.gb], [0.225, 0.235, 0.24], 'half as bright by itself');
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
        assert.deepStrictEqual([s.ghost, s.gr, s.gg, s.gb], [1, 0.5, 0.5, 0.5]);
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
        let r = await rig({ ghost: 'white', ghost_brightness: 30 });
        r.light(RIGHT);
        let s = r.seen();
        assert.deepStrictEqual([s.gr, s.gg, s.gb], [0.3, 0.3, 0.3]);
        r = await rig({ ghost: 'white', brightness: 50, ghost_brightness: 100 });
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
        assert.deepStrictEqual(config.ghostLook({}), [0.225, 0.235, 0.24]);
        assert.deepStrictEqual(config.ghostLook({ ghost: 'white', ghost_brightness: 100 }), [1, 1, 1]);
        assert.strictEqual(config.ghostLook({ ghost: 'off' }), null);
        assert.deepStrictEqual(config.ghostLook({ ghost: 'pink' }), [0.225, 0.235, 0.24]);
        assert.deepStrictEqual(config.ghostLook({ ghost: 'gray', ghost_brightness: 100 }), [0.45, 0.47, 0.48]);
        assert.deepStrictEqual(config.ghostLook(null), [0.225, 0.235, 0.24]);
    });

    await test('настройки приложения: ghost проверяется, неверное значение = серый', () => {
        const mk = (s) => ({ readFileSync: () => JSON.stringify(s) });
        assert.strictEqual(appsettings.read('/x', mk({ ghost: 'white' })).ghost, 'white');
        assert.strictEqual(appsettings.read('/x', mk({ ghost: 'off' })).ghost, 'off');
        assert.strictEqual(appsettings.read('/x', mk({ ghost: 7 })).ghost, 'gray');
        assert.strictEqual(appsettings.read('/x', mk({ ghost_brightness: 40 })).ghost_brightness, 40);
        assert.strictEqual(appsettings.read('/x', mk({ ghost_brightness: 5 })).ghost_brightness, 50);
        assert.strictEqual(appsettings.read('/x', mk({ ghost_brightness: 100 })).ghost_brightness, 100, 'saved by an older version: stays');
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
        assert.strictEqual(comp.version, '0.5.9');
        assert.strictEqual(comp.units[0].name, 'vr-hud-turn.service');
        assert.ok(fs.existsSync(path.join(TOOL, 'vr-hud-turn.service')));
        const app = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
        assert.strictEqual(app.id, 'vr_hud_turn');
        assert.strictEqual(app.version, '0.4.8');
        assert.deepStrictEqual([app.title, comp.title], ['HUD Signals', 'HUD Signals, service']);
        [app.description, comp.description].forEach((t) => assert.ok(t.length < 140 && !/Русский|[А-Яа-я]/.test(t), 'the owner (2026-12-28): short, in English only'));
        assert.strictEqual(app.repoLink, 'github.com/shakhid/idrive7-apps • version {version}', 'внизу меню репозиторий и версия');
        assert.ok(!/ • /.test(app.description), 'в описании нет «•» (в Store он показывается как «?»)');
        assert.ok(/\/run\/vr-hud-turn\/ctl\.sock/.test(fs.readFileSync(path.join(APP, 'request.js'), 'utf8')));
        const g = app.settings.find((s) => s.key === 'ghost');
        assert.deepStrictEqual(g.options.map((o) => o[0]), ['gray', 'white', 'off']);
        assert.strictEqual(g.default, 'gray');
    });

    await test('машина только читается: SOME/IP — подписка и чтение; единственный вызов — диагностическое чтение UDS 22', () => {
        const forbidden = /\.(setValue|callMethod|invoke|sendRequest|writeValue|setField|fire)\s*\(/;
        fs.readdirSync(TOOL).filter((f) => f.endsWith('.js')).forEach((f) => {
            const text = fs.readFileSync(path.join(TOOL, f), 'utf8');
            assert.ok(!forbidden.test(f === 'someip.js' ? text.replace('p.callMethod(method, params, ms)', '') : text), f + ' calls the car');
            assert.strictEqual(/\.open\(IFACE|\bl\.call\(/.test(text), f === 'diagread.js', f);
        });
        const sm = fs.readFileSync(path.join(TOOL, 'someip.js'), 'utf8');
        // вызовы через прокси p / px (кроме методов промиса): только подписка и чтение
        const used = new Set(sm.match(/\b(?:p|px)\.(\w+)\(/g).map((m) => m.replace(/^\w+\.|\($/g, '')).filter((n) => n !== 'then' && n !== 'catch'));
        const dr = fs.readFileSync(path.join(TOOL, 'diagread.js'), 'utf8');
        assert.strictEqual(dr.split(' l.call(').length, 2);
        assert.ok(/l\.call\('sendTasuRequest', \{[^}]*serviceID: READ_DID, subroutineID: 0,\s*udsDataLength: 2,/.test(dr) && /READ_DID = 0x22,/.test(dr));
        const allowed = new Set(['callMethod', 'init', 'getValue', 'isAvailable', 'subscribe', 'subscribeToAvailability']);
        used.forEach((n) => assert.ok(allowed.has(n), 'someip.js calls ' + n));
        ['init', 'getValue', 'subscribe'].forEach((n) => assert.ok(used.has(n), n + ' expected'));
        assert.ok(/binding\.buildProxy\(/.test(sm));
        // подписки сервиса: Light, скорость и три необязательных (часы, температура, Auto Hold); режим езды (FES) с 0.2.7 не читается
        const mj = fs.readFileSync(path.join(TOOL, 'main.js'), 'utf8');
        assert.ok(/const LIGHT = 'de\.bmw\.body\.Light'/.test(mj) && /const V2 = /.test(mj));
        assert.ok(!/FES|require\('\.\/mode'\)/.test(mj), 'режим езды не читается');
        assert.strictEqual((mj.match(/await watch\(/g) || []).length, 2);
        assert.deepStrictEqual(mj.match(/await watchOptional\(\w+/g).map((x) => x.split('(')[1]), ['KOMBI', 'ENVIRONMENT', 'STABILITY', 'LANE']);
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

    await test('показ на HUD: до поворотника, второго нажатия или начала движения; без скорости 20 с', async () => {
        const kmh = (r, v) => r.svc.onSpeed({ speedVehicleCentreOfGravity: v === null ? 65535 : v * 64 });
        const lit = (r) => { const s = r.seen(); return [s.visible, s.left, s.right].join(); };
        const r = await rig({ up: 10 });
        kmh(r, 0);
        assert.strictEqual(await r.svc.handle('state'), 'off');
        assert.strictEqual(await r.svc.handle('toggle'), 'ok normal');
        r.advance(3600000);
        assert.strictEqual(lit(r), '1,1,1', 'no time limit');
        assert.strictEqual(await r.svc.handle('state'), 'shown');
        assert.strictEqual(await r.svc.handle('show'), 'ok normal', 'a changed setting keeps it on');
        r.light(LEFT); r.light(OFF); r.advance(10);
        assert.strictEqual(lit(r).slice(0, 1), '0');
        assert.strictEqual(await r.svc.handle('state'), 'off');
        await r.svc.handle('toggle');
        assert.strictEqual(await r.svc.handle('toggle'), 'off');
        assert.strictEqual(r.seen().visible, 0);
        // the turn signal is on: nothing to light, and nothing lights up after it
        r.light(RIGHT);
        assert.strictEqual(await r.svc.handle('toggle'), 'turn');
        assert.strictEqual(await r.svc.handle('show'), 'turn');
        r.light(OFF); r.advance(10);
        assert.strictEqual(r.seen().visible, 0);
        // driving off
        await r.svc.handle('toggle');
        kmh(r, 4); assert.strictEqual(r.seen().visible, 1);
        kmh(r, 5); assert.strictEqual(r.seen().visible, 0);
        assert.strictEqual(await r.svc.handle('toggle'), 'moving');
        kmh(r, 0); r.advance(10);
        assert.strictEqual(r.seen().visible, 0, 'stays off after the stop');
        // the speed is lost, and comes back
        await r.svc.handle('toggle');
        kmh(r, null); r.advance(19000); assert.strictEqual(r.seen().visible, 1);
        kmh(r, 0); r.advance(60000); assert.strictEqual(r.seen().visible, 1);
        r.avail['de.bmw.infotainment.vehicle.Vehicle2'](false); r.advance(20001);
        assert.strictEqual(r.seen().visible, 0);
        await r.svc.handle('toggle'); r.advance(19999); assert.strictEqual(r.seen().visible, 1);
        r.advance(2); assert.strictEqual(r.seen().visible, 0);
    });

    await test('меню: первый экран и страницы, все настройки на месте, язык для сервиса; кнопка показа, сброс вторым нажатием, строки лога', async () => {
        const app = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8')), list = [].concat(...app.screens.map((s) => s.settings || []));
        assert.deepStrictEqual([app.screens[0].name, app.screens[0].kind, app.screens[0].buttons.map((b) => b[0])], ['MAIN', 'canvas', ['BTN_PAGE', 'BTN_MENU']]);
        const menus = app.screens.slice(1);
        assert.deepStrictEqual(menus.map((s) => [s.name, s.title, s.credits !== false]), [['MENU', 'HUD Signals', true], ['ARROWS', 'Arrows', false], ['BLIND', 'Blind spot', false], ['MIDDLE', 'Between the arrows', false], ['FUEL', 'Fuel', false], ['LOG', 'Log', false]]);
        const names = list.filter((x) => Array.isArray(x)).map((x) => x[1]);
        assert.strictEqual(new Set(names).size, names.length, 'no name twice: the kit finds a row by its name');
        assert.deepStrictEqual(list.filter((x) => typeof x === 'string').sort(), app.settings.map((s) => s.key).filter((k) => k !== 'language' && !/^own_|^extra_|^lane|^doors|^belts|^tacho|^temps_|clear$|^blind_(alert|flash)$|^fuel_(room|brightness)$/.test(k)).sort(), 'the tachometer, the lane sign, the extra items and the map switches are on the drawn screen only: 1024 strings are the most an app may bring');
        assert.ok(!/as now|As before/.test(JSON.stringify(app)));
        const { wireMenu } = require(path.join(APP, 'menu.js'));
        let now = 0, timers = [], replies = {}, sent = [], change = null;
        const opened = [], text = {}, seen = {}, click = {}, values = { up: 50, gap: -1 };
        const settle = async () => { for (let i = 0; i < 12; i++) await null; };
        const go = async (ms) => { const end = now + ms; for (;;) { timers.sort((a, b) => a.at - b.at); if (!timers.length || timers[0].at > end) break; const t = timers.shift(); now = t.at; t.fn(); await settle(); } now = end; };
        const settings = { schema: [{ key: 'up', default: 0 }, { key: 'gap', default: -1 }, { key: 'lang', default: 'en' }], get: (k) => values[k], set: (k, v) => { values[k] = v; change(k); }, onChange: (fn) => { change = fn; } };
        replies = { state: 'off', 'rec status': 'rec off 0 0' };
        const menu = wireMenu({ settings, log: { info() {} }, request: (l) => { sent.push(l); return Promise.resolve(replies[l]); },
            ui: { text: (n, t) => { text[n] = t; }, visible: (n, v) => { seen[n] = v; }, onClick: (n, fn) => { click[n] = fn; }, open: (n) => { opened.push(n); } },
            setTimeout: (fn, ms) => { const t = { at: now + ms, fn }; timers.push(t); return t; }, clearTimeout: (t) => { timers = timers.filter((x) => x !== t); } });
        await settle();
        assert.deepStrictEqual(seen, { STATUS: false, URL: false });
        assert.strictEqual(timers.length, 0, 'nothing is asked while nothing is lit');
        // язык: сразу после запуска ещё не известен и не пишется; сказан машиной — пишется; сброс его не трогает (ниже)
        assert.deepStrictEqual([values.lang, sent.filter((x) => x === 'reload').length, seen.STATUS], [undefined, 0, false]);
        menu.units(); menu.units();
        assert.deepStrictEqual([values.lang, sent.filter((x) => x === 'reload').length], ['en', 1], 'the units in the language of the car');
        const shows = sent.filter((x) => x === 'show').length;
        settings.set('language', 'ru'); assert.strictEqual(sent.filter((x) => x === 'show').length, shows, 'a language chosen lights nothing on the HUD');
        const ms = fs.readFileSync(path.join(APP, 'main.js'), 'utf8');
        assert.ok(/i18n\.setLanguage = function/.test(ms) && /setTimeout\(menu\.units, LANGUAGE_MS\)/.test(ms));
        menus.slice(1).forEach((s) => click['BTN_' + s.name]());
        assert.deepStrictEqual(opened, menus.slice(1).map((s) => s.name));
        assert.deepStrictEqual(Object.keys(click).sort(), list.filter((x) => x[0] === 'button').map((x) => x[1]).sort(), 'every button does something');
        replies.toggle = 'ok normal'; replies.state = 'shown';
        click.BTN_SHOW(); await settle();
        ['', '_ARROWS', '_BLIND', '_MIDDLE', '_FUEL'].forEach((n) => assert.strictEqual(text['BTN_SHOW' + n], 'Remove from HUD'));
        await go(5000); assert.strictEqual(text.BTN_SHOW, 'Remove from HUD');
        replies.state = 'off'; await go(1000);
        assert.strictEqual(text.BTN_SHOW, 'Show on HUD (until a turn signal)');
        assert.strictEqual(timers.length, 0);
        replies.toggle = 'moving'; click.BTN_SHOW(); await settle();
        assert.strictEqual(text.BTN_SHOW, 'Only when parked');
        await go(5000); assert.strictEqual(text.BTN_SHOW, 'Show on HUD (until a turn signal)');
        // reset: the first press only asks, for 5 s
        replies.show = 'ok normal'; sent = [];
        click.BTN_RESET(); assert.deepStrictEqual([text.BTN_RESET, values.up], ['Press again to reset', 50]);
        await go(5001); assert.deepStrictEqual([text.BTN_RESET, values.up, sent.length], ['Reset all', 50, 0]);
        click.BTN_RESET(); await go(4000); click.BTN_RESET(); await settle();
        assert.deepStrictEqual([text.BTN_RESET, values.up, sent], ['Reset all', 0, ['show']]);
        assert.strictEqual(text.BTN_SHOW, 'Remove from HUD');
        replies.share = 'share http://1.2.3.4:8471/'; click.BTN_SHARE(); await settle();
        assert.deepStrictEqual([seen, text.URL], [{ STATUS: true, URL: true }, 'http://1.2.3.4:8471/']);
    });

    /* ---- слепая зона ---- */
    const { createDiagRead } = require(path.join(TOOL, 'diagread.js'));
    const tick = async () => { for (let i = 0; i < 12; i++) await null; };
    const LANE = 'de.bmw.dass.driverassistanceapplications.LateralCollisionAvoidance';
    /* the service with mirror lamps that answer `lamps.v`; go(ms): the clock with the readings between */
    const mirrors = async (app, v) => {
        const lamps = { v, asked: 0 };
        const r = await rig(Object.assign(appsettings.read('/x', { readFileSync: () => JSON.stringify({ blind_alert: 'red' }) }), app), (ecu, did) => { assert.deepStrictEqual([ecu, did], [0x40, 0xD347]); lamps.asked++; return Promise.resolve(lamps.v); });
        const go = async (ms) => { for (let i = 0; i < ms; i += 100) { r.advance(100); await tick(); } };
        const marks = () => [r.uniforms.u_ml, r.uniforms.u_mr, r.seen().visible];
        const speed = (kmh) => r.svc.onSpeed({ speedVehicleCentreOfGravity: kmh * 64 });
        return Object.assign(r, { lamps, go, marks, speed });
    };

    await test('слепая зона: лампы в зеркалах — жёлтая метка, в сторону поворотника красная; стрелки сами по себе', async () => {
        const r = await mirrors({}, { data: [0, 0] });
        await r.go(3000);
        assert.strictEqual(r.lamps.asked, 0, 'a parked car is not asked');
        r.speed(60);
        await r.go(1000);
        assert.ok(r.lamps.asked >= 2 && r.lamps.asked <= 3, String(r.lamps.asked));
        assert.deepStrictEqual(r.marks(), [0, 0, 0]);
        r.lamps.v = { data: [1, 0] };
        await r.go(500);
        assert.deepStrictEqual(r.marks(), [1, 0, 1], 'without a turn signal');
        assert.deepStrictEqual([r.seen().left, r.seen().right, r.seen().ghost], [0, 0, 0]);
        r.light(RIGHT);
        assert.deepStrictEqual(r.marks(), [1, 0, 1]);
        r.light(LEFT);
        assert.deepStrictEqual(r.marks(), [2, 0, 1], 'at once, without a new reading');
        r.light(BOTH);
        assert.deepStrictEqual(r.marks(), [1, 0, 1], 'the hazard lights are no lane change');
        r.light(OFF);
        r.lamps.v = { data: [1, 3] };
        await r.go(500);
        assert.deepStrictEqual(r.marks(), [1, 2, 1]);
        r.lamps.v = { data: [0, 0] };
        await r.go(500);
        assert.deepStrictEqual(r.marks(), [0, 0, 0], 'the HUD slot is given back');
        r.lamps.v = { data: [1, 1] };
        await r.go(500);
        r.speed(5);
        await r.go(500);
        assert.deepStrictEqual(r.marks(), [0, 0, 0]);
        const n = r.lamps.asked;
        await r.go(5000);
        assert.strictEqual(r.lamps.asked, n);
        assert.strictEqual(r.log.filter((l) => l === 'mirror lamps [1,0]').length, 1);
    });

    await test('слепая зона: нет ответа — метка гаснет, отказ блока — больше не спрашивать, выключено — не спрашивать', async () => {
        const r = await mirrors({}, { data: [1, 0] });
        r.speed(60);
        await r.go(1000);
        assert.deepStrictEqual(r.marks(), [1, 0, 1]);
        r.lamps.v = { error: 'no reply' };
        await r.go(3000);
        assert.deepStrictEqual(r.marks(), [0, 0, 0], 'an old reading is not shown');
        let n = r.lamps.asked;
        await r.go(10000);
        assert.ok(r.lamps.asked - n <= 3, 'slower without an answer');
        r.lamps.v = { data: [0, 1] };
        await r.go(5500);
        assert.deepStrictEqual(r.marks(), [0, 1, 1], 'back by itself');
        r.lamps.v = { nrc: 0x31 };
        await r.go(3000);
        r.lamps.v = { data: [0, 1] };
        await r.go(6000);
        assert.deepStrictEqual(r.marks(), [0, 1, 1], 'a refusal of another app\'s does not stop a car that answers');
        const no = await mirrors({}, { nrc: 0x31 });
        no.speed(60);
        await no.go(200000);
        assert.strictEqual(no.lamps.asked, 3);
        const off = await mirrors({ blind: false }, { data: [1, 1] });
        off.speed(60);
        await off.go(2000);
        await off.svc.handle('show normal');
        assert.deepStrictEqual([off.lamps.asked, off.uniforms.u_ml, off.uniforms.u_mr], [0, 0, 0]);
        const empty = await mirrors({}, { data: [255, 255] });
        empty.speed(60);
        await empty.go(3000);
        assert.deepStrictEqual([empty.lamps.asked, empty.marks()], [1, [0, 0, 0]]);
        assert.strictEqual(appsettings.read(null, fs).blind, false, 'no app: it could not be switched off');
    });

    await test('слепая зона: машина присылает сама — лампы не читаются; пропал поставщик — читаются снова', async () => {
        const r = await mirrors({}, { data: [0, 0] });
        r.handlers[LANE].lateralCollisionAvoidanceQualifiers({ qualifierLaneChangeWarning: 'FUNCTION_ACTIVE', statusLaneChangeWarning: { statusLaneChangeWarningLeft: 'NO_WARNING', statusLaneChangeWarningRight: 'WARNING_RIGHT' } });
        r.speed(60);
        await r.go(2000);
        assert.deepStrictEqual([r.lamps.asked, r.marks()], [0, [0, 1, 1]]);
        r.handlers[LANE].lateralCollisionAvoidanceQualifiers({ qualifierLaneChangeWarning: 9, statusLaneChangeWarning: { statusLaneChangeWarningLeft: 2, statusLaneChangeWarningRight: 0 } });
        assert.deepStrictEqual(r.marks(), [2, 0, 1]);
        r.avail[LANE](false);
        await r.go(1000);
        assert.ok(r.lamps.asked > 0);
        assert.deepStrictEqual(r.marks(), [0, 0, 0]);
        const m = await mirrors({}, { data: [0, 0] }), ask = (l, k) => m.handlers[LANE].requestWarningSteeringWheelExteriorMirror({ requestExteriorMirrorDisplayWarningLeftHand: l, requestExteriorMirrorDisplayWarningRightHand: k });
        ask(1, 15);
        assert.deepStrictEqual(m.marks(), [0, 0, 0], 'a lamp never seen off');
        ask(0, 0); ask(1, 0);
        assert.deepStrictEqual(m.marks(), [1, 0, 1]);
    });

    await test('слепая зона: место рядом со стрелками, свои сдвиги, размер и вид; «Показать стрелки» зажигает обе', async () => {
        const place = (o) => { const app = appsettings.read('/x', { readFileSync: () => JSON.stringify(o) }), p = config.placement(config.DEFAULTS, 'normal', app, 81); return [config.marksPlace(p, app), p]; };
        const [a, p] = place({});
        assert.deepStrictEqual([a.shape, a.w, a.h, a.y], [1, 34, 30, p.y]);
        assert.ok(Math.abs(p.margin - (a.xl + 17) - 12) <= 1 && Math.abs((a.xl + a.xr) / 2 - p.cx) <= 1, JSON.stringify([a, p]));
        const [b] = place({ blind_look: 'bar', blind_scale: 200, blind_up: 50, blind_shift: 30, blind_wide: 20 });
        assert.deepStrictEqual([b.shape, b.w, b.h, b.y], [0, 16, 112, p.y - 50]);
        assert.ok(Math.abs((b.xl + b.xr) / 2 - p.cx - 30) <= 1);
        assert.strictEqual(place({ up: 40, shift: 50 })[0].xl - a.xl, 50, 'with the arrows');
        for (const shift of [-250, 0, 250]) for (const up of [-120, 150]) for (const blind_shift of [-250, 250]) for (const blind_up of [-150, 150]) for (const blind_wide of [-200, 200]) for (const blind_scale of [50, 200]) for (const blind_look of ['triangle', 'bar', 'car']) {
            const [m] = place({ shift, up, blind_shift, blind_up, blind_wide, blind_scale, blind_look });
            assert.ok(m.xl - m.w / 2 >= -1 && m.xr + m.w / 2 <= 801 && m.y - m.h / 2 >= -1 && m.y + m.h / 2 <= 481, JSON.stringify(m));
        }
        const [c] = place({ blind_look: 'car', blind_scale: 200 });
        assert.deepStrictEqual([c.shape, c.w, c.h], [2, 54, 112]);
        assert.strictEqual(place({ blind_look: 'boat' })[0].shape, 1, 'an unknown look: the triangle');
        assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8')).settings.find((s) => s.key === 'blind_look').options.map((o) => o[0]), ['triangle', 'bar', 'car']);
        const r = await mirrors({ blind_brightness: 50 }, { data: [0, 0] });
        await r.svc.handle('show normal');
        assert.deepStrictEqual([r.marks(), r.uniforms.u_mk, r.uniforms.u_mt], [[1, 1, 1], 0.5, 1]);
        r.advance(20001);
        assert.deepStrictEqual(r.marks(), [0, 0, 0]);
        const sh = arrow.shader();
        Object.keys(r.uniforms).forEach((u) => assert.ok(sh.includes('uniform float ' + u + ';'), u));
        assert.ok((sh.match(/uniform float/g) || []).length <= 32, 'cluster-render takes 32 uniforms a layer');
    });

    await test('диагностическое чтение: только UDS 22, свой ответ среди чужих, отказ, нет ответа, занято', async () => {
        const calls = [], timers = [];
        let frame = null, verdict = { TasuErrorEnum: 'NO_ERROR' }, opens = 0, fail = true;
        const link = { call: (m, p) => { calls.push([m, p]); return Promise.resolve(verdict); } };
        const rd = createDiagRead({ open: (i, inst, h) => { opens++; frame = h.sendTasuResponse; return fail ? Promise.reject(new Error('no config')) : Promise.resolve(link); } },
            { setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout: (t) => { timers[t - 1] = null; } });
        const reply = (ecu, ...uds) => frame({ errorCode: 'NO_ERROR', udsResponse: Buffer.from([0, 0, 0, 0, 0, 0, ecu, 0, 0].concat(uds)) });
        assert.deepStrictEqual(await rd.read(0x40, 0xD347, 1500), { error: 'no config' });
        fail = false;
        let a = rd.read(0x40, 0xD347, 1500);
        assert.deepStrictEqual(await rd.read(0x40, 0xD347, 1500), { error: 'busy' });
        await tick();
        assert.deepStrictEqual(calls, [['sendTasuRequest', { sourceAddress: 0xF2, targetAddress: 0x40, serviceID: 0x22, subroutineID: 0, udsDataLength: 2, udsData: Buffer.from([0xD3, 0x47]), deadlockTime: 0 }]]);
        reply(0x12, 0x62, 0xD3, 0x47, 9, 9); reply(0x40, 0x62, 0xD3, 0x48, 9, 9); reply(0x40, 0x7F, 0x22, 0x78); reply(0x40, 0x7F, 0x19, 0x31);
        frame({ errorCode: 'NO_ERROR', udsResponse: Buffer.from([0, 0, 0x7F, 0, 1]) }); frame(null);
        reply(0x40, 0x62, 0xD3, 0x47, 1, 0);
        assert.deepStrictEqual(await a, { data: [1, 0] });
        reply(0x40, 0x62, 0xD3, 0x47, 1, 1);
        a = rd.read(0x40, 0xD347, 1500); await tick(); reply(0x40, 0x7F, 0x22, 0x31);
        assert.deepStrictEqual(await a, { nrc: 0x31 });
        a = rd.read(0x40, 0xD347, 1500); await tick(); timers.filter(Boolean).forEach((fn) => fn());
        assert.deepStrictEqual(await a, { error: 'no reply' });
        verdict = { TasuErrorEnum: 'APP_REQUEST_TEMPORARILY_NOT_ACCEPTED' };
        assert.deepStrictEqual(await rd.read(0x40, 0xD347, 1500), { error: 'APP_REQUEST_TEMPORARILY_NOT_ACCEPTED' });
        assert.strictEqual(opens, 2);
    });

    await test('someip.open: прокси по конфигу, подписка на ответы, вызов по одному', async () => {
        const { createSomeip } = require(path.join(TOOL, 'someip.js'));
        const did = [];
        const px = { init: async () => { did.push('init'); }, subscribe: async (o) => { did.push('sub ' + o.name); }, callMethod: async (m, p, ms) => { did.push(m + ' ' + ms); return 'NO_ERROR'; } };
        const s = createSomeip({ buildProxy: async (c, inst) => { did.push(c.id + ' ' + inst); return px; } }, '/d', (f) => { assert.strictEqual(f, '/d/a_b.json'); return '{"id":"a.b"}'; }, () => {});
        const l = await s.open('a.b', 'I1', { ev: () => {} });
        assert.strictEqual(await l.call('go', {}, 5), 'NO_ERROR');
        assert.deepStrictEqual(did, ['a.b I1', 'init', 'sub ev', 'go 5']);
        await assert.rejects(() => createSomeip(null, '/d', () => '', () => {}).open('a.b', 'I1', {}));
    });

    /* ---- середина между стрелками ---- */
    const read = (s) => appsettings.read('/x', { readFileSync: () => JSON.stringify(s) });
    /* rows by the names of the old single setting: 'two', 'one', 'time', 'temp', 'frost', 'off' */
    const rows = (app) => Object.assign({}, app, appsettings.fromOld(app));
    const lines = (app, data) => { const v = middle.viewOf(rows(app), data); return v && middle.linesOf(v, [1, 1]).map((l) => l.parts.map((p) => p.text || p.kind).join('')); };
    const RAW = (c) => (c + 40) * 2;

    await test('температура: raw × 0,5 − 40, 255 и мусор = нет данных; знак всегда', () => {
        assert.strictEqual(cardata.tempOf({ temperatureExterior: 110 }), 15);
        assert.strictEqual(cardata.tempOf({ temperatureExterior: 80 }), 0);
        assert.strictEqual(cardata.tempOf({ temperatureExterior: 0 }), -40);
        assert.strictEqual(cardata.tempOf({ temperatureExterior: 87 }), 3.5);
        [{ temperatureExterior: 255 }, { temperatureExterior: '110' }, {}, null, undefined].forEach((v) => assert.strictEqual(cardata.tempOf(v), null));
        assert.deepStrictEqual([15, 0, -0.5, -7, 3.5, -12.5].map(middle.tempText), ['+15.0°', '+0.0°', '–0.5°', '–7.0°', '+3.5°', '–12.5°']);
        assert.strictEqual(middle.tempText(null), null);
    });

    await test('раскладка: две строки, одна строка, по отдельности, снежинка, выключено', () => {
        const d = { clock: '22:30', outside: 15 }, cold = { clock: '22:30', outside: 3 };
        assert.deepStrictEqual(lines({ middle: 'two' }, d), ['22:30', '+15.0°']);
        assert.deepStrictEqual(lines({ middle: 'two' }, cold), ['22:30', 'flake+3.0°']);
        assert.deepStrictEqual(lines({ middle: 'two', frost: false }, cold), ['22:30', '+3.0°']);
        assert.deepStrictEqual(lines({ middle: 'two' }, { clock: '22:30', outside: 3.5 }), ['22:30', '+3.5°']);
        assert.deepStrictEqual(lines({ middle: 'one' }, d), ['22:30 · +15.0°']);
        assert.deepStrictEqual(lines({ middle: 'time' }, cold), ['22:30']);
        assert.deepStrictEqual(lines({ middle: 'temp' }, d), ['+15.0°']);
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
        const cold = middle.linesOf(middle.viewOf(rows({ middle: 'two' }), { clock: '07:45', outside: 2 }), [1, 1]);
        assert.deepStrictEqual([cold[0].parts[0].cold, cold[1].parts[1].cold, cold[1].parts[1].font], [false, true, 'regular'], 'the temperature in the snowflake colour, thinner');
        assert.ok(cold[1].size < cold[0].size);
    });

    await test('«Стрелки на уровне»: середина двух строк; без температуры и с одной строкой время на уровне стрелок', async () => {
        const mid = (b) => (b.y0 + b.y1) / 2;
        for (const app of [{}, { top_scale: 160, bottom_scale: 160 }, { top_scale: 70, bottom_scale: 160 }, { top_scale: 160, bottom_scale: 70 }, { up: 60, shift: 120 }]) {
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

    await test('две строки с любым выбором и размерами: ничего не наезжает и не обрезается', () => {
        const heights = {}, W = 800, H = 480, R = middle.ROWS;
        const datas = [{ outside: 15, range: { n: 480, unit: 'km' }, petrol: { n: 450, unit: 'km' }, electric: { n: 30, unit: 'km' }, average: { n: 7.2, litres: true } }, { outside: -28, range: { n: 1088, unit: 'km' }, petrol: { n: 1048, unit: 'km' }, electric: { n: 0, unit: 'km' }, average: { n: 12.4, litres: false } }, { outside: null, range: null }];
        for (const top of R) for (const bottom of R) for (const [top_scale, bottom_scale] of [[70, 70], [70, 160], [100, 100], [160, 70], [160, 160]]) for (const t of datas) for (const hold of [false, true]) {
            for (const more of [{}, { layout: 'one' }, { text_level: 'both' }, { shift: 250, up: 150 }, { shift: -250, up: -120 }]) {
                if ((more.text_level || more.layout) && (top === 'off' || bottom === 'off')) continue;
                const app = read(Object.assign({ top, bottom, top_scale, bottom_scale }, more)), d = Object.assign({ clock: '20:08', hold }, t), what = JSON.stringify([top, bottom, top_scale, bottom_scale, d, more]);
                const view = middle.viewOf(app, d), w = middle.widthOf(app, d);
                if (!view) continue;
                const p = config.placement(config.DEFAULTS, 'normal', app, w), at = middlePlace(p.cx, p.y, middle.IW, middle.IH), px = middle.draw(app, view, at);
                const b = box({ px, iw: middle.IW, ih: middle.IH, x: at.x, y: at.y });
                const inner = p.margin + Math.round(p.size * 0.55) + Math.round(p.size * 0.5);
                assert.ok(b.x0 - inner >= 6 && 2 * p.cx - inner - b.x1 >= 6, 'off the arrows ' + what + JSON.stringify([b, p]));
                assert.ok(p.margin >= 0 && 2 * p.cx - p.margin <= W && b.y0 >= 0 && b.y1 <= H, 'on the canvas ' + what);
                assert.ok(w <= middle.LINE_MAX, 'narrow enough ' + what);
                // the picture's border columns stay empty: nothing is cut there
                for (let y = 0; y < middle.IH; y++) [0, middle.IW - 1].forEach((x) => assert.strictEqual(px[(y * middle.IW + x) * 4 + 3], 0, 'cut ' + what));
                const on = [];
                for (let y = b.y0; y < b.y1; y++) { let any = false; for (let x = 0; x < middle.IW && !any; x++) any = px[((y - at.y) * middle.IW + x) * 4 + 3] > 40; on.push(any); }
                const gaps = on.join().split('true').filter((x) => /false/.test(x)).map((x) => x.split('false').length - 1);
                if (middle.linesOf(view, [1, 1]).filter((l) => l.parts.length).length === 2) assert.ok(gaps.length === 1 && gaps[0] >= 4, 'the lines apart ' + gaps + what);
                if (!Object.keys(more).length && !hold && t.outside === 15) heights[[top, bottom, top_scale, bottom_scale]] = b.y1 - b.y0;
                // Auto Hold comes and goes: the arrows stay
                if (t.range) assert.strictEqual(w, middle.widthOf(app, Object.assign({}, d, { hold: !hold })), 'the arrows do not move ' + what);
            }
        }
        const h = (...a) => heights[a];
        assert.ok(h('range', 'off', 70, 70) < h('range', 'off', 100, 100) && h('range', 'off', 100, 100) < h('range', 'off', 160, 70));
        assert.strictEqual(h('range', 'off', 160, 70), h('range', 'off', 160, 160), 'the top row does not go by the bottom one');
        assert.ok(h('off', 'temp', 160, 70) < h('off', 'temp', 70, 160));
    });

    await test('«Стрелки на уровне»: шесть высот по порядку, стрелки стоят, строки двигаются; ничего не обрезано', () => {
        const { LEVELS, WIDE } = require(path.join(TOOL, 'layout.js')), glyphs = JSON.parse(fs.readFileSync(path.join(TOOL, 'glyphs.json'), 'utf8'));
        assert.deepStrictEqual(LEVELS, app0().settings.find((s) => s.key === 'text_level').options.map((o) => o[0]));
        const d = { clock: '20:08', outside: 15, petrol: { n: 450, unit: 'km' }, litres: 26 };
        for (const more of [{}, { fuel: true, tank: 42 }, { top_scale: 160, bottom_scale: 160, fuel: true, tank: 42 }, { bottom: 'temp', top_scale: 70 }, { up: 150 }, { up: -120, shift: 200 }]) {
            const tops = LEVELS.map((text_level) => {
                const app = read(Object.assign({ top: 'time', bottom: 'petrol', text_level }, more)), view = middle.viewOf(app, d), p = config.placement(config.DEFAULTS, 'normal', app, middle.widthOf(app, d));
                const at = middlePlace(p.cx, p.y - middle.liftOf(app, view), middle.IW, middle.IH), px = middle.draw(app, view, at), what = JSON.stringify([text_level, more]);
                const b = box({ px, iw: middle.IW, ih: middle.IH, x: at.x, y: at.y }), whole = box({ px, iw: middle.IW, ih: middle.IH, x: 0, y: 0 });
                assert.ok(whole.y0 > 0 && whole.y1 < middle.IH - 1 && b.y0 >= 0 && b.y1 <= 480, 'not cut ' + what + JSON.stringify([whole, b]));
                return b.y0 - p.y;
            });
            tops.reduce((a, b) => { assert.ok(b < a, 'the arrows lower and lower: the rows higher and higher ' + tops); return b; });
        }
        // the program knows the widths of the letters without reading the pictures of them
        ['bold', 'regular'].forEach((f) => {
            assert.strictEqual(WIDE[f].size, glyphs[f].size);
            assert.deepStrictEqual(Object.keys(WIDE[f].w).sort(), Object.keys(glyphs[f].glyphs).sort());
            Object.keys(WIDE[f].w).forEach((c) => assert.strictEqual(WIDE[f].w[c], glyphs[f].glyphs[c][5], f + ' ' + c));
        });
    });

    await test('слепая зона отдельно от стрелок: от центра проекции, стрелки её не двигают', () => {
        const place = (a) => { const app = read(Object.assign({ blind_place: 'free' }, a)); return config.marksPlace(config.placement(config.DEFAULTS, 'normal', app, 0), app); };
        const m = place({});
        assert.deepStrictEqual([m.xl, m.xr, m.y], [160, 640, 240]);
        assert.deepStrictEqual(place({ up: 150, shift: 250, blind_up: 50, blind_shift: 50, blind_wide: 50 }), m);
        const low = place({ blind_high: -190, blind_apart: 700, blind_side: 20 });
        assert.deepStrictEqual([low.xl, low.xr, low.y], [70, 770, 430]);
        for (const blind_high of [-220, 220]) for (const blind_side of [-340, 0, 340]) for (const blind_apart of [60, 760]) for (const blind_scale of [50, 200]) for (const blind_look of ['triangle', 'bar']) {
            const q = place({ blind_high, blind_side, blind_apart, blind_scale, blind_look });
            assert.ok(q.xl - q.w / 2 >= -0.5 && q.xr + q.w / 2 <= 800.5 && q.y - q.h / 2 >= 0 && q.y + q.h / 2 <= 480 && q.xl < q.xr, JSON.stringify(q));
        }
    });

    await test('запас хода: бензин и электричество вместе, мили, нет данных; снежинка и A у нижней строки', async () => {
        const d = { clock: '22:20', outside: 15, range: { n: 480, unit: 'km' } }, cold = Object.assign({}, d, { outside: -2 });
        assert.deepStrictEqual(lines({ top: 'time', bottom: 'range' }, d), ['22:20', 'icon480 km']);
        assert.deepStrictEqual(lines({ top: 'range', bottom: 'time' }, d), ['icon480 km', '22:20']);
        assert.deepStrictEqual(lines({ top: 'time', bottom: 'range', layout: 'one' }, d), ['22:20 · icon480 km']);
        assert.deepStrictEqual(lines({ top: 'time', bottom: 'range' }, cold), ['22:20', 'iconflake480 km']);
        assert.deepStrictEqual(lines({ top: 'temp', bottom: 'range' }, cold), ['flake–2.0°', 'icon480 km'], 'the snowflake at the temperature');
        assert.deepStrictEqual(lines({ top: 'time', bottom: 'off' }, cold), ['22:20', 'flake']);
        assert.deepStrictEqual(lines({ top: 'time', bottom: 'range', frost: false }, cold), ['22:20', 'icon480 km']);
        assert.deepStrictEqual(lines({ top: 'time', bottom: 'range' }, Object.assign({ hold: true }, cold, { hold: true })), ['22:20', 'hold']);
        assert.deepStrictEqual(lines({ top: 'range', bottom: 'off' }, Object.assign({}, d, { hold: true })), ['icon480 km', 'hold']);
        assert.deepStrictEqual(lines({ top: 'time', bottom: 'range' }, Object.assign({}, d, { range: null })), ['22:20', '']);
        const r = cardata.createRange(), v = () => { const x = r.value(); return x && x.n + ' ' + x.unit; };
        assert.strictEqual(v(), null);
        r.setPetrol({ range: 4095 }); r.setElectric({ displayRangeElectricVehicle: 30 });
        assert.strictEqual(v(), '30 km', 'an electric car');
        r.setPetrol({ range: 450 });
        assert.strictEqual(v(), '480 km');
        r.setPetrol({ range: 4095 });
        assert.strictEqual(v(), null, 'never the electric part alone on a car with petrol');
        r.setPetrol({ range: 450 }); r.setElectric({ displayRangeElectricVehicle: 4095 });
        assert.strictEqual(v(), '450 km');
        r.setElectric({ displayRangeElectricVehicle: 20 }); r.setUnit({ statusUnitOfMeasurementSpeedBC: 'MPH__MLS' });
        assert.strictEqual(v(), '300 mi');
        assert.deepStrictEqual([r.petrol(), r.electric()], [{ n: 280, unit: 'mi' }, { n: 20, unit: 'mi' }]);
        r.setPetrol({ range: 4095 }); r.setElectric({ displayRangeElectricVehicle: 4095 });
        assert.deepStrictEqual([r.petrol(), r.electric()], [null, null]);
        assert.deepStrictEqual(lines({ top: 'petrol', bottom: 'electric' }, Object.assign({}, d, { petrol: { n: 450, unit: 'km' }, electric: { n: 30, unit: 'km' } })), ['icon450 km', 'icon30 km']);
        // значок: свой у каждого запаса, рисуется, выключается, без него всё как раньше; нет числа — нет и значка
        assert.deepStrictEqual(lines({ top: 'time', bottom: 'range', range_icon: false }, d), ['22:20', '480 km']);
        const pic = (o) => { const app = read(Object.assign({ top: 'off' }, o)), t = { clock: '22:20', outside: 15, range: { n: 480, unit: 'km' }, petrol: { n: 480, unit: 'km' }, electric: { n: 480, unit: 'km' } }; return [middle.widthOf(app, t), middle.draw(app, middle.viewOf(app, t), { x: 0, y: 0, dx: 0, dy: 0 }).toString('base64')]; };
        const all = ['range', 'petrol', 'electric'].map((bottom) => pic({ bottom })), bare = ['range', 'petrol', 'electric'].map((bottom) => pic({ bottom, range_icon: false }));
        assert.strictEqual(new Set(all.map((x) => x[1])).size, 3);
        assert.strictEqual(new Set(bare.map((x) => x[1])).size, 1);
        assert.ok(all[0][0] > all[1][0] && all[1][0] > all[2][0] && all[2][0] > bare[0][0], 'both signs, the pump, the plug');
        const one = await rig(read({ top: 'petrol', bottom: 'electric' }));
        one.kombi('statusRangeTankStatus', { range: 450 });
        one.kombi('displayRangeElectricVehicle', { displayRangeElectricVehicle: 30 });
        const drawn = one.pic.sent, at = one.uniforms.u_margin;
        one.kombi('displayRangeElectricVehicle', { displayRangeElectricVehicle: 9 });
        assert.deepStrictEqual([one.pic.sent, one.uniforms.u_margin], [drawn + 1, at]);
        const g = await rig(read({ top: 'time', bottom: 'range' }));
        g.clock(22, 20);
        const alone = g.pic.sent;
        g.kombi('statusRangeTankStatus', { fluidLevelFuelTank: 30, range: 450 });
        g.kombi('displayRangeElectricVehicle', { displayRangeElectricVehicle: 30 });
        assert.strictEqual(g.pic.sent, alone + 2);
        g.kombi('statusRangeTankStatus', { fluidLevelFuelTank: 29, range: 450 });
        assert.strictEqual(g.pic.sent, alone + 2, 'the same range is not drawn again');
        const where = g.uniforms.u_margin;
        g.kombi('statusRangeTankStatus', { range: 60 });
        assert.strictEqual(g.uniforms.u_margin, where, 'the arrows stay from 480 to 90 km');
        assert.strictEqual(g.log.filter((l) => /^range /.test(l)).length, 2, 'the first value of each in the log');
    });

    await test('уровень топлива: двенадцать видов, длина и толщина, место между строками, под одной или один; мало — красный', async () => {
        const T = { clock: '20:08', outside: 15, petrol: { n: 430, unit: 'km' }, litres: 26, average: { n: 7.2, litres: true } };
        const pic = (o, t) => { const a = read(Object.assign({ fuel: true, tank: 42 }, o)), d = Object.assign({}, T, t), v = middle.viewOf(a, d), at = { x: 0, y: 0, dx: 0, dy: 0 }, px = v && middle.draw(a, v, at);
            const n = { red: 0, dim: 0 }; if (px) for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) { if (px[i] > 200 && px[i + 1] < 90) n.red++; if (px[i] > 80 && px[i] < 110) n.dim++; }
            return { a, d, v, px, w: middle.widthOf(a, d), n, b: px && box({ px, iw: middle.IW, ih: middle.IH, x: 0, y: 0 }) }; };
        const runs = (p) => { const on = []; for (let y = 0; y < middle.IH; y++) { let any = false; for (let x = 0; x < middle.IW && !any; x++) any = p.px[(y * middle.IW + x) * 4 + 3] > 40; on.push(any); } return on.reduce((k, v, i) => k + (v && !on[i - 1] ? 1 : 0), 0); };
        assert.deepStrictEqual([26, 42, 60, 0, 255, null].map((l) => pic({}, { litres: l }).v.fuel), [0.62, 1, 1, 0, null, null]);
        assert.strictEqual(pic({ fuel: false }).v.fuel, null);
        const looks = app0().settings.find((s) => s.key === 'fuel_look').options.map((o) => o[0]);
        assert.deepStrictEqual(looks.slice().sort(), require(path.join(TOOL, 'fuel.js')).LOOKS.slice().sort());
        const seen = new Set();
        looks.forEach((fuel_look) => {
            for (const [top, bottom] of [['time', 'petrol'], ['time', 'temp'], ['time', 'off'], ['off', 'petrol'], ['off', 'off']]) for (const k of [60, 100, 200]) for (const s of [70, 160]) for (const more of [{}, { layout: 'one' }, { text_level: 'both' }]) {
                if ((more.layout || more.text_level) && (top === 'off' || bottom === 'off')) continue;
                const p = pic(Object.assign({ fuel_look, top, bottom, fuel_long: k, fuel_thick: k, top_scale: s, bottom_scale: s, frost: false }, more)), what = JSON.stringify([fuel_look, top, bottom, k, s, more, p.b, p.w]);
                assert.ok(p.b.x1 - p.b.x0 <= p.w + 3 && p.w <= middle.LINE_MAX, 'as wide as said ' + what);
                assert.ok(p.b.y0 > 0 && p.b.y1 < middle.IH - 1, 'not cut ' + what);
                assert.strictEqual(p.w, middle.widthOf(p.a, Object.assign({}, p.d, { litres: null })), 'the arrows do not move ' + what);
                if (top === 'off' && bottom === 'off') assert.ok(Math.abs((p.b.y0 + p.b.y1) / 2 - middle.IH / 2) <= 1.5, 'level with the arrows ' + what);
            }
            const p = pic({ fuel_look, top: 'time', bottom: 'petrol', frost: false }), low = pic({ fuel_look, top: 'time', bottom: 'petrol', frost: false }, { litres: 4 });
            seen.add(p.px.toString('base64'));
            assert.ok(low.n.red > p.n.red || fuel_look === 'blocks' || fuel_look === 'pointer', 'red when low ' + fuel_look);
            assert.ok(low.n.red > 0, fuel_look);
            assert.strictEqual(runs(p) >= 3, true, 'between the rows ' + fuel_look + runs(p));
        });
        assert.strictEqual(seen.size, 12);
        // «Отступ от шкалы»: 0–20 px кнопками, прежние четыре переходят в числа, строки не слипаются со шкалой; крупно, толсто и далеко — не обрезано
        assert.deepStrictEqual(app0().settings.find((o) => o.key === 'fuel_room').steps, Array.from({ length: 21 }, (x, i) => i));
        const rooms = [0, 2, 4, 8, 13, 20];
        assert.deepStrictEqual([undefined, 'x', 0, 20, 21, 'touch', 'near', 'middle', 'far'].map((fuel_room) => read({ fuel_room }).fuel_room), [10, 10, 0, 20, 10, 2, 4, 8, 13]);
        let kept = JSON.stringify({ fuel_room: 'far' });
        require(path.join(APP, 'oldsettings.js')).moveOldSettings('f', { readFileSync: () => kept, writeFileSync: (f, x) => { kept = x; } });
        assert.strictEqual(JSON.parse(kept).fuel_room, 13);
        looks.forEach((fuel_look) => [70, 100, 160].forEach((k) => ['above', 'time', 'both', 'under'].forEach((text_level) => {
            const high = rooms.map((fuel_room) => {
                const q = pic({ fuel_look, top: 'time', bottom: 'temp', fuel_room, text_level, top_scale: k, bottom_scale: k, fuel_long: Math.min(200, k * 1.25), fuel_thick: Math.min(200, k * 1.25), frost: false }), what = [fuel_look, k, text_level, fuel_room, JSON.stringify(q.b)].join();
                assert.ok(q.b.y0 > 0 && q.b.y1 < middle.IH - 1, 'not cut ' + what);
                assert.ok(runs(q) >= (fuel_room <= 2 || /bare$/.test(fuel_look) ? fuel_room ? 2 : 1 : 3), 'apart ' + what);
                return q.b.y1 - q.b.y0;
            });
            // (the largest of all: «Далеко» gives way, so that nothing is cut)
            high.reduce((x, y, i) => { assert.ok(y > x || (k === 160 && i >= 3 && y === x), 'further and further ' + [fuel_look, k, high]); return y; });
        })));
        // «Как на приборах, без цифр»: нижняя строка поднята между загнутыми концами и нигде их не касается, высота не зависит от числа и уровня
        const lay = require(path.join(TOOL, 'layout.js'));
        for (const bottom of ['date', 'time', 'temp', 'petrol', 'range', 'average']) for (const range_icon of [true, false]) for (const bottom_scale of [70, 100, 130, 160]) for (const [long, thick] of [[60, 60], [100, 100], [130, 130], [200, 200]]) for (const lang of ['ru', 'en']) {
            const what = [bottom, range_icon, bottom_scale, long, thick, lang].join(), more = { date: { wd: 2, d: 29, m: 12 }, range: { n: 458, unit: 'km' } };
            const at = (d) => { const q = pic({ fuel_look: 'bare', top: 'time', bottom, range_icon, bottom_scale, fuel_long: long, fuel_thick: thick, lang }, Object.assign({}, more, d)); return { q, p: lay.place(q.a, q.v) }; };
            const { p } = at({ litres: 42 }), l = p.lines[1], b = p.bar, g = b.gauge, half = l.parts.reduce((w, x) => w + x.w, 0) / 2, top = l.mid - l.parts[0].size * lay.CAP / 2;
            for (let x = 0; x <= g.w; x++) for (let y = 0; y <= g.h; y++) if (g.at(x, y)) { const X = b.x + b.w - g.w + x, Y = b.mid - g.h / 2 + y; assert.ok(Math.abs(X) > half + 1 || Y < top - 1.5, 'free ' + what); }
            if (b.pump) assert.ok(b.x + b.pump * 0.86 <= -half || b.mid + b.pump / 2 < top, 'the pump is free ' + what);
            [{ litres: 4 }, { petrol: { n: 7, unit: 'km' }, range: { n: 61, unit: 'km' }, outside: -21.5, average: { n: 17.2, litres: true } }].forEach((d) => assert.strictEqual(at(Object.assign({ litres: 42 }, d)).p.lines[1].mid, l.mid, 'does not jump ' + what));
        }
        // «Значок перед запасом хода» выключен: колонки нет и перед шкалой
        const { place } = require(path.join(TOOL, 'layout.js'));
        looks.forEach((fuel_look) => ['petrol', 'temp'].forEach((bottom) => [true, false].forEach((range_icon) => {
            const q = pic({ fuel_look, top: 'time', bottom, range_icon, frost: false }), bar = place(q.a, q.v).bar, what = [fuel_look, bottom, range_icon].join();
            assert.strictEqual(bar.pump > 0, range_icon && bottom === 'temp', what);
        })));
        // сервис: уровень приходит с запасом хода, рисуется заново только когда меняется; без данных его нет
        const r = await rig(read({ fuel: true, tank: 42, top: 'time', bottom: 'off', frost: false, hold: false }));
        r.clock(20, 8);
        const h = (b) => b.y1 - b.y0, h0 = h(box(r.pic)), x = r.uniforms.u_margin;
        r.kombi('statusRangeTankStatus', { fluidLevelFuelTank: 26, range: 450 });
        const n = r.pic.sent;
        assert.ok(h(box(r.pic)) > h0 + 10);
        assert.strictEqual(r.uniforms.u_margin, x);
        r.kombi('statusRangeTankStatus', { fluidLevelFuelTank: 26, range: 440 });
        assert.strictEqual(r.pic.sent, n);
        r.kombi('statusRangeTankStatus', { fluidLevelFuelTank: 25, range: 440 });
        assert.strictEqual(r.pic.sent, n + 1);
        r.kombi('statusRangeTankStatus', { fluidLevelFuelTank: 255, range: 440 });
        assert.strictEqual(h(box(r.pic)), h0);
    });

    await test('расход: средний, «л» и «км» по языку; «Расход сейчас» из старых настроек — средний', async () => {
        const T = { clock: '20:08', outside: 15, petrol: { n: 430, unit: 'km' }, average: { n: 7.2, litres: true } };
        assert.deepStrictEqual(lines({ top: 'time', bottom: 'average' }, T), ['20:08', 'avg7.2 l']);
        assert.deepStrictEqual(lines({ top: 'time', bottom: 'average', lang: 'ru' }, T), ['20:08', 'avg7.2 л']);
        assert.deepStrictEqual(lines({ top: 'petrol', bottom: 'average', lang: 'ru' }, Object.assign({}, T, { average: { n: 32.6, litres: false } })), ['icon430 км', 'avg32.6']);
        assert.deepStrictEqual(lines({ top: 'petrol', bottom: 'off', lang: 'ru' }, Object.assign({}, T, { petrol: { n: 280, unit: 'mi' } })), ['icon280 mi']);
        const L = 'VERBRAUCH_IN_L_S_100KM';
        assert.deepStrictEqual(cardata.averageOf({ consumptionAverage1BC1: 94, statusUnitOfMeasurementConsumptionBC: L }), { n: 9.4, litres: true });
        assert.deepStrictEqual([0, 4095, 65535].map((n) => cardata.averageOf({ consumptionAverage1BC1: n, statusUnitOfMeasurementConsumptionBC: L })), [null, null, null]);
        ['VERBRAUCH_IN_MPG_UK', 'VERBRAUCH_IN_MPG_US', 'VERBRAUCH_IN_KM_S_L', 'CONSUMPTION_KML', 2, 3, 4].forEach((u) => assert.strictEqual(cardata.averageOf({ consumptionAverage1BC1: 94, statusUnitOfMeasurementConsumptionBC: u }).litres, false, String(u)));
        const OLD = [['time', 'current', 'time', 'average'], ['current', 'petrol', 'average', 'petrol'], ['average', 'current', 'average', 'off'], ['current', 'average', 'off', 'average'], ['current', 'current', 'average', 'off'], ['time', 'petrol', 'time', 'petrol']];
        const old = require(path.join(APP, 'oldsettings.js'));
        OLD.forEach(([top, bottom, t, b]) => {
            const app = read({ top, bottom }); assert.deepStrictEqual([app.top, app.bottom], [t, b]);
            let file = JSON.stringify({ top, bottom, gap: 100, color: 'blue' });
            old.moveOldSettings('f', { readFileSync: () => file, writeFileSync: (f, x) => { file = x; } });
            assert.deepStrictEqual(JSON.parse(file), { top: t, bottom: b, gap: 100, color: 'blue' });
        });
        const r = await rig(read({ top: 'time', bottom: 'average' }));
        assert.strictEqual(await r.svc.handle('reload'), 'ok');
        assert.strictEqual(r.seen().visible, 0, 'nothing is lit by reload');
    });

    await test('нет одного поля в каталоге машины: остальные работают, часы не пропадают', () => {
        const oapgen = require(path.join(TOOL, 'oapgen.js')), out = {}, log = [];
        const has = (k) => k !== 'displayRangeElectricVehicle';
        const generator = { generate: (db, m) => { const i = Object.keys(m.proxies)[0], a = Object.keys(m.proxies[i].attributes || {}); if (!a.every(has)) throw new Error('unknown attribute'); return { [i]: { fields: a } }; } };
        const n = oapgen.generate('c', 'd', { generator, readFileSync: () => '{}', existsSync: () => true, writeFileSync: (f, t) => { out[f] = JSON.parse(t); }, log: (l) => log.push(l) });
        assert.strictEqual(n, 16);
        assert.deepStrictEqual(out[path.join('d', 'de_bmw_infotainment_KombiIF.json')].fields, ['statusShowTimeDate', 'statusRangeTankStatus', 'statusBordcomputerAverage']);
        assert.strictEqual(log.length, 1);
    });

    await test('размер по умолчанию прежний; общий размер из старых настроек переходит в оба', () => {
        const old = require(path.join(APP, 'oldsettings.js'));
        const v = middle.viewOf(read({}), { clock: '22:30', outside: 15 });
        assert.deepStrictEqual(middle.linesOf(v, [1, 1]).map((l) => l.size), [38, 26]);
        const sizes = (s) => { const a = read(s); return [a.top_scale, a.bottom_scale]; };
        assert.deepStrictEqual(sizes({}), [100, 100]);
        assert.deepStrictEqual(sizes({ text_scale: 130 }), [130, 130]);
        assert.deepStrictEqual(sizes({ text_scale: 130, time_scale: 100, temp_scale: 80 }), [100, 80]);
        assert.deepStrictEqual(sizes({ text_scale: 'x', time_scale: 500 }), [100, 100]);
        const pick = (s) => { const a = read(s); return [a.top, a.bottom, a.layout, a.frost, a.hold]; };
        assert.deepStrictEqual(pick({ middle: 'two' }), ['time', 'temp', 'two', true, true]);
        assert.deepStrictEqual(pick({ middle: 'one', hold: false }), ['time', 'temp', 'one', true, false]);
        assert.deepStrictEqual(pick({ middle: 'time' }), ['time', 'off', 'two', false, true]);
        assert.deepStrictEqual(pick({ middle: 'temp' }), ['off', 'temp', 'two', true, true]);
        assert.deepStrictEqual(pick({ middle: 'frost', frost: false }), ['off', 'off', 'two', true, false]);
        assert.deepStrictEqual(pick({ middle: 'off' }), ['off', 'off', 'two', false, false]);
        assert.deepStrictEqual(pick({ middle: 'off', top: 'range', bottom: 'time' }), ['range', 'time', 'two', true, true], 'moved once only');
        // приложение и сервис переносят одинаково, второй раз ничего не меняется
        for (const m of ['two', 'one', 'time', 'temp', 'frost', 'off', 'x', undefined]) for (const more of [{}, { text_scale: 130 }, { time_scale: 70, temp_scale: 160 }, { frost: false, hold: false }]) {
            const s = JSON.parse(JSON.stringify(Object.assign({ middle: m }, more)));
            assert.deepStrictEqual(old.fromOld(s), appsettings.fromOld(s));
            assert.deepStrictEqual(read(Object.assign({}, s, old.fromOld(s))), read(s));
        }
        const moved = (text) => { let out = null; const ok = old.moveOldSettings('f', { readFileSync: () => { if (text === null) throw new Error('ENOENT'); return text; }, writeFileSync: (f, s) => { out = JSON.parse(s); } }); return [ok, out]; };
        assert.deepStrictEqual(moved('{"up":10,"middle":"one","time_scale":130}'), [true, { up: 10, middle: 'one', time_scale: 130, top: 'time', bottom: 'temp', layout: 'one', top_scale: 130 }]);
        assert.deepStrictEqual(moved('{"middle":"off","top":"time"}'), [false, null]);
        assert.deepStrictEqual([moved('{"up":10}'), moved('{'), moved(null)], [[false, null], [false, null], [false, null]]);
        // «Как раньше» (gap 0) и расстояние первых версий (wide) становятся числом: стрелки на том же месте, до 5 px между ними
        const steps = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8')).settings.find((x) => x.key === 'gap').steps;
        assert.ok(!steps.includes(0));
        for (const scale of [undefined, 0, 70, 100, 160]) for (const m of [{}, { middle: 'off' }, { top: 'range', bottom: 'off' }, { top: 'off', bottom: 'off', frost: false, hold: false }]) for (const g of [{ gap: 0 }, { wide: 20 }, { wide: -100 }]) {
            const s = JSON.parse(JSON.stringify(Object.assign({ up: 10, scale }, m, g))), n = JSON.parse(moved(JSON.stringify(s))[1] ? JSON.stringify(moved(JSON.stringify(s))[1]) : 'null');
            const at = (x) => { const a = read(x); return config.placement(config.DEFAULTS, 'normal', a, middle.widthOf(a, { clock: null, outside: 15 })); };
            assert.ok(n && (steps.includes(n.gap) || n.gap > 360), JSON.stringify([s, n]));
            assert.ok(Math.abs(at(s).margin - at(n).margin) <= 3 && at(s).size === at(n).size, JSON.stringify([s, at(s), at(n)]));
            assert.strictEqual(moved(JSON.stringify(n))[0], false, 'once');
        }
        assert.deepStrictEqual(moved('{"top":"time","gap":-1}'), [false, null]);
        assert.deepStrictEqual(moved('{"top":"time","gap":120,"wide":20}'), [false, null]);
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
        const none = appsettings.read(null, {});
        assert.strictEqual(middle.widthOf(none, { clock: '22:30', outside: -5, hold: true }), 0);
        assert.strictEqual(middle.viewOf(none, { clock: '22:30', outside: -5, hold: true }), null);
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
        r.advance(20100);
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
        const partsOf = (hold) => middle.linesOf(middle.viewOf(rows({ middle: 'one' }), { clock: '22:30', outside: 15, hold }), [1, 1])[0].parts.reduce((w, p) => w + p.w, 0);
        assert.ok(Math.abs(partsOf(true) - partsOf(false)) < 1e-9);
        ['two', 'one', 'time', 'temp'].forEach((m) => [15, -12, null].forEach((outside) => {
            const d = { clock: '22:30', outside, hold: true }, w = middle.widthOf(rows({ middle: m }), d);
            if (outside !== null) assert.strictEqual(w, middle.widthOf(rows({ middle: m }), Object.assign({}, d, { hold: false })), m + ' ' + outside);
            middle.linesOf(middle.viewOf(rows({ middle: m }), d), [1, 1]).forEach((l) => assert.ok(l.parts.reduce((s, p) => s + p.w, 0) <= w, m + ' fits'));
        }));
        assert.deepStrictEqual(lines({ middle: 'two', hold: false }, { clock: '22:30', outside: 15, hold: true }), ['22:30', '+15.0°']);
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

    await test('дата: день того времени, что показывает машина, часы блока идут по UTC; меняется в полночь; до времени и без даты в блоке её нет', async () => {
        let mono = 0, wall = Date.UTC(2026, 11, 29, 20, 30);
        const at = (h, m) => ({ statusDisplayClockTimeDate: 1, displayHour: h, displayMinute: m, displaySecond: 0 });
        const c = cardata.createClock(() => mono, () => wall), day = () => { const d = c.date(); return d && [d.wd, d.d, d.m].join(); };
        assert.strictEqual(day(), null);
        c.set(at(23, 30)); assert.strictEqual(day(), '2,29,12');
        mono += 30 * 60000; wall += 30 * 60000; assert.strictEqual(day(), '3,30,12', 'midnight in the car, 21:00 UTC');
        // the clock in the car set a little wrong, and the ends of the world
        [[20, 27, '2,29,12'], [20, 33, '2,29,12'], [10, 30, '3,30,12'], [11, 0, '2,29,12']].forEach(([h, m, want]) => { wall = Date.UTC(2026, 11, 29, 20, 30); c.set(at(h, m)); assert.strictEqual(day(), want, h + ':' + m); });
        wall = Date.UTC(2026, 11, 31, 23, 0); c.set(at(2, 0)); assert.strictEqual(day(), '5,1,1', 'New Year');
        wall = Date.UTC(1970, 0, 1, 3, 0); c.set(at(2, 0)); assert.strictEqual(day(), null, 'the unit without a date');
        // дата самой приборки главнее часов блока; негодная не берётся
        const on = (h, m, y, mo, d) => Object.assign(at(h, m), { displayDateYear: y, displayDateMonth: mo, displayDateDay: d });
        c.set(on(23, 59, 2028, 2, 28)); assert.strictEqual(day(), '1,28,2'); mono += 60000; assert.strictEqual(day(), '2,29,2');
        [[65535, 255, 255], [2026, 2, 30], [2026, 13, 1], [0, 0, 0], [2000, 1, 1]].forEach((x) => { c.set(on(2, 0, x[0], x[1], x[2])); assert.strictEqual(day(), null, x.join()); });
        const { dateText, widthOf } = require(path.join(TOOL, 'layout.js'));
        assert.deepStrictEqual([dateText({ wd: 2, d: 29, m: 12 }, { lang: 'ru' }), dateText({ wd: 0, d: 3, m: 1 }, { lang: 'en' }), dateText(null, {})], ['Вт 29.12', 'Sun 03.01', null]);
        // между стрелками: рисуется, а стрелки не сдвигаются ни от дня, ни от того, что даты ещё нет
        for (const lang of ['ru', 'en']) for (const row of ['top', 'bottom']) {
            const a = read({ lang, [row]: 'date', frost: false, hold: false }), D = { clock: '22:30', outside: 9 }, w = widthOf(a, Object.assign({ date: { wd: 1, d: 11, m: 1 } }, D));
            for (let wd = 0; wd < 7; wd++) assert.strictEqual(widthOf(a, Object.assign({ date: { wd, d: 28, m: 12 } }, D)), w, lang + row + wd);
            const v = middle.viewOf(a, Object.assign({ date: { wd: 3, d: 30, m: 12 } }, D));
            assert.strictEqual(v.rows[row === 'top' ? 0 : 1], lang === 'ru' ? 'Ср 30.12' : 'Wed 30.12');
            assert.ok(middle.draw(a, v, { x: 0, y: 0, dx: 0, dy: 0 }));
        }
        const r = await rig(read({ top: 'date', bottom: 'off', frost: false, hold: false }));
        r.kombi('statusShowTimeDate', on(22, 8, 2026, 12, 29));
        assert.ok(r.pic && r.pic.sent > 0, 'drawn by the service');
        const drawn = r.pic.sent;
        r.advance(3600000); assert.strictEqual(r.pic.sent, drawn, 'the same day is not drawn again');
        r.advance(3600000); assert.strictEqual(r.pic.sent, drawn + 1, 'the next day');
    });

    await test('вид «Заправка-бак» убран: сохранённый становится «Как на приборах, без цифр» и в сервисе, и в файле программы', () => {
        const old = require(path.join(APP, 'oldsettings.js')), { LOOKS } = require(path.join(TOOL, 'fuel.js'));
        assert.ok(LOOKS.indexOf('pump') < 0 && LOOKS.indexOf('bare') >= 0);
        assert.strictEqual(read({ fuel_look: 'pump', fuel_scale: 130 }).fuel_look, 'bare');
        assert.strictEqual(read({ fuel_look: 'tank' }).fuel_look, 'tank');
        let file = JSON.stringify({ fuel_look: 'pump', color: 'green' });
        old.moveOldSettings('f', { readFileSync: () => file, writeFileSync: (f, x) => { file = x; } });
        assert.deepStrictEqual(JSON.parse(file), { fuel_look: 'bare', color: 'green' });
    });

    /* ---- дополнительно: до трёх показаний на своём месте ---- */
    const C2 = 'de.bmw.infotainment.climate.Climate2', EF = 'de.bmw.infotainment.drivingexcitement.Efficiencytainment2', CDS = 'de.bmw.infotainment.vehicle.CDS';
    const ALL = { clock: '22:30', outside: 9, range: { n: 1458, unit: 'km' }, petrol: { n: 1430, unit: 'km' }, electric: { n: 28, unit: 'km' }, average: { n: 17.2, litres: true }, litres: 26, hold: true, cabin: 21.5, oil: 104, coolant: 92, date: { wd: 2, d: 29, m: 12 }, soc: 100, aux: 91 };
    const extraApp = (o) => Object.assign(read({}), o);
    const ids = (o, d) => { const v = extras.viewOf(extraApp(o), d); return v && v.parts.map((p) => p.id + (p.text ? '=' + p.text : '')); };

    await test('дополнительно: значения из машины; салон и батареи, мусор = нет данных', () => {
        const E = cardata.EXTRA;
        assert.deepStrictEqual([155, 0, 250, 251, 255, null, undefined, 'x'].map((v) => E.cabin.of({ temperatureInside: v })), [21.5, 6, 31, null, null, null, null, null]);
        assert.deepStrictEqual([64, 0, 100, 101, 255, null].map((v) => E.soc.of({ displayChargingConditionHighVoltageStorage: v })), [64, 0, 100, null, null, null]);
        assert.deepStrictEqual([91, 255].map((v) => E.aux.of({ conditionBatteryChargingCondition: v })), [91, null]);
        assert.deepStrictEqual([152, 0, 48, 254, 255, null, undefined, 'x'].map((v) => E.oil.of({ temperatureEngineOilDrive: v })), [104, -48, 0, 206, null, null, null, null]);
        assert.deepStrictEqual([140, 255].map((v) => E.coolant.of({ temperatureEngineDrive: v })), [92, null]);
        assert.strictEqual(extras.viewOf(extraApp({ extra_1: 'oil' }), Object.assign({}, ALL, { oil: -5 })).parts[0].text, '–5°C');
        const { MANIFEST } = require(path.join(TOOL, 'oapgen.js'));
        Object.keys(E).forEach((k) => assert.strictEqual(MANIFEST.proxies[E[k].iface].attributes[E[k].field], 'rs'));
    });

    await test('дополнительно: всё из списка в каждом из трёх мест; чего нет, того не видно; снежинка и Auto Hold по делу', () => {
        const want = { cabin: 'cabin=21.5°C', temp: 'temp=+9.0°C', oil: 'oil=104°C', coolant: 'coolant=92°C', date: 'date=Tue 29.12', time: 'time=22:30', range: 'range=1458 km', petrol: 'petrol=1430 km', electric: 'electric=28 km', average: 'average=17.2 l', gauge: 'gauge', litres: 'litres=26 l', soc: 'soc=100 %', aux: 'aux=91 %', hold: 'hold' };
        extras.PLACES.forEach((k) => Object.keys(want).forEach((id) => assert.deepStrictEqual(ids({ [k]: id }, ALL), [want[id]], k)));
        assert.deepStrictEqual(ids({ extra_1: 'litres', extra_2: 'petrol', extra_3: 'average', lang: 'ru' }, ALL), ['litres=26 л', 'petrol=1430 км', 'average=17.2 л']);
        assert.strictEqual(ids({}, ALL), null);
        extras.ITEMS.forEach((id) => assert.strictEqual(ids({ extra_1: id }, { clock: null, outside: null, range: null, petrol: null, electric: null, average: null, litres: null, hold: false, cabin: null, soc: null, aux: null }), null, id));
        assert.strictEqual(ids({ extra_1: 'frost' }, ALL), null);
        assert.deepStrictEqual(ids({ extra_1: 'frost', extra_3: 'temp' }, Object.assign({}, ALL, { outside: 3 })), ['frost', 'temp=+3.0°C']);
        const cold = (o) => extras.viewOf(extraApp(Object.assign({ extra_1: 'temp' }, o)), Object.assign({}, ALL, { outside: -5 })).parts[0].cold;
        assert.deepStrictEqual([cold({}), cold({ frost: false })], [true, false]);
        assert.deepStrictEqual(ids({ extra_1: 'cabin', extra_2: 'soc', extra_3: 'time' }, Object.assign({}, ALL, { soc: null })), ['cabin=21.5°C', 'time=22:30']);
        // машина стоит на Auto Hold и поехала: соседи не двигаются
        ['row', 'column'].forEach((extra_layout) => {
            const at = (hold) => { const v = extras.viewOf(extraApp({ extra_1: 'time', extra_2: 'hold', extra_3: 'cabin', extra_layout }), Object.assign({}, ALL, { hold })); return v.parts.filter((p) => p.id !== 'hold').map((p) => [v.cx + p.x, v.cy + p.mid]); };
            assert.deepStrictEqual(at(true), at(false));
        });
    });

    await test('дополнительно: значки, подписи или без ничего; у Auto Hold, снежинки и шкалы знак остаётся; подписи на языке программы', () => {
        const D = Object.assign({}, ALL, { outside: 2, hold: true });
        const all = (o) => extras.ITEMS.slice(1).map((id) => extras.viewOf(extraApp(Object.assign({ extra_1: id, fuel_look: 'scale' }, o)), D).parts[0]);
        assert.strictEqual(read({}).extra_marks, 'icons');
        assert.ok(all({}).every((p) => !p.word));
        ['words', 'none'].forEach((extra_marks) => assert.deepStrictEqual(all({ extra_marks }).filter((p) => p.iw).map((p) => p.id), ['gauge', 'frost', 'hold']));
        assert.ok(all({ extra_marks: 'none' }).every((p) => !p.word));
        assert.deepStrictEqual(all({ extra_marks: 'words', lang: 'ru' }).map((p) => p.word), ['Салон', 'Снаружи', 'Масло', 'ОЖ', 'Время', 'Дата', 'Запас', 'Бензин', 'Электро', 'Средний', 'Топливо', 'В баке', 'Батарея', '12 В', 'Лёд', 'Auto Hold']);
        assert.deepStrictEqual(all({ extra_marks: 'words', lang: 'en' }).map((p) => p.word), ['Cabin', 'Outside', 'Oil', 'Coolant', 'Time', 'Date', 'Range', 'Petrol', 'Electric', 'Average', 'Fuel', 'In tank', 'Battery', '12 V', 'Ice', 'Auto Hold']);
        // one small item reaches every edge
        ['icons', 'words', 'none'].forEach((extra_marks) => [-1, 1].forEach((d) => {
            const v = extras.viewOf(extraApp({ extra_1: 'soc', extra_marks, extra_shift: d * 380, extra_up: d * 230 }), D);
            assert.ok(d < 0 ? v.cx + v.box.x0 - v.pad < 2 && v.cy + v.box.y1 + v.pad > 478 : v.cx + v.box.x1 + v.pad > 798 && v.cy + v.box.y0 - v.pad < 2, extra_marks);
        }));
    });

    await test('дополнительно: своя яркость у подписей (75 %) и у значков (100 %, как было); значения она не трогает', () => {
        const D = Object.assign({}, ALL, { outside: 2, hold: true });
        const top = (o, x0, x1, y0, y1) => { const a = extraApp(Object.assign({ extra_1: 'cabin', extra_scale: 200, extra_mark_scale: 200, extra_clear: false }, o)), v = extras.viewOf(a, D), px = extradraw.draw(a, v, v.w, v.h, { dx: 0, dy: 0 }, [0, 0.85, 0.3]), p = v.parts[0]; let m = 0;
            const r = [x0(p), x1(p), y0(p), y1(p)]; for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) { const X = x + 0.5 - v.w / 2, Y = y + 0.5 - v.h / 2; if (X >= r[0] && X <= r[1] && Y >= r[2] && Y <= r[3]) m = Math.max(m, px[(y * v.w + x) * 4 + 1]); } return m; };
        const all = [() => -1e3, () => 1e3], icon = (o) => top(o, (p) => p.x - 1, (p) => p.x + p.iw + 1, ...all), value = (o) => top(o, (p) => p.tx, (p) => p.tx + p.tw, () => -1e3, (p) => p.mid + 10);
        const word = (o) => top(Object.assign({ extra_marks: 'words' }, o), ...all, (p) => p.wy - 6, () => 1e3), near = (a, b) => assert.ok(Math.abs(a - b) <= 2, a + ' ' + b);
        assert.deepStrictEqual([read({}).extra_word_brightness, read({}).extra_icon_brightness], [75, 100]);
        near(icon({}), 255); near(icon({ extra_icon_brightness: 60 }), 153); near(value({ extra_icon_brightness: 60 }), 255); near(icon({ extra_icon_brightness: 75, extra_brightness: 90 }), 172);
        near(word({}), 191); near(word({ extra_word_brightness: 100 }), 255); near(word({ extra_icon_brightness: 50 }), 191); near(value({ extra_marks: 'words', extra_word_brightness: 40 }), 255);
        // без значков знак сам и есть значение: яркость значков его не трогает
        near(icon({ extra_1: 'frost', extra_marks: 'words', extra_icon_brightness: 50 }), icon({ extra_1: 'frost' })); assert.ok(icon({ extra_1: 'frost', extra_icon_brightness: 50 }) < 130);
    });

    await test('дополнительно: четыре расстояния между ними, каждое шире прежнего; подпись всегда ближе к своему значению, соседние не сливаются', () => {
        const sets = [['cabin', 'temp', 'soc'], ['electric', 'average', 'hold'], ['range', 'hold', 'gauge'], ['litres', 'frost', 'petrol']], D = Object.assign({}, ALL, { outside: 2, hold: true });
        assert.strictEqual(read({}).extra_room, 'near');
        for (const s of sets) for (const lang of ['ru', 'en']) for (const extra_marks of ['icons', 'words', 'none']) for (const extra_layout of ['row', 'column']) {
            const what = JSON.stringify([s, lang, extra_marks, extra_layout]);
            const views = ['touch', 'near', 'middle', 'far'].map((extra_room) => extras.viewOf(extraApp({ extra_1: s[0], extra_2: s[1], extra_3: s[2], lang, extra_marks, extra_layout, extra_room, fuel_look: 'scale' }), D));
            const long = views.map((v) => (extra_layout === 'row' ? v.box.x1 - v.box.x0 : v.box.y1 - v.box.y0));
            long.slice(1).forEach((l, i) => assert.ok(l > long[i] + 3, what + long));
            views.forEach((v) => v.parts.slice(1).forEach((p, i) => {
                const q = v.parts[i];
                if (extra_layout === 'row') { if (p.box) assert.ok(p.box.x0 - q.box.x1 >= 0.29 * v.S, what); else assert.ok(p.x - q.x - q.w >= 1.4 * 0.3 * v.S, what); return; }
                if (extra_marks === 'words') { const own = q.wy - 0.703 * q.ws - (q.mid + q.top / 2), next = p.mid - p.top / 2 - q.wy; assert.ok(next > 2 * own, what + own + ' ' + next); assert.ok(p.box.y0 > q.box.y1 + 1, what); }
            }));
        }
    });

    await test('дополнительно: в ряд и столбиком ничего не наезжает, не обрезано и на проекции при любом месте и размере; карта за надписью закрыта', () => {
        const sets = [['cabin', 'temp', 'soc'], ['range', 'petrol', 'electric'], ['gauge', 'litres', 'aux'], ['time', 'average', 'hold'], ['oil', 'coolant', 'date'], ['gauge', 'range', 'cabin'], ['off', 'aux', 'off'], ['range', 'date', 'cabin', 'electric'], ['temp', 'oil', 'gauge', 'coolant']];
        for (const s of sets) for (const extra_marks of ['icons', 'words', 'none']) for (const lang of ['ru', 'en']) for (const extra_layout of ['row', 'column']) for (const [extra_scale, extra_mark_scale] of [[50, 50], [100, 100], [200, 200], [50, 200], [200, 50]]) for (const at of [[0, 0], [230, -380], [-230, 380]]) for (const fuel_look of ['bare', 'scale']) {
            if (extra_marks === 'none' && extra_scale !== extra_mark_scale) continue;
            if (lang === 'en' && (extra_marks !== 'words' || extra_scale !== 100)) continue;
            const app = extraApp({ extra_1: s[0], extra_2: s[1], extra_3: s[2], extra_4: s[3] || 'off', extra_layout, extra_marks, extra_scale, extra_mark_scale, extra_up: at[0], extra_shift: at[1], fuel_look, fuel_long: 200, fuel_thick: 200, lang }), v = extras.viewOf(app, ALL), what = JSON.stringify([s, extra_marks, lang, extra_layout, extra_scale, extra_mark_scale, at, fuel_look]);
            assert.strictEqual(v.parts.length, s.filter((x) => x !== 'off').length, what);
            assert.ok(v.cx + v.box.x0 - v.pad >= -1 && v.cx + v.box.x1 + v.pad <= 801 && v.cy + v.box.y0 - v.pad >= -1 && v.cy + v.box.y1 + v.pad <= 481, 'on the canvas ' + what);
            v.parts.slice(1).forEach((p, i) => { const q = v.parts[i]; if (p.box) assert.ok(extra_layout === 'row' ? p.box.x0 > q.box.x1 + 3 : p.box.y0 > q.box.y1 + 1, 'apart ' + what); else assert.ok(extra_layout === 'row' ? p.x > q.x + q.w : p.mid - p.h / 2 > q.mid + q.h / 2, 'apart ' + what); });
            if (at[0] || fuel_look === 'bare') continue;
            const px = Buffer.from(extradraw.draw(app, v, v.w, v.h, { dx: 0, dy: 0 }, [0, 0.85, 0.3])), bare = extradraw.draw(Object.assign({}, app, { extra_clear: false }), v, v.w, v.h, { dx: 0, dy: 0 }, [0, 0.85, 0.3]);
            const solid = (x, y) => px[(y * v.w + x) * 4 + 3] >= 245;      // the soft edge of a rounded corner beside a last letter: 96 % black is black
            let holes = 0, out = 0, lit = 0;
            for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) {
                const i = (y * v.w + x) * 4, X = x + 0.5 - v.w / 2, Y = y + 0.5 - v.h / 2;
                if (bare[i + 3] > 60 && ![[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].every((q) => solid(x + q[0], y + q[1]))) holes++;      // black round every lit pixel, in the rounded corners too
                if (bare[i + 3] > 60) { lit++; if (X < v.box.x0 - 2.5 || X > v.box.x1 + 2.5 || Y < v.box.y0 - 2.5 || Y > v.box.y1 + 2.5) out++; }
            }
            assert.deepStrictEqual([holes, out], [0, 0], what); assert.ok(lit > 50, what);
        }
    });

    await test('слепая зона: в сторону поворотника метка мигает тем же жёлтым, карта за ней убрана всё время; красный на выбор', async () => {
        assert.strictEqual(appsettings.read('/x', { readFileSync: () => '{}' }).blind_alert, 'flash');
        const r = await mirrors({ blind_alert: 'flash', blind_flash: '4', blind_clear: true }, { data: [1, 1] });
        r.speed(60); await r.go(1000);
        assert.deepStrictEqual(r.marks(), [1, 1, 1], 'a car on both sides: steady');
        r.light(LEFT); assert.deepStrictEqual(r.marks(), [1, 1, 1], 'begins with the lit half');
        const seen = []; for (let i = 0; i < 8; i++) { r.advance(i ? 125 : 60); seen.push(r.uniforms.u_ml); assert.deepStrictEqual([r.uniforms.u_mr, r.uniforms.u_cm, r.seen().visible], [1, 1, 1]); }
        assert.deepStrictEqual(seen, [1, 3, 1, 3, 1, 3, 1, 3], '4 a second');
        r.light(OFF); assert.deepStrictEqual(r.marks(), [1, 1, 1]);
        r.lamps.v = { data: [0, 2] }; await r.go(1000);
        const right = new Set(); for (let i = 0; i < 8; i++) { await r.go(100); right.add(r.uniforms.u_mr); }
        assert.deepStrictEqual([Array.from(right).sort(), r.uniforms.u_ml], [[1, 3], 0], 'the car says itself that the lamp blinks');
        r.lamps.v = { data: [0, 0] }; await r.go(1000); await r.reload({ blind_flash: '3' }); r.lamps.v = { data: [0, 1] }; await r.go(1000); r.light(RIGHT);
        let turns = 0, was = r.uniforms.u_mr; for (let i = 0; i < 200; i++) { r.advance(10); if (r.uniforms.u_mr !== was) { turns++; was = r.uniforms.u_mr; } }
        assert.ok(turns === 11 || turns === 12, '3 a second: ' + turns + ' changes in 2 s');
        await r.reload({ blind_alert: 'red' }); assert.deepStrictEqual(r.marks(), [0, 2, 1]);
        r.light(OFF); r.lamps.v = { data: [0, 0] }; await r.go(1000); assert.deepStrictEqual(r.marks(), [0, 0, 0]);
    });

    await test('убирать карту сзади: по умолчанию выключено; у стрелок, у меток и в «Дополнительно» отдельно; за стрелкой не мигает', async () => {
        assert.deepStrictEqual(['clear', 'blind_clear', 'extra_clear'].map((k) => appsettings.read('/x', { readFileSync: () => '{}' })[k]), [false, false, true]);
        const set = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8')).settings.filter((s) => /clear$/.test(s.key));
        assert.deepStrictEqual(set.map((s) => [s.key, s.type, s.default]).sort(), [['belts_clear', 'bool', false], ['blind_clear', 'bool', false], ['clear', 'bool', false], ['doors_clear', 'bool', false], ['extra_clear', 'bool', true], ['lane_clear', 'bool', false], ['tacho_clear', 'bool', true]]);
        const u = (r) => [r.uniforms.u_cl, r.uniforms.u_cr, r.uniforms.u_cm];
        const r = await rig({ blind: true, ghost: 'gray' });
        r.light(LEFT); assert.deepStrictEqual(u(r), [0, 0, 0]);
        await r.reload({ clear: true }); assert.deepStrictEqual(u(r), [1, 1, 0], 'the gray arrow too');
        r.advance(330); assert.deepStrictEqual([r.seen().left].concat(u(r)), [0, 1, 1, 0], 'the dark half of the flash');
        await r.reload({ ghost: 'off' }); assert.deepStrictEqual(u(r), [1, 0, 0], 'no other arrow: the map stays there');
        r.light(RIGHT); assert.deepStrictEqual(u(r), [0, 1, 0]);
        r.light(BOTH); assert.deepStrictEqual(u(r), [1, 1, 0]);
        r.light(OFF); assert.deepStrictEqual(u(r), [0, 0, 0]);
        await r.reload({ clear: false, blind_clear: true }); r.light(LEFT); assert.deepStrictEqual(u(r), [0, 0, 1], 'the marks on their own');
        const sh = arrow.shader();
        ['u_cl', 'u_cr', 'u_cm'].forEach((k) => assert.ok(sh.includes('uniform float ' + k + ';')));
        assert.ok(sh.includes('if (gl_FragColor.a < 0.5 && cleared(p)) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);'));
    });

    await test('убирать карту сзади: строки между стрелками, чёрное по их форме без дыр, до стрелок не доходит, сами строки прежние', () => {
        const D = { clock: '14:46', outside: 9, range: { n: 458, unit: 'km' }, petrol: { n: 430, unit: 'km' }, electric: { n: 28, unit: 'km' }, litres: 26, average: { n: 7.2, litres: true }, hold: false };
        for (const o of [{ top: 'time', bottom: 'petrol', fuel: true, fuel_look: 'pointer' }, { top: 'time', bottom: 'off' }, { top: 'time', bottom: 'temp', layout: 'one' }, { top: 'range', bottom: 'average', fuel: true, fuel_look: 'scale', fuel_long: 200, top_scale: 160, bottom_scale: 160, fuel_room: 13 }]) for (const room of [undefined, 60]) for (const at of [{ dx: 0, dy: 0 }, { dx: 100, dy: -90 }]) {
            const app = appsettings.read('/x', { readFileSync: () => JSON.stringify(o) }), v = middle.viewOf(app, D), what = JSON.stringify([o, room, at]);
            const bare = middle.draw(app, v, at, [0, 1, 0], room), px = middle.draw(Object.assign({}, app, { clear: true }), v, at, [0, 1, 0], room), W = middle.IW, H = middle.IH, C = config.CLEAR;
            const a = (p, x, y) => p[(y * W + x) * 4 + 3];
            let black = 0, bad = 0, outside = 0;
            for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
                const free = room === undefined || Math.abs(x + 0.5 - W / 2 - at.dx) <= room;
                if (a(px, x, y) && !a(bare, x, y)) { black++; if (!free) outside++; }
                if (a(bare, x, y) < 60) continue;
                // everything lit has black all round it, and is as bright as before
                for (const [i, j] of [[C - 1, 0], [1 - C, 0], [0, C - 1], [0, 1 - C], [2, 2]]) {
                    const X = x + i, Y = y + j;
                    if (X >= 0 && Y >= 0 && X < W && Y < H && (room === undefined || Math.abs(X + 0.5 - W / 2 - at.dx) <= room) && a(px, X, Y) !== 255) bad++;
                }
                const k = (y * W + x) * 4; if (Math.abs(px[k] * px[k + 3] - bare[k] * bare[k + 3]) > 300) bad++;
            }
            assert.deepStrictEqual([bad, outside], [0, 0], what); assert.ok(black > 500, what);
        }
    });

    await test('дополнительно: по умолчанию ничего не занимает; спрашивается у машины только выбранное; картинка своя, под стрелками, по мере изменений', async () => {
        const r = await rig(extraApp({ middle_when: 'turn' })), base = 6;
        assert.deepStrictEqual([r.more.made, Object.keys(r.handlers).length, r.log.some((l) => /^extra/.test(l))], [0, base, false]);
        await r.reload({ extra_1: 'cabin', extra_2: 'temp' });
        assert.deepStrictEqual([r.more.made, Object.keys(r.handlers).length, !!r.handlers[C2], !!r.handlers[EF], !!r.handlers[CDS]], [0, base + 1, true, false, false], 'no value yet: no picture');
        r.handlers[C2].statusTemperatureInside({ temperatureInside: 155 });
        let p = r.more.pic; assert.deepStrictEqual([p.visible, p.sent, r.seen().visible], [1, 1, 0], 'without a turn signal, the arrows hidden');
        assert.ok(Math.abs(p.x + p.iw / 2 - 400) <= 1 && Math.abs(p.y + p.ih / 2 - 320) <= 1, p.x + ' ' + p.y);
        r.handlers[C2].statusTemperatureInside({ temperatureInside: 155 }); r.temp(255); assert.strictEqual(p.sent, 1, 'nothing new: nothing drawn');
        r.temp(98); r.temp(97); r.handlers[C2].statusTemperatureInside({ temperatureInside: 156 });
        p = r.more.pic; assert.ok(r.more.made <= 2 && p.visible, 'made again once at most: ' + r.more.made);
        r.light(LEFT); const sent = p.sent; r.advance(3000); assert.strictEqual(p.sent, sent, 'flashing draws nothing new'); r.light(OFF);
        r.advance(cardata.TEMP_MS + 1000); assert.ok(r.log.some((l) => /^extra: cabin at/.test(l)), 'the outside temperature is no longer known');
        r.avail[C2](false); assert.strictEqual(r.more.pic.visible, 0, 'the provider gone: no value left');
        r.avail[C2](true); r.handlers[C2].statusTemperatureInside({ temperatureInside: 150 }); assert.strictEqual(r.more.pic.visible, 1);
        await r.reload({ extra_1: 'soc', extra_2: 'aux', extra_3: 'time' }); assert.deepStrictEqual([!!r.handlers[EF], !!r.handlers[CDS]], [true, true]);
        r.handlers[EF].statusChargeOfBatteryHybrid({ displayChargingConditionHighVoltageStorage: 64 }); r.handlers[CDS].statusBattery2({ conditionBatteryChargingCondition: 91 });
        r.clock(12, 0, 0); const n = r.more.pic.sent; r.advance(59000); assert.strictEqual(r.more.pic.sent, n); r.advance(2000); assert.strictEqual(r.more.pic.sent, n + 1, 'the next minute, with nothing between the arrows');
        await r.reload({ extra_1: 'off', extra_2: 'off', extra_3: 'off', extra_4: 'off' });
        assert.deepStrictEqual([r.more.pic, r.more.made - r.more.dropped], [null, 0], 'nothing chosen: the picture and its memory given back');
    });

    await test('дополнительно: после установки и после обновления с 0.3.2 на проекции ничего нового', async () => {
        // the settings file 0.3.2 saved: no extra_* in it, everything else kept
        const saved = {}; JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8')).settings.filter((s) => !/^(extra_|language$)/.test(s.key)).forEach((s) => { saved[s.key] = s.default; });
        Object.assign(saved, { up: 100, shift: 170, fuel: true, bottom: 'petrol', blind_look: 'car' });
        for (const file of [{}, saved]) {
            const app = read(file); extras.PLACES.forEach((k) => assert.strictEqual(app[k], 'off'));
            const r = await rig(app); r.clock(12, 0, 0); r.temp(98); r.hold(1); r.light(LEFT); r.advance(3000); r.light(OFF); await r.svc.handle('show'); r.advance(60000);
            assert.deepStrictEqual([r.more.made, r.handlers[C2], r.handlers[EF], r.handlers[CDS], r.log.some((l) => /^extra/.test(l))], [0, undefined, undefined, undefined, false]);
        }
        assert.strictEqual(read(saved).up, 100);
    });

    await test('дополнительно: «Показывать» выключен — слоя нет, выбор цел, лишнего у машины не просит; «Только с поворотником» — вместе с ним', async () => {
        assert.deepStrictEqual([read({}).extra_on, read({}).extra_when], [true, 'always']);
        const r = await rig(extraApp({ extra_on: false, extra_1: 'cabin', extra_2: 'time' })), base = Object.keys(r.handlers).length;
        r.clock(12, 0, 0); assert.deepStrictEqual([r.more.made, !!r.handlers[C2]], [0, false]);
        await r.reload({ extra_on: true }); assert.deepStrictEqual([r.more.pic.visible, !!r.handlers[C2], Object.keys(r.handlers).length], [1, true, base + 1]);
        r.handlers[C2].statusTemperatureInside({ temperatureInside: 155 });
        await r.reload({ extra_on: false }); assert.deepStrictEqual([r.more.pic, r.more.made - r.more.dropped], [null, 0]);
        r.handlers[C2].statusTemperatureInside({ temperatureInside: 160 }); assert.strictEqual(r.more.pic, null);
        await r.reload({ extra_on: true, extra_when: 'turn' }); assert.ok(!r.more.pic || !r.more.pic.visible, 'no turn signal: nothing');
        r.light(LEFT); assert.strictEqual(r.more.pic.visible, 1); const n = r.more.pic.sent;
        r.advance(300); r.light(OFF); r.advance(5000); assert.strictEqual(r.more.pic.visible, 0, 'gone with the arrows');
        r.light(RIGHT); assert.deepStrictEqual([r.more.pic.visible, r.more.pic.sent], [1, n], 'the same picture is not drawn again');
        await r.svc.handle('show'); assert.strictEqual(r.more.pic.visible, 1);
    });

    await test('дополнительно: размер значений и размер значков или подписей — отдельно, каждый сразу у всех трёх', () => {
        const three = (o) => extras.viewOf(extraApp(Object.assign({ extra_1: 'cabin', extra_2: 'temp', extra_3: 'soc', lang: 'ru' }, o)), ALL);
        const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ' + b);
        const i0 = three({}), i1 = three({ extra_mark_scale: 150 }), i2 = three({ extra_scale: 150 });
        i0.parts.forEach((p, n) => { near(i1.parts[n].iw, p.iw * 1.5); near(i1.parts[n].tw, p.tw); near(i2.parts[n].iw, p.iw); near(i2.parts[n].tw, p.tw * 1.5); });
        const w0 = three({ extra_marks: 'words' }), w1 = three({ extra_marks: 'words', extra_mark_scale: 150 }), w2 = three({ extra_marks: 'words', extra_scale: 150 });
        w0.parts.forEach((p, n) => { near(w1.parts[n].ww, p.ww * 1.5); near(w1.parts[n].tw, p.tw); near(w2.parts[n].ww, p.ww); near(w2.parts[n].tw, p.tw * 1.5); });
        assert.deepStrictEqual(three({ extra_marks: 'none', extra_mark_scale: 200 }), three({ extra_marks: 'none' }), 'nothing there: its size changes nothing');
    });

    await test('вид текста: цвет и яркость свои; сервис не падает без необязательных сигналов', async () => {
        const bright = (app) => { const a = rows(Object.assign({ middle: 'time' }, app)), px = middle.draw(a, middle.viewOf(a, { clock: '22:30' }), { dx: 0, dy: 0 }, [0, 0.85, 0.3]);
            for (let i = 0; i < px.length; i += 4) if (px[i + 3] === 255) return Array.from(px.slice(i, i + 3)); return null; };
        assert.deepStrictEqual(bright({}), [255, 255, 255]);
        assert.deepStrictEqual(bright({ top_brightness: 40, brightness: 100 }), [102, 102, 102]);
        // своя у верхней строки, у нижней и у шкалы топлива; прежняя общая переходит во все три
        const three = (o) => ['top_brightness', 'bottom_brightness', 'fuel_brightness'].map((k) => read(o)[k]);
        assert.deepStrictEqual([three({}), three({ text_brightness: 60 }), three({ text_brightness: 60, bottom_brightness: 80 }), three({ text_brightness: 'x', top_brightness: 5 })], [[100, 100, 100], [60, 60, 60], [60, 80, 60], [100, 100, 100]]);
        let file = JSON.stringify({ text_brightness: 60, color: 'green' });
        const move = () => require(path.join(APP, 'oldsettings.js')).moveOldSettings('f', { readFileSync: () => file, writeFileSync: (f, x) => { file = x; } });
        assert.strictEqual(move(), true); assert.deepStrictEqual(JSON.parse(file), { color: 'green', top_brightness: 60, bottom_brightness: 60, fuel_brightness: 60 }); assert.strictEqual(move(), false);
        const levels = (o) => { const a = read(Object.assign({ fuel: true, tank: 42, top: 'time', bottom: 'petrol', fuel_look: 'frame', fuel_room: 13 }, o)), v = middle.viewOf(a, { clock: '22:30', petrol: { n: 430, unit: 'km' }, litres: 26 }), px = middle.draw(a, v, { dx: 0, dy: 0 }), p = require(path.join(TOOL, 'layout.js')).place(a, v);
            const peak = (y0, y1) => { let m = 0; for (let y = Math.floor(y0); y <= y1; y++) for (let x = 0; x < middle.IW; x++) m = Math.max(m, px[(y * middle.IW + x) * 4 + 1]); return m; }, c = middle.IH / 2, b = p.bar;
            return [peak(0, c + b.mid - b.h / 2 - 4), peak(c + b.mid + b.h / 2 + 4, middle.IH - 1), peak(c + b.mid - b.h / 2 + 1, c + b.mid + b.h / 2 - 1)]; };
        assert.deepStrictEqual([levels({}), levels({ top_brightness: 60 }), levels({ bottom_brightness: 60 }), levels({ fuel_brightness: 60 })], [[255, 255, 255], [153, 255, 255], [255, 153, 255], [255, 255, 153]]);
        assert.deepStrictEqual(bright({ text_color: 'arrows' }), [0, 217, 77]);
        assert.deepStrictEqual(bright({ text_color: 'gray' }), [115, 120, 122]);
        // свой цвет: в строках, у стрелок, в «Дополнительно»; неверный не принимается, прежние названия остаются
        assert.deepStrictEqual([bright({ text_color: 'h240s5' }), bright({ text_color: 'h240s5', top_brightness: 50 })], [[128, 128, 255], [64, 64, 128]]);
        assert.deepStrictEqual(config.look(config.DEFAULTS, read({ color: 'h30s10', brightness: 50 })), [0.5, 0.25, 0]);
        for (const k of ['color', 'text_color', 'extra_color']) {
            for (const v of ['h0s1', 'h5s10', 'h355s10', 'amber', 'pink', 'violet', 'deepblue', 'turquoise']) assert.strictEqual(read({ [k]: v })[k], v);
            for (const v of ['h360s5', 'h7s5', 'h05s5', 'h10s0', 'h10s11', 'h10', '', null, 10, 'constructor', '__proto__', ['h10s5']]) assert.strictEqual(read({ [k]: v })[k], k === 'color' ? 'green' : 'white', String(v));
        }
        const log = [];
        await main.run({ cfg: config.merge(config.DEFAULTS, {}), log: (l) => log.push(l), now: () => 0, setTimeout: () => 1, clearTimeout() {}, appSettings: () => read({}),
            client: { effect: () => 1, image: () => 2, uniform() {}, set() {}, pixels() {}, on() {}, connect() {} },
            someip: { watch: async (i) => ({ available: false, error: /Light|Vehicle2/.test(i) ? null : 'no config' }) } });
        assert.strictEqual(log.filter((l) => /\(optional\)$/.test(l)).length, 4);
    });

    await test('настройки программы и сервиса согласованы; файлы сервиса в component.json', () => {
        const app = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8')), d = {};
        app.settings = app.settings.filter((s) => s.key !== 'language' && !s.hidden);      // of the app only: the service has its `lang`
        app.settings.forEach((s) => { d[s.key] = s.default; });
        const got = read(d);
        assert.deepStrictEqual(Object.assign({}, got, { wide: undefined }), Object.assign({ wide: undefined, lang: 'en' }, d));
        const def = read({});
        assert.deepStrictEqual(got, def, 'the same defaults on both sides');
        app.settings.forEach((s) => (s.options ? s.options.map((o) => o[0]) : s.steps || [true, false]).forEach((v) => assert.strictEqual(read({ [s.key]: v })[s.key], v, s.key + ' ' + v)));
        assert.deepStrictEqual(app.settings.find((s) => s.key === 'top').options.map((o) => o[0]), middle.ROWS);
        assert.deepStrictEqual(app.settings.find((s) => s.key === 'bottom').options.map((o) => o[0]), middle.ROWS);
        const comp = JSON.parse(fs.readFileSync(path.join(TOOL, 'component.json'), 'utf8')), names = comp.files.map((f) => f.path);
        fs.readdirSync(TOOL).filter((f) => /\.(js|json)$/.test(f) && f !== 'component.json').forEach((f) => assert.ok(names.includes(f), f + ' is not installed'));
        [1, 2, 3].forEach((n) => assert.deepStrictEqual(app.settings.find((s) => s.key === 'extra_' + n).options.map((o) => o[0]), extras.ITEMS));
        ['layout.js', 'extras.js', 'fuel.js', 'lane.js', 'doors.js', 'doors2.js', 'doors3.js', 'config.js', 'tacho.js', 'tachodraw.js', 'gearfont.json'].forEach((f) => assert.strictEqual(fs.readFileSync(path.join(APP, f), 'utf8'), fs.readFileSync(path.join(TOOL, f), 'utf8'), f + ' is the same file in the program (its picture of the HUD)'));
        assert.ok(!fs.existsSync(path.join(APP, '..', '..', 'kit', 'localization', 'credit.ru.json')), 'no line of a translator: the Russian text is our own (ru/app_words.py)');
        const store = JSON.parse(fs.readFileSync(path.join(ROOT, 'release', 'extra_components.json'), 'utf8')).components;
        assert.strictEqual(store.find((c) => c.id === 'vr_hud_turn').requires['vr-hud-turn'], comp.version);
        assert.strictEqual(store.find((c) => c.id === 'vr-hud-turn').description, comp.description);
        assert.strictEqual(store.find((c) => c.id === 'vr_hud_turn').description, app.description);
    });

    const INFO = 'de.bmw.infrastructure.VehicleInformation', MDRIVE = 'de.bmw.infotainment.misc.MDrive';
    const revs = (r, n) => r.handlers[CDS].statusEngineSpeed2({ actualValueRPMEngineCrankshaft: n * 4 });
    const heat = (r, oil, coolant) => r.handlers[CDS].statusEngineTemperature({ temperatureEngineDrive: coolant + 48, temperatureEngineOilDrive: oil + 48 });
    const lit = (p) => { let n = 0; for (let i = 0; i < p.px.length; i += 4) if (p.px[i] + p.px[i + 1] + p.px[i + 2] > 60) n++; return n; };

    await test('полоса: по умолчанию выключена и ничего не спрашивает; горит, мигает, «Только когда мигает», место, размер, яркость, подложка', async () => {
        const lw = require(path.join(TOOL, 'lanewatch.js')), lane = require(path.join(TOOL, 'lane.js')), set = (o) => rig(read(o));        // as the service has it
        const off = await rig({}); assert.ok(!off.handlers[lw.WARN] && !off.handlers[lw.HOLD] && off.layers[2].made === 0);
        const on = (r) => !!(r.layers[2].pic && r.layers[2].pic.visible), warn = (r, d) => r.handlers[lw.WARN][lw.FIELDS[lw.WARN]]({ a: { directionLaneDepartureWarning: d } }), holds = (r, s) => r.handlers[lw.HOLD][lw.FIELDS[lw.HOLD]]({ lsaState: s });
        const r = await set({ lane: true }); assert.ok(r.handlers[lw.WARN] && r.handlers[lw.HOLD] && !on(r), 'nothing heard: no sign');
        holds(r, 5); assert.ok(on(r)); r.advance(60000); assert.ok(on(r), 'lit while it holds');
        const p = r.layers[2].pic, q = lane.place(read({}));
        assert.deepStrictEqual([p.x + p.iw / 2, p.y + p.ih / 2], [q.cx, q.cy]); assert.deepStrictEqual([q.cx, q.cy, q.size], [250, 296, 64], 'inside what the glass shows');
        let n = 0; for (let i = 0; i < p.px.length; i += 4) if (p.px[i + 3] > 200) { n++; assert.ok(p.px[i + 1] > 180 && p.px[i] < 90 && p.px[i + 2] < 90, Array.from(p.px.slice(i, i + 4)).join()); } assert.ok(n > 300, 'green');
        const flash = (x) => { const a = []; for (let i = 0; i < 6; i++) { x.advance(i ? 167 : 20); a.push(on(x)); } return a; }, F = [true, false, true, false, true, false];
        warn(r, 2); assert.deepStrictEqual(flash(r), F); warn(r, 0); assert.ok(on(r), 'still holds'); holds(r, 0); assert.ok(!on(r));
        warn(r, 1); r.advance(9000); warn(r, 1); r.advance(9000); assert.ok(!r.log.some((l) => /taken for over/.test(l))); r.advance(2000); assert.ok(!on(r) && r.log.some((l) => /taken for over/.test(l)), 'never stuck');
        r.advance(60000); warn(r, 3); assert.ok(on(r)); r.avail[lw.WARN](false); assert.ok(!on(r), 'the car took it back');
        assert.ok(r.log.some((l) => /lane warning raw /.test(l)) && r.log.some((l) => /lane holding raw /.test(l)), 'for the comparison with the cluster');
        const f = await set({ lane: true, lane_when: 'flash' }); holds(f, 5); assert.ok(!on(f)); warn(f, 'WARNING_LEFT'); assert.deepStrictEqual(flash(f), F); warn(f, 'NO_WARNING'); assert.ok(!on(f));
        await r.reload({ lane: false }); assert.ok(!r.layers[2].pic, 'switched off: no layer');
        // the map behind it: black all the time, also in the dark half
        const c = await set({ lane: true, lane_clear: true }); warn(c, 1); assert.ok(on(c)); const green = () => { let k = 0; const x = c.layers[2].pic.px; for (let i = 0; i < x.length; i += 4) if (x[i + 1] > 150) k++; return k; };
        assert.ok(green() > 300); c.advance(180); assert.ok(on(c) && green() === 0);
        // every place, size and brightness stays in the picture
        for (const o of [{ lane_up: 230, lane_shift: 380, lane_scale: 200 }, { lane_up: -230, lane_shift: -380, lane_scale: 200, lane_clear: true }, { lane_scale: 40, lane_brightness: 10 }]) { const z = await set(Object.assign({ lane: true }, o)); holds(z, 5); const s = z.layers[2].pic; assert.ok(s.visible && s.x >= 0 && s.y >= 0 && s.x + s.iw <= 800 && s.y + s.ih <= 480, JSON.stringify([o, s.x, s.y, s.iw, s.ih])); }
        const t = await set({ lane: true }); await t.svc.handle('show'); assert.ok(on(t), '«Показать на HUD»');
        const list = require(path.join(TOOL, 'oapgen.js')).MANIFEST.proxies; assert.ok([lw.WARN, lw.HOLD].every((i) => list[i].broadcasts[0] === lw.FIELDS[i]));
    });

    await test('двери: 64 сочетания в трёх видах, каждое своё и не обрезано; по умолчанию выключено; открыто — видно, закрыто — сразу нет', async () => {
        const doors = require(path.join(TOOL, 'doors.js')), dw = require(path.join(TOOL, 'doorwatch.js')), pics = new Set(), set = (o) => rig(read(o));
        let shut = 0; for (const look of [doors, require(path.join(TOOL, 'doors2.js')), require(path.join(TOOL, 'doors3.js'))]) for (let n = 0; n < 64; n++) {
            const open = doors.OPEN.filter((x, i) => n >> i & 1), w = 72, h = 96, a = doors.cover(look.car(open), doors.CAR, 96 / 251, w, h); pics.add(Buffer.from(a).toString('base64'));
            let edge = 0, red = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (a[i + 3] && (x < 1 || y < 1 || x >= w - 1 || y >= h - 1)) edge++; if (a[i] > 205 && a[i + 1] < 80 && a[i + 3] > 200) red++; }
            assert.strictEqual(edge, 0, 'not cut ' + open); if (!n) shut = red; else assert.ok(red > shut + 15, 'red ' + open);
            assert.ok(new Set(look.car(open).map((e) => e.c)).size < 255, 'one byte a colour in cover()');
            [].concat.apply([], look.car(open).map((e) => e.q)).forEach((p) => assert.ok(p[0] > doors.CAR.x0 && p[0] < doors.CAR.x1 && p[1] > doors.CAR.y0 && p[1] < doors.CAR.y1, open + ' ' + p));
        }
        assert.strictEqual(pics.size, 192);
        // left is left: the driver's door (left-hand drive), red only in the left half
        const a = doors.cover(doors.car(['FL']), doors.CAR, 1, 184, 251); for (let i = 0; i < a.length; i += 4) if (a[i] > 240 && a[i + 1] < 80) assert.ok(i / 4 % 184 < 60);
        const none = await set({}); assert.ok(!none.handlers[dw.DOORS] && none.layers[3].made === 0 && none.layers[4].made === 0 && !none.handlers[dw.BELTS], 'off: nothing is asked');
        const r = await set({ doors: true }), on = () => !!(r.layers[3].pic && r.layers[3].pic.visible), say = (v) => r.handlers[dw.DOORS][dw.FIELD](v), sent = () => r.layers[3].pic.sent; assert.ok(!on());
        say({ statusDoorSwitchDRD: 0, statusDoorSwitchPSD: 0 }); assert.ok(!on()); say({ statusDoorSwitchDRD: 1, statusDoorSwitchPSD: 0 }); assert.ok(on()); r.advance(3600000); assert.ok(on(), 'as long as it is open');
        let n = sent(); say({ statusDoorSwitchDRD: 1, statusDoorSwitchPSD: 0, x: 3 }); assert.strictEqual(sent(), n, 'the same: nothing drawn'); say({ statusDoorSwitchDRD: 'TUER_OFFEN', statusDoorSwitchDRDR: 'TUER_OFFEN' }); assert.strictEqual(sent(), n + 1);
        assert.ok(r.log.indexOf('doors open: FL RL') > 0); say({ statusDoorSwitchDRD: 0 }); assert.ok(!on()); say({ statusDoorSwitchDRD: 1 }); r.avail[dw.DOORS](false); assert.ok(!on(), 'the car took it back'); assert.strictEqual(r.layers[4].made, 0);
        const O = dw.openOf; assert.deepStrictEqual([O({ statusDoorSwitchPSDR: 1, statusContactBootLid: 'HK_IST_GESCHLOSSEN', statusContactBonnet: 'MOTORHAUBE_GESCHLOSSEN', statusCentralLockingSystemBootlid: 'X_OFFEN' }), O({ statusContactBootLid: 'HK_IST_OFFEN', statusContactBonnet: 'MOTORHAUBE_GEOEFFNET' }), O({ statusSwitchTrunk: 1, statusSwitchFrontLid: 'OPEN' }), O({ statusLockTrunk: 1, statusButtonTailgate: 1, statusSwitchLockTrunk: 1 }), O({ statusDoorSwitchDRD: 'NICHT_OFFEN' }), O({ statusDoorSwitchDRD: { name: 'X_OFFEN', value: 1 } }), O(null)], [['RR'], ['hood', 'boot'], ['hood', 'boot'], [], [], ['FL'], null]);
        // the other look: another picture in the same place
        say({ statusDoorSwitchDRD: 1 }); const p0 = r.layers[3].pic, was = Buffer.from(p0.px), xy = [p0.x, p0.y, p0.iw, p0.ih]; await r.reload({ doors_look: 'line' }); assert.ok(!r.layers[3].pic.px.equals(was)); assert.deepStrictEqual([r.layers[3].pic.x, r.layers[3].pic.y, r.layers[3].pic.iw, r.layers[3].pic.ih], xy);
        // the map behind it, the places and sizes
        for (const o of [{ doors_up: 230, doors_shift: -380, doors_scale: 200 }, { doors_up: -230, doors_shift: 380, doors_scale: 40, doors_clear: true }]) { const z = await set(Object.assign({ doors: true }, o)); z.handlers[dw.DOORS][dw.FIELD]({ statusDoorSwitchDRD: 1 }); const p = z.layers[3].pic; assert.ok(p.visible && p.x >= 0 && p.y >= 0 && p.x + p.iw <= 800 && p.y + p.ih <= 480); }
    });

    await test('ремни: красный, кто сидит без ремня, на стоянке и в движении; пустое сиденье никогда; пример «Показать на HUD»; выключены: ничего не запрошено', async () => {
        const doors = require(path.join(TOOL, 'doors.js')), dw = require(path.join(TOOL, 'doorwatch.js')), set = (o) => rig(read(o)), SPEED = 'de.bmw.infotainment.vehicle.Vehicle2';
        const r = await set({ doors: true, belts: true }), on = (z) => !!(r.layers[z].pic && r.layers[z].pic.visible); assert.ok(!on(3) && !on(4)); await r.svc.handle('show'); assert.ok(on(3) && on(4)); await r.svc.handle('toggle'); assert.ok(!on(3) && !on(4), 'the example goes');
        await r.svc.handle('show'); r.handlers[SPEED].statusCarSpeed2({ speedVehicleCentreOfGravity: 20 * 64 }); assert.ok(!on(3) && !on(4), 'driving: no example');
        const pics = new Set([[1, 0], [0, 1], [1, 1], [0, 0]].map((q) => Buffer.from(doors.cover(doors.belts(q[0], q[1]), doors.PAIR, 62 / 137, 101, 62)).toString('base64'))); assert.strictEqual(pics.size, 4);
        // the car's words, from the owner's log
        const B = 'SCHALTER_GURTSCHLOSS_', msg = (dr, ps, seat, n) => ({ aliveCounter: n || 0, statusSeatOccupyingDR: 'ERKENNUNGSSYSTEM_NICHT_VORHANDEN', statusBeltBuckleSwitchDR: B + (dr ? '' : 'NICHT_') + 'GESTECKT', statusBeltBuckleSwitchPS: B + (ps ? '' : 'NICHT_') + 'GESTECKT', statusSeatOccupyingPS: seat, statusBeltBuckleSwitchRLH: B + 'NICHT_GESTECKT' });
        const EMPTY = 'SITZ_NICHT_BELEGT', TAKEN = 'SITZ_BELEGT', of = (...a) => dw.beltsOf(msg(...a));
        assert.deepStrictEqual([of(0, 0, EMPTY), of(0, 1, TAKEN), of(0, 0, TAKEN), of(1, 0, TAKEN), of(1, 0, EMPTY), of(1, 1, TAKEN), of(1, 0, 'ERKENNUNGSSYSTEM_NICHT_VORHANDEN'), of(1, 0, 'SITZ_UNBELEGT'), dw.beltsOf(null), dw.beltsOf({})], [[true, false], [true, false], [true, true], [false, true], null, null, null, null, null, null]);
        // on the HUD while driving: at once, drawn only when it changes, gone with the belt
        assert.ok(r.handlers[dw.BELTS], 'asked for'); const say = (...a) => r.handlers[dw.BELTS][dw.BELT_FIELD](msg(...a)), pic = () => r.layers[4].pic;
        say(0, 0, EMPTY); assert.ok(on(4)); const n = pic().sent, one = Buffer.from(pic().px); for (let i = 0; i < 40; i++) { r.advance(200); say(0, 0, EMPTY, i); } assert.strictEqual(pic().sent, n); assert.ok(on(4), 'as long as it is so');
        say(0, 0, TAKEN); assert.ok(!pic().px.equals(one)); say(1, 1, TAKEN); assert.ok(!on(4)); say(1, 0, TAKEN); assert.ok(on(4)); say(1, 0, EMPTY); assert.ok(!on(4));
        r.handlers[SPEED].statusCarSpeed2({ speedVehicleCentreOfGravity: 0 }); say(0, 0, EMPTY); assert.ok(on(4), 'parked'); r.advance(7000); assert.ok(!on(4), 'the car is silent'); say(0, 0, EMPTY); assert.ok(on(4)); r.avail[dw.BELTS](false); assert.ok(!on(4));
        assert.ok(r.log.filter((l) => /^belts raw/.test(l)).length <= 9 && r.log.indexOf('belts off: driver passenger') > 0, 'a line a change, none for the counter');
        await r.reload({ doors: false, belts: false }); assert.ok(!r.layers[3].pic && !r.layers[4].pic);
        // its config: as the catalog has it, a value or an event; not there: said once
        for (const q of [[{ fields: { [dw.BELT_FIELD]: {} } }, { attributes: { [dw.BELT_FIELD]: 's' }, broadcasts: [], instances: '1' }], [{ events: { [dw.BELT_FIELD]: {} } }, { attributes: {}, broadcasts: [dw.BELT_FIELD], instances: '1' }]]) {
            const asked = [], w = dw.createBeltWatch({ catalog: () => ({ interfaces: { [dw.BELTS]: q[0] } }), prepare: (d, i, p) => asked.push([i, p]), watch: (i) => asked.push(i), log() {} }); w.start(); w.start(); assert.deepStrictEqual(asked, [[dw.BELTS, q[1]], dw.BELTS]);
        }
        const log = []; dw.createBeltWatch({ catalog: () => ({}), prepare: () => { throw new Error('none\nrest'); }, watch: () => log.push('asked'), log: (l) => log.push(l) }).start(); assert.deepStrictEqual(log, ['belts: not in this car: none']);
    });

    await test('температура в салоне по половине градуса, на границе не прыгает', async () => {
        const walk = (list) => { let was = null; return list.map((c) => (was = cardata.halfOf(c, was))); };
        assert.deepStrictEqual(walk([22.5, 22.7, 22.8, 22.9, 22.75, 22.6, 23.4, null, 22.74, -0.1]), [22.5, 22.5, 22.5, 23, 23, 22.5, 23.5, null, 22.5, 0]);
        const C2 = 'de.bmw.infotainment.climate.Climate2', r = await rig({ extra_1: 'cabin' }), set = (raw) => r.handlers[C2].statusTemperatureInside({ temperatureInside: raw });
        set(170); const p = r.more.pic, n = p.sent, was = Buffer.from(p.px); [171, 172, 169].forEach(set); assert.strictEqual(p.sent, n, '23.1, 23.2, 22.9: still 23.0'); set(174); assert.ok(p.sent === n + 1 && !p.px.equals(was), '23.5');
    });

    await test('тахометр: «Цифры шкалы» ±10 и «Размер передачи» 80–120 %: прежние 0 и 100 % точь-в-точь, шкала стоит, ничего не обрезано', () => {
        const tacho = require(path.join(TOOL, 'tacho.js')), drawing = require(path.join(TOOL, 'tachodraw.js')), { Canvas } = require(path.join(TOOL, 'tachocanvas.js'));
        const shot = (o) => { const a = read(Object.assign({ tacho: true }, o)), f = tacho.example(a), cv = new Canvas(400, 180); drawing.draw(cv, f); return { f, p: tacho.place(a), d: cv.d }; };
        for (const tacho_look of drawing.LOOKS) {
            const z = shot({ tacho_look });
            assert.deepStrictEqual([z.f.up, z.f.gearSize], [0, 1]);
            assert.strictEqual(shot({ tacho_look, tacho_digits_up: 10 }).d.equals(z.d), tacho_look !== 'ramp', 'only the ramp has them');
            assert.ok(!shot({ tacho_look, tacho_gear_scale: 120 }).d.equals(z.d));
            for (const o of [{ tacho_digits_up: -10 }, { tacho_digits_up: 10 }, { tacho_gear_scale: 120 }, { tacho_gear_scale: 80 }]) { const q = shot(Object.assign({ tacho_look }, o)).p; assert.deepStrictEqual([q.x, q.y, q.k, q.w], [z.p.x, z.p.y, z.p.k, z.p.w], tacho_look + JSON.stringify(o)); assert.ok(q.h >= z.p.h); }
        }
    });

    await test('тахометр выключен: ни слоёв, ни подписок', async () => {
        const r = await rig({});
        r.light(LEFT); r.advance(2000);
        assert.deepStrictEqual([r.layers[-3].made, r.layers[-2].made], [0, 0]);
        assert.ok(!r.handlers[CDS] && !r.handlers[INFO] && !r.handlers[MDRIVE]);
        assert.ok(!r.log.some((l) => /tachometer/.test(l)));
    });

    await test('тахометр: все четыре шкалы растут с оборотами, шлются только изменения, без двигателя скрыт, выключен: слоя нет', async () => {
        for (const look of require(path.join(TOOL, 'tacho.js')).LOOKS) {
            const r = await rig({ tacho: true, tacho_look: look });
            await null;
            assert.strictEqual(r.layers[-3].made, 0, 'the engine is off');
            revs(r, 800);
            const p = r.layers[-3].pic, full = p.iw * p.ih * 4;
            assert.deepStrictEqual([p.visible, p.sent, p.bytes], [1, 1, full], look);
            r.advance(200);
            const low = lit(p), n = p.sent, b = p.bytes;
            r.advance(1000);
            assert.strictEqual(p.sent, n, 'the same revs: nothing is sent');
            revs(r, 5000); r.advance(60); revs(r, 5000); r.advance(60);
            assert.ok(lit(p) !== low && p.sent > n && p.bytes - b < full * (p.sent - n), look + ' only the boxes that changed');
            revs(r, 6900); r.advance(1200);
            const s = p.sent; r.advance(1000);
            assert.ok(p.sent - s >= 8 && p.sent - s <= 12, look + ' flashes: ' + (p.sent - s));
            revs(r, 0); r.advance(2000); assert.strictEqual(p.visible, 1, 'start-stop: not at once');
            r.advance(1500); assert.strictEqual(p.visible, 0);
            const e = p.sent; r.advance(5000); assert.strictEqual(p.sent, e);
            revs(r, 900); assert.strictEqual(p.visible, 1);
            r.reload({ tacho: false });
            assert.deepStrictEqual([r.layers[-3].pic, r.layers[-3].dropped], [null, 1]);
            assert.ok(!r.log.some((l) => /Error/.test(l)), r.log.join(' | '));
        }
    });

    await test('тахометр: место, размер до 200 %, «скрывать, когда двигатель выключен», чужое на HUD', async () => {
        const r = await rig({ tacho: true, tacho_stop: false });
        const q = r.layers[-3];
        r.svc.handle('reload');
        assert.deepStrictEqual([q.made, q.pic.visible], [1, 1], 'also with the engine off');
        revs(r, 2000);
        const at = [q.pic.x, q.pic.y];
        r.reload({ tacho_up: 100, tacho_shift: -100 });
        assert.deepStrictEqual([q.pic.x - at[0], q.pic.y - at[1], q.made], [10, -20, 1], 'only moved');
        r.reload({ tacho_scale: 200, tacho_digits: 200 });
        assert.ok(q.made === 2 && q.dropped === 1 && q.pic.iw > 700 && q.pic.x >= 0 && q.pic.x + q.pic.iw <= 800 && q.pic.y >= 0 && q.pic.y + q.pic.ih <= 480);
        r.client.target('hud', 'parked', 'x', '', false, false);
        const n = q.pic.sent;
        revs(r, 4000); r.advance(500);
        assert.strictEqual(q.pic.sent, n, 'not seen: nothing is sent');
        r.client.target('hud', 'active', '', '', false, false); r.advance(100);
        assert.ok(q.pic.sent > n);
    });

    await test('тахометр «Только в Sport»: виден в Sport и Sport Individual, в остальных режимах нет; режим читается, только когда это выбрано', async () => {
        const FES = 'de.bmw.infotainment.drivingexcitement.FES', drive = (r, v) => r.handlers[FES].statusFESVehicleDynamicSwitchHMI({ actualValueModeDrivingExperience: v });
        const a = await rig({ tacho: true }); assert.ok(!a.handlers[FES]);
        await a.reload({ tacho_when: 'sport' }); assert.ok(a.handlers[FES], 'chosen later');
        const r = await rig({ tacho: true, tacho_when: 'sport' }), q = r.layers[-3], on = () => !!(q.pic && q.pic.visible);
        revs(r, 2000); assert.strictEqual(on(), false, 'no mode yet');
        for (const [v, want] of [[15, true], [18, false], [2, true], [10, false], [23, true], [255, true], ['ECO_PRO', false], ['SPORT_INDIVIDUAL', true], [null, true], [4, false]]) { drive(r, v); r.advance(100); assert.strictEqual(on(), want, String(v)); }
        const n = q.pic.sent; revs(r, 3000); r.advance(500); assert.strictEqual(q.pic.sent, n, 'not in Sport: nothing is drawn');
        r.svc.handle('show'); assert.strictEqual(on(), true, '«Показать на HUD»');
    });

    await test('передача на G80 квадратная, как в Redline: у каждой свой рисунок; на «Крыльях» свой шрифт', () => {
        const { Canvas } = require(path.join(TOOL, 'tachocanvas.js')), drawing = require(path.join(TOOL, 'tachodraw.js')), cue = { from: 4500, at: 6000, limiter: false };
        const pic = (look, gear) => { const cv = new Canvas(400, 134); drawing.draw(cv, { look, rpm: null, gear, mode: null, redline: 6500, max: 8000, blink: true, peak: 0, lights: false, lightLook: 'm', cue, power: null, digits: 1, up: 0, gearSize: 1, letter: 1, tall: 1, body: 1 }, 'fg'); return cv.d; };
        for (const look of drawing.LOOKS) {
            const none = pic(look, null), all = ['P', 'R', 'N', 'D', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].map((g) => pic(look, g));
            all.forEach((p, i) => assert.ok(!p.equals(none) && all.every((q, k) => k === i || !p.equals(q)), look + ' ' + i));
        }
    });

    await test('«Показать на HUD»: пример с лампочками, пока машина стоит; в движении и после него настоящие обороты', async () => {
        const red = (p) => { let n = 0; for (let i = 0; i < p.px.length; i += 4) if (p.px[i] > 200 && p.px[i + 1] > 180 && p.px[i + 2] < 120) n++; return n; };
        const r = await rig({ tacho: true }), q = r.layers[-3], speed = (kmh) => r.handlers['de.bmw.infotainment.vehicle.Vehicle2'].statusCarSpeed2({ speedVehicleCentreOfGravity: kmh * 64 });
        speed(0); revs(r, 800); r.advance(500);
        const idle = red(q.pic), n = q.pic.sent;
        await r.svc.handle('show'); assert.ok(red(q.pic) > idle + 300, 'the lights are lit: ' + red(q.pic) + ' of ' + idle);
        assert.ok(r.layers[-2].pic && r.layers[-2].pic.visible, 'the temperatures too, without a word from the car');
        const s = q.pic.sent; assert.ok(s > n); r.advance(3000); assert.strictEqual(q.pic.sent, s, 'it stands still');
        await r.svc.handle('toggle'); r.advance(300); assert.ok(red(q.pic) < idle + 50, 'the real revs again');
        await r.svc.handle('show'); assert.ok(red(q.pic) > idle + 300);
        speed(30); r.advance(300); assert.ok(red(q.pic) < idle + 50, 'driving: the real revs');
    });

    await test('буква D / S / M: свой размер, большая не задевает передачу и шкалу и целиком на картинке', () => {
        const { Canvas } = require(path.join(TOOL, 'tachocanvas.js')), drawing = require(path.join(TOOL, 'tachodraw.js')), tacho = require(path.join(TOOL, 'tacho.js'));
        const lit = (look, scale, gear, mode) => {
            const app = { tacho: true, tacho_look: look, tacho_scale: 100, tacho_mode_scale: scale, tacho_digits: 200 }, p = tacho.place(app), cv = new Canvas(p.w, p.h);
            const f = Object.assign(tacho.frame(app, { rpm: 5900, gear: '4', mode: 'D', type: null, oil: 90, blink: true, peak: 0, cue: { from: 4500, at: 6000, shift: false, limiter: false }, power: 22 }), { gear, mode });
            drawing.draw(drawing.scaled(cv, p.k, p.ox, p.oy, 1), f); return { cv, on: (i) => cv.d[i * 4 + 3] > 0 };
        };
        for (const look of drawing.LOOKS) {
            let was = 0;
            for (const scale of [40, 100, 200]) for (const mode of ['D', 'S', 'M']) {
                const whole = lit(look, scale, '8', mode), rest = lit(look, scale, '8', null), w = whole.cv.w, h = whole.cv.h; let n = 0;
                for (let i = 0; i < w * h; i++) {
                    if (whole.cv.d.readUInt32LE(i * 4) === rest.cv.d.readUInt32LE(i * 4)) continue;
                    n++;
                    const x = i % w, y = (i - x) / w;
                    assert.ok(!rest.on(i), look + ' ' + scale + ' ' + mode + ': over something at ' + x + ',' + y);
                    assert.ok(x > 0 && y > 0 && x < w - 1 && y < h - 1, look + ' ' + scale + ' ' + mode + ': cut off');
                }
                assert.ok(n > 5, look + ' ' + scale);
                if (mode === 'D') { assert.ok(n > was, look + ' grows'); was = n; }
            }
        }
    });

    await test('высота шкалы: 100 % как было, верх и лампочки на месте, растёт от лампочек, целиком на картинке', () => {
        const { Canvas } = require(path.join(TOOL, 'tachocanvas.js')), drawing = require(path.join(TOOL, 'tachodraw.js')), tacho = require(path.join(TOOL, 'tacho.js'));
        const pic = (look, body, scale, more) => {
            const app = Object.assign({ tacho: true, tacho_look: look, tacho_scale: scale || 100, tacho_body: body, tacho_up: 0 }, more), p = tacho.place(app), one = new Canvas(p.w, p.h), all = new Canvas(800, 480);
            const f = tacho.frame(app, { rpm: 5900, gear: '4', mode: 'D', type: null, oil: 90, blink: true, peak: 6200, cue: { from: 4500, at: 6000, shift: false, limiter: false }, power: 22 });
            drawing.draw(drawing.scaled(one, p.k, p.ox, p.oy, 1), f);
            for (let y = 0; y < p.h; y++) one.d.copy(all.d, ((p.y + y) * 800 + p.x) * 4, y * p.w * 4, (y + 1) * p.w * 4);
            return { p, one, all };
        };
        // the first row of the scale itself (on the wings of the marks, which lean with it), on the canvas: what is over it stays as it is
        const top = { ramp: 21, arc: 26, wings: 83 };
        for (const look of drawing.LOOKS) {
            assert.ok(pic(look, undefined).one.d.equals(pic(look, 100).one.d), look);
            for (const scale of [100, 85, 130]) for (const more of [{}, { tacho_power: 'off', tacho_gear: false }]) {
                const usual = pic(look, 100, scale, more); let was = 0;
                for (const body of [50, 75, 100, 125, 150]) {
                    const q = pic(look, body, scale, more), name = [look, body, scale].join(' '); let n = 0;
                    for (let y = 0; y < q.p.h; y++) for (let x = 0; x < q.p.w; x++) {
                        const i = (y * q.p.w + x) * 4;
                        if (!q.one.d[i + 3]) continue;
                        n++; assert.ok(x > 0 && y > 0 && x < q.p.w - 1 && y < q.p.h - 1, name + ': cut off');
                    }
                    if (look !== 'dial') { const end = Math.floor(usual.p.y + usual.p.oy + top[look] * usual.p.k) * 800 * 4; assert.ok(q.all.d.slice(0, end).equals(usual.all.d.slice(0, end)), name + ': what is over it moved'); }
                    assert.ok(n > was, name + ' grows'); was = n;
                }
            }
        }
    });

    await test('высота лампочек: 100 % как было, шкала стоит на месте, высокие целиком на картинке и не задевают шкалу', () => {
        const { Canvas } = require(path.join(TOOL, 'tachocanvas.js')), drawing = require(path.join(TOOL, 'tachodraw.js')), tacho = require(path.join(TOOL, 'tacho.js'));
        const pic = (look, tall, lights, scale) => {
            const app = { tacho: true, tacho_look: look, tacho_scale: scale || 100, tacho_light_tall: tall, tacho_lights: lights }, p = tacho.place(app), one = new Canvas(p.w, p.h), all = new Canvas(800, 480);
            const f = tacho.frame(app, { rpm: 5900, gear: '4', mode: 'D', type: null, oil: 90, blink: true, peak: 0, cue: { from: 4500, at: 6000, shift: true, limiter: false }, power: 22 });
            drawing.draw(drawing.scaled(one, p.k, p.ox, p.oy, 1), f);
            for (let y = 0; y < p.h; y++) one.d.copy(all.d, ((p.y + y) * 800 + p.x) * 4, y * p.w * 4, (y + 1) * p.w * 4);
            return { p, one, all };
        };
        const same = (a, b) => a.one.d.equals(b.one.d) && JSON.stringify(a.p) === JSON.stringify(b.p);
        for (const look of drawing.LOOKS) {
            const usual = pic(look, undefined, true); let was = 0;
            assert.ok(same(usual, pic(look, 100, true)), look);
            if (look === 'dial') { assert.ok(same(usual, pic(look, 150, true)), 'no lights on it'); continue; }
            for (const scale of [100, 85, 130]) for (const tall of [30, 50, 100, 125, 150]) {
                const whole = pic(look, tall, true, scale), rest = pic(look, tall, false, scale); let n = 0;
                if (tall === 30) was = 0;
                for (let i = 0; i < 800 * 480; i++) {
                    if ([0, 1, 2, 3].every((c) => Math.abs(whole.all.d[i * 4 + c] - rest.all.d[i * 4 + c]) < 3)) continue;
                    n++;
                    const x = i % 800 - whole.p.x, y = Math.floor(i / 800) - whole.p.y;
                    assert.strictEqual(rest.all.d[i * 4 + 3], 0, look + ' ' + tall + ': over something, or the scale moved, at ' + x + ',' + y);
                    assert.ok(x > 0 && y > 0 && x < whole.p.w - 1 && y < whole.p.h - 1, look + ' ' + tall + ': cut off');
                }
                assert.ok(n > was * 1.1, look + ' ' + tall + ' grows'); was = n;
            }
        }
    });

    await test('масло и ОЖ у тахометра: норма скрыта, холодное и перегрев видны, столбиком и в ряд, пара гаснет со шкалой', async () => {
        const r = await rig({ tacho: true });
        const q = r.layers[-2];
        await null; await null;
        revs(r, 900); heat(r, 40, 65);
        assert.ok(q.pic && q.pic.visible === 1);
        const column = [q.pic.iw, q.pic.ih];
        heat(r, 95, 90); assert.strictEqual(q.pic.visible, 0, 'normal');
        heat(r, 135, 90); assert.strictEqual(q.pic.visible, 1, 'too hot');
        r.reload({ temps_hide: false, temps_layout: 'row' });
        assert.ok(q.pic.iw > column[0] && q.pic.visible === 1);
        for (const temps_marks of ['words', 'icons', 'none']) for (const temps_scale of [40, 200]) r.reload({ temps_marks, temps_scale, temps_mark_scale: temps_scale });
        r.reload({ temps_oil: false, temps_coolant: false });
        assert.strictEqual(q.pic, null);
        r.reload({ temps_oil: true }); assert.ok(q.pic.visible);
        r.reload({ tacho: false }); assert.strictEqual(q.pic, null);
        assert.ok(!r.log.some((l) => /Error/.test(l)), r.log.join(' | '));
    });

    await test('тахометр: пределы, холодный мотор, момент переключения', () => {
        const T = require(path.join(TOOL, 'tacho.js')), { shiftCue } = require(path.join(TOOL, 'tachorun.js'));
        assert.deepStrictEqual(T.limits({}, null, null), { redline: 7000, max: 8000, shift: 6700, cold: false });
        assert.deepStrictEqual(T.limits({}, 'diesel', null), { redline: 5000, max: 6000, shift: 4700, cold: false });
        assert.deepStrictEqual(T.limits({ tacho_engine: 'petrol', tacho_max: 7000, tacho_red: 6500, tacho_shift_at: 6000 }, 'diesel', 90), { redline: 6500, max: 7000, shift: 6000, cold: false });
        assert.strictEqual(T.limits({}, null, 20).shift, 4500); assert.strictEqual(T.limits({}, null, 55).shift, 5600); assert.strictEqual(T.limits({ tacho_cold: false }, null, 20).shift, 6700);
        const st = {};
        assert.strictEqual(shiftCue(st, 3000, 3000, 0, 6700, 7000, 3).shift, false);
        assert.strictEqual(shiftCue(st, 6800, 6800, 5000, 6700, 7000, 3).shift, true);
        assert.strictEqual(shiftCue(st, 6700, 6700, 5100, 6700, 7000, 4).shift, false, 'the next gear');
    });

    await test('«Мощность батареи»: всегда, на электричестве (полоса одна, без шкалы) или выключена; прежний переключатель сохраняется', async () => {
        const T = require(path.join(TOOL, 'tacho.js')), V2 = 'de.bmw.infotainment.vehicle.Vehicle2';
        assert.deepStrictEqual([{}, { tacho_power: true }, { tacho_power: false }, { tacho_power: 'electric' }, { tacho_power: 'x' }].map((o) => read(o).tacho_power), ['always', 'always', 'off', 'electric', 'always']);
        for (const [was, now] of [[true, 'always'], [false, 'off']]) {
            let file = JSON.stringify({ tacho_power: was, top: 'time', gap: 100 }); const move = () => require(path.join(APP, 'oldsettings.js')).moveOldSettings('f', { readFileSync: () => file, writeFileSync: (x, y) => { file = y; } });
            assert.strictEqual(move(), true); assert.strictEqual(JSON.parse(file).tacho_power, now); assert.strictEqual(move(), false);
        }
        const volts = Buffer.from([0x8C, 0xA0]); let amps = -50, asked = 0;
        const did = async (e, id) => { asked++; if (id !== 0xDD69) return { data: volts }; const b = Buffer.alloc(4); b.writeInt32BE(amps * 100, 0); return { data: b }; };
        const start = async (o, answer) => {
            const r = await rig(Object.assign({ tacho: true, blind: false }, o), answer || did), q = r.layers[-3];
            return { r, q, on: () => !!(q.pic && q.pic.visible), gear: (stage, n) => r.handlers[INFO].statusGearboxDrive({ statusActualGearDrive: n, statusActualStageDrive: stage }),
                speed: (kmh) => r.handlers[V2].statusCarSpeed2({ speedVehicleCentreOfGravity: kmh * 64 }), wait: async (ms) => { for (let i = 0; i < ms; i += 50) { r.advance(50); await null; await null; await null; await null; } } };
        };
        const green = (p) => { let n = 0; for (let i = 0; i < p.px.length; i += 4) if (p.px[i + 1] > 180 && p.px[i] < 90) n++; return n; };
        for (const look of T.LOOKS) {
            const got = {};
            for (const power of ['always', 'electric', 'off']) {
                amps = -50;
                const c = await start({ tacho_look: look, tacho_power: power });
                c.speed(40); await c.wait(1500);
                assert.strictEqual(c.on(), power !== 'off', look + ' ' + power + ': on electricity');
                const only = power === 'off' ? 0 : lit(c.q.pic);
                if (power !== 'off') { amps = 40; await c.wait(1500); assert.ok(green(c.q.pic) > 20, look + ': recovery is green'); }
                revs(c.r, 2000); await c.wait(100); assert.strictEqual(c.on(), true, 'the engine runs'); got[power] = Buffer.from(c.q.pic.px);
                const all = lit(c.q.pic); assert.ok(all > only + 500, look + ' ' + power + ': the scale is back');
                const n = asked; await c.wait(2000); assert.strictEqual(asked > n, power === 'always', look + ' ' + power + ': read only while it is shown');
                revs(c.r, 0); await c.wait(2500); assert.ok(lit(c.q.pic) > only + 500, 'start-stop: not at once');
                await c.wait(1500); assert.strictEqual(c.on(), power !== 'off'); if (power !== 'off') assert.ok(Math.abs(lit(c.q.pic) - only) < 0.2 * only, look + ': by itself again');
                assert.ok(!c.r.log.some((l) => /Error/.test(l)), c.r.log.join(' | '));
            }
            assert.ok(green({ px: got.always }) > 20 && green({ px: got.electric }) === green({ px: got.off }), look + ': none beside the revs');
        }
        // standing in D it stays, in P it goes; "hide" off: the scale at 0 with it; a car whose battery does not answer: nothing
        amps = -5;
        let c = await start({}); c.gear('D', 1); await c.wait(1500); assert.strictEqual(c.on(), true); c.gear('P', 0); await c.wait(500); assert.strictEqual(c.on(), false);
        c = await start({ tacho_stop: false }); c.speed(40); await c.wait(1500); const whole = lit(c.q.pic); await c.r.reload({ tacho_stop: true }); await c.wait(100); assert.ok(lit(c.q.pic) < whole / 2);
        c = await start({}, async () => ({ nrc: 0x31 })); c.speed(40); await c.wait(5000); assert.strictEqual(c.on(), false); revs(c.r, 900); assert.strictEqual(c.on(), true);
    });

    await test('обороты как в Redline: повтор того же значения не сбивает ход, картинки ровно по часам, 10 / 20 / 30 в секунду', async () => {
        const { createSmooth } = require(path.join(TOOL, 'tachorun.js'));
        // 9000 rpm climb by 90 each 100 ms, each value sent twice: never a step back
        const q = createSmooth(), got = [];
        for (let t = 0; t <= 2000; t += 50) { q.read(1000 + Math.floor(t / 100) * 90); got.push(q.now(t, 6500)); }
        got.slice(1).forEach((v, i) => assert.ok(v >= got[i], got.join(' ')));
        assert.ok(got.slice(4).every((v, i) => v - got[i + 3] >= 40 && v - got[i + 3] <= 50), 'even steps: ' + got.join(' '));
        q.read(null); assert.strictEqual(q.now(2050, 6500), null);
        for (const [fps, low, high] of [['10', 9, 11], ['20', 18, 21], ['30', 27, 31], [undefined, 18, 21]]) {
            const r = await rig(Object.assign({ tacho: true, tacho_fps: fps })); revs(r, 1500); r.advance(1000);
            const n = r.layers[-3].pic.sent;
            for (let i = 1; i <= 100; i++) { revs(r, 1500 + i * 40); r.advance(20); }
            const sent = (r.layers[-3].pic.sent - n) / 2;
            assert.ok(sent >= low && sent <= high, fps + ': ' + sent + ' a second');
        }
    });

    await test('реакция шкалы: плавная догоняет без перелёта и гасит мелочь, чувствительная идёт сразу, лампочки не ждут', async () => {
        const { createNeedle } = require(path.join(TOOL, 'tachorun.js')), T = require(path.join(TOOL, 'tacho.js'));
        for (const every of [33, 50, 100]) {
            const go = createNeedle(), out = []; go(4000, 0);
            for (let t = every; t <= 1200; t += every) out.push([t, go(2000, t)]);
            out.forEach((q, i) => assert.ok(q[1] >= 2000 && (!i || q[1] <= out[i - 1][1]), 'down, never past it'));
            const at = (ms) => out.find((q) => q[0] >= ms)[1]; assert.ok(at(100) > 3000 && at(450) < 2300 && at(1000) < 2015, every + ': ' + [at(100), at(450), at(1000)]);
        }
        const go = createNeedle(); let lo = 1e9, hi = 0;
        for (let t = 0; t < 5000; t += 50) { const v = go(2500 + (t % 300 < 150 ? 40 : -40), t); if (t > 1000) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
        assert.ok(hi - lo < 25, 'the unrest of steady driving: ' + (hi - lo));
        assert.strictEqual(go(900, 9000), 900, 'after a pause: where the revs are'); assert.strictEqual(go(null, 9050), null); assert.strictEqual(go(1000, 9100), 1000);
        // on the glass: the same revs, the lights at once either way
        const bar = async (o) => { const r = await rig(Object.assign({ tacho: true, tacho_look: 'wings', tacho_max: 7000, tacho_red: 6500, tacho_gear: false, tacho_peak: false, tacho_flash: false }, o)); revs(r, 1000); r.advance(1500); revs(r, 6400); r.advance(60); const p = r.layers[-3].pic, a = Buffer.from(p.px); r.advance(1500);
            const h = Math.floor(p.ih * 0.45), same = (y0, y1) => { let n = 0; for (let i = y0 * p.iw * 4; i < y1 * p.iw * 4; i += 4) if (a.readUInt32LE(i) !== p.px.readUInt32LE(i)) n++; return n; }; return [same(0, h), same(h, p.ih)]; };
        const soft = await bar({}), quick = await bar({ tacho_move: 'quick' });
        assert.deepStrictEqual([soft[0], quick[0], quick[1]], [0, 0, 0]); assert.ok(soft[1] > 1000, String(soft));
        assert.strictEqual(T.frame({ tacho: true }, { rpm: 1, gear: null, cue: {} }).now, 1);
    });

    await test('полоса мощности: ровно от показания к показанию, около нуля пусто, на границе не мигает', async () => {
        const { createGlide } = require(path.join(TOOL, 'tachorun.js'));
        const run = (list) => { const g = createGlide(), out = []; list.forEach((kw, i) => { for (let t = i * 500; t < (i + 1) * 500; t += 50) { g.set(kw, i * 500 + 1, t); out.push(g.now(t)); } }); return out; };
        const steps = (o) => Math.max.apply(null, o.slice(1).map((v, i) => Math.abs(v - o[i])));
        assert.ok(run([0.5, 1.8, -1.2, 2.4, 0.3, 2.9, -2.5]).every((v) => v === 0), 'a parked car');
        const up = run([10, 20, 30, 40, 50]); assert.ok(steps(up) < 2 && up[up.length - 1] > 44, String(steps(up)));
        const edge = run([4, 2.6, 3.2, 2.4, 3.1, 2.2, 2.9, 2.5, 3.3, 2.3]).slice(10); assert.ok(edge.slice(5).every((v) => v > 2) && steps(edge) < 0.4, 'over the edge and back');
        assert.ok(Math.abs(run([5, 1, 0.5, 0.5, 0.5, 0.5]).pop()) < 0.01);
        assert.ok(run([-20, -20, -20]).pop() < -19); const g = createGlide(); g.set(30, 1, 0); g.set(null, 1, 700); assert.strictEqual(g.now(700), 0);
        // in the service: parked in D nothing is sent, driving it moves in small steps
        const b = (n) => { const x = Buffer.alloc(4); x.writeInt32BE(n * 100, 0); return { data: x }; }; let amps = -2, i = 0;
        const r = await rig({ tacho: true, blind: false }, async (e, id) => (id === 0xDD69 ? b(amps + (i++ % 3)) : { data: Buffer.from([0x8C, 0xA0]) })), wait = async (ms) => { for (let t = 0; t < ms; t += 50) { r.advance(50); for (let k = 0; k < 4; k++) await null; } };
        r.handlers[INFO].statusGearboxDrive({ statusActualGearDrive: 1, statusActualStageDrive: 'D' }); await wait(2000);
        const p = r.layers[-3].pic, n = p.sent; assert.strictEqual(p.visible, 1); await wait(5000); assert.strictEqual(p.sent, n, 'still');
        amps = -100; await wait(1000); assert.ok(p.sent - n >= 8, 'it glides: ' + (p.sent - n));
        assert.ok(!r.log.some((l) => /Error/.test(l)), r.log.join(' | '));
    });

    await test('мощность батареи: только чтение, единицы, машина без неё не спрашивается снова и снова', async () => {
        const { createPower } = require(path.join(TOOL, 'tachorun.js'));
        const run = async (read) => {
            let now = 0, next = null, asked = 0;
            const p = createPower({ now: () => now, log() {}, setTimeout: (fn, ms) => { next = { fn, at: now + ms }; return next; }, read: (e, did, ms) => { asked++; return Promise.resolve(read(e, did, ms)); } }, () => true);
            p.check();
            while (next && next.at < 60000) { const t = next; next = null; now = Math.max(now, t.at); t.fn(); await null; await null; await null; }
            return { v: p.value(), asked };
        };
        const amps = (a) => { const b = Buffer.alloc(4); b.writeInt32BE(a * 100, 0); return { data: b }; }, volts = (did) => (did === 0xDD68 ? { data: Buffer.from([0x8C, 0xA0]) } : { nrc: 0x31 });
        let r = await run((e, did) => { assert.strictEqual(e, 7); return did === 0xDD69 ? amps(-100) : volts(did); });
        assert.ok(Math.abs(r.v - 36) < 0.1, String(r.v));
        r = await run((e, did) => (did === 0xDD69 ? amps(50) : volts(did))); assert.ok(r.v < 0, 'charging');
        r = await run(() => ({ nrc: 0x31 })); assert.strictEqual(r.v, undefined); assert.ok(r.asked < 30, String(r.asked));
    });

    console.log(passed + ' passed' + (process.exitCode ? ', FAILED' : ''));
})();
