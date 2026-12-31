'use strict';
/*
 * actions.js - what a sign opens: CarPlay or an app of it (CarPlayManager.requestProjectedScreen with a url) or a screen of BMW's
 * (HMIControl.requestGraphicalContext by its number). No car code here, main.js gives the two calls.
 *
 * The urls maps:, music:, nowplaying:, mobilephone: and the screens' numbers were found with NAV Probe on a BMW G30 (as in iDrive
 * Buttons); "maps:" opens the iPhone's own choice of maps, on that car Waze. waze:// and comgooglemaps:// bring that very app (the owner's car,
 * 2026-12-31). https://maps.apple.com/ opened nothing there, and CarPlay
 * answers NO_ERROR to anything: so each sign for Apple Maps tries the next of APPLE and its number is shown, until the car tells which one works. When CarPlay refuses one, maps: is asked for.
 */
const SCREENS = {
    apps: { visibleContext: 20588, focusIndex: 23259, listIndex: 1 },
    bmwmap: { visibleContext: 20027 },      // the focus of the ones without it is read from the car (screens.js)
    home: { visibleContext: 20000, focusIndex: 0, listIndex: 0 },
    sport: { visibleContext: 21093 },
    tyres: { visibleContext: 20398 },
    trip: { visibleContext: 20711 },
    mobile: { visibleContext: 20214 },
    com: { visibleContext: 20003, focusIndex: 0, listIndex: 0 },
};
const APPLE = ['maps://', 'maps://?t=m', 'map://', 'mapitem://', 'http://maps.apple.com/?t=m', 'com.apple.Maps://'];
const URLS = { waze: 'waze://', google: 'comgooglemaps://', apple: APPLE[0], cpmaps: 'maps:', cpmusic: 'music:', cpnow: 'nowplaying:', cpphone: 'mobilephone:', carplay: '' };
// [action, its name in English (ru/app_words.py), in Russian]: chosen on the page, so not in app.json
const ACTS = [
    ['waze', 'Waze', 'Waze'], ['google', 'Google Maps', 'Google Maps'], ['apple', 'Apple Maps', 'Apple Maps'],
    ['cpmaps', 'CarPlay maps', 'Карты CarPlay'],
    ['cpmusic', 'CarPlay audio', 'Аудио CarPlay'], ['cpnow', 'CarPlay now playing', 'Сейчас играет CarPlay'], ['cpphone', 'CarPlay calls', 'Вызовы CarPlay'], ['carplay', 'CarPlay', 'CarPlay'],
    ['apps', 'BMW Apps menu', 'Меню Apps BMW'], ['home', 'BMW main menu', 'Главное меню BMW'], ['bmwmap', 'BMW map', 'Карта BMW'],
    ['sport', 'Sport Displays', 'Sport Displays'], ['tyres', 'Tyre pressure', 'Давление в шинах'], ['trip', 'Trip data', 'Данные о поездке'], ['mobile', 'Mobile devices', 'Моб. устройства'], ['com', 'COM menu', 'Меню связи'],
];
const IDS = ACTS.map((a) => a[0]);
const name = (id, tr) => { const a = ACTS.find((x) => x[0] === id); return a ? tr(a[1], a[2]) : String(id); };

/** o: { carplay(url) -> Promise<reply>, screen(name) -> Promise<reply>, phone() -> false: the car says no iPhone, log(line) } */
function createActions(o) {
    const errOf = (r) => { const e = r && typeof r === 'object' ? (r.RequestProjectedScreenError !== undefined ? r.RequestProjectedScreenError : r.errorCode) : undefined; return e === undefined || ['NO_ERROR', 'OK', 'E_OK', 0].indexOf(e) >= 0 ? null : String(e); };
    const ask = (id, fn) => Promise.resolve().then(fn).then(errOf, (e) => String(e && e.message || e).slice(0, 80)).then((err) => { o.log('sign: ' + id + (err ? ' not opened: ' + err : ' opened')); return !err; });
    let way = 0;
    return {
        /** what is said while it opens */
        title: (id, tr) => (id === 'apple' ? tr('Apple Maps, way ', 'Apple Maps, способ ') + (way + 1) + tr(' of ', ' из ') + APPLE.length : tr('Opening ', 'Открываю ') + name(id, tr)),
        /** -> Promise: 'ok' | 'phone' (no iPhone) | 'failed' */
        open(id) {
            if (SCREENS[id]) return ask(id, () => o.screen(id)).then((ok) => (ok ? 'ok' : 'failed'));
            if (URLS[id] === undefined) return Promise.resolve('failed');
            // asked for without an iPhone CarPlay's window is black (iDrive Buttons, 2026-12-25)
            if (o.phone() === false) { o.log('sign: ' + id + ' not opened: no iPhone'); return Promise.resolve('phone'); }
            const url = id === 'apple' ? APPLE[way] : URLS[id];
            if (id === 'apple') { o.log('sign: apple way ' + (way + 1) + ' ' + url); way = (way + 1) % APPLE.length; }
            return ask(id, () => o.carplay(url)).then((ok) => (ok || ['waze', 'google', 'apple'].indexOf(id) < 0 ? ok : ask('cpmaps', () => o.carplay(URLS.cpmaps)))).then((ok) => (ok ? 'ok' : 'failed'));
        },
    };
}

module.exports = { createActions, ACTS, IDS, SCREENS, APPLE, name };
