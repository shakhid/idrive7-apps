'use strict';
/*
 * auto_drive_mode - "Auto Drive Mode" for a BMW plug-in hybrid with an MGU (iDrive 7): the driving mode by speed, for
 * example Hybrid at low speed and Sport Individual above 30 km/h. The settings are the app's screen; the work is
 * done in the background, started with the car (app.json autostart), with or without the screen opened.
 *
 * It reads the speed, the driving mode and the car's state, and asks for a mode the way the car's own switch does
 * (de.bmw.infotainment.drivingexcitement.FES fesVehicleDynamicSwitchHMI, as eDrive's Battery Control does). Nothing
 * runs while the car is not drive-ready: only the passive subscriptions, no timers, no reading of its own, so it
 * does not keep the car awake. What it decides is in logic.js. The app writes no log of its own: the screen's two lines
 * (the mode and the last switch) are all it shows; the kit's own log stays as it is (a line at exit, errors).
 *
 * "NAV opens CarPlay" / "MAP opens CarPlay" (settings navCarplay, mapCarplay, each off by default = BMW's own): the same
 * as the iDrive Buttons app (carplay.js, a copy of apps/idrive_buttons/logic.js). A short press of a key switched on asks CarPlay for its screen (CarPlayManager.requestProjectedScreen,
 * url "") when it is let go, after the carplayDelay setting (0 by default); a key held 0.7 s or longer is left to BMW.
 * navHold / mapHold: what a hold of the key does. 'bmw' (default): as above; 'apps': the Apps screen (holds.js); 'carplay':
 * CarPlay, for a key that opens CarPlay anyway on the press itself.
 * "Second press of NAV/MAP opens BMW map" (carplaySecond, off by default): pressed with CarPlay on the screen, the key is BMW's.
 * MENU, COM, MEDIA, NAV or MAP held menuHold ms, or the knob tilted knobHold ms, opens Apps or CarPlay, each by its own setting
 * (menu, com, media, knobUp, knobDown, knobLeft, knobRight; "Nothing" by default): holds.js.
 */
const mgu = require('./kit/mgu');
const { createController } = require('./logic');
const { watchState } = require('./vehiclestate');
const { statusLines, request } = require('./view');
const carplay = require('./carplay');
const { createHolds, APPS } = require('./holds');
const { createTrace } = require('./trace');

const FES = 'de.bmw.infotainment.drivingexcitement.FES';
const V2 = 'de.bmw.infotainment.vehicle.Vehicle2';
const CCU = 'de.bmw.infotainment.controlelements.FrontCCU';
const CP = 'de.bmw.infotainment.a4a.carplay.CarPlayManager';
const HMI = 'de.bmw.infotainment.hmi.hmicontrol.HMIControl';
const HMC = 'de.bmw.infotainment.hmi.hmicontext.HMIContext';
const HOLDS = { menu: 'menu', com: 'com', media: 'media', up: 'knobUp', down: 'knobDown', left: 'knobLeft', right: 'knobRight' };

