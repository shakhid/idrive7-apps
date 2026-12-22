'use strict';
/*
 * view.js - the status line of the iDrive Buttons screen, in the car's language. No car or kit code runs here.
 */
function tr(en, ru) {
    let lang = 'en';
    try { lang = require('./kit/i18n').getLanguage(); } catch (e) { /* no kit (tests): English */ }
    return lang === 'ru' ? ru : en;
}

/** the screen's line from the controller's status() and the holds that do something (one line since 0.1.5) */
function statusLines(st) {
    if (!st.on) return [tr('Off', 'Выключено')];
    const held = st.held || [], knob = held.some((k) => ['up', 'down', 'left', 'right'].indexOf(k) >= 0);
    const names = ['nav', 'map', 'menu', 'com', 'media'].filter((k) => held.indexOf(k) >= 0).map((k) => k.toUpperCase()).concat(knob ? [tr('joystick', 'джойстик')] : []);
    const parts = [];
    if (st.nav || st.map) parts.push([st.nav ? 'NAV' : '', st.map ? 'MAP' : ''].filter(Boolean).join(', ') + tr(' open CarPlay', ' открывают CarPlay'));
    if (names.length) parts.push(tr('holding: ', 'удержание: ') + names.join(', '));
    return [parts.length ? tr('On: ', 'Включено: ') + parts.join('; ') : tr('NAV and MAP both off', 'NAV и MAP обе выключены')];
}

module.exports = { statusLines, tr };
