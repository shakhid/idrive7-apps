'use strict';
/**
 * test/cluster_plus_ru_test.js — русский язык Cluster+ 0.9.20+ (ru/apply_ru.py, ru/cluster_plus_ru.py).
 * Запуск после сборки (python3 scripts/mgu_build.py --stub-sdk cluster_metrics):  node test/cluster_plus_ru_test.js
 *   - iDrive на русском (RUSSISCH, ru_RU) и выбор «Russian» в настройках включают ru;
 *   - ru.json покрывает все строки оригинала (es.json), кроме диагностики; плейсхолдеры те же;
 *   - собранный пакет несёт ru.json и русские строки меню (ru_RU);
 *   - кириллица рисуется (оригинал отправлял её в несуществующий атлас и текст пропадал).
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'apps', 'cluster_metrics');
let passed = 0;
function test(name, fn) {
    try { fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e && e.stack || e)); process.exitCode = 1; }
}

const i18n = require(path.join(APP, 'i18n'));
const ru = JSON.parse(fs.readFileSync(path.join(APP, 'locales', 'ru.json'), 'utf8'));
const es = JSON.parse(fs.readFileSync(path.join(APP, 'locales', 'es.json'), 'utf8'));
const spec = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));

test('iDrive in Russian (enum 14 RUSSISCH, "ru_RU") and the "Russian" setting choose ru', () => {
    const byNum = i18n.parseHmiLanguage(14);
    assert.strictEqual(byNum.enumName, 'RUSSISCH');
    assert.strictEqual(byNum.appLang, 'ru');
    assert.strictEqual(i18n.resolveLanguage('auto', byNum), 'ru');
    assert.strictEqual(i18n.parseHmiLanguage('ru_RU').appLang, 'ru');
    assert.strictEqual(i18n.resolveLanguage('auto', i18n.parseHmiLanguage('ru-RU')), 'ru');
    assert.strictEqual(i18n.resolveLanguage('ru', i18n.parseHmiLanguage(3)), 'ru', 'Russian chosen by hand on an English iDrive');
    assert.strictEqual(i18n.resolveLanguage('auto', i18n.parseHmiLanguage(3)), 'en', 'English iDrive stays English');
    const lang = spec.settings.find((s) => s.key === 'language');
    assert.ok(lang.options.some((o) => o[0] === 'ru' && o[1] === 'Russian'));
});

test('ru.json covers every string of the original except diagnostics; placeholders kept', () => {
    const diagRhmi = /Diagnostics|UDS|Probe|Renderer|Detector|Auto-Yield|GapVehicleAhead|Right Widget \(|Plug-In Charging &|Brake ECU|Powertrain &|HV Battery \(|Engine & Gearbox|Gearbox & Friction|chyiz\/mgu-apps/;
    Object.keys(es.rhmi).forEach((k) => { if (!diagRhmi.test(k)) assert.ok(ru.rhmi[k], 'rhmi: ' + k); });
    Object.keys(es.runtime).forEach((k) => {
        if (/^ui\.(diag|probe)\.|^ui\.actionConflict/.test(k)) { assert.ok(!(k in ru.runtime), 'diagnostics stays English: ' + k); return; }
        assert.ok(ru.runtime[k], 'runtime: ' + k);
        for (let i = 0; i < 10; i++) {
            const ph = '{' + i + '}';
            // every value the original fills in is shown (Spanish may leave one out; ru/apply_ru.py checks against English)
            if (es.runtime[k].indexOf(ph) >= 0) assert.ok(ru.runtime[k].indexOf(ph) >= 0, k + ' ' + ph);
        }
    });
    assert.strictEqual(i18n.tr('ru', 'hud.now', 'NOW'), 'СЕЙЧАС');
    assert.strictEqual(i18n.trRhmi('ru', 'Language'), 'Язык');
    assert.strictEqual(i18n.tr('ru', 'ui.diag.conn.ready', 'Connected'), 'Connected');
});

test('the built package carries ru.json and Russian menu strings (ru_RU)', () => {
    const dist = path.join(ROOT, 'dist', 'cluster_metrics');
    const built = JSON.parse(fs.readFileSync(path.join(dist, 'source', 'javascript', 'locales', 'ru.json'), 'utf8'));
    assert.deepStrictEqual(built, ru);
    const strings = JSON.parse(fs.readFileSync(path.join(dist, 'rhmiData', 'strings', 'ru_RU.json'), 'utf8'));
    const vals = Object.values(strings);
    assert.ok(vals.indexOf('Включить Cluster+') >= 0, 'menu in Russian');
    assert.ok(vals.indexOf('github.com/shakhid/idrive7-apps') >= 0, 'our repository in the footer');
    assert.ok(vals.indexOf('Live Telemetry & Diagnostics') >= 0, 'diagnostics stays English');
});

test('Cyrillic is drawn on the cluster and HUD canvas', () => {
    const { Canvas } = require(path.join(APP, 'lib', 'canvas'));
    const lit = (s) => {
        const cv = new Canvas(500, 60);
        cv.text(s, 5, 42, 30, '#ffffff', { font: 'bold' });
        let n = 0;
        for (let i = 0; i < cv.d.length; i += 4) if (cv.d[i] > 100) n++;
        return n;
    };
    const latin = lit('PERFORMANCE');
    assert.ok(latin > 300);
    ['ДИНАМИКА', 'Медленная утечка', 'ЛЁД'].forEach((s) => assert.ok(lit(s) > 300, s));
});

console.log(passed + ' tests passed');
