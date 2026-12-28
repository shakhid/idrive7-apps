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
const os = require('os');
const path = require('path');
const v8 = require('v8');
const vm = require('vm');
// no connection to the GPU renderer and no timer waiting for it in the background: screen.js turns it on while the screen is open
process.env.MGU_RENDERER = 'software';
const mgu = require('./kit/mgu');
const { createButtons, wireReset } = require('./buttons');
const { statusLines, tr } = require('./view');
const applog = require('./applog');
const svclog = require('./svclog');
const { createQrPage } = require('./qrpage');
const { createScreen, forget } = require('./screen');

const LOG_FILE = 'idrive_buttons.log';            // the kit's, by the app's id
const SERVICE_QR = 100;                           // the service's newest lines in the QR codes
const CCU = 'de.bmw.infotainment.controlelements.FrontCCU';
const CP = 'de.bmw.infotainment.a4a.carplay.CarPlayManager';
const HMI = 'de.bmw.infotainment.hmi.hmicontrol.HMIControl';
const HMC = 'de.bmw.infotainment.hmi.hmicontext.HMIContext';
// the settings "Reset buttons" puts back to the car's own (all but "Enabled")
const KEY_ROWS = ['navCarplay', 'mapCarplay', 'comPress', 'mediaPress', 'carplaySecond', 'navHold', 'mapHold', 'menu', 'com', 'media', 'menuHold',
    'knobUp', 'knobDown', 'knobLeft', 'knobRight', 'knobHold', 'windHold', 'voiceKey', 'noPhone', 'noPhoneWhen'];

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

/* what pages.js loads; forgotten when the screen is closed */
const PAGE_FILES = ['pages', 'pagebuttons', 'pagesettings', 'pagelog', 'draw'].map((f) => path.join(__dirname, f + '.js'));
/* the memory of a closed screen given back at once: Node by itself would keep it for hours. One run of a few ms. (The flag stays
 * on: switched off again, the next collection stops the program on Node 8) */
function collect() {
    v8.setFlagsFromString('--expose_gc');
    const gc = vm.runInNewContext('gc');
    gc(); gc();
}

function background(bg) {
    const { settings, signals } = bg;
    // at most 128 KB, as in Auto Drive Mode (applog.js, the same file)
    const log = applog.createLog(bg.log, { file: path.join(bg.dataDir || '.', LOG_FILE) });
    log.mark('start: reason ' + (bg.app && bg.app.startReason) + ', the head unit is up ' + Math.round(os.uptime()) + ' s');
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
        .then(() => signals.watch(CP, 'CarPlayManagerInst1', { entryButtonSetup: safe('iPhone signal', buttons.onSetup), projectedSpeechActive: safe('Siri', buttons.onSpeech) }, log))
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
        const logFile = path.join(ctx.dataDir || '.', LOG_FILE);
        const serviceQr = () => { const l = svclog.lines(SERVICE_QR); return l.length ? ['== service log (UTC)'].concat(l) : []; };
        // the drawn pages: loaded while the screen is open
        const screen = createScreen({ ctx, load: () => require('./pages'), failed: () => ui.open('MENU'), gc: collect,
            pages: { reset: () => { if (bgx) bgx.buttons.resetKeys('menu'); }, logFile,
                service: { rows: () => svclog.lines(applog.ROWS), qr: serviceQr } },
            unload: () => { forget(PAGE_FILES, require.cache); require('./kit/gauges').drop(); } });
        ui.onVisible((name, on) => {
            if (name === 'MAIN') { if (on) screen.show(); else screen.hide(); }
            // the car's own menu lies over the drawn screen: the kit takes the picture away for its screen "SETTINGS" (display.js)
            if (name === 'MENU' && typeof ui._setVisible === 'function') ui._setVisible('SETTINGS', on);
        });
        ui.onClick('BTN_MENU', () => ui.open('MENU'));
        // written only while the menu is on the screen (and once at the start), and not while a drop-down covers it: as in
        // Auto Drive Mode (the HMI went black once with one open, 2026-12-25)
        const show = (always) => {
            if (!bgx || (always !== true && (!ui.isVisible('MENU') || (typeof ui.hasFocus === 'function' && !ui.hasFocus('MENU'))))) return Promise.resolve();
            return ui.text('STATUS', statusLines(Object.assign({ on: bgx.on() }, bgx.buttons.assigned()))[0]);
        };
        show(true);
        ui.onVisible((name, on) => { if (name === 'MENU' && on) show(); });
        if (typeof ui.onFocus === 'function') ui.onFocus((name, on) => { if (name === 'MENU' && on) show(); });
        ctx.settings.onChange(() => show());
        wireReset(ui, () => { if (bgx) bgx.buttons.resetKeys('menu'); });
        // the "Log" screen: read when it opens and on its buttons; the service's log there too (svclog.js)
        const fill = (lines) => Promise.all(Array.from({ length: applog.ROWS }, (x, i) => Promise.all([ui.text('LOG_' + i, lines[i] || ''), ui.visible('LOG_' + i, i < lines.length)])));
        const showLog = (start) => fill(applog.rows(logFile, start));
        const showService = () => {
            const lines = svclog.lines(applog.ROWS).reverse();
            return fill(lines.length ? lines : [tr('No service log: install the service and restart the car', 'Лога сервиса нет: поставьте сервис и перезапустите машину')]);
        };
        ui.onClick('BTN_LOG', () => showLog().then(() => ui.open('LOG')));
        ui.onClick('BTN_LOG_REFRESH', () => showLog());
        ui.onClick('BTN_LOG_START', () => showLog(true));
        ui.onClick('BTN_LOG_SERVICE', () => showService());
        // the log as QR codes for a phone's camera (qrpage.js, as in Auto Drive Mode)
        const codes = createQrPage({
            file: logFile, version: ctx.spec.version, name: 'idrive_buttons',
            extra: serviceQr,
        });
        const showCode = () => { const cv = ctx.canvas(codes.W, codes.H); codes.draw(cv, ctx.theme()); return ui.image('QR_GFX', cv); };
        // a drawn screen that is not the app's first opens empty without this (Auto Drive Mode 0.3.7)
        const rowsOf = (name) => {
            const st = ui.comp(name);
            if (!st || !st.updateResources) return Promise.resolve();
            const p = Promise.resolve().then(() => st.updateResources()).catch((e) => ctx.log.warn('screen ' + name + ': ' + (e && e.message || JSON.stringify(e))));
            return Promise.race([p, new Promise((res) => setTimeout(res, 1500))]);
        };
        ui.onClick('BTN_LOG_QR', () => { codes.open(); return rowsOf('QR').then(() => ui.open('QR')).then(showCode); });
        ctx.loop('QR', 0.5, () => (codes.codes().length ? showCode() : null));
        ui.onClick('BTN_QR_NEXT', () => { codes.turn(1); return showCode(); });
        ui.onClick('BTN_QR_PREV', () => { codes.turn(-1); return showCode(); });
        ui.onClick('BTN_QR_SIZE', () => { codes.nextSize(); return showCode(); });
        if (ui.isVisible('MAIN')) screen.show();
    },
});
