'use strict';
/*
 * view.js - the status lines of the NAV to CarPlay screen, in the car's language. No car or kit code runs here.
 */
function tr(en, ru) {
    let lang = 'en';
    try { lang = require('./kit/i18n').getLanguage(); } catch (e) { /* no kit (tests): English */ }
    return lang === 'ru' ? ru : en;
}
const two = (n) => (n < 10 ? '0' : '') + n;
const hhmm = (t) => { const d = new Date(t); return two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()); };

/** the two lines of the screen from the controller's status() */
function statusLines(st) {
    let line;
    if (!st.on) line = tr('Off', 'Выключено');
    else if (!st.nav && !st.map) line = tr('NAV and MAP both off', 'NAV и MAP обе выключены');
    else line = tr('On: ', 'Включено: ') + [st.nav ? 'NAV' : '', st.map ? 'MAP' : ''].filter(Boolean).join(', ') + tr(' open CarPlay', ' открывают CarPlay');
    let last = tr('Last switch: none yet', 'Последнее переключение: ещё не было');
    if (st.last) {
        const k = st.last.key === 'map' ? 'MAP' : 'NAV';
        const what = { ok: tr('CarPlay opened', 'открыт CarPlay'), shown: tr('CarPlay was already on screen', 'CarPlay уже был на экране'),
            refused: tr('CarPlay refused', 'CarPlay отказал') + (st.error ? ': ' + st.error : ''), error: tr('error', 'ошибка') + (st.error ? ': ' + st.error : '') }[st.last.result];
        const shown = st.last.open && st.last.open !== 'last' ? ' (' + st.last.open + ')' : '';
        last = tr('Last switch: ', 'Последнее переключение: ') + hhmm(st.last.at) + ', ' + k + shown + ', ' + what;
    }
    return [line, last];
}

module.exports = { statusLines, tr };
