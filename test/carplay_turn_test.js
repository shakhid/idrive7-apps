'use strict';
/**
 * test/carplay_turn_test.js - «Навигатор CarPlay» (apps/carplay_turn): следующий поворот маршрута CarPlay в виджете.
 * Приложение собирается во временную папку как в пакете (его файлы + kit/runtime набора cauliflowermossgrape-apps как
 * ./kit), затем:
 *   - ответы машины из настоящей поездки с CarPlay / Apple Maps (G21, 2026-11-09; фикстура Redline,
 *     cauliflowermossgrape/idrive7-apps, MIT) проходят через трекер Redline и рисуются в виджет и на страницу;
 *   - без маршрута и с маршрутом без данных (Waze) - свои слова;
 *   - строки маленького виджета; app.json, слова ru и шрифт согласованы.
 *   node test/carplay_turn_test.js            (PREVIEW=1: картинки в /tmp/carplay_turn_preview)
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const APP_SRC = path.join(ROOT, 'apps', 'carplay_turn');
const KIT = path.join(ROOT, 'third_party', 'cauliflowermossgrape-apps', 'kit', 'runtime');

function copyDir(a, b) {
    fs.mkdirSync(b, { recursive: true });
    fs.readdirSync(a).forEach((n) => {
        const s = path.join(a, n), d = path.join(b, n);
        if (fs.statSync(s).isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
    });
}
const STAGE = fs.mkdtempSync(path.join(os.tmpdir(), 'carplay_turn_'));
copyDir(APP_SRC, STAGE);
copyDir(KIT, path.join(STAGE, 'kit'));
const Nav = require(path.join(STAGE, 'nav'));
const V = require(path.join(STAGE, 'turnview'));
const { ScaledCanvas } = require(path.join(STAGE, 'kit', 'canvas'));

let passed = 0;
function test(name, fn) {
    try { fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
}

const spec = JSON.parse(fs.readFileSync(path.join(APP_SRC, 'app.json'), 'utf8'));
const sw = spec.startWidget, [W, H] = sw.size;
const WBOX = { x: Math.round(W * (sw.safe[0] + 0.05)), y: Math.round(H * (sw.safe[1] + 0.08)) };
WBOX.w = W - 2 * WBOX.x; WBOX.h = H - WBOX.y - Math.round(H * (sw.safe[1] + 0.03));
const PBOX = { x: 60, y: 30, w: 800 - 120, h: 260 - 60 };

/* lit pixels in a box of the canvas (to tell that something was drawn there) */
function lit(cv, box) {
    const c = cv.canvas, k = cv.k, d = c.d;
    let n = 0;
    for (let y = Math.round(box.y * k); y < Math.round((box.y + box.h) * k); y++) {
        for (let x = Math.round(box.x * k); x < Math.round((box.x + box.w) * k); x++) {
            const i = (y * c.w + x) * 4;
            if (d[i + 3] > 0 && d[i] + d[i + 1] + d[i + 2] > 200) n++;
        }
    }
    return n;
}
const PREVIEW = process.env.PREVIEW ? '/tmp/carplay_turn_preview' : null;
if (PREVIEW) fs.mkdirSync(PREVIEW, { recursive: true });
function save(cv, name) { if (PREVIEW) fs.writeFileSync(path.join(PREVIEW, name + '.png'), cv.canvas.png()); }

/* the drive: the probe's lines, as Redline's own test reads them */
const rows = fs.readFileSync(path.join(__dirname, 'fixtures', 'redline-nav-carplay-2026-11-09.txt'), 'utf8').trim().split('\n').map((l) => {
    const m = l.match(/^(\S+) nav: (\S+) (?:(\S+) )?= (.*)$/);
    return m ? { t: Date.parse(m[1]), src: m[2], field: m[3] || '', v: JSON.parse(m[4]) } : null;
}).filter((r) => r);

test('the drive through Redline\'s tracker: a turn is shown for every reply while CarPlay guides', () => {
    const T = Nav.Tracker();
    let now = 0;
    T.field('carplay', 'projectedGuidanceActive', true, now);
    T.field('guidance', 'guidingProvider', 'CAR_PLAY', now);
    let shown = 0, replies = 0;
    const kinds = {};
    rows.forEach((r) => {
        now += 300;
        if (r.src === 'events') {
            replies++;
            T.events(r.v, now, now - 100);
            const v = T.view('route', now);
            assert.ok(v.show, 'reply ' + replies + ': a turn');
            shown++; kinds[v.show.kind] = true;
        } else if (r.field === 'currentLaneGuiding') T.field(r.src, r.field, r.v, now);
    });
    assert.strictEqual(replies, 149);
    assert.strictEqual(shown, 149);
    assert.deepStrictEqual(Object.keys(kinds).sort(), ['branch', 'destination', 'roundabout', 'turn']);
});

