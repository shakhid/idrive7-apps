'use strict';
/*
 * idrive_buttons - "iDrive Buttons": the controller's NAV, MAP, COM and MEDIA keys, pressed or held, MENU held and the knob
 * held open CarPlay (or one of its apps) or a screen of the car instead of, or on top of, the car's own.
 *
 * Works in the background, started with the car (app.json autostart). What the keys do is in buttons.js, the same file as in
 * Auto Drive Mode ("iDrive button assignment"); this file connects it to the car and draws the menu. Found with NAV Probe
 * (docs/MAINTAINING.md). On a fresh install a short press of NAV or MAP opens CarPlay; "Enabled" off: the keys are the car's.
 * Since 0.2.3 as Auto Drive Mode 0.4.5, with iDrive Buttons Service installed along (release/extra_components.json "requires").
 */
const mgu = require('./kit/mgu');
const { createButtons, wireReset } = require('./buttons');
const { statusLines } = require('./view');

const CCU = 'de.bmw.infotainment.controlelements.FrontCCU';
const CP = 'de.bmw.infotainment.a4a.carplay.CarPlayManager';
const HMI = 'de.bmw.infotainment.hmi.hmicontrol.HMIControl';
const HMC = 'de.bmw.infotainment.hmi.hmicontext.HMIContext';
// the settings "Reset buttons" puts back to the car's own (all but "Enabled")
const KEY_ROWS = ['navCarplay', 'mapCarplay', 'comPress', 'mediaPress', 'carplaySecond', 'navHold', 'mapHold', 'menu', 'com', 'media', 'menuHold',
    'knobUp', 'knobDown', 'knobLeft', 'knobRight', 'knobHold', 'noPhone', 'noPhoneWhen'];

/* what 0.2.2 and older saved, under today's names (the kit keeps saved values as they are) */
function upgrade(settings) {
    // up to 0.1.9 one checkbox (hold) for both keys: off = CarPlay on the press
    if (settings.get('hold') === false) {
        ['nav', 'map'].forEach((k) => { if (settings.get(k) !== false) settings.set(k + 'Hold', 'carplay'); });
        settings.set('hold', null);
    }
    // up to 0.2.2 "NAV opens CarPlay" and "MAP opens CarPlay" were checkboxes, and "second press" had another name
    ['nav', 'map'].forEach((k) => {
        if (typeof settings.get(k) !== 'boolean') return;
        settings.set(k + 'Carplay', settings.get(k) ? 'carplay' : 'bmw');
        settings.set(k, null);
    });
    if (typeof settings.get('second') === 'boolean') { settings.set('carplaySecond', settings.get('second')); settings.set('second', null); }
}

function background(bg) {
    const { settings, signals, log } = bg;
    const on = () => settings.get('enabled') !== false;
    const isUp = (s) => { try { return !!(s.proxy.isAvailable ? s.proxy.isAvailable() : s.available); } catch (e) { return false; } };
    upgrade(settings);
    const buttons = createButtons({
        settings, signals, spec: bg.spec, log, dataDir: bg.dataDir, screensName: 'idrive_buttons-screens.json',
        on, rows: KEY_ROWS, isUp,
    });
    const safe = (name, fn) => (v) => { try { fn(v); } catch (e) { log.warn(name + ': ' + (e && e.message || e)); } };
    const failed = (name, s) => { if (s && s.error) log.warn(name + ': ' + s.error); return s; };
    settings.onChange(safe('settings', () => buttons.watchScreens()));
    log.info('idrive buttons ' + bg.spec.version + ' started');
    // one at a time: the binding takes its set-ups in turn (signals.js)
    Promise.resolve()
        .then(() => signals.watch(CCU, '1', { statusPushButtonsState: safe('keys', buttons.onButtons), statusRotaryEncoderState: safe('knob', buttons.onKnob) }, log))
        .then((s) => failed('keys', s))
        .then(() => signals.watch(HMI, 'HMI_CID', {}, log))
        .then((s) => buttons.use({ hmi: failed('HMI', s) }))
        .then(() => signals.watch(HMC, 'HMI_CID', { currentGraphicalContext: buttons.onFront }, log))
        // the gate for iDrive Buttons Service from here on: a screen of the car on a press does not wait for CarPlay
        .then((s) => { buttons.use({ hmc: s }); buttons.watchScreens(); buttons.startGate(); })
        // CarPlay last: nothing else waits for it (it may answer late, or not at all without a phone), as in Auto Drive Mode
        .then(() => signals.watch(CP, 'CarPlayManagerInst1', { entryButtonSetup: safe('iPhone signal', buttons.onSetup) }, log))
        .then((s) => {
            buttons.use({ cp: failed('CarPlay', s) });
            return s && s.proxy && !s.error && typeof signals.on === 'function' ? signals.on(s.proxy, 'onScreenChange', safe('screen', buttons.onScreen), log) : null;
        })
        .catch((e) => log.warn('start: ' + (e && e.message || e)));
    return { buttons, on, keys: buttons.keys, trace: buttons.trace };
}

mgu.run({
    background,
    async start(ctx) {
        const ui = ctx.ui, bgx = ctx.background;
        // written only while the menu is on the screen (and once at the start), and not while a drop-down covers it: as in
        // Auto Drive Mode (the HMI went black once with one open, 2026-12-25)
        const show = (always) => {
            if (!bgx || (always !== true && (!ui.isVisible('MAIN') || (typeof ui.hasFocus === 'function' && !ui.hasFocus('MAIN'))))) return Promise.resolve();
            return ui.text('STATUS', statusLines(Object.assign({ on: bgx.on() }, bgx.buttons.assigned()))[0]);
        };
        show(true);
        ui.onVisible((name, on) => { if (name === 'MAIN' && on) show(); });
        if (typeof ui.onFocus === 'function') ui.onFocus((name, on) => { if (name === 'MAIN' && on) show(); });
        ctx.settings.onChange(() => show());
        wireReset(ui, () => { if (bgx) bgx.buttons.resetKeys('menu'); });
    },
});
