'use strict';
/*
 * pagesettings.js - the "Settings" page: every setting of the app as a list, in sections. The same settings as on the other pages;
 * one that does nothing now is not in the list, as in the car's own menu.
 */
const D = require('./draw');
const { t } = require('./kit/i18n');
const { tr } = require('./request');
const extras = require('./extras');

const C = D.C;
const SECTIONS = [
    { id: 'arrows', name: () => tr('Arrows', 'Стрелки'), keys: ['color', 'up', 'shift', 'gap', 'scale', 'brightness', 'ghost', 'ghost_brightness', 'clear'], sub: () => tr('colour, place, size', 'цвет, место, размер') },
    { id: 'rows', name: () => tr('Rows', 'Строки'), keys: ['top', 'top_scale', 'top_brightness', 'bottom', 'bottom_scale', 'bottom_brightness', 'layout', 'text_level', 'fuel_room', 'middle_when'], sub: () => tr('what and where', 'что в них и где') },
    { id: 'text', name: () => tr('Text and signs', 'Текст и значки'), keys: ['text_color', 'range_icon', 'frost', 'hold'], sub: (p) => p.name('text_color').toLowerCase() },
    { id: 'fuel', name: () => tr('Fuel', 'Топливо'), keys: ['fuel', 'fuel_look', 'fuel_long', 'fuel_thick', 'fuel_brightness', 'tank'], sub: (p) => (p.get('fuel') ? p.name('fuel_look').toLowerCase() : tr('off', 'выключено')) },
    { id: 'blind', name: () => tr('Blind spot', 'Слепая зона'), keys: ['blind', 'blind_look', 'blind_place', 'blind_scale', 'blind_up', 'blind_shift', 'blind_wide', 'blind_high', 'blind_side', 'blind_apart', 'blind_brightness', 'blind_alert', 'blind_flash', 'blind_clear'],
        sub: (p) => (p.get('blind') ? p.name('blind_look').toLowerCase() : tr('off', 'выключена')) },
    { id: 'lane', name: () => tr('Lane', 'Полоса'), keys: ['lane', 'lane_when', 'lane_up', 'lane_shift', 'lane_scale', 'lane_brightness', 'lane_clear'], sub: (p) => (p.get('lane') ? p.name('lane_when').toLowerCase() : tr('off', 'выключена')) },
    { id: 'doors', name: () => tr('Doors and belts', 'Двери и ремни'), keys: ['doors', 'doors_look', 'doors_up', 'doors_shift', 'doors_scale', 'doors_brightness', 'doors_clear', 'belts', 'belts_up', 'belts_shift', 'belts_scale', 'belts_brightness', 'belts_clear'],
        sub: (p) => (p.get('doors') || p.get('belts') ? tr('on', 'включены') : tr('off', 'выключены')) },
    { id: 'tacho', name: () => tr('Tachometer', 'Тахометр'), keys: ['tacho', 'tacho_look', 'tacho_up', 'tacho_shift', 'tacho_scale', 'tacho_digits', 'tacho_digits_up', 'tacho_brightness', 'tacho_move', 'tacho_fps', 'tacho_clear'],
        sub: (p) => (p.get('tacho') ? p.name('tacho_look') : tr('off', 'выключен')) },
    { id: 'tacho_show', name: () => tr('Tachometer: what', 'Тахометр: что'), keys: ['tacho_gear', 'tacho_gear_scale', 'tacho_mode', 'tacho_mode_scale', 'tacho_peak', 'tacho_power', 'tacho_when', 'tacho_stop'], sub: () => tr('what to show', 'что показывать') },
    { id: 'tacho_engine', name: () => tr('Engine and lights', 'Мотор и лампочки'), keys: ['tacho_engine', 'tacho_max', 'tacho_body', 'tacho_red', 'tacho_cold', 'tacho_lights', 'tacho_light_look', 'tacho_light_tall', 'tacho_shift_at', 'tacho_flash'], sub: () => tr('of the tachometer', 'у тахометра') },
    { id: 'temps', name: () => tr('Oil and coolant', 'Масло и ОЖ'), keys: ['temps_oil', 'temps_coolant', 'temps_hide', 'temps_layout', 'temps_up', 'temps_shift', 'temps_marks', 'temps_scale', 'temps_mark_scale', 'temps_brightness', 'temps_mark_brightness'],
        sub: () => tr('beside the tachometer', 'у тахометра') },
    { id: 'extra', name: () => tr('Extra', 'Дополнительно'), keys: ['extra_on', 'extra_1', 'extra_2', 'extra_3', 'extra_4', 'extra_when', 'extra_layout', 'extra_marks', 'extra_room'],
        sub: (p) => { const n = extras.on(p.app()).length; return !p.get('extra_on') ? tr('off', 'выключено') : n ? tr(n + ' of ' + extras.PLACES.length, n + ' из ' + extras.PLACES.length) : tr('nothing chosen', 'ничего не выбрано'); } },
    { id: 'extra_look', name: () => tr('Extra: size and place', 'Дополнительно: вид'), keys: ['extra_scale', 'extra_mark_scale', 'extra_brightness', 'extra_word_brightness', 'extra_icon_brightness', 'extra_color', 'extra_up', 'extra_shift', 'extra_clear'], sub: () => tr('size, colour, place', 'размер, цвет, место') },
    { id: 'log', name: () => tr('Log', 'Лог'), keys: [], sub: () => tr('recording, to your phone', 'запись, на телефон') },
    { id: 'about', name: () => tr('Language and version', 'Язык и версия'), keys: ['language', '*version', '*link', '*reset'], sub: (p) => p.name('language') + tr(', reset', ', сброс') },
];
const keysOf = (s, p) => s.keys.filter((k) => k[0] === '*' || p.shown(k));

