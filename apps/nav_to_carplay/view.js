'use strict';
/*
 * view.js - the status line of the NAV to CarPlay screen, in the car's language. No car or kit code runs here.
 */
function tr(en, ru) {
    let lang = 'en';
    try { lang = require('./kit/i18n').getLanguage(); } catch (e) { /* no kit (tests): English */ }
    return lang === 'ru' ? ru : en;
}

/** the screen's line from the controller's status() (one line since 0.1.5: the last switch is no longer shown) */
function statusLines(st) {
    let line;
    if (!st.on) line = tr('Off', 'Выключено');
    else if (!st.nav && !st.map) line = st.menu ? tr('On: ', 'Включено: ') + tr('MENU held opens Apps', 'удержание MENU открывает Apps') : tr('NAV and MAP both off', 'NAV и MAP обе выключены');
    else line = tr('On: ', 'Включено: ') + [st.nav ? 'NAV' : '', st.map ? 'MAP' : ''].filter(Boolean).join(', ') + tr(' open CarPlay', ' открывают CarPlay') +
        (st.menu ? tr(', MENU held opens Apps', ', удержание MENU открывает Apps') : '');
    return [line];
}

module.exports = { statusLines, tr };
