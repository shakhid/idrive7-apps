'use strict';
/*
 * idrive_buttons - "iDrive Buttons": the controller's NAV and MAP keys open CarPlay (the phone's map: Waze, Google
 * Maps, Apple Maps) instead of BMW's navigation, with or without a route. A key held longer is left to BMW's navigation.
 *
 * Works in the background, started with the car (app.json autostart). It reads the keys (FrontCCU) and CarPlay's
 * screen owner (onScreenChange), and asks CarPlay for the screen (CarPlayManager.requestProjectedScreen, url ""), on the
 * release of a short press, or on the press itself with the setting "hold" off (once more if the car takes its map back at
 * once). What it decides is in logic.js; found with NAV Probe (docs/MAINTAINING.md).
 * Since 0.1.9, a setting (second, off by default): pressed with CarPlay on the screen, the key is BMW's.
 * Since 0.1.6, a setting: MENU held (0.1.7: menuHold ms) opens the car's Apps screen (menu.js; HMIControl.requestGraphicalContext).
 */
const mgu = require('./kit/mgu');
const { createController } = require('./logic');
const { createMenuHold, APPS } = require('./menu');
const { createTrace } = require('./trace');
const { statusLines } = require('./view');

const CCU = 'de.bmw.infotainment.controlelements.FrontCCU';
const CP = 'de.bmw.infotainment.a4a.carplay.CarPlayManager';
const HMI = 'de.bmw.infotainment.hmi.hmicontrol.HMIControl';
const HMC = 'de.bmw.infotainment.hmi.hmicontext.HMIContext';

function background(bg) {
    const { settings, signals, log } = bg;
    let cp = null, hmi = null, hmc = null, listener = null, checkListener = null;
    const showScreen = (context) => {
        if (!hmi || !hmi.proxy || typeof signals.call !== 'function') return Promise.reject(new Error('no HMI connection'));
        return signals.call(hmi.proxy, 'requestGraphicalContext', { initiator: 'SPEECH', context }, 3000);
    };
    // the "NAV/MAP check" screen: what followed the last presses (trace.js), kept in memory only
    const field = (f) => (hmc && hmc.proxy ? hmc.proxy.getValue(f, 1500) : Promise.reject(new Error('no HMIContext')));
    const trace = createTrace({
        now: () => Date.now(), setTimeout,
        read: () => Promise.all([field('currentGraphicalContext'), field('currentActiveApplication').catch(() => null)]).then(([context, app]) => ({ context, app })),
        show: showScreen,
        keep: (key) => settings.get('enabled') !== false && settings.get(key === 'NAV' ? 'nav' : 'map') !== false && settings.get('second') !== true,
        hold: () => settings.get('hold') !== false,
        changed: () => { if (checkListener) checkListener(); },
    });
    const ctrl = createController({
        get: (k) => settings.get(k),
        now: () => Date.now(), setTimeout, clearTimeout,
        request: () => {
            if (!cp || !cp.proxy || typeof signals.call !== 'function') return Promise.reject(new Error('no CarPlay connection'));
            return trace.asked(signals.call(cp.proxy, 'requestProjectedScreen', { url: '' }, 4000));
        },
        log: (l) => log.info(l),
        changed: () => { if (listener) { try { listener(); } catch (e) { /* the screen is gone */ } } },
    });
    // up to 0.1.8 the MENU hold time went to 1500 ms: a longer saved time becomes the longest on offer (the kit keeps saved values as they are)
    if (Number(settings.get('menuHold')) > 1000) settings.set('menuHold', '1000');
    const menu = createMenuHold({
        get: (k) => settings.get(k), holdMs: () => settings.get('menuHold'), setTimeout, clearTimeout,
        request: () => showScreen(APPS),
        log: (l) => log.info(l),
    });
    const safe = (name, fn) => (v) => { try { fn(v); } catch (e) { log.warn(name + ': ' + (e && e.message || e)); } };
    log.info('idrive buttons ' + bg.spec.version + ' started');
    // one at a time: the binding takes its set-ups in turn (signals.js)
    Promise.resolve()
        .then(() => signals.watch(CP, 'CarPlayManagerInst1', {}, log))
        .then((s) => {
            cp = s;
            if (s && s.error) { log.warn('CarPlay: ' + s.error); return null; }
            return s && s.proxy && typeof signals.on === 'function' ? signals.on(s.proxy, 'onScreenChange', safe('screen', (v) => { trace.onScreen(v); ctrl.onScreen(v); }), log) : null;
        })
        .then(() => signals.watch(CCU, '1', { statusPushButtonsState: safe('keys', (v) => { trace.onButtons(v); menu.onButtons(v); ctrl.onButtons(v); }) }, log))
        .then((s) => { if (s && s.error) log.warn('keys: ' + s.error); })
        .then(() => signals.watch(HMI, 'HMI_CID', {}, log))
        .then((s) => { hmi = s; if (s && s.error) log.warn('HMI: ' + s.error); })
        .then(() => signals.watch(HMC, 'HMI_CID', {}, log))
        .then((s) => { hmc = s; })
        .catch((e) => log.warn('start: ' + (e && e.message || e)));
    return { ctrl, trace, setCheckListener: (fn) => { checkListener = fn; }, menuOn: () => settings.get('menu') === true, setListener: (fn) => { listener = fn; } };
}

mgu.run({
    background,
    async start(ctx) {
        const ui = ctx.ui, bgx = ctx.background;
        const show = () => {
            if (!bgx) return Promise.resolve();
            return ui.text('STATUS', statusLines(Object.assign({ menu: bgx.menuOn() }, bgx.ctrl.status()))[0]);
        };
        show();
        if (bgx) bgx.setListener(show);
        ctx.settings.onChange(() => show());
        const check = () => {
            if (!bgx || !ui.isVisible('CHECK')) return;
            [ctx.spec && ctx.spec.version ? 'v' + ctx.spec.version : ''].concat(bgx.trace.rows()).forEach((t, i) => ui.text('CHECK_' + i, t));
        };
        ui.onClick('BTN_CHECK', () => ui.open('CHECK'));
        ui.onVisible((name, on) => { if (name === 'CHECK' && on) check(); });
        if (bgx) bgx.setCheckListener(check);
    },
});