/* the section "Log": the recording, and sending it to the phone */
function log(cv, p, x, w) {
    const m = p.menu, s = m.recording(), x1 = x + 18, W = w - 36, half = (W - 12) / 2;
    D.text(cv, tr('Recording now', 'Запись сейчас'), x1, 138, 25, C.text);
    D.text(cv, s === null ? '' : s < 0 ? tr('off', 'не идёт') : tr('on, ' + s + ' min', 'идёт, ' + s + ' мин'), x + w - 18, 138, 25, s >= 0 && s !== null ? C.ok : C.dim, { a: 'right' });
    cv.fillRect(x1, 162, W, 1, C.line);
    const button = (bx, y, bw, name, line, key, on) => { D.pill(cv, bx, y, bw, 64, t(name), on || p.on(key)); cv.target(bx, y, bw, 64, () => m.log(line), key, 32); };
    button(x1, 186, half, 'Start log recording', 'rec start', 'rec:start', s !== null && s < 0);
    button(x1 + half + 12, 186, half, 'Stop log recording', 'rec stop', 'rec:stop', s !== null && s >= 0);
    button(x1, 266, W, 'Send log to phone', 'share', 'rec:share', false);
    // what came of it, and the address for the phone
    const st = m.status(), lines = D.wrap(cv, st.text, 23, W, 2);
    lines.forEach((l, i) => D.text(cv, l, x1, 378 + i * 32, 23, '#c3cad4'));
    if (st.url) D.text(cv, st.url, x1, 378 + lines.length * 32 + 8, 32, C.light, { bold: true, max: W });
}

