'use strict';
/*
 * holds.js - a key or the knob of the controller held does what its setting says: 'apps' (the car's Apps screen),
 * 'carplay' (or 'cpmaps', 'waze', 'google', 'apple', 'cpmusic', 'cpnow', 'cpphone': an app of CarPlay), a screen of BMW's ('sport', 'tyres', 'trip', 'mobile', 'com'), 'next' / 'prev' (a track on or back, tracks.js), or 'none' (default). Without car or kit code (tests run it on a fake clock).
 *
 * Keys (FrontCCU.statusPushButtonsState, found with NAV Probe on the owner's BMW G30): MENU = 1, COM = 4, MEDIA = 5, NAV = 6, MAP = 7.
 * The car opens its own screen on the press itself and does nothing more for a hold, so the action comes on top of that
 * screen, once, while the key is still down. A short press stays the car's own.
 * The knob tilted up, right, down or left (FrontCCU.statusRotaryEncoderState, sent with every turn of the knob too: only
 * a change of the tilt counts). The car acts on a tilt when it is let go, if it was held less than 2 s: that may leave
 * the screen just opened. So the screen is looked at CHECK_MS after the release and asked for once more if it is gone.
 * CarPlay asked for right after a key's press can be lost to the car's own screen (carplay.js), and BMW's map may come late
 * after NAV or MAP: looked at the same way, CHECK_MS after the request.
 * Any other key or movement of the knob ends that: the driver goes elsewhere.
 */
const KEYS = { frontOperationButton1: 'menu', frontOperationButton4: 'com', frontOperationButton5: 'media', frontOperationButton6: 'nav', frontOperationButton7: 'map' };
const TILTS = { NORD: 'up', OST: 'right', SUED: 'down', WEST: 'left' };
const MAPS = ['nav', 'map'];
const PRESSES = ['nav', 'map', 'com', 'media'];       // a short press of these can be the app's (carplay.js): a hold ends it
const DOWN = ['TASTE_KURZ_GEDRUECKT', 'TASTE_LANG_GEDRUECKT'];
const HOLD_MS = 400, TILT_MS = 700, CHECK_MS = 500;
// the HMI's numbers of its screens, found with NAV Probe on a BMW G30. Only the car's own: a Store program's number moves
// when the head unit restarts
const SCREENS = {
    apps: { visibleContext: 20588, focusIndex: 23259, listIndex: 1 },
    // the focus of these three is not known: the app reads it from the car (Auto Drive Mode's screens.js)
    sport: { visibleContext: 21093 },       // Sport Displays
    tyres: { visibleContext: 20398 },
    trip: { visibleContext: 20711 },
    mobile: { visibleContext: 20214 },      // Mobile devices (MY_CAR), found with NAV Probe 0.5.1 on 2026-12-25
    com: { visibleContext: 20003, focusIndex: 0, listIndex: 0 },     // COM menu (as nophone.js opens it)
};
const APPS = SCREENS.apps;
// CarPlay, and an app of it: CarPlayManager.requestProjectedScreen's url (found with NAV Probe 0.5.3 on 2026-12-25: "" as it
// was left, maps: Maps, music: Music, nowplaying: Now Playing, mobilephone: Calls)
// waze:// , comgooglemaps:// and map:// bring that very app (actions.js: seen in the owner's car with his signs)
const CARPLAY = { carplay: '', cpmaps: 'maps:', waze: 'waze://', google: 'comgooglemaps://', apple: 'map://', cpmusic: 'music:', cpnow: 'nowplaying:', cpphone: 'mobilephone:' };
// a track on or back: MediaPlayer.sendButtonEvent's button (tracks.js). No screen: nothing to look at or ask again
const TRACKS = { next: 'ITEM_NEXT', prev: 'ITEM_PREV' };
const isTrack = (a) => Object.prototype.hasOwnProperty.call(TRACKS, a);
const isCarplay = (a) => Object.prototype.hasOwnProperty.call(CARPLAY, a);

