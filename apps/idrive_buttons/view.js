'use strict';
/*
 * view.js - the status line of the iDrive Buttons screen, in the car's language. No car or kit code runs here.
 */
function tr(en, ru) {
    let lang = 'en';
    try { lang = require('./kit/i18n').getLanguage(); } catch (e) { /* no kit (tests): English */ }
    return lang === 'ru' ? ru : en;
}

/** the screen's line: which keys do something of their own (buttons.js assigned()); one line since 0.1.5 */
function statusLines(st) {
    if (!st.on) return [tr('Off', 'Выключено')];
    const names = (list) => {
        const knob = list.some((k) => ['up', 'down', 'left', 'right'].indexOf(k) >= 0);
        return ['nav', 'map', 'menu', 'com', 'media'].filter((k) => list.indexOf(k) >= 0).map((k) => k.toUpperCase())
            .concat(knob ? [tr('joystick', 'джойстик')] : []).join(', ');
    };
    const press = st.press || [], held = st.held || [], parts = [];
    if (press.length) parts.push(tr('press: ', 'нажатие: ') + names(press));
    if (held.length) parts.push(tr('holding: ', 'удержание: ') + names(held));
    return [parts.length ? tr('On: ', 'Включено: ') + parts.join('; ') : tr("All buttons are the car's own", 'Все кнопки как у BMW')];
}

module.exports = { statusLines, tr };