function draw(cv, p) {
    const cur = SECTIONS.find((s) => s.id === p.state.section) || SECTIONS[0];
    D.box(cv, 24, 44, 392, 468);
    const dy = Math.min(77, 462 / SECTIONS.length);                       // fifteen sections: closer, a name each
    SECTIONS.forEach((s, i) => {
        const y = 48 + i * dy, on = s === cur;
        if (on) { cv.fillRect(24, y, 392, dy - 3, [239, 43, 45, 56]); cv.fillRect(24, y, 5, dy - 3, '#ef2b2d'); }
        D.text(cv, s.name(), 48, y + (dy > 45 ? dy * 0.43 : dy / 2 + 7), dy > 45 ? 25 : 24, on ? '#ffffff' : '#c3cad4', { bold: on, max: 350 });
        if (dy > 45) D.text(cv, s.sub(p), 48, y + dy * 0.78, 19, C.dim, { max: 350 });
        cv.target(28, y + 2, 384, dy - 7, () => p.open(s.id, 'sec:' + s.id), 'sec:' + s.id, 8);
    });
    const x = 428, w = 1148, bw = 530, bx = x + w - 18 - bw;
    D.panel(cv, x, 44, w, 468, cur.name());
    D.text(cv, cur.sub(p), x + w - 18, 84, 21, C.dim, { a: 'right', max: 500 });
    if (cur.id === 'log') { log(cv, p, x, w); return; }
    const keys = keysOf(cur, p), step = Math.min(51.5, 412 / keys.length), h = Math.min(42, step - 4), up = h / 2;   // a long section: closer rows
    keys.forEach((key, i) => {
        const y = 98 + i * step, m = y + step / 2 - 0.75;
        if (i) cv.fillRect(x + 18, y, w - 36, 1, C.line);
        const label = (s, max) => D.text(cv, s, x + 18, m + 9, 24, C.text, { max });
        if (key === '*version') { label(tr('Version', 'Версия'), 400); D.text(cv, p.version, x + w - 18, m + 9, 24, C.dim, { a: 'right' }); return; }
        if (key === '*link') { label('GitHub', 400); D.text(cv, 'github.com/shakhid/idrive7-apps', x + w - 18, m + 9, 24, C.dim, { a: 'right' }); return; }
        if (key === '*reset') {
            label(tr('All settings', 'Все настройки'), 540);
            D.pill(cv, bx, m - up, bw, h, p.menu.resetText(), p.menu.armed() || p.on('reset'));
            cv.target(bx, m - up, bw, h, () => p.menu.reset(), 'reset', h / 2);
            return;
        }
        const s = p.item(key);
        if (s.type === 'bool') {
            label(p.label(key), w - 150);
            D.toggle(cv, x + w - 82, m - 17, !!p.get(key));
            cv.target(x + 8, y + 2, w - 16, step - 4, () => p.flip(key), key, 6);
            return;
        }
        label(p.label(key), bx - x - 36);
        if (s.type === 'number') {
            const n = p.number(key), mid = p.listed(key);
            const sw = D.stepper(cv, bx, m - up, bw, h, n.value, n.unit, p.on(key + '-1') ? -1 : p.on(key + '1') ? 1 : p.on(key) ? 'mid' : 0);
            cv.target(bx, m - up, sw, h, () => p.step(key, -1), key + '-1', 6);
            if (mid) cv.target(bx + sw, m - up, bw - 2 * sw, h, () => p.choose(key), key, 6); else p.tap(bx + sw, m - up, bw - 2 * sw, h, () => p.choose(key));
            cv.target(bx + bw - sw, m - up, sw, h, () => p.step(key, 1), key + '1', 6);
            return;
        }
        D.field(cv, { x: bx, y: m - up, w: bw, h, value: p.name(key), on: p.on(key), size: 23 });
        cv.target(bx, m - up, bw, h, () => p.choose(key), key, 6);
    });
}
/* the first row of a section, for the controller that has just opened it */
function firstRow(p, id) {
    if (id === 'log') return 'rec:start';
    const s = SECTIONS.find((q) => q.id === id), k = s && keysOf(s, p)[0];
    if (!k) return null;
    return k[0] === '*' ? 'reset' : p.item(k).type === 'number' ? k + '-1' : k;
}

module.exports = { draw, firstRow, SECTIONS };
