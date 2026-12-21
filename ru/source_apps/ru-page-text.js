'use strict';
// Display-only translation of the own page of Cluster Themes and HUD Widgets (shared/page.js).
// The page draws its copy with literal: true and builds many lines from parts ("GT3 · 7 slots").
// A line is translated only as a whole: exactly from the dictionary, or by one of the patterns
// below. Anything else stays English, so a line is never half translated word by word.
// Lines the page writes in capitals (its section labels) stay in capitals.
const i18n = require('./kit/i18n');
// short forms for this app's page only (ru/source_words.py PAGE_SHORT); its settings sheet keeps the dictionary's
const SHORT = require('./ru-page-words.json');
const shortFolded = Object.create(null);
Object.keys(SHORT).forEach((k) => { shortFolded[k.toLowerCase()] = SHORT[k]; });

let foldedFor = null, folded = null;
function exact(s) {
    const dict = i18n.dict, short = shortFolded[s.toLowerCase()];
    if (short !== undefined) return short;
    if (Object.prototype.hasOwnProperty.call(dict, s)) return dict[s];
    const size = Object.keys(dict).length + ':' + i18n.getLanguage();
    if (foldedFor !== size) {
        folded = Object.create(null);
        Object.keys(dict).forEach((k) => { if (!(k.toLowerCase() in folded)) folded[k.toLowerCase()] = dict[k]; });
        foldedFor = size;
    }
    const v = folded[s.toLowerCase()];
    return v === undefined ? null : v;
}
// a part inside a pattern: from the dictionary, else as it is (theme names, models, numbers)
const part = (s) => { const v = exact(s); return v === null ? s : v; };

function plural(n, one, few, many) {
    const m100 = Math.abs(n) % 100, m10 = m100 % 10;
    if (m100 >= 11 && m100 <= 14) return many;
    if (m10 === 1) return one;
    return m10 >= 2 && m10 <= 4 ? few : many;
}
const unit = (u) => ({ s: 'с', mph: 'миль/ч', 'km/h': 'км/ч' }[u] || u);
const where = { cluster: 'на приборах', HUD: 'на проекции' };
// "left box, top", "right, row 2", "top row, middle": the place of a readout slot in a layout
const PLACE = {
    'top row': 'верхний ряд', 'second row': 'второй ряд', 'third row': 'третий ряд', 'bottom row': 'нижний ряд',
    'left box': 'левый блок', 'right box': 'правый блок', left: 'слева', right: 'справа', centre: 'центр',
    middle: 'по центру', top: 'вверху', bottom: 'внизу', second: 'второе', third: 'третье', next: 'следующее',
    'top (tall)': 'вверху (высокое)', 'bottom (tall)': 'внизу (высокое)',
};

const PATTERNS = [
    [/^(.+) · (\d+) slots?$/, (m) => part(m[1]) + ' · ' + m[2] + ' ' + plural(+m[2], 'поле', 'поля', 'полей')],
    [/^(.+) · readout slots$/i, (m) => part(m[1]) + ' · поля показаний'],
    [/^slot (\d+) · pick a sensor$/i, (m) => 'Поле ' + m[1] + ' · выберите датчик'],
    [/^(.+) · where it sits on the glass$/i, (m) => part(m[1]) + ' · место на стекле'],
    [/^(.+) · tap a drive mode to give it that layout$/i, (m) => part(m[1]) + ' · нажмите режим движения, чтобы назначить компоновку'],
    [/^(\d+) warnings? on$/, (m) => m[1] + ' ' + plural(+m[1], 'предупреждение', 'предупреждения', 'предупреждений') + ' вкл.'],
    [/^(.+) · trail (.+)$/, (m) => m[1].replace(/ g$/, ' g') + ' · след ' + (m[2] === 'off' ? 'выкл.' : m[2].replace(/(\d) s$/, '$1 с'))],
    [/^([\d,]+) rpm before$/, (m) => 'за ' + m[1] + ' rpm'],
    [/^(km\/h|mph) · ([\d,]+) rpm$/, (m) => unit(m[1]) + ' · ' + m[2] + ' rpm'],
    [/^(moved|centred) · (\d+) %$/, (m) => (m[1] === 'moved' ? 'сдвинута' : 'по центру') + ' · ' + m[2] + ' %'],
    [/^(.+)  ·  now$/, (m) => part(m[1]) + '  ·  сейчас'],
    [/^Playing on the (cluster|HUD) · (\d+) s$/, (m) => 'Демо ' + where[m[1]] + ' · ' + m[2] + ' с'],
    [/^(.+) is on$/, (m) => m[1] + ': включено'],
    [/^Turn HUD Widgets off so (.+) shows\?$/, (m) => 'Выключить HUD Widgets, чтобы показать ' + part(m[1]) + '?'],
    [/^Turn the cluster theme off so (.+) shows\?$/, (m) => 'Выключить тему приборов, чтобы показать ' + part(m[1]) + '?'],
    [/^Off · (.+) has the screen · pick one to take it back$/, (m) => 'Выкл. · экран занят: ' + m[1] + ' · выберите, чтобы вернуть'],
    [/^Can't reach Maps on cluster \((.+)\)$/, (m) => 'Нет связи с Maps on cluster (' + m[1] + ')'],
    [/^Waiting to show the map \((.+)\)$/, (m) => 'Ожидание показа карты (' + m[1] + ')'],
    [/^warming up or hot\. Outside: blue at (.+)\.$/, (m) => 'прогреваются или горячие. Снаружи: синий при ' + m[1] + '.'],
    [/^(Cluster|HUD) off: cluster-render is not installed or not running$/, (m) => (m[1] === 'HUD' ? 'Проекция' : 'Приборы') + ' выкл.: cluster-render не установлен или не запущен'],
    [/^(Cluster|HUD): connecting to cluster-render$/, (m) => (m[1] === 'HUD' ? 'Проекция' : 'Приборы') + ': подключение к cluster-render'],
    [/^Waze: (.+)$/, (m) => 'Waze: ' + part(m[1])],
    [/^(\d+(?:\.\d+)?) g$/, (m) => m[0]],
    [/^(-?[\d.,]+|--) (mph|km\/h)$/, (m) => m[1] + ' ' + unit(m[2])],
];

function one(s) {
    if (s === 'L' || s === 'R') return s === 'L' ? 'Л' : 'П'; // the G-meter's sides ("L" alone is litres in the dictionary)
    const v = exact(s);
    if (v !== null) return v;
    for (const p of PATTERNS) {
        const m = p[0].exec(s);
        if (m) return p[1](m);
    }
    const bits = s.split(', ');
    if (bits.length && bits.every((b) => PLACE[b])) return bits.map((b) => PLACE[b]).join(', ');
    return null;
}

module.exports = function pageText(value) {
    const s = String(value == null ? '' : value);
    if (i18n.getLanguage() !== 'ru' || !/[A-Za-z]/.test(s)) return s;
    const key = s.trim();
    let out = one(key);
    // the status line under Settings: "<state>; Waze: <map state>"
    if (out === null && key.indexOf('; ') > 0) {
        const parts = key.split('; ').map((p) => one(p));
        if (parts.every((p) => p !== null)) out = parts.join('; ');
    }
    if (out === null) return s;
    if (/[A-Z]{2}/.test(key) && key === key.toUpperCase()) out = out.toUpperCase();
    return s.replace(key, () => out);
};
