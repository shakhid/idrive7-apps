'use strict';
/*
 * view.js - the two status lines of the Auto Drive Mode screen, in the car's language, and the request the car is
 * sent for a mode. No car or kit code runs here, so tests can load it.
 */

/* the car's language: Russian text when the head unit is in Russian, English otherwise */
function tr(en, ru) {
    let lang = 'en';
    try { lang = require('./kit/i18n').getLanguage(); } catch (e) { /* no kit (tests): English */ }
    return lang === 'ru' ? ru : en;
}

const NAMES = { PHEV_HYBRID_STANDARD: 'Hybrid', PHEV_HYBRID_ECO: 'Hybrid Eco Pro', PHEV_HYBRID_COMFORT: 'Hybrid Comfort',
    PHEV_ELECTRIC_STANDARD: 'Electric', PHEV_ELECTRIC_INDIVIDUAL: 'Electric Individual', PHEV_BATTERYCONTROL: 'Battery Control',
    PHEV_SPORT_STANDARD: 'Sport', PHEV_SPORT_INDIVIDUAL: 'Sport Individual', PHEV_SPORT_PLUS: 'Sport Plus / XtraBoost',
    ECO_PRO_EFFICIENT: 'Eco Pro', ECO_PRO_PLUS: 'Eco Pro Plus', ECO_PRO_INDIVIDUAL: 'Eco Pro Individual', COMFORT: 'Comfort', COMFORT_PLUS: 'Comfort Plus',
    COMFORT_INDIVIDUAL: 'Comfort Individual', ADAPTIVE: 'Adaptive', SPORT_DYNAMIC: 'Sport', SPORT_INDIVIDUAL: 'Sport Individual', SPORT_EXPERT: 'Sport Plus' };
/* the mode names are the car's own English ones in both languages */
const nameOf = (m) => NAMES[m] || String(m);

/* the two lines of the screen from the controller's status() */
function statusLines(st) {
    let line;
    if (!st.on) line = tr('Off', 'Выключено');
    else if (st.state === undefined || st.state < 10) line = tr('Waiting for the car to start', 'Ждёт запуска машины');
    else if (st.mode === undefined) line = tr('Waiting for the driving mode', 'Ждёт режим движения');
    else if (st.missing) line = tr('This car has no ', 'У этой машины нет режима ') + nameOf(st.missing) + tr(': choose another', ': выберите другой');
    else {
        line = tr('Mode: ', 'Режим: ') + nameOf(st.mode) + (st.speed === null ? '' : ', ' + st.speed + tr(' km/h', ' км/ч'));
        if (st.manual) line += tr('. Your choice, left alone', '. Ваш выбор, не трогает');
    }
    let last = '';
    const l = st.last;
    if (l) {
        const at = l.speed === null ? '' : tr(' at ', ' при ') + l.speed + tr(' km/h', ' км/ч');
        if (l.kind === 'switched') last = tr('Last: ', 'Последнее: ') + nameOf(l.mode) + at;
        else if (l.kind === 'manual') last = tr('Last: you chose ', 'Последнее: вы выбрали ') + nameOf(l.mode);
        else if (l.kind === 'failed') last = tr('Last: the car did not take ', 'Последнее: машина не приняла ') + nameOf(l.mode);
    }
    return [line, last];
}

/* what the car is asked: the car's own switch for a mode (batterycontrol.js of idrive7-apps) */
const request = (mode) => ({
    operationTargetModeDrivingExperience: mode,
    operationSetupStartUpModusDrivingExperience: 'SIGNAL_UNBEFUELLT',
    operationUpdateTargetModusDrivingExperience: 3,
});

module.exports = { statusLines, request, nameOf, NAMES, tr };
