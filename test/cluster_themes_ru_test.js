'use strict';
/**
 * test/cluster_themes_ru_test.js - the own page of Cluster Themes (shared/page.js) in Russian.
 *
 * Builds the package (ru/build_source.py cluster_themes --no-sdk) into a temp folder and checks the page's
 * line translator (ru/source_apps/ru-page-text.js): whole lines from the dictionary or a pattern, capitals kept,
 * an unknown line left in English (never half translated), English untouched in English.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-ru-'));
execFileSync('python3', [path.join(ROOT, 'ru/build_source.py'), 'cluster_themes', '--no-sdk', '--dist', dist], { stdio: 'pipe' });
const js = path.join(dist, 'cluster_themes/source/javascript');

const app = fs.readFileSync(path.join(js, 'app.js'), 'utf8');
assert(app.includes("require('./ru-display')(ctx, require('./ru-page-text'));"), 'the page hook is in app.js');
assert(fs.readFileSync(path.join(js, 'page.js'), 'utf8').includes("? 'Диапазон' : 'Range'"), 'the G-meter range label');
assert.strictEqual(JSON.parse(fs.readFileSync(path.join(js, 'kit/app-spec.json'), 'utf8')).version,
    JSON.parse(fs.readFileSync(path.join(ROOT, 'third_party/bimmer-lab-apps/apps/cluster_themes/app.json'), 'utf8')).version,
    'the version stays the original one');

const language = require(path.join(js, 'auto-language.js'));
const tr = require(path.join(js, 'ru-page-text.js'));

language.setLanguage('en');
assert.strictEqual(tr('GT3 · 7 slots'), 'GT3 · 7 slots');
assert.strictEqual(tr('Readouts'), 'Readouts');

language.setLanguage('ru');
const cases = {
    'Readouts': 'Показания',
    'GT3 · 7 slots': 'GT3 · 7 полей',
    'GT3 · 1 slots': 'GT3 · 1 поле',
    'GT3 · 3 slots': 'GT3 · 3 поля',
    'GT3 · READOUT SLOTS': 'GT3 · ПОЛЯ ПОКАЗАНИЙ',
    'SLOT 4 · PICK A SENSOR': 'ПОЛЕ 4 · ВЫБЕРИТЕ ДАТЧИК',
    '2 warnings on': '2 предупреждения вкл.',
    '1 warning on': '1 предупреждение вкл.',
    '5 warnings on': '5 предупреждений вкл.',
    'warnings off': 'предупреждения выкл.',
    '1.2 g · trail 2 s': '1.2 g · след 2 с',
    '2.0 g · trail off': '2.0 g · след выкл.',
    'mph · 7,000 rpm': 'миль/ч · 7,000 rpm',
    '0 mph': '0 миль/ч',
    '300 rpm before': 'за 300 rpm',
    'Waze map · on': 'Карта Waze · вкл.',
    'left box, top': 'левый блок, вверху',
    'right, bottom (tall)': 'справа, внизу (высокое)',
    'Comfort  ·  now': 'Комфорт  ·  сейчас',
    'Playing on the cluster · 42 s': 'Демо на приборах · 42 с',
    'HUD Widgets is on': 'HUD Widgets: включено',
    'Turn HUD Widgets off so GT3 shows?': 'Выключить HUD Widgets, чтобы показать GT3?',
    'Cluster off: cluster-render is not installed or not running; Waze: Maps on cluster isn\'t running':
        'Приборы выкл.: cluster-render не установлен или не запущен; Waze: Maps on cluster не запущено',
    'BEST THIS DRIVE, IN G': 'ЛУЧШЕЕ ЗА ПОЕЗДКУ, G',
    'Units': 'Единицы',
    'L': 'Л',
    'R': 'П',
    '65 L': '65 L',
    'stock cluster': 'BMW',
};
Object.keys(cases).forEach((en) => assert.strictEqual(tr(en), cases[en], en));
// a line the dictionary does not know stays English as a whole
assert.strictEqual(tr('The outline of a brand new line'), 'The outline of a brand new line');
assert.strictEqual(tr('Cluster on (Sport): GT3 theme, 12 layers'), 'Cluster on (Sport): GT3 theme, 12 layers');

// every line of the page's tabs that the tests know is translated without English words left
const page = ['Navigation map on the cluster', 'Test the shift lights', 'Run test', 'Stop the car first', 'Reset slots',
    'No badge', 'Colours on the glass', 'Brake on top', 'Cancel', 'Turn HUD off', 'Temps',
    'Runs the rpm up to the shift point for about 4 seconds: the lights fill, go red and flash.',
    'Only while the car stands. Set a limit to 0 (Off) to turn that warning off.',
    'The outline is the most g this drive in every direction; Reset clears it with the bests.',
    'A cluster theme and the HUD can\'t show at the same time.', 'The cluster is not drawing yet'];
page.forEach((s) => assert(!/[A-Za-z]{3,}/.test(tr(s)), 'translated: ' + s + ' -> ' + tr(s)));

fs.rmSync(dist, { recursive: true, force: true });
console.log('cluster_themes_ru_test: ' + (Object.keys(cases).length + page.length + 6) + ' checks passed');
