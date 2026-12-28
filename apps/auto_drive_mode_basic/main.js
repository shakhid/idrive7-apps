'use strict';
/*
 * auto_drive_mode_basic - "Auto Drive Mode" for a BMW with an MGU (iDrive 7): the driving mode by speed, for
 * example Comfort (or Hybrid) at low speed and Sport above 30 km/h. The settings are the app's screen; the work is
 * done in the background, started with the car (app.json autostart), with or without the screen opened.
 *
 * This is Auto Drive Mode X (apps/auto_drive_mode) without the iDrive buttons and without iDrive Buttons Service: logic.js,
 * vehiclestate.js, view.js, applog.js and qrpage.js are the same files (a test looks). Not to be installed together with X:
 * with different settings the two would switch the mode against each other.
 *
 * It reads the speed, the driving mode and the car's state, and asks for a mode the way the car's own switch does
 * (de.bmw.infotainment.drivingexcitement.FES fesVehicleDynamicSwitchHMI, as eDrive's Battery Control does). Nothing
 * runs while the car is not drive-ready: only the passive subscriptions, no timers, no reading of its own, so it
 * does not keep the car awake. What it decides is in logic.js. What it does goes to the kit's log file, with
 * the time of each step of the start; the "Log" screen shows the newest lines (applog.js) and
 * gives the log to a phone as QR codes (qrpage.js).
 */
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
const applog = require('./applog');
const { createQrPage } = require('./qrpage');
const { createScreen, forget } = require('./screen');

const LOG_FILE = 'auto_drive_mode_basic.log';           // the kit's, by the app's id
const FES = 'de.bmw.infotainment.drivingexcitement.FES';
const V2 = 'de.bmw.infotainment.vehicle.Vehicle2';

/* what pages.js loads; forgotten when the screen is closed */
const PAGE_FILES = ['pages', 'pagemodes', 'pagesettings', 'pagelog', 'draw'].map((f) => path.join(__dirname, f + '.js'));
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
    const safe = (name, fn) => (v) => { try { fn(v); } catch (e) { log.warn(name + ': ' + (e && e.message || e)); } };
    // the first value of each signal, with its time since the app started: what a late start waits for
    const got = {};
    const first = (name, fn) => safe(name, (v) => { if (!got[name]) { got[name] = true; log.mark('first value: ' + name); } fn(v); });
    const connected = (name, s) => {
        if (s && s.proxy && !s.error) log.mark('connected: ' + name + (s.available ? '' : ', no answer yet'));
        else log.mark('not connected: ' + name + ': ' + (s && s.error || 'nothing'));
        return s;
    };
    settings.onChange(safe('settings', () => { ctrl.reload(); }));
    // one at a time: the binding takes its set-ups in turn (signals.js)
    Promise.resolve()
        .then(() => signals.watch(V2, '1', { statusCarSpeed2: first('speed', ctrl.onSpeed) }, log))
        .then((s) => connected('speed', s))
        .then(() => signals.watch(FES, '1', { statusFESVehicleDynamicSwitchHMI: first('driving mode', ctrl.onMode) }, log))
        .then((s) => { fes = connected('driving mode', s); })
        .then(() => watchState(signals, log, first('car state', (n) => { log.info('car state ' + n); ctrl.onState(n); })))
        .then((s) => connected('car state', s))
        .then(() => log.mark('all connected'))
        .catch((e) => log.warn('start: ' + (e && e.message || e)));
    return { ctrl, setListener: (fn) => { listener = fn; } };
}

mgu.run({
    background,
    async start(ctx) {
        const ui = ctx.ui;
        const bgx = ctx.background;
        const logFile = path.join(ctx.dataDir || '.', LOG_FILE);
        // the drawn pages: loaded while the screen is open
        const screen = createScreen({ ctx, load: () => require('./pages'), failed: () => ui.open('MENU'), gc: collect,
            pages: { logFile },
            unload: () => { forget(PAGE_FILES, require.cache); require('./kit/gauges').drop(); } });
        ui.onVisible((name, on) => {
            if (name === 'MAIN') { if (on) screen.show(); else screen.hide(); }
            // the car's own menu lies over the drawn screen: the kit takes the picture away for its screen "SETTINGS" (display.js)
            if (name === 'MENU' && typeof ui._setVisible === 'function') ui._setVisible('SETTINGS', on);
        });
        ui.onClick('BTN_MENU', () => ui.open('MENU'));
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
        if (bgx) bgx.setListener(() => show());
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
        const codes = createQrPage({ file: logFile, name: 'auto_drive_mode_basic', version: ctx.spec.version });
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
        if (ui.isVisible('MAIN')) screen.show();
    },
});