/**
 * o: { action(key) -> 'none' | 'carplay' | 'next' | 'prev' | a name of SCREENS, holdMs(tilt) -> ms, setTimeout, clearTimeout,
 *      show(action), ended() when a track's hold that did its action is over (let go, stopped, another key), shown(action) -> true / false / null (not known), or a Promise of it; taken() before the action of a tilt, NAV, MAP, COM or MEDIA }
 */
function createHolds(o) {
    const was = {};
    let timer = null, check = null, held = null;       // held: { key, tilt, action, fired }, what is down now
    let tilt = null, turn = null, push = null;
    const active = (a) => isCarplay(a) || isTrack(a) || Object.prototype.hasOwnProperty.call(SCREENS, a);
    const show = (a) => { Promise.resolve().then(() => o.show(a)).catch(() => { /* refused: the screen stays as it is */ }); };
    // a hold that winds must always end (tracks.js)
    const end = () => { const h = held; held = null; if (h && h.fired && isTrack(h.action) && o.ended) o.ended(); };
    const drop = () => {
        if (timer) { o.clearTimeout(timer); timer = null; }
        if (check) { o.clearTimeout(check.timer); check = null; }
    };
    function look(a) {
        const c = { timer: null };
        check = c;
        c.timer = o.setTimeout(() => {
            Promise.resolve().then(() => o.shown(a)).then((yes) => { if (check === c && yes === false) show(a); }, () => {}).then(() => { if (check === c) check = null; });
        }, CHECK_MS);
    }
    function down(key, isTilt) {
        drop(); end();
        const h = { key, tilt: isTilt, action: o.action(key), fired: false };
        held = h;
        if (!active(h.action)) return;
        timer = o.setTimeout(() => {
            timer = null;
            if (held !== h) return;
            h.fired = true;
            if ((isTilt || PRESSES.indexOf(key) >= 0) && o.taken) o.taken();
            show(h.action);
            if (!isTilt && !isTrack(h.action) && (isCarplay(h.action) || MAPS.indexOf(key) >= 0)) look(h.action);
        }, Number(o.holdMs(isTilt)) || (isTilt ? TILT_MS : HOLD_MS));
    }
    function up(key) {
        if (!held || held.key !== key) return;
        const h = held;
        end();
        if (timer) { o.clearTimeout(timer); timer = null; }
        if (h.fired && h.tilt && !isTrack(h.action)) look(h.action);
    }
    return {
        /** nothing more for what is held now: no action, no second request (the iPhone went away) */
        stop() { drop(); end(); },
        /** FrontCCU.statusPushButtonsState */
        onButtons(v) {
            if (!v || typeof v !== 'object') return;
            Object.keys(v).forEach((b) => {
                if (!/^frontOperationButton/.test(b)) return;
                const is = DOWN.indexOf(v[b]) >= 0;
                if (is === !!was[b]) return;            // the car repeats itself, and says "long" after 2 s
                was[b] = is;
                const key = KEYS[b] || b;
                if (is) down(key, false); else up(key);
            });
        },
        /** FrontCCU.statusRotaryEncoderState */
        onKnob(v) {
            if (!v || typeof v !== 'object') return;
            const d = TILTS[String(v.frontRotaryEncoderDeflection).split('_')[0]] || null;
            const t = v.frontRotaryEncoderOperation, p = v.frontRotaryEncoderPushButton;
            const moved = (turn !== null && t !== turn) || (push !== null && p !== push);
            turn = t === undefined ? null : t; push = p === undefined ? null : p;
            if (d !== tilt) {
                const before = tilt;
                tilt = d;
                if (before) up(before);
                if (d) down(d, true);
            } else if (moved && check) drop();
        },
    };
}

module.exports = { CARPLAY, isCarplay, TRACKS, isTrack, createHolds, KEYS, TILTS, HOLD_MS, TILT_MS, CHECK_MS, APPS, SCREENS };