test('every turn of the drive drawn in the widget and on the page: arrow left, text right, nothing outside the box', () => {
    const T = Nav.Tracker();
    let now = 0, n = 0;
    T.field('carplay', 'projectedGuidanceActive', true, now);
    const savedKinds = {};
    rows.forEach((r) => {
        now += 300;
        if (r.field === 'currentLaneGuiding') { T.field(r.src, r.field, r.v, now); return; }
        if (r.src !== 'events') return;
        T.events(r.v, now, now - 100);
        const st = { m: T.view('route', now).show, routing: true };
        // the fixture's street names are "<12 chars>": a real-looking one instead
        st.m.road = 'Meensesteenweg';
        const cv = new ScaledCanvas(W, H, 2).clear([0, 0, 0, 0]);
        assert.strictEqual(V.draw(cv, WBOX, st, { lanes: true, then: true }), 'turn');
        const half = WBOX.h < 1 ? 0 : WBOX.w * 0.38;
        assert.ok(lit(cv, { x: WBOX.x, y: WBOX.y, w: half, h: WBOX.h }) > 200, 'an arrow');
        assert.ok(lit(cv, { x: WBOX.x + half + 10, y: WBOX.y, w: WBOX.w - half - 10, h: WBOX.h }) > 200, 'text');
        assert.strictEqual(lit(cv, { x: 0, y: 0, w: W, h: WBOX.y - 2 }), 0, 'nothing above the box (the HMI crops it)');
        assert.strictEqual(lit(cv, { x: 0, y: 0, w: WBOX.x - 2, h: H }), 0, 'nothing left of the box');
        const pg = new ScaledCanvas(800, 260, 2).clear([0, 0, 0, 255]);
        assert.strictEqual(V.draw(pg, PBOX, st, { lanes: true, then: true }), 'turn');
        const key = st.m.kind + (st.m.lanes ? '_lanes' : '') + (st.m.then ? '_then' : '');
        if (!savedKinds[key]) { savedKinds[key] = true; save(cv, 'widget_' + key); save(pg, 'page_' + key); }
        n++;
    });
    assert.strictEqual(n, 149);
});

test('no route, and a route without turn data (Waze): their own words', () => {
    const cv = new ScaledCanvas(W, H, 2).clear([0, 0, 0, 0]);
    assert.strictEqual(V.draw(cv, WBOX, { m: null, routing: false }), 'empty');
    assert.ok(lit(cv, WBOX) > 100);
    save(cv, 'widget_no_route');
    assert.deepStrictEqual(V.emptyWords({ routing: false }), ['No route', 'Start a route in CarPlay']);
    assert.deepStrictEqual(V.emptyWords({ routing: true }), ['No turn data', 'Waze sends no turns']);
    const w = new ScaledCanvas(W, H, 2).clear([0, 0, 0, 0]);
    V.draw(w, WBOX, { m: null, routing: true });
    save(w, 'widget_no_data');
    // Redline's tracker for a CarPlay route with no readable turns: nothing to show, and no giving way (the phone's)
    const T = Nav.Tracker();
    T.field('carplay', 'projectedGuidanceActive', true, 0);
    T.field('guidance', 'guidingProvider', 'CAR_PLAY', 0);
    const v = T.view('route', 60000);
    assert.strictEqual(v.show, null);
    assert.strictEqual(T.routing(), true);
});

test('settings: lanes and the turn after can be left out', () => {
    const m = { kind: 'turn', dir: 'RIGHT', dist: '450', unit: 'm', road: 'Meensesteenweg', then: { kind: 'turn', dir: 'LEFT', gap: 120 },
        lanes: { lanes: [{ follow: 'STRAIGHT_ON', others: [], hi: false, info: 'NONE' }, { follow: 'RIGHT', others: [], hi: true, info: 'NONE' }], rec: 1, markers: ['SOLID', 'DASHED', 'SOLID'] } };
    const a = new ScaledCanvas(W, H, 2).clear([0, 0, 0, 0]), b = new ScaledCanvas(W, H, 2).clear([0, 0, 0, 0]);
    V.draw(a, WBOX, { m: m, routing: true }, { lanes: true, then: true });
    V.draw(b, WBOX, { m: m, routing: true }, { lanes: false, then: false });
    save(a, 'widget_sample_all'); save(b, 'widget_sample_plain');
    assert.ok(lit(a, WBOX) > lit(b, WBOX), 'less drawn without them');
    assert.notStrictEqual(V.keyOf({ m: m, routing: true }, { lanes: true, then: true }), V.keyOf({ m: m, routing: true }, { lanes: false, then: true }));
    assert.strictEqual(m.lanes !== null && m.then !== null, true, 'the turn itself is not changed');
});

