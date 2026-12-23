'use strict';
/**
 * test/hud_widgets_ru_test.js - the own page of HUD Widgets (shared/page.js) in Russian.
 *
 * Builds the package (ru/build_source.py idrive_hud_widgets --no-sdk) into a temp folder, draws every tab on the kit's
 * stubbed head unit and checks the text as drawn: in Russian no line runs into another one or off the screen and the
 * layout cards hold their own text; in English the page draws exactly what the original does.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'third_party/bimmer-lab-apps');

/** The clock stands still: the pages show the time, and two drawings are compared (the minute changed between them once in CI). */
function stopClock() {
    const Real = Date, at = new Real(2026, 0, 5, 10, 10).getTime();
    global.Date = class extends Real {
        constructor(...a) { if (a.length) super(...a); else super(at); }
        static now() { return at; }
    };
}

/** Child process: draws the page of a built app; prints { tab: [[text, x, y, width, size]] }. */
function draw(stage, lang, pageFile) {
    stopClock();
    const { headUnit } = require(path.join(SOURCE, 'kit/tools/hu-stub.js'));
    const js = path.join(stage, 'source/javascript');
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'hw-data-'));
    process.env.SCREEN_DIR = data;
    const quiet = () => {};
    const hu = headUnit(stage, {
        dataDir: data, fresh: true, sets: { units: 'metric', inComfort: 'daily', inSport: 'sport', inEco: 'cruise' },
        log: { info: quiet, warn: quiet, error: console.error, debug: quiet }, image: () => Promise.resolve(),
    });
    // before the app starts: ru-display wraps the canvas it gets, so this sees the text as drawn
    let log = [], page = null;
    const proto = require(path.join(js, 'kit/record.js')).Recorder.prototype, text = proto.text;
    proto.text = function (s, x, y, size, c, o) {
        const w = text.apply(this, arguments), al = o && o.align;
        log.push([String(s), al === 'right' ? x - w : al === 'center' ? x - w / 2 : x, y, w, size]);
        return w;
    };
    if (pageFile) fs.copyFileSync(pageFile, path.join(js, 'page.js'));
    const Page = require(path.join(js, 'page.js')), start = Page.prototype.start;
    Page.prototype.start = function () { page = this; return start.call(this); };
    hu.start();
    require(path.join(js, 'auto-language.js')).setLanguage(lang);
    const out = {}, shot = (name) => { log = []; page.render(); out[name] = log.map((l) => [l[0]].concat(l.slice(1).map((v) => Math.round(v)))); };
    page.cfg.tabs.forEach((t) => { page.tab = t; shot(t); });
    page.hud.demoBlocked = () => 'moving';
    page.tab = 'alerts'; shot('moving');
    page.hud.demoPlaying = () => true; page.hud.demoLeft = () => 42000;
    shot('playing');
    fs.rmSync(data, { recursive: true, force: true });
    fs.writeSync(1, JSON.stringify(out));
    process.exit(0);
}

if (process.argv[2] === 'draw') {
    draw(process.argv[3], process.argv[4], process.argv[5]);
} else {
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'hw-ru-'));
    execFileSync('python3', [path.join(ROOT, 'ru/build_source.py'), 'idrive_hud_widgets', '--no-sdk', '--dist', dist], { stdio: 'pipe' });
    const stage = path.join(dist, 'idrive_hud_widgets');
    const run = (lang, page) => JSON.parse(execFileSync(process.execPath, [__filename, 'draw', stage, lang].concat(page || []), { encoding: 'utf8' }));
    const spec = JSON.parse(fs.readFileSync(path.join(stage, 'source/javascript/kit/app-spec.json'), 'utf8'));
    const original = JSON.parse(fs.readFileSync(path.join(SOURCE, 'apps/idrive_hud_widgets/app.json'), 'utf8'));
    assert.strictEqual(spec.version, original.version, 'the version stays the original one');

    const ru = run('ru'), en = run('en');
    let checks = 1;
    Object.keys(ru).forEach((tab) => {
        const lines = ru[tab].filter((l) => l[0]);
        assert(lines.length > 10, tab + ' is drawn');
        lines.forEach((a, i) => {
            assert(a[1] + a[3] <= 1590, tab + ': off the screen: ' + a[0]);
            lines.slice(i + 1).forEach((b) => assert(!(Math.abs(a[2] - b[2]) < 11 && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]),
                tab + ': "' + a[0] + '" runs into "' + b[0] + '"'));
            checks++;
        });
    });
    // the layout cards: everything stays inside its card (seven across, 300..1584)
    const cw = (1284 - 12 * 6) / 7;
    ru.look.filter((l) => l[1] > 290 && l[2] > 84 && l[2] < 445).forEach((l) => {
        const x = 300 + Math.floor((l[1] - 300) / (cw + 12)) * (cw + 12);
        assert(l[1] >= x && l[1] + l[3] <= x + cw, 'outside its card: ' + l[0]);
        checks++;
    });
    const words = ru.look.map((l) => l[0]);
    ['Компоновки', 'Повседневная', 'Переключение', 'масло · ОЖ · впуск', 'Comfort', 'Sport', 'Eco Pro', 'Спорт', 'По режиму движения'].forEach((w) => { assert(words.includes(w), w); checks++; });
    assert(!words.some((w) => /\b(Daily|lights|Layouts)\b/.test(w)), 'no English left on the layouts tab');

    // English: the same drawing as with the original page
    assert.deepStrictEqual(en, run('en', path.join(SOURCE, 'shared/page.js')), 'the English page is the original one');

    fs.rmSync(dist, { recursive: true, force: true });
    console.log('hud_widgets_ru_test: ' + (checks + 2) + ' checks passed');
}
