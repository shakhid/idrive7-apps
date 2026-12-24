'use strict';
/*
 * idrive_buttons - "iDrive Buttons": the controller's NAV and MAP keys open CarPlay (the phone's map: Waze, Google
 * Maps, Apple Maps) instead of BMW's navigation, with or without a route. A key held longer is left to BMW's navigation.
 *
 * Works in the background, started with the car (app.json autostart). It reads the keys (FrontCCU) and CarPlay's
 * screen owner (onScreenChange), and asks CarPlay for the screen (CarPlayManager.requestProjectedScreen, url ""), on the
 * release of a short press, or on the press itself when its hold opens CarPlay too (once more if the car takes its map back at
 * once). What it decides is in logic.js; found with NAV Probe (docs/MAINTAINING.md).
 * Since 0.1.9, a setting (second, off by default): pressed with CarPlay on the screen, the key is BMW's.
 * Since 0.2.0: NAV, MAP, MENU, COM or MEDIA held menuHold ms, or the joystick tilted knobHold ms, opens Apps or CarPlay, each by
 * its own setting (holds.js, the same file as in Auto Drive Mode; HMIControl.requestGraphicalContext).
 * Since 0.2.1 also Sport Displays, Tyres or Trip data (screens.js, the same file too).
 * Since 0.2.2 the keys and BMW's screens are connected first and CarPlay last: a hold for Apps does not wait for the phone.
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const { createController } = require('./logic');
const { createHolds, SCREENS } = require('./holds');
const { createScreens } = require('./screens');
const { createTrace } = require('./trace');
const { statusLines } = require('./view');

const CCU = 'de.bmw.infotainment.controlelements.FrontCCU';
const CP = 'de.bmw.infotainment.a4a.carplay.CarPlayManager';
const HMI = 'de.bmw.infotainment.hmi.hmicontrol.HMIControl';
const HMC = 'de.bmw.infotainment.hmi.hmicontext.HMIContext';
// each hold and its setting
const HOLDS = { nav: 'navHold', map: 'mapHold', menu: 'menu', com: 'com', media: 'media', up: 'knobUp', down: 'knobDown', left: 'knobLeft', right: 'knobRight' };

function background(bg) {
    const { settings, signals, log } = bg;
    let cp = null, hmi = null, hmc = null, listener = null;
    // what older versions saved: a longer MENU time (up to 1500 ms, 0.1.8), checkboxes for MENU (Apps) and for the hold of NAV / MAP
    // (off = CarPlay on the press). The kit keeps saved values as they are
    if (Number(settings.get('menuHold')) > 1000) settings.set('menuHold', '1000');
    if (typeof settings.get('menu') === 'boolean') settings.set('menu', settings.get('menu') ? 'apps' : 'none');
    if (settings.get('hold') === false) {
        ['nav', 'map'].forEach((k) => { if (settings.get(k) !== false) settings.set(k + 'Hold', 'carplay'); });
        settings.set('hold', null);
    }
    // a hold to tell apart from a short press? Not when both open CarPlay
    const holdCounts = (key) => settings.get(key + 'Hold') !== 'carplay';
    const holdAction = (key) => {
        const a = settings.get('enabled') === false ? 'none' : settings.get(HOLDS[key]);
        return a === 'carplay' && (key === 'nav' || key === 'map') && settings.get(key) !== false ? 'none' : a;
    };
    const showScreen = (context) => {
        if (!hmi || !hmi.proxy || typeof signals.call !== 'function') return Promise.reject(new Error('no HMI connection'));
        return signals.call(hmi.proxy, 'requestGraphicalContext', { initiator: 'SPEECH', context }, 3000);
    };
    const askCarplay = () => {
        if (!cp || !cp.proxy || typeof signals.call !== 'function') return Promise.reject(new Error('no CarPlay connection'));
        return signals.call(cp.proxy, 'requestProjectedScreen', { url: '' }, 4000);
    };
    // what followed the last NAV / MAP presses, kept in memory only, and one more try for CarPlay's screen (trace.js)
    const field = (f) => (hmc && hmc.proxy ? hmc.proxy.getValue(f, 1500) : Promise.reject(new Error('no HMIContext')));
    const trace = createTrace({
        now: () => Date.now(), setTimeout,
        read: () => Promise.all([field('currentGraphicalContext'), field('currentActiveApplication').catch(() => null)]).then(([context, app]) => ({ context, app })),
        show: showScreen,
        keep: (key) => settings.get('enabled') !== false && settings.get(key === 'NAV' ? 'nav' : 'map') !== false && settings.get('second') !== true,
        hold: (key) => holdCounts(key.toLowerCase()),
    });
    const ctrl = createController({
        get: (k, key) => (k === 'hold' ? holdCounts(key) : settings.get(k)),
        now: () => Date.now(), setTimeout, clearTimeout,
        request: () => trace.asked(askCarplay()),
        log: (l) => log.info(l),
        changed: () => { if (listener) { try { listener(); } catch (e) { /* the screen is gone */ } } },
    });
    // the car's screens and where the knob stands on them (screens.js): the numbers read from the car are kept in a file
    const screensFile = path.join(bg.dataDir || '.', 'idrive_buttons-screens.json');
    let saved = null;
    try { saved = JSON.parse(fs.readFileSync(screensFile, 'utf8')); } catch (e) { /* nothing read yet */ }
    const screens = createScreens({
        screens: SCREENS, saved, setTimeout,
        wanted: () => Object.keys(HOLDS).map(holdAction),
        read: () => field('currentGraphicalContext'),
        ask: showScreen,
        save: (all) => { try { fs.writeFileSync(screensFile, JSON.stringify(all)); } catch (e) { log.warn('screens: ' + (e && e.message || e)); } },
    });
    // the keys and the joystick held (holds.js)
    let owner = null;                                  // CarPlayManager's screen owner: PROJECTED = CarPlay
    const holds = createHolds({
        action: holdAction,
        holdMs: (tilt) => settings.get(tilt ? 'knobHold' : 'menuHold'),
        setTimeout, clearTimeout,
        show: (action) => (screens.has(action) ? screens.show(action) : askCarplay()),
        shown: (action) => (screens.has(action) ? field('currentGraphicalContext').then((c) => screens.is(action, c))
            : owner === null ? null : owner === 'PROJECTED'),
        // the hold takes the screen: whatever still brings CarPlay back after a NAV / MAP press ends
        taken: () => { trace.taken(); ctrl.taken(); },
    });
    const safe = (name, fn) => (v) => { try { fn(v); } catch (e) { log.warn(name + ': ' + (e && e.message || e)); } };
    settings.onChange(safe('settings', () => screens.watch()));
    log.info('idrive buttons ' + bg.spec.version + ' started');
    // one at a time: the binding takes its set-ups in turn (signals.js)
    Promise.resolve()
        .then(() => signals.watch(CCU, '1', { statusPushButtonsState: safe('keys', (v) => { trace.onButtons(v); holds.onButtons(v); ctrl.onButtons(v); }), statusRotaryEncoderState: safe('knob', holds.onKnob) }, log))
        .then((s) => { if (s && s.error) log.warn('keys: ' + s.error); })
        .then(() => signals.watch(HMI, 'HMI_CID', {}, log))
        .then((s) => { hmi = s; if (s && s.error) log.warn('HMI: ' + s.error); })
        .then(() => signals.watch(HMC, 'HMI_CID', {}, log))
        .then((s) => { hmc = s; screens.watch(); })
        // CarPlay last: nothing else waits for it (it may answer late, or not at all without a phone), as in Auto Drive Mode 0.3.7
        .then(() => signals.watch(CP, 'CarPlayManagerInst1', {}, log))
        .then((s) => {
            cp = s;
            if (s && s.error) { log.warn('CarPlay: ' + s.error); return null; }
            return s && s.proxy && typeof signals.on === 'function' ? signals.on(s.proxy, 'onScreenChange', safe('screen', (v) => { const x = v && typeof v === 'object' ? v.screenOwner : v; if (x === 'NATIVE' || x === 'PROJECTED') owner = x; trace.onScreen(v); ctrl.onScreen(v); }), log) : null;
        })
        .catch((e) => log.warn('start: ' + (e && e.message || e)));
    return { ctrl, trace, held: () => Object.keys(HOLDS).filter((k) => holdAction(k) === 'carplay' || screens.has(holdAction(k))), setListener: (fn) => { listener = fn; } };
}

mgu.run({
    background,
    async start(ctx) {
        const ui = ctx.ui, bgx = ctx.background;
        // written only while the menu is on the screen (and once at the start), as in Auto Drive Mode 0.3.9: a key pressed with the
        // menu closed gives the HMI nothing to do
        const show = (always) => {
            if (!bgx || (always !== true && !ui.isVisible('MAIN'))) return Promise.resolve();
            return ui.text('STATUS', statusLines(Object.assign({ held: bgx.held() }, bgx.ctrl.status()))[0]);
        };
        show(true);
        if (bgx) bgx.setListener(() => show());
        ui.onVisible((name, on) => { if (name === 'MAIN' && on) show(); });
        ctx.settings.onChange(() => show());
    },
});