test('the small widget\'s lines', () => {
    const m = { kind: 'turn', dir: 'RIGHT', dist: '450', unit: 'm', road: 'Meensesteenweg', then: { kind: 'turn', dir: 'LEFT', gap: 120 } };
    assert.deepStrictEqual(V.textLines({ m: m, routing: true }, { then: true }), ['CarPlay Turn Widget', '450 m  Turn right', 'Meensesteenweg', 'then Turn left 120 m', '']);
    assert.deepStrictEqual(V.textLines({ m: m, routing: true }, { then: false })[3], '');
    assert.deepStrictEqual(V.textLines({ m: null, routing: false }), ['CarPlay Turn Widget', 'No route', '', '', '']);
    const rb = { kind: 'roundabout', exit: 2, exitAngle: 90, side: 'right', dist: '200', unit: 'm' };
    assert.strictEqual(V.textLines({ m: rb, routing: true })[1], '200 m  Roundabout exit 2');
    const ru = { 'Turn right': 'Направо', m: 'м', then: 'затем', 'Turn left': 'Налево', 'CarPlay Turn Widget': 'Навигатор CarPlay' };
    assert.deepStrictEqual(V.textLines({ m: m, routing: true }, { then: true }, (s) => ru[s] || s), ['Навигатор CarPlay', '450 м  Направо', 'Meensesteenweg', 'затем Налево 120 м', '']);
});

test('turn words for every kind and direction', () => {
    const cases = [[{ kind: 'turn', dir: 'SLIGHT_LEFT' }, 'Bear left'], [{ kind: 'turn', dir: 'HARD_RIGHT' }, 'Sharp right'], [{ kind: 'turn', dir: 'UTURN_LEFT' }, 'U-turn'],
        [{ kind: 'turn', dir: 'STRAIGHT_ON' }, 'Straight on'], [{ kind: 'branch', dir: 'BRANCH_LEFT' }, 'Keep left'], [{ kind: 'branch', dir: 'HIGHWAY_OUT_RIGHT' }, 'Exit right'],
        [{ kind: 'keep', dir: 'RIGHT' }, 'Keep right'], [{ kind: 'lanechange', dir: 'LEFT' }, 'Change lane left'], [{ kind: 'destination', dir: 'LEFT' }, 'Destination'],
        [{ kind: 'destination', flag: false }, 'Stopover'], [{ kind: 'transport', dir: 'FERRY' }, 'Ferry'], [{ kind: 'follow' }, 'Follow the route']];
    cases.forEach((c) => assert.strictEqual(V.turnWords(c[0]), c[1], JSON.stringify(c[0])));
});

