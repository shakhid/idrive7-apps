'use strict';
/*
 * pagesettings.js - the "Settings" page: when the app works, the log (pagelog.js), the language and the version.
 */
const D = require('./draw');
const { tr } = require('./view');

const C = D.C;
const SECTIONS = [
    { id: 'work', name: () => tr('General', 'Работа'), keys: ['enabled', 'when', '*reset'] },
    { id: 'log', name: () => tr('Log', 'Журнал'), keys: [] },
    { id: 'about', name: () => tr('Language and version', 'Язык и версия'), keys: ['language', '*version', '*link'] },
];
function sub(s, p) {
    if (s.id === 'work') return p.get('enabled') === false ? tr('off', 'выключено') : p.get('when') === 'always' ? tr('on, always', 'включено, всегда') : tr('on, only in P', 'включено, только в P');
    if (s.id === 'log') return tr('events, to your phone', 'события, на телефон');
    return p.name('language') + ', ' + p.version;
}

function draw(cv, p) {
    const cur = SECTIONS.find((s) => s.id === p.section()) || SECTIONS[0], dy = 77;
    D.box(cv, 24, 44, 392, 468);
    SECTIONS.forEach((s, i) => {
        const y = 48 + i * dy, on = s === cur;
        if (on) { cv.fillRect(24, y, 392, dy - 3, [239, 43, 45, 56]); cv.fillRect(24, y, 5, dy - 3, '#ef2b2d'); }
        D.text(cv, s.name(), 48, y + 33, 25, on ? '#ffffff' : '#c3cad4', { bold: on, max: 350 });
        D.text(cv, sub(s, p), 48, y + 60, 19, C.dim, { max: 350 });
        cv.target(28, y + 2, 384, dy - 7, () => p.open(s.id, 'sec:' + s.id), 'sec:' + s.id, 8);
    });
    if (cur.id === 'log') { p.log.draw(cv, p); return; }
    const x = 428, w = 1148, bw = 548, bx = x + w - 18 - bw;
    D.panel(cv, x, 44, w, 468, cur.name());
    cur.keys.forEach((key, i) => {
        const y = 102 + i * 58, label = (s, max) => D.text(cv, s, x + 18, y + 31, 23, C.text, { max });
        const value = (s) => D.text(cv, s, x + w - 18, y + 31, 23, C.dim, { a: 'right' });
        if (i) cv.fillRect(x + 18, y - 6.5, w - 36, 1, C.line);
        if (key === '*version') { label(tr('Version', 'Версия'), 400); value(p.version); return; }
        if (key === '*link') { label('GitHub', 400); value('github.com/shakhid/idrive7-apps'); return; }
        if (key === '*reset') {
            label(tr('All settings', 'Все настройки'), 540);
            D.field(cv, { x: bx, y, w: bw, h: 46, value: p.armed() ? tr('Press again to reset', 'Нажмите ещё раз для сброса') : tr('Reset everything', 'Сбросить всё'), on: p.armed() || p.on('reset') });
            cv.target(bx, y, bw, 46, () => p.reset(), 'reset', 6);
            return;
        }
        if (p.item(key).type === 'bool') {
            label(p.label(key), w - 150);
            D.toggle(cv, x + w - 82, y + 6, !!p.get(key));
            cv.target(x + 8, y - 2, w - 16, 50, () => p.flip(key), key, 6);
            return;
        }
        label(p.label(key), bx - x - 36);
        D.field(cv, { x: bx, y, w: bw, h: 46, value: p.name(key), on: p.on(key) });
        cv.target(bx, y, bw, 46, () => p.choose(key), key, 6);
    });
}
/* the first row of a section, for the controller that has just opened it */
const firstRow = (id) => (id === 'log' ? 'log:new' : SECTIONS.find((s) => s.id === id).keys[0]);

module.exports = { draw, firstRow, SECTIONS };
