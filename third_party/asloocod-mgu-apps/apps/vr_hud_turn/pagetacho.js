'use strict';
/*
 * pagetacho.js - the page "Tachometer": the rev scale of tacho.js, in sections chosen on top of the page: its look and place, the engine and the shift
 * lights, what is shown in it, the oil and coolant temperatures beside it, and the tyre pressures, which are there without the scale too. The picture of the HUD on the left has a close-up of the scale here.
 */
const D = require('./draw');
const hud = require('./hudview');
const { t } = require('./kit/i18n');
const { tr } = require('./request');

const C = D.C;
const SECTIONS = [() => tr('Look and place', 'Вид и место'), () => tr('Engine and lights', 'Мотор и лампочки'), () => tr('What to show', 'Что показывать'), () => tr('Oil and coolant', 'Масло и ОЖ'), () => tr('Tyres', 'Шины')];

/* u: the parts of pagetabs.js */
module.exports = (u) => (cv, p) => {
    const at = SECTIONS[p.state.tacho] ? p.state.tacho : 0, C1 = u.C1, C2 = u.C2;
    u.picture(cv, p, { tacho: at === 3 ? 'temps' : at === 4 ? 'tyres' : 'scale' });
    D.panel(cv, u.PX, 44, u.PW, 468, tr('Tachometer', 'Тахометр'));
    u.corner(cv, p, 'tacho', tr('Show it', 'Показывать'));
    SECTIONS.forEach((name, i) => {
        const x = C1 + i * 173.6, w = 169.6, on = i === at, k = 'part:' + i;
        cv.roundRect(x, 106, w, 44, 6, p.on(k) ? C.sel : on ? '#3a4250' : C.box);
        cv.strokeRoundRect(x, 106, w, 44, 6, on ? 2.5 : 1.2, on ? '#ffffff' : C.edge);
        D.text(cv, name(), x + w / 2, 136, 24, on || p.on(k) ? '#ffffff' : '#c3cad4', { a: 'center', max: w - 16 });
        cv.target(x, 106, w, 44, () => p.part(i), k, 6);
    });
    if (at === 0) {
        const app = p.app();
        u.pale(cv, p, 'tacho_look', (on) => p.values('tacho_look').forEach((v, i) => u.tile(cv, p, 'tacho_look', v[0], C1 + i * 219, 160, 207, 122, t(v[1]), on, (b) => hud.scale(cv, b, app, v[0]))));
        u.column(cv, p, C1, 298, 54, ['tacho_up', 'tacho_shift', 'tacho_scale', 'tacho_digits'], { tacho_digits: tr('Size of numbers', 'Размер цифр') });
        u.column(cv, p, C2, 298, 54, ['tacho_brightness', 'tacho_clear']);
    } else if (at === 1) {
        u.column(cv, p, C1, 176, 62, ['tacho_engine', 'tacho_max', 'tacho_red', 'tacho_cold']);
        u.column(cv, p, C2, 176, 62, ['tacho_lights', 'tacho_light_look', 'tacho_shift_at', 'tacho_flash']);
    } else if (at === 2) {
        u.column(cv, p, C1, 176, 62, ['tacho_gear', 'tacho_mode', 'tacho_peak', 'tacho_power']);
        u.column(cv, p, C2, 176, 62, ['tacho_when', 'tacho_stop']);
    } else if (at === 4) {
        u.column(cv, p, C1, 176, 62, ['tyres_show', 'tyres_temp', 'tyres_target', 'tyres_brightness']);
        u.column(cv, p, C2, 176, 62, ['tyres_scale', 'tyres_up', 'tyres_shift', 'tyres_clear']);
    } else {
        const icons = p.get('temps_marks') === 'icons';
        u.column(cv, p, C1, 168, 57, ['temps_oil', 'temps_coolant', 'temps_hide', 'temps_layout', 'temps_up', 'temps_shift']);
        u.column(cv, p, C2, 168, 57, ['temps_marks', 'temps_scale', 'temps_mark_scale', 'temps_brightness', 'temps_mark_brightness'], { temps_scale: tr('Size of values', 'Размер значений'),
            temps_mark_scale: icons ? tr('Size of icons', 'Размер значков') : tr('Size of words', 'Размер надписей'), temps_brightness: tr('Value brightness', 'Яркость значений'),
            temps_mark_brightness: icons ? tr('Icon brightness', 'Яркость значков') : tr('Word brightness', 'Яркость надписей') });
    }
};
