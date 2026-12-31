'use strict';
/*
 * view.js - the status line of the car's own menu, in its language. No car or kit code runs here.
 */
function tr(en, ru) {
    let lang = 'en';
    try { lang = require('./kit/i18n').getLanguage(); } catch (e) { /* no kit (tests): English */ }
    return lang === 'ru' ? ru : en;
}

/** st: { enabled, always, on } -> the line */
function statusLine(st) {
    if (!st.enabled) return tr('Off', 'Выключено');
    if (st.on) return st.always ? tr('Works now', 'Сейчас работает') : tr('Works now (P)', 'Сейчас работает (P)');
    return tr('Waits for P', 'Ждёт P');
}

module.exports = { statusLine, tr };
