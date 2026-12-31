'use strict';
/*
 * auto_drive_mode - "Auto Drive Mode X" (up to 0.5.1 "Auto Drive Mode"; the drive mode alone: apps/auto_drive_mode_basic) for a BMW with an MGU (iDrive 7): the driving mode by speed, for
 * example Comfort (or Hybrid) at low speed and Sport above 30 km/h. The work is
 * done in the background, started with the car (app.json autostart), with or without the screen opened.
 *
 * The screen (0.5.5): drawn pages in the look of BMW M (pages.js: Modes, Buttons, Settings, Log), loaded when it is opened first. Without
 * the GPU renderer (idrive7-renderd, installed with the app) the same pages are a picture, and its "Settings" button opens
 * the car's own menu with every setting (MENU, LOG and QR below: the whole app up to 0.5.4).
 *
 * It reads the speed, the driving mode and the car's state, and asks for a mode the way the car's own switch does
 * (de.bmw.infotainment.drivingexcitement.FES fesVehicleDynamicSwitchHMI, as eDrive's Battery Control does). Nothing
 * runs while the car is not drive-ready: only the passive subscriptions, no timers, no reading of its own, so it
 * does not keep the car awake. What it decides is in logic.js. What it does goes to the kit's log file, with
 * the time of each step of the start; the "Log" screen shows the newest lines (applog.js) and
 * gives the log to a phone as QR codes (qrpage.js).
 *
 * "Pressing NAV" / "Pressing MAP" / "Pressing COM" / "Pressing MEDIA" (settings navCarplay, mapCarplay, comPress and mediaPress
 * (0.4.4): 'bmw' by default = BMW's own, CarPlay or one of its apps, a screen of the car; up to 0.4.0 checkboxes for CarPlay): as the iDrive Buttons app (buttons.js and carplay.js, the same files as apps/idrive_buttons, with request(key) and
 * get('longMs', key)). A short press of a key set so asks CarPlay for its screen (CarPlayManager.requestProjectedScreen,
 * url "") or opens Mobile devices when it is let go, at once (up to 0.4.3 after the carplayDelay setting); a key held 0.7 s or
 * longer is left to BMW. With iDrive Buttons Service installed (gate.js) the car does not see such a short press at all, so
 * BMW's map does not come first; held 2 s it does, and then the key is BMW's (a press of up to 2 s is the app's).
 * navHold / mapHold: what a hold of the key does. 'bmw' (default): as above; 'apps': the Apps screen (holds.js); 'carplay':
 * CarPlay, for a key that opens CarPlay anyway on the press itself.
 * "Second press of NAV/MAP opens BMW map" (carplaySecond, off by default): pressed with CarPlay on the screen, the key is BMW's.
 * MENU, COM, MEDIA, NAV or MAP held menuHold ms, or the knob tilted knobHold ms, opens Apps, CarPlay or one of BMW's screens (screens.js), each by its own setting
 * (menu, com, media, knobUp, knobDown, knobLeft, knobRight; "Nothing" by default): holds.js.
 * "No iPhone: open" (noPhone: 'none' by default, 'com', 'mobile'; up to 0.4.0 a checkbox for COM): where any of these opens
 * CarPlay and no iPhone is connected, the car's COM screen or Mobile devices opens (nophone.js). "No iPhone: works on"
 * (noPhoneWhen, 0.4.2): 'both' (default) or 'hold': then a short NAV / MAP press set to CarPlay is left to BMW without an iPhone.
 * "Reset buttons" (0.4.4, asks first) and MENU held 25 s (keyreset.js, no question: for a black screen) put every button setting
 * back to its default; the drive mode settings stay.
 * All of that only with "iDrive button assignment" ticked (keys, off by default): off, the keys and the knob are ignored and
 * their settings are not in the menu (KEY_ROWS).
 *
 * The touchpad on top of the knob (0.6.0, setting "pad", off by default): pad.js, its tab pagepad.js.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const v8 = require('v8');
const vm = require('vm');
// no connection to the GPU renderer and no timer waiting for it in the background: screen.js turns it on while the screen is open
process.env.MGU_RENDERER = 'software';
const mgu = require('./kit/mgu');
const { createController } = require('./logic');
const { watchState } = require('./vehiclestate');
const { statusLines, request } = require('./view');
const { createButtons, wireReset } = require('./buttons');
const { createPad } = require('./pad');
const applog = require('./applog');
const { createWake } = require('./wake');
const { createQrPage } = require('./qrpage');
const { createScreen, forget } = require('./screen');

const LANGUAGE_MS = 8000;                         // the car's language asked for at the latest
const LOG_FILE = 'auto_drive_mode.log';           // the kit's, by the app's id
const FES = 'de.bmw.infotainment.drivingexcitement.FES';
const V2 = 'de.bmw.infotainment.vehicle.Vehicle2';
const CCU = 'de.bmw.infotainment.controlelements.FrontCCU';
const CP = 'de.bmw.infotainment.a4a.carplay.CarPlayManager';
const HMI = 'de.bmw.infotainment.hmi.hmicontrol.HMIControl';
const HMC = 'de.bmw.infotainment.hmi.hmicontext.HMIContext';
// the settings of the keys and the knob: in the menu only while "keys" is on
const KEY_ROWS = ['navCarplay', 'mapCarplay', 'comPress', 'mediaPress', 'carplaySecond', 'navHold', 'mapHold', 'menu', 'com', 'media', 'menuHold',
    'knobUp', 'knobDown', 'knobLeft', 'knobRight', 'knobHold', 'windHold', 'voiceKey', 'noPhone', 'noPhoneWhen'];
// the settings of the touchpad on the knob: in the menu only while "pad" is on
const PAD_ROWS = ['when', 'padScroll', 'bmwLists', 'cpPages', 'cpIcons', 'lists', 'pages', 'speed', 'glide', 'padMaps', 'bmwMap', 'map', 'pan', 'tap2', 'signMap', 'signs', 'signMs', 'signPlace'];

/* what pages.js loads; forgotten when the screen is closed */
const PAGE_FILES = ['pages', 'pagemodes', 'pagebuttons', 'pagesettings', 'pagelog', 'draw', 'pagepad', 'pageparts', 'pagescroll', 'pagemaps', 'pagesigns'].map((f) => path.join(__dirname, f + '.js'));
/* the memory of a closed screen given back at once: Node by itself would keep it for hours. One run of a few ms. (The flag stays
 * on: switched off again, the next collection stops the program on Node 8) */
