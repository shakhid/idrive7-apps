'use strict';
/*
 * actions.js - what a sign opens: CarPlay or an app of it (CarPlayManager.requestProjectedScreen with a url) or a screen of BMW's
 * (HMIControl.requestGraphicalContext by its number), or presses one of the buttons round the knob (KEYS: what the app has for that button, else BMW's own),
 * or a track on or back. No car code here, the calls are given.
 *
 * The urls maps:, music:, nowplaying:, mobilephone: and the screens' numbers were found with NAV Probe on a BMW G30 (as in iDrive
 * Buttons); "maps:" opens the iPhone's own choice of maps, on that car Waze. waze:// and comgooglemaps:// bring that very app (the owner's car,
 * 2026-12-31), and map:// brings Apple Maps: found there by trying six (maps://, maps://?t=m, mapitem://, http(s)://maps.apple.com/ are not it; CarPlay
 * answers NO_ERROR to anything). When CarPlay refuses one of the three, maps: is asked for.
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
    media: { visibleContext: 20032 },       // only when the button MEDIA cannot be pressed
};
const URLS = { waze: 'waze://', google: 'comgooglemaps://', apple: 'map://', cpmaps: 'maps:', cpmusic: 'music:', cpnow: 'nowplaying:', cpphone: 'mobilephone:', carplay: '' };
// a sign for a button: [the button, the screen in its place when the service cannot press it]
const KEYS = { bmenu: ['menu', 'home'], bmap: ['map', 'bmwmap'], bnav: ['nav', 'bmwmap'], bmedia: ['media', 'media'], bcom: ['com', 'com'] };
const TRACKS = ['next', 'prev'];
// [action, its name in English (ru/app_words.py), in Russian]: chosen on the page, so not in app.json
const ACTS = [
    ['waze', 'Waze', 'Waze'], ['google', 'Google Maps', 'Google Maps'], ['apple', 'Apple Maps', 'Apple Maps'],
    ['cpmaps', 'CarPlay maps', 'Карты CarPlay'],
    ['cpmusic', 'CarPlay audio', 'Аудио CarPlay'], ['cpnow', 'CarPlay now playing', 'Сейчас играет CarPlay'], ['cpphone', 'CarPlay calls', 'Вызовы CarPlay'], ['carplay', 'CarPlay', 'CarPlay'],
    ['bmenu', 'MENU button', 'Кнопка MENU'], ['bmap', 'MAP button', 'Кнопка MAP'], ['bnav', 'NAV button', 'Кнопка NAV'], ['bmedia', 'MEDIA button', 'Кнопка MEDIA'], ['bcom', 'COM button', 'Кнопка COM'],
    ['next', 'Next track', 'Следующий трек'], ['prev', 'Previous track', 'Предыдущий трек'],
    ['apps', 'BMW Apps menu', 'Меню Apps BMW'], ['home', 'BMW main menu', 'Главное меню BMW'], ['bmwmap', 'BMW map', 'Карта BMW'],
    ['sport', 'Sport Displays', 'Sport Displays'], ['tyres', 'Tyre pressure', 'Давление в шинах'], ['trip', 'Trip data', 'Данные о поездке'], ['mobile', 'Mobile devices', 'Моб. устройства'], ['com', 'COM menu', 'Меню связи'],
];
const IDS = ACTS.map((a) => a[0]);
const name = (id, tr) => { const a = ACTS.find((x) => x[0] === id); return a ? tr(a[1], a[2]) : String(id); };

/** o: { carplay(url) -> Promise<reply>, screen(name) -> Promise<reply>, phone() -> false: the car says no iPhone,
 *      key(button, screen) -> Promise<reply>, track(name) -> Promise, log(line) } */
function createActions(o) {
    const errOf = (r) => { const e = r && typeof r === 'object' ? (r.RequestProjectedScreenError !== undefined ? r.RequestProjectedScreenError : r.errorCode) : undefined; return e === undefined || ['NO_ERROR', 'OK', 'E_OK', 0].indexOf(e) >= 0 ? null : String(e); };
    const ask = (id, fn) => Promise.resolve().then(fn).then(errOf, (e) => String(e && e.message || e).slice(0, 80)).then((err) => { o.log('sign: ' + id + (err ? ' not opened: ' + err : ' opened')); return !err; });
    return {
        /** what is said while it opens */
        title: (id, tr) => (KEYS[id] || TRACKS.indexOf(id) >= 0 ? name(id, tr) : tr('Opening ', 'Открываю ') + name(id, tr)),
        /** -> Promise: 'ok' | 'phone' (no iPhone) | 'failed' */
        open(id) {
            const did = (ok) => (ok ? 'ok' : 'failed');
            if (KEYS[id]) return ask(id, () => o.key(KEYS[id][0], KEYS[id][1])).then(did);
            if (TRACKS.indexOf(id) >= 0) return ask(id, () => o.track(id)).then(did);
            if (SCREENS[id]) return ask(id, () => o.screen(id)).then(did);
            if (URLS[id] === undefined) return Promise.resolve('failed');
            // asked for without an iPhone CarPlay's window is black (iDrive Buttons, 2026-12-25)
            if (o.phone() === false) { o.log('sign: ' + id + ' not opened: no iPhone'); return Promise.resolve('phone'); }
            return ask(id, () => o.carplay(URLS[id])).then((ok) => (ok || ['waze', 'google', 'apple'].indexOf(id) < 0 ? ok : ask('cpmaps', () => o.carplay(URLS.cpmaps)))).then((ok) => (ok ? 'ok' : 'failed'));
        },
    };
}

module.exports = { createActions, ACTS, IDS, KEYS, SCREENS, name };
