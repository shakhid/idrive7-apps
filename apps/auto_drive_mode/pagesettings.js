'use strict';
/*
 * pagesettings.js - the "Settings" page: every setting of the app in sections. The same settings as on the other pages.
 * With the buttons switched off only their switch is left. The section "Log" is a page of its own (pagelog.js).
 */
const D = require('./draw');
const { tr } = require('./view');

const C = D.C;
const SECTIONS = [
    { id: 'mode', name: () => tr('Drive mode', 'Режим движения'), keys: ['enabled', 'low', 'high', 'up', 'down', 'delay', 'manual', 'atStart'] },
    { id: 'keys', name: () => tr('iDrive buttons', 'Кнопки iDrive'), keys: ['*switch', 'navCarplay', 'mapCarplay', 'comPress', 'mediaPress', 'carplaySecond'] },
    { id: 'hold', name: () => tr('Holding the buttons', 'Удержание кнопок'), keys: ['navHold', 'mapHold', 'menu', 'com', 'media', 'menuHold'], buttons: true },
    { id: 'knob', name: () => tr('Joystick', 'Джойстик'), keys: ['knobUp', 'knobDown', 'knobLeft', 'knobRight', 'knobHold', 'windHold'], buttons: true },
    { id: 'phone', name: () => tr('Voice key and iPhone', 'Микрофон и iPhone'), keys: ['voiceKey', 'noPhone', 'noPhoneWhen', '*reset'], buttons: true },
    { id: 'pad', name: () => tr('Touchpad on the knob', 'Сенсор на шайбе'), keys: ['pad', 'when'] },
    { id: 'log', name: () => tr('Log', 'Лог'), keys: [] },
    { id: 'about', name: () => tr('Language and version', 'Язык и версия'), keys: ['language', '*version', '*link'] },
];
/* the sections there are now: those of the settings this app has ("*switch": the switch of the buttons, pages.js) */
function sections(p) {
    const on = p.get(p.sw) === true, has = { mode: p.item('low'), pad: p.item('pad'), log: true, about: true }, buttons = p.item('navCarplay');
    return SECTIONS.filter((s) => (s.id in has ? has[s.id] : buttons) && (on || !s.buttons))
        .map((s) => ({ id: s.id, name: s.name, keys: s.id === 'keys' ? [p.sw].concat(on ? s.keys.slice(1) : []) : s.keys }));
}
function sub(s, p) {
    if (s.id === 'mode') return p.name('low') + ' / ' + p.name('high');
    if (s.id === 'keys') return p.get(p.sw) === true ? tr('on', 'включены') : tr('off, as BMW made them', 'выключены, как у BMW');
    if (s.id === 'hold') return tr('MENU and four more', 'MENU и ещё 4 кнопки');
    if (s.id === 'knob') return tr('four ways, fast-forward', '4 направления, перемотка');
    if (s.id === 'phone') return tr('Siri, no iPhone, reset', 'Siri, без iPhone, сброс');
    if (s.id === 'pad') return p.get('pad') !== true ? tr('off', 'выключен') : p.get('when') === 'always' ? tr('on, always', 'включён, всегда') : tr('on, only in P', 'включён, только в P');
    if (s.id === 'log') return tr('events, to your phone', 'события, на телефон');
    return p.name('language') + ', ' + p.version;
}

function draw(cv, p) {
    const all = sections(p), cur = all.find((s) => s.id === p.section()) || all[0];
    D.box(cv, 24, 44, 392, 468);
    const dy = Math.min(77, 462 / all.length);                       // seven or eight sections: a little closer
    all.forEach((s, i) => {
        const y = 48 + i * dy, on = s === cur;
        if (on) { cv.fillRect(24, y, 392, dy - 3, [239, 43, 45, 56]); cv.fillRect(24, y, 5, dy - 3, '#ef2b2d'); }
        D.text(cv, s.name(), 48, y + dy * 0.43, 25, on ? '#ffffff' : '#c3cad4', { bold: on, max: 350 });
        D.text(cv, sub(s, p), 48, y + dy * 0.78, 19, C.dim, { max: 350 });
        cv.target(28, y + 2, 384, dy - 7, () => p.open(s.id, 'sec:' + s.id), 'sec:' + s.id, 8);
    });
    if (cur.id === 'log') { p.log.draw(cv, p); return; }
    const x = 428, w = 1148, bw = 548, bx = x + w - 18 - bw;
    D.panel(cv, x, 44, w, 468, cur.name());
    cur.keys.forEach((key, i) => {
        const y = 98 + i * 51.5, m = y + 25;
        if (i) cv.fillRect(x + 18, y, w - 36, 1, C.line);
        const label = (s, max, c) => D.text(cv, s, x + 18, m + 9, 24, c || C.text, { max });
        if (key === '*version') { label(tr('Version', 'Версия'), 400); D.text(cv, p.version, x + w - 18, m + 9, 24, C.dim, { a: 'right' }); return; }
        if (key === '*link') { label('GitHub', 400); D.text(cv, 'github.com/shakhid/idrive7-apps', x + w - 18, m + 9, 24, C.dim, { a: 'right' }); return; }
        if (key === '*reset') {
            label(tr('All buttons as BMW made them', 'Все кнопки как у BMW'), 540);
            D.pill(cv, bx, m - 20, bw, 42, p.armed() ? tr('Press again to reset', 'Нажмите ещё раз для сброса') : tr('Reset buttons', 'Сбросить кнопки'), p.armed() || p.on('reset'));
            cv.target(bx, m - 20, bw, 42, () => p.reset(), 'reset', 21);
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
        if (p.numeric(key)) {
            D.stepper(cv, bx, m - 20, bw, 42, p.number(key), p.unit(key), p.on(key + '-1') ? -1 : p.on(key + '1') ? 1 : 0);
            [-1, 1].forEach((d) => cv.target(d < 0 ? bx : bx + bw - 52, m - 20, 52, 42, () => p.step(key, d), key + d, 6));
            // the number itself opens the list: from 30 to 100 km/h is a long way by + (touch only: the knob has the two signs)
            p.tap(bx + 60, m - 20, bw - 120, 42, () => p.choose(key));
            return;
        }
        D.field(cv, { x: bx, y: m - 20, w: bw, h: 42, value: p.name(key), none: p.get(key) === 'none', on: p.on(key), size: 23 });
        cv.target(bx, m - 20, bw, 42, () => p.choose(key), key, 6);
    });
}
/* the first row of a section, for the controller that has just opened it */
function firstRow(p, id) {
    const s = sections(p).find((q) => q.id === id), k = s && s.keys[0];
    if (id === 'log') return 'log:new';
    if (!k || k === '*version') return null;
    return k[0] === '*' ? k.slice(1) : p.numeric(k) ? k + '-1' : k;
}

module.exports = { draw, sections, firstRow, SECTIONS };