function collect() {
    v8.setFlagsFromString('--expose_gc');
    const gc = vm.runInNewContext('gc');
    gc(); gc();
}

function background(bg) {
    const { settings, signals } = bg;
    const log = applog.createLog(bg.log, { file: path.join(bg.dataDir || '.', LOG_FILE) });
    log.mark('start: reason ' + (bg.app && bg.app.startReason) + ', the head unit is up ' + Math.round(os.uptime()) + ' s');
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
        // the kind of car, kept for the next start. Not a plug-in hybrid: Hybrid, the default for low speed, becomes Comfort in the
        // menu too (and back, should the car turn out to be one). Later, as each change calls the controller again
        learnt: (kind) => setImmediate(() => {
            settings.set('_kind', kind);
            const [from, to] = kind === 'ordinary' ? ['PHEV_HYBRID_STANDARD', 'COMFORT'] : ['COMFORT', 'PHEV_HYBRID_STANDARD'];
            ['low', 'high'].forEach((k) => { if (settings.get(k) === from) settings.set(k, to); });
        }),
    });
    let cp = null, hmi = null, ccu = null;
    // the keys as they arrive after a start, for the log only (wake.js)
    const isUp = (s) => { try { return !!(s.proxy.isAvailable ? s.proxy.isAvailable() : s.available); } catch (e) { return false; } };
    const wake = createWake({
        now: () => Date.now(), log: (line) => log.info(line),
        setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); if (t && t.unref) t.unref(); return t; },
        up: () => { const all = { buttons: ccu, 'screen control': hmi, carplay: cp }, out = {}; Object.keys(all).forEach((n) => { if (all[n] && all[n].proxy) out[n] = isUp(all[n]); }); return out; },
    });
    wake.open();
    // up to 0.3.1 one checkbox (carplayHold) for both keys: off = CarPlay on the press, now 'carplay' for each key that opens CarPlay
    if (settings.get('carplayHold') === false) {
        ['nav', 'map'].forEach((k) => { if (settings.get(k + 'Carplay') === true) settings.set(k + 'Hold', 'carplay'); });
        settings.set('carplayHold', null);
    }
    // up to 0.3.5 there was no "keys": on, once, for whoever has set anything for the keys (after the moves above; the kit saves all
    // values with the first one changed, so one that is not its default was chosen)
    if (settings.get('_keysV') !== 1) {
        const chosen = bg.spec.settings.some((s) => KEY_ROWS.indexOf(s.key) >= 0 && settings.get(s.key) !== undefined && settings.get(s.key) !== s.default);
        if (chosen) settings.set('keys', true);
        settings.set('_keysV', 1);
    }
    // up to 0.4.0 "NAV opens CarPlay", "MAP opens CarPlay" and "No iPhone: open COM menu" were checkboxes
    ['navCarplay', 'mapCarplay'].forEach((k) => { if (typeof settings.get(k) === 'boolean') settings.set(k, settings.get(k) ? 'carplay' : 'bmw'); });
    if (typeof settings.get('noPhone') === 'boolean') settings.set('noPhone', settings.get('noPhone') ? 'com' : 'none');
    const keysOn = () => settings.get('keys') === true;
    // the keys and the knob (buttons.js, the same file as in iDrive Buttons)
    const buttons = createButtons({
        settings, signals, spec: bg.spec, log, dataDir: bg.dataDir, screensName: 'auto_drive_mode-screens.json',
        on: keysOn, rows: KEY_ROWS, isUp,
    });
    const safe = (name, fn) => (v) => { try { fn(v); } catch (e) { log.warn(name + ': ' + (e && e.message || e)); } };
    // the first value of each signal, with its time since the app started: what a late start waits for
    const got = {};
    const first = (name, fn) => safe(name, (v) => { if (!got[name]) { got[name] = true; log.mark('first value: ' + name); } fn(v); });
    const connected = (name, s) => {
        if (s && s.proxy && !s.error) log.mark('connected: ' + name + (s.available ? '' : ', no answer yet'));
        else log.mark('not connected: ' + name + ': ' + (s && s.error || 'nothing'));
        return s;
    };
    // the touchpad on the knob: nothing of it runs while it is off
    const pad = createPad({ settings, signals, log, dataDir: bg.dataDir, name: 'auto_drive_mode', taken: () => { buttons.keys.taken(); buttons.trace.taken(); }, press: (k) => buttons.press(k), track: (a) => buttons.track(a), music: buttons.music });
    settings.onChange(safe('settings', () => { ctrl.reload(); buttons.watchScreens(); pad.changed(); }));
    // the car's language (auto-language.js) is asked for after the keys, the speed and the mode: after a restart of iDrive every connection takes its time
    let languageNow = null;
    bg.languageAfter = new Promise((res) => { languageNow = res; const t = setTimeout(res, LANGUAGE_MS); if (t.unref) t.unref(); });
    // one at a time: the binding takes its set-ups in turn (signals.js)
    Promise.resolve()
        .then(() => signals.watch(CCU, '1', { statusPushButtonsState: first('buttons', (v) => { pad.onButtons(v); if (keysOn()) { wake.onButtons(v); buttons.onButtons(v); } }), statusRotaryEncoderState: first('joystick', (v) => { pad.onKnob(v); if (keysOn()) { wake.onKnob(v); buttons.onKnob(v); } }) }, log))
        .then((s) => { ccu = connected('buttons', s); pad.use({ ccu }); })
        .then(() => signals.watch(V2, '1', { statusCarSpeed2: first('speed', (v) => { ctrl.onSpeed(v); pad.onSpeed(v); }) }, log))
        .then((s) => connected('speed', s))
        .then(() => signals.watch(FES, '1', { statusFESVehicleDynamicSwitchHMI: first('driving mode', ctrl.onMode) }, log))
        .then((s) => { fes = connected('driving mode', s); })
        .then(() => watchState(signals, log, first('car state', (n) => { log.info('car state ' + n); wake.onState(n); ctrl.onState(n); })))
        .then((s) => { connected('car state', s); languageNow(); })
        .then(() => signals.watch(HMI, 'HMI_CID', {}, log))
        .then((s) => { hmi = connected('screen control', s); buttons.use({ hmi }); pad.use({ hmi }); })
        .then(() => signals.watch(HMC, 'HMI_CID', { currentGraphicalContext: (v) => { buttons.onFront(v); pad.onFront(v); } }, log))
        .then((s) => { buttons.use({ hmc: connected('current screen', s) }); buttons.watchScreens(); buttons.startGate(); })
        // CarPlay last: nothing else waits for it (it may answer late, or not at all without a phone)
        .then(() => signals.watch(CP, 'CarPlayManagerInst1', { entryButtonSetup: safe('iPhone signal', (v) => { buttons.onSetup(v); pad.onSetup(v); }), projectedSpeechActive: safe('Siri', buttons.onSpeech) }, log))
        .then((s) => {
            cp = connected('carplay', s);
            buttons.use({ cp }); pad.use({ cp });
            return s && s.proxy && !s.error && typeof signals.on === 'function' ? signals.on(s.proxy, 'onScreenChange', safe('screen', buttons.onScreen), log) : null;
        })
        .then(() => { log.mark('all connected'); buttons.watchScreens(); pad.start(); })
        .catch((e) => log.warn('start: ' + (e && e.message || e)));
    return { ctrl, keys: buttons.keys, trace: buttons.trace, resetKeys: buttons.resetKeys, buttons, pad, setListener: (fn) => { listener = fn; } };
}

