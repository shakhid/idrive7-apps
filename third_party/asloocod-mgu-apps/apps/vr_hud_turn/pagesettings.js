'use strict';
/*
 * pagesettings.js - the "Settings" page: every setting of the app as a list, in sections. The same settings as on the other pages;
 * one that does nothing now is not in the list, as in the car's own menu.
 */
const D = require('./draw');
const { tr } = require('./request');

const C = D.C;
const SECTIONS = [
    { id: 'arrows', name: () => tr('Arrows', 'Стрелки'), keys: ['color', 'up', 'shift', 'gap', 'scale', 'brightness', 'ghost', 'ghost_brightness'], sub: () => tr('colour, place, size', 'цвет, место, размер') },
    { id: 'rows', name: () => tr('Rows', 'Строки'), keys: ['top', 'top_scale', 'bottom', 'bottom_scale', 'layout', 'text_level', 'fuel_room', 'middle_when'], sub: () => tr('what and where', 'что в них и где') },
    { id: 'text', name: () => tr('Text and signs', 'Текст и значки'), keys: ['text_color', 'text_brightness', 'range_icon', 'frost', 'hold'], sub: (p) => p.name('text_color').toLowerCase() + ', ' + p.get('text_brightness') + ' %' },
    { id: 'fuel', name: () => tr('Fuel', 'Топливо'), keys: ['fuel', 'fuel_look', 'fuel_long', 'fuel_thick', 'fuel_scale', 'tank'], sub: (p) => (p.get('fuel') ? p.name('fuel_look').toLowerCase() : tr('off', 'выключено')) },
    { id: 'blind', name: () => tr('Blind spot', 'Слепая зона'), keys: ['blind', 'blind_look', 'blind_place', 'blind_scale', 'blind_up', 'blind_shift', 'blind_wide', 'blind_high', 'blind_side', 'blind_apart', 'blind_brightness'],
        sub: (p) => (p.get('blind') ? p.name('blind_look').toLowerCase() : tr('off', 'выключена')) },
    { id: 'about', name: () => tr('About', 'О программе'), keys: ['*version', '*link', '*log', '*reset'], sub: () => tr('version, log, reset', 'версия, лог, сброс') },
];
const keysOf = (s, p) => s.keys.filter((k) => k[0] === '*' || p.shown(k));

function draw(cv, p) {
    const cur = SECTIONS.find((s) => s.id === p.state.section) || SECTIONS[0];
    D.box(cv, 24, 44, 392, 468);
    SECTIONS.forEach((s, i) => {
        const y = 48 + i * 77, on = s === cur;
        if (on) { cv.fillRect(24, y, 392, 74, [239, 43, 45, 56]); cv.fillRect(24, y, 5, 74, '#ef2b2d'); }
        D.text(cv, s.name(), 48, y + 33, 25, on ? '#ffffff' : '#c3cad4', { bold: on, max: 350 });
        D.text(cv, s.sub(p), 48, y + 60, 19, C.dim, { max: 350 });
        cv.target(28, y + 2, 384, 70, () => p.open(s.id, 'sec:' + s.id), 'sec:' + s.id, 8);
    });
    const x = 428, w = 1148, bw = 530, bx = x + w - 18 - bw;
    D.panel(cv, x, 44, w, 468, cur.name());
    keysOf(cur, p).forEach((key, i) => {
        const y = 98 + i * 51.5, m = y + 25;
        if (i) cv.fillRect(x + 18, y, w - 36, 1, C.line);
        const label = (s, max) => D.text(cv, s, x + 18, m + 9, 24, C.text, { max });
        if (key === '*version') { label(tr('Version', 'Версия'), 400); D.text(cv, p.version, x + w - 18, m + 9, 24, C.dim, { a: 'right' }); return; }
        if (key === '*link') { label('GitHub', 400); D.text(cv, 'github.com/shakhid/idrive7-apps', x + w - 18, m + 9, 24, C.dim, { a: 'right' }); return; }
        if (key === '*log') {
            label(tr('Log', 'Лог'), 400);
            D.field(cv, { x: x + w - 258, y: m - 20, w: 240, h: 42, value: tr('Open', 'Открыть'), on: p.on('log'), size: 23 });
            cv.target(x + w - 258, m - 20, 240, 42, () => p.openLog('log'), 'log', 6);
            return;
        }
        if (key === '*reset') {
            label(tr('All settings', 'Все настройки'), 540);
            D.pill(cv, bx, m - 20, bw, 42, p.menu.resetText(), p.menu.armed() || p.on('reset'));
            cv.target(bx, m - 20, bw, 42, () => p.menu.reset(), 'reset', 21);
            return;
        }
        const s = p.item(key);
        if (s.type === 'bool') {
            label(p.label(key), w - 150);
            D.toggle(cv, x + w - 82, m - 17, !!p.get(key));
            cv.target(x + 8, y + 3, w - 16, 46, () => p.flip(key), key, 6);
            return;
        }
        label(p.label(key), bx - x - 36);
        if (s.type === 'number') {
            const n = p.number(key), mid = p.auto(key);
            const sw = D.stepper(cv, bx, m - 20, bw, 42, n.value, n.unit, p.on(key + '-1') ? -1 : p.on(key + '1') ? 1 : p.on(key) ? 'mid' : 0);
            cv.target(bx, m - 20, sw, 42, () => p.step(key, -1), key + '-1', 6);
            if (mid) cv.target(bx + sw, m - 20, bw - 2 * sw, 42, () => p.choose(key), key, 6); else p.tap(bx + sw, m - 20, bw - 2 * sw, 42, () => p.choose(key));
            cv.target(bx + bw - sw, m - 20, sw, 42, () => p.step(key, 1), key + '1', 6);
            return;
        }
        D.field(cv, { x: bx, y: m - 20, w: bw, h: 42, value: p.name(key), on: p.on(key), size: 23 });
        cv.target(bx, m - 20, bw, 42, () => p.choose(key), key, 6);
    });
}
/* the first row of a section, for the controller that has just opened it */
function firstRow(p, id) {
    const s = SECTIONS.find((q) => q.id === id), k = s && keysOf(s, p)[0];
    if (!k) return null;
    return k[0] === '*' ? 'log' : p.item(k).type === 'number' ? k + '-1' : k;
}

module.exports = { draw, firstRow, SECTIONS };