test('app.json: version, widget, settings, read-only signals; the Russian words cover every English one, the font has them', () => {
    assert.strictEqual(spec.id, 'carplay_turn');
    assert.strictEqual(spec.version, '0.1.1');
    assert.strictEqual(spec.repoLink, 'github.com/shakhid/idrive7-apps • version {version}');
    assert.strictEqual(sw.layout, 'LT_Table_OnlineApps_DriveRecorderWidget');
    assert.deepStrictEqual(spec.settings.map((s) => s.key), ['lanes', 'then', 'widgetFps']);
    // read only: subscriptions ("rs") and the one query, nothing set
    Object.keys(spec.signals).forEach((k) => Object.keys(spec.signals[k]).filter((f) => !/^_/.test(f)).forEach((f) => assert.strictEqual(spec.signals[k][f], 'rs', k + '.' + f)));
    assert.deepStrictEqual(spec.signals['de.bmw.infotainment.navigation.guiding.GuidanceEventList']._methods, ['queryContent']);
    const words = {};
    const py = fs.readFileSync(path.join(ROOT, 'ru', 'app_words.py'), 'utf8');
    const block = py.slice(py.indexOf('CARPLAY_TURN = {'), py.indexOf('}', py.indexOf('CARPLAY_TURN = {')));
    block.split('\n').forEach((l) => { const m = l.match(/^\s+("(?:[^"\\]|\\.)*"): ("(?:[^"\\]|\\.)*"),$/); if (m) words[JSON.parse(m[1])] = JSON.parse(m[2]); });
    const english = [spec.title, spec.description].concat(spec.settings.map((s) => s.label), V.emptyWords({ routing: false }), V.emptyWords({ routing: true }), ['then', 'exit', 'm', 'km', 'To see the turns on the home screen: home screen, edit widgets, CarPlay Turn Widget'],
        ['turn', 'branch', 'keep', 'lanechange', 'roundabout', 'destination', 'transport', 'follow'].reduce((a, k) => a.concat(['LEFT', 'RIGHT', 'SLIGHT_LEFT', 'SLIGHT_RIGHT', 'HARD_LEFT', 'HARD_RIGHT', 'UTURN_LEFT', 'STRAIGHT_ON', 'HIGHWAY_OUT_RIGHT', 'HIGHWAY_OUT_LEFT', 'FERRY', 'CAR_TRAIN'].map((d) => V.turnWords({ kind: k, dir: d }))), []),
        [V.turnWords({ kind: 'destination', flag: false })]);
    english.forEach((e) => assert.ok(words[e], 'ru: ' + e));
    const atlas = JSON.parse(fs.readFileSync(path.join(ROOT, 'third_party', 'cauliflowermossgrape-apps', 'kit', 'localization', 'fonts', 'cyrillic-ru.json'), 'utf8'));
    const glyphs = new Set();
    atlas.sizes.forEach((s) => Object.keys(s.glyphs).forEach((g) => glyphs.add(Number(g))));
    Object.keys(words).forEach((k) => [...words[k]].forEach((ch) => assert.ok(ch.codePointAt(0) < 128 || glyphs.has(ch.codePointAt(0)), 'font: ' + ch)));
});


/* main.js with a stand-in kit (no car): the page is a kit recording with the picture and the hint */
async function pageTest() {
    const S2 = fs.mkdtempSync(path.join(os.tmpdir(), 'carplay_turn_main_'));
    copyDir(APP_SRC, S2);
    copyDir(KIT, path.join(S2, 'kit'));
    let app = null;
    fs.writeFileSync(path.join(S2, 'kit', 'mgu.js'), "module.exports = { run: (a) => { global.__app = a; } };\n");
    require(path.join(S2, 'main'));
    app = global.__app;
    const { Recorder, play } = require(path.join(S2, 'kit', 'record'));
    const { Canvas } = require(path.join(S2, 'kit', 'canvas'));
    const loops = {}, shown = {};
    const ctx = {
        spec: spec, log: { info() {}, warn() {}, error() {}, debug() {} },
        settings: { get: () => undefined, onChange() {} },
        ui: { image: async (name, r) => { shown[name] = r; } },
        loop: (name, fps, fn) => { loops[name] = fn; return { stop() {}, kick() {} }; },
        canvas: (w, h) => new Recorder(w, h, { textScale: 1 }),
        widget: null,
    };
    await app.start(ctx);
    assert.ok(loops.MAIN, 'the page has a loop');
    await loops.MAIN();
    const r = shown.MAIN_GFX;
    assert.ok(r instanceof Recorder, 'the page goes out as a kit recording (shown with or without the GPU renderer)');
    assert.strictEqual(r.images.size, 1, 'with the picture');
    const cv = new Canvas(r.w, r.h);
    play(r.words(), cv);
    const box = (x, y, w, h) => { let n = 0; for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const i = (yy * cv.w + xx) * 4; if (cv.d[i] + cv.d[i + 1] + cv.d[i + 2] > 200) n++; } return n; };
    assert.ok(box(0, 10, r.w, 400) > 500, 'the picture (no route: its words) is on the page');
    assert.ok(box(0, r.h - 70, r.w, 60) > 300, 'the hint at the bottom');
    if (PREVIEW) fs.writeFileSync(path.join(PREVIEW, 'page_main.png'), cv.png());
}

pageTest().then(() => { passed++; console.log('ok   main.js: the page is a recording with the picture and the hint'); },
    (e) => { console.error('FAIL main.js page\n' + (e && e.stack || e)); process.exitCode = 1; })
    .then(() => console.log(passed + ' tests passed'));