mgu.run({
    background,
    async start(ctx) {
        const ui = ctx.ui;
        const bgx = ctx.background;
        const logFile = path.join(ctx.dataDir || '.', LOG_FILE);
        const screen = createScreen({ ctx, load: () => require('./pages'), failed: () => ui.open('MENU'), gc: collect,
            pages: { reset: () => { if (bgx) bgx.resetKeys('menu'); }, logFile, pad: bgx && bgx.pad },
            unload: () => { forget(PAGE_FILES, require.cache); require('./kit/gauges').drop(); } });
        ui.onVisible((name, on) => {
            if (name === 'MAIN') { if (bgx) bgx.pad.shown(on); if (on) screen.show(); else screen.hide(); }
            // the car's own menu lies over the drawn screen: the kit takes the picture away for its screen "SETTINGS" (display.js)
            if (name === 'MENU' && typeof ui._setVisible === 'function') ui._setVisible('SETTINGS', on);
        });
        ui.onClick('BTN_MENU', () => ui.open('MENU'));
        const showKeys = () => Promise.all(KEY_ROWS.map((k) => ui.visible('SET_' + k.toUpperCase(), ctx.settings.get('keys') === true))
            .concat(ui.visible('BTN_RESET_KEYS', ctx.settings.get('keys') === true)));
        const showPad = () => Promise.all(PAD_ROWS.map((k) => ui.visible('SET_' + k.toUpperCase(), ctx.settings.get('pad') === true)));
        wireReset(ui, () => { if (bgx) bgx.resetKeys('menu'); });
        ctx.settings.onChange((key) => { if (key === 'keys') showKeys(); if (key === 'pad') showPad(); });
        // The two status lines are written only while the menu is on the screen, a changed line only, one write at a time: up to
        // 0.3.8 every km/h went to the HMI, also with the menu closed, and it stopped answering at the start of a drive (the
        // owner's log, 2026-12-24)
        let written = [], writing = false, again = false;
        const show = (always) => {
            // not while a drop-down (an HMI popup) covers the menu: the HMI went black once with one open (2026-12-25, cause
            // not known); the lines are written when the menu has the focus again
            if (!bgx || (always !== true && (!ui.isVisible('MENU') || (typeof ui.hasFocus === 'function' && !ui.hasFocus('MENU'))))) return Promise.resolve();
            if (writing) { again = true; return Promise.resolve(); }
            writing = true;
            const lines = statusLines(bgx.ctrl.status()), was = written;
            written = lines;
            // the second line is there only with a text in it: no empty row under the first (0.5.1)
            const second = !!lines[1] !== !!was[1] || !was.length ? ui.visible('LAST', !!lines[1]) : null;
            return Promise.all(['STATUS', 'LAST'].map((n, i) => (lines[i] !== was[i] ? ui.text(n, lines[i]) : null)).concat(second))
                .catch(() => { written = []; })
                .then(() => { writing = false; if (again) { again = false; return show(); } return null; });
        };
        show(true);
        if (bgx) bgx.setListener(show);
        ui.onVisible((name, on) => { if (name === 'MENU' && on) { written = []; show(); } });
        if (typeof ui.onFocus === 'function') ui.onFocus((name, on) => { if (name === 'MENU' && on) show(); });
        // the "Log" screen: read when it opens and on its two buttons
        const showLog = (start) => {
            const lines = applog.rows(logFile, start);
            return Promise.all(Array.from({ length: applog.ROWS }, (x, i) => Promise.all([ui.text('LOG_' + i, lines[i] || ''), ui.visible('LOG_' + i, i < lines.length)])));
        };
        ui.onClick('BTN_LOG', () => showLog().then(() => ui.open('LOG')));
        ui.onClick('BTN_LOG_REFRESH', () => showLog());
        ui.onClick('BTN_LOG_START', () => showLog(true));
        // the log as QR codes for a phone's camera
        const codes = createQrPage({ file: logFile, version: ctx.spec.version });
        const showCode = () => { const cv = ctx.canvas(codes.W, codes.H); codes.draw(cv, ctx.theme()); return ui.image('QR_GFX', cv); };
        // The kit sends the rows of a drawn screen (its title, its buttons, the picture's own row) only for the app's first
        // screen, right before it opens it. This one is not the first: without this it opens empty (seen in the car, 0.3.7)
        const rowsOf = (name) => {
            const st = ui.comp(name);
            if (!st || !st.updateResources) return Promise.resolve();
            const p = Promise.resolve().then(() => st.updateResources()).catch((e) => ctx.log.warn('screen ' + name + ': ' + (e && e.message || JSON.stringify(e))));
            return Promise.race([p, new Promise((res) => setTimeout(res, 1500))]);
        };
        ui.onClick('BTN_LOG_QR', () => { codes.open(); return rowsOf('QR').then(() => ui.open('QR')).then(showCode); });
        // while it is on the screen, as every drawn screen: the kit sends the same picture again every 5 s, should the HMI have lost it
        ctx.loop('QR', 0.5, () => (codes.codes().length ? showCode() : null));
        ui.onClick('BTN_QR_NEXT', () => { codes.turn(1); return showCode(); });
        ui.onClick('BTN_QR_PREV', () => { codes.turn(-1); return showCode(); });
        ui.onClick('BTN_QR_SIZE', () => { codes.nextSize(); return showCode(); });
        await showKeys(); await showPad();
        if (ui.isVisible('MAIN')) screen.show();
    },
});