function background(bg) {
    const { settings, signals } = bg;
    /* no log: nothing of the app's own is written, neither to the file nor to the system log (the kit's log is not used) */
    const log = { error() {}, warn() {}, info() {}, debug() {} };
    let fes = null, listener = null;
    const ctrl = createController({
        get: (k) => settings.get(k),
        now: () => Date.now(), setTimeout, clearTimeout,
        send: (mode) => {
            if (!fes || !fes.proxy || typeof signals.set !== 'function') return Promise.reject(new Error('no FES proxy'));
            return signals.set(fes.proxy, 'fesVehicleDynamicSwitchHMI', request(mode), 4000);
        },
        log: (line) => log.info(line),
        changed: () => { if (listener) { try { listener(); } catch (e) { /* the screen is gone */ } } },
    });
    let cp = null, hmi = null, hmc = null;
    // up to 0.2.7 the MENU hold time went to 1500 ms: a longer saved time becomes the longest on offer (the kit keeps saved values as they are)
    if (Number(settings.get('menuHold')) > 1000) settings.set('menuHold', '1000');
    // up to 0.3.0 "menu" was a checkbox for Apps
    if (typeof settings.get('menu') === 'boolean') settings.set('menu', settings.get('menu') ? 'apps' : 'none');
    const showScreen = (context) => {
        if (!hmi || !hmi.proxy || typeof signals.call !== 'function') return Promise.reject(new Error('no HMI connection'));
        return signals.call(hmi.proxy, 'requestGraphicalContext', { initiator: 'SPEECH', context }, 3000);
    };
    const askCarplay = () => {
        if (!cp || !cp.proxy || typeof signals.call !== 'function') return Promise.reject(new Error('no CarPlay connection'));
        return signals.call(cp.proxy, 'requestProjectedScreen', { url: '' }, 4000);
    };
    // up to 0.3.1 one checkbox (carplayHold) for both keys: off = CarPlay on the press, now 'carplay' for each key that opens CarPlay
    if (settings.get('carplayHold') === false) {
        ['nav', 'map'].forEach((k) => { if (settings.get(k + 'Carplay') === true) settings.set(k + 'Hold', 'carplay'); });
        settings.set('carplayHold', null);
    }
    // a hold to tell apart from a short press? Not when both open CarPlay
    const holdCounts = (key) => settings.get(key + 'Hold') !== 'carplay';
    // the "NAV/MAP check" screen: what followed the last presses (trace.js), kept in memory only
    let checkListener = null;
    const field = (f) => (hmc && hmc.proxy ? hmc.proxy.getValue(f, 1500) : Promise.reject(new Error('no HMIContext')));
    const trace = createTrace({
        now: () => Date.now(), setTimeout,
        read: () => Promise.all([field('currentGraphicalContext'), field('currentActiveApplication').catch(() => null)]).then(([context, app]) => ({ context, app })),
        show: showScreen,
        keep: (key) => settings.get(key === 'NAV' ? 'navCarplay' : 'mapCarplay') === true && settings.get('carplaySecond') !== true,
        hold: (key) => holdCounts(key.toLowerCase()),
        changed: () => { if (checkListener) checkListener(); },
    });
    // NAV / MAP -> CarPlay: each key by its own setting (navCarplay, mapCarplay; off = BMW's own), its own delay (carplayDelay)
    const keys = carplay.createController({
        get: (k, key) => (k === 'nav' ? settings.get('navCarplay') === true : k === 'map' ? settings.get('mapCarplay') === true
            : k === 'hold' ? holdCounts(key) : k === 'second' ? settings.get('carplaySecond') === true : k === 'delay' ? Number(settings.get('carplayDelay')) || 0 : true),
        now: () => Date.now(), setTimeout, clearTimeout,
        request: () => trace.asked(askCarplay()),
    });
    // the keys and the knob held (holds.js), apart from "Enabled" like NAV / MAP
    let owner = null;                                  // CarPlayManager's screen owner: PROJECTED = CarPlay
    const holds = createHolds({
        action: (key) => (key !== 'nav' && key !== 'map' ? settings.get(HOLDS[key])
            : settings.get(key + 'Hold') === 'carplay' && settings.get(key + 'Carplay') === true ? 'none' : settings.get(key + 'Hold')),
        holdMs: (tilt) => settings.get(tilt ? 'knobHold' : 'menuHold'),
        setTimeout, clearTimeout,
        show: (action) => (action === 'apps' ? showScreen(APPS) : askCarplay()),
        shown: (action) => (action === 'apps' ? field('currentGraphicalContext').then((c) => (c && c.visibleContext !== undefined ? Number(c.visibleContext) === APPS.visibleContext : null))
            : owner === null ? null : owner === 'PROJECTED'),
        // the hold takes the screen: whatever still brings CarPlay back after a NAV / MAP press ends
        taken: () => { trace.taken(); keys.taken(); },
    });
    const safe = (name, fn) => (v) => { try { fn(v); } catch (e) { log.warn(name + ': ' + (e && e.message || e)); } };
    log.info('auto drive mode ' + bg.spec.version + ': ' + JSON.stringify({ low: settings.get('low'), high: settings.get('high'),
        up: settings.get('up'), down: settings.get('down'), delay: settings.get('delay'), manual: settings.get('manual'), atStart: settings.get('atStart') }));
    settings.onChange(safe('settings', () => ctrl.reload()));
    // one at a time: the binding takes its set-ups in turn (signals.js)
    Promise.resolve()
        .then(() => signals.watch(V2, '1', { statusCarSpeed2: safe('speed', ctrl.onSpeed) }, log))
        .then(() => signals.watch(FES, '1', { statusFESVehicleDynamicSwitchHMI: safe('mode', ctrl.onMode) }, log))
        .then((s) => { fes = s; if (s && s.error) log.warn('driving mode: ' + s.error); })
        .then(() => watchState(signals, log, safe('state', ctrl.onState)))
        .then(() => signals.watch(CP, 'CarPlayManagerInst1', {}, log))
        .then((s) => {
            cp = s;
            return s && s.proxy && !s.error && typeof signals.on === 'function' ? signals.on(s.proxy, 'onScreenChange', safe('screen', (v) => { const x = v && typeof v === 'object' ? v.screenOwner : v; if (x === 'NATIVE' || x === 'PROJECTED') owner = x; trace.onScreen(v); keys.onScreen(v); }), log) : null;
        })
        .then(() => signals.watch(CCU, '1', { statusPushButtonsState: safe('keys', (v) => { trace.onButtons(v); holds.onButtons(v); keys.onButtons(v); }), statusRotaryEncoderState: safe('knob', holds.onKnob) }, log))
        .then(() => signals.watch(HMI, 'HMI_CID', {}, log))
        .then((s) => { hmi = s; })
        .then(() => signals.watch(HMC, 'HMI_CID', {}, log))
        .then((s) => { hmc = s; })
        .catch((e) => log.warn('start: ' + (e && e.message || e)));
    return { ctrl, keys, trace, setListener: (fn) => { listener = fn; }, setCheckListener: (fn) => { checkListener = fn; } };
}

mgu.run({
    background,
    async start(ctx) {
        const ui = ctx.ui;
        const bgx = ctx.background;
        const show = () => {
            if (!bgx) return Promise.resolve();
            const lines = statusLines(bgx.ctrl.status());
            return Promise.all([ui.text('STATUS', lines[0]), ui.text('LAST', lines[1])]);
        };
        show();
        if (bgx) bgx.setListener(show);
        const check = () => {
            if (!bgx || !ui.isVisible('CHECK')) return;
            [ctx.spec && ctx.spec.version ? 'v' + ctx.spec.version : ''].concat(bgx.trace.rows()).forEach((t, i) => ui.text('CHECK_' + i, t));
        };
        ui.onClick('BTN_CHECK', () => ui.open('CHECK'));
        ui.onVisible((name, on) => { if (name === 'CHECK' && on) check(); });
        if (bgx) bgx.setCheckListener(check);
    },
});

