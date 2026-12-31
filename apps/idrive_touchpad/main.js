'use strict';
/*
 * idrive_touchpad - "iDrive Touchpad": the touchpad on top of the iDrive knob scrolls BMW's menus and lists, CarPlay's lists and
 * pages, and moves and zooms the maps (BMW's own, Waze, Google Maps, Apple Maps).
 *
 * Works in the background, started with the car (app.json autostart). What a finger does is in touch.js, the touches on the screen
 * in hand.js; this file connects them to the car and draws the menu. Found and tried with NAV Probe (docs/MAINTAINING.md).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const v8 = require('v8');
const vm = require('vm');
// no connection to the GPU renderer and no timer waiting for it in the background: screen.js turns it on while the screen is open
process.env.MGU_RENDERER = 'software';
const mgu = require('./kit/mgu');
const Car = require('./kit/car');
const { createTouch, CARPLAY } = require('./touch');
const { createHand, MAPS, sender, listening } = require('./hand');
const { createSigns } = require('./signs');
const { createActions, IDS, SCREENS, name: actName } = require('./actions');
const { createKnob } = require('./knob');
const { createScreens } = require('./screens');
const { createOverlay } = require('./overlay');
const { statusLine, tr } = require('./view');
const applog = require('./applog');
const { createQrPage } = require('./qrpage');
const { createScreen, forget } = require('./screen');

const LOG_FILE = 'idrive_touchpad.log';           // the kit's, by the app's id
const FLAG_FILE = 'idrive_touchpad-pad.on';       // there while touch mode is on
const SIGNS_FILE = 'idrive_touchpad-signs.json';   // the person's signs
const SCREENS_FILE = 'idrive_touchpad-screens.json';
const ARM_MS = 5000;
const CCU = 'de.bmw.infotainment.controlelements.FrontCCU';
const PAD = 'de.bmw.infotainment.ControllerElements';
const GEAR = 'de.bmw.infrastructure.VehicleInformation';
const SPEED = 'de.bmw.infotainment.vehicle.Vehicle2';
const HMC = 'de.bmw.infotainment.hmi.hmicontext.HMIContext';
const HMI = 'de.bmw.infotainment.hmi.hmicontrol.HMIControl';
const CP = 'de.bmw.infotainment.a4a.carplay.CarPlayManager';

/* what pages.js loads; forgotten when the screen is closed */
const PAGE_FILES = ['pages', 'pageparts', 'pagescroll', 'pagemaps', 'pagesigns', 'pagesettings', 'pagelog', 'draw'].map((f) => path.join(__dirname, f + '.js'));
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
    const flagFile = path.join(bg.dataDir || '.', FLAG_FILE);
    let alive = 0, stage, speed, front = 0, ccu = null, context = null, hmi = null, cp = null, iphone, shown = false;
    const clock = () => { const h = process.hrtime(); return h[0] * 1000 + h[1] / 1e6; };
    const udp = sender((l) => log.warn(l));
    const hand = createHand({
        now: clock, setTimeout, send: udp.send, log() {}, middle: () => (front === CARPLAY ? 1200 : 960),
        gain: () => (Number(settings.get('speed')) || 100) / 100, coast: () => settings.get('glide') !== false,
    });
    // JSON files of our own: a broken or missing one is as none, and a new one takes the old one's place whole
    const load = (f) => { try { return JSON.parse(fs.readFileSync(path.join(bg.dataDir || '.', f), 'utf8')); } catch (e) { return null; } };
    const save = (f, v) => { const file = path.join(bg.dataDir || '.', f); try { fs.writeFileSync(file + '.tmp', JSON.stringify(v)); fs.renameSync(file + '.tmp', file); } catch (e) { log.warn(f + ': ' + (e && e.message || e)); } };
    const signs = createSigns({ acts: IDS, load: () => load(SIGNS_FILE), save: (l) => { save(SIGNS_FILE, l); screens.watch(); } });
    const call = (p, method, args, ms) => (p ? signals.call(p, method, args, ms) : Promise.reject(new Error('no connection')));
    const screens = createScreens({
        screens: SCREENS, saved: load(SCREENS_FILE), save: (v) => save(SCREENS_FILE, v), setTimeout,
        wanted: () => signs.list().map((s) => s.act), read: () => Promise.resolve(context),
        ask: (c) => call(hmi, 'requestGraphicalContext', { initiator: 'SPEECH', context: c }, 3000),
    });
    const actions = createActions({ key: (k, s) => presser.key(k).then((ok) => (ok ? undefined : screens.show(s))), track: () => Promise.reject(new Error('only in Auto Drive Mode X')), log: (l) => log.info(l), phone: () => iphone !== 0, screen: (n) => screens.show(n), carplay: (url) => call(cp, 'requestProjectedScreen', { url }, 4000) });
    const overlay = createOverlay({
        client: () => new (require('./kit/renderd').RenderClient)('idrive_touchpad_sign', log), recorder: (w, h) => new (require('./kit/record').Recorder)(w, h),
        setTimeout, clearTimeout, log: (l) => log.warn(l), closed: () => { if (!shown) require('./kit/gauges').drop(); },
    });
    // a sign opened something: a map of CarPlay is now also the one whose buttons are pressed
    const opened = (act) => {
        if (settings.get('signMap') !== false && MAPS[act] && settings.get('map') !== act) { settings.set('map', act); log.info('map in CarPlay: ' + MAPS[act].name); }
        touch.map(!!MAPS[act] || act === 'cpmaps');
    };
    const drawn = (pts) => {
        const s = signs.match(pts);
        if (!s) { const n = signs.nearest(pts); log.info('sign: not known' + (n ? ', nearest ' + n : ', too small')); overlay.end(tr('Unknown sign', 'Знак не узнан'), false); return; }
        overlay.end(actions.title(s.act, tr), true);
        actions.open(s.act).then((r) => { if (r === 'ok') opened(s.act); else overlay.end(r === 'phone' ? tr('No iPhone connected', 'iPhone не подключён') : tr('Did not open', 'Не открылось'), false); });
    };
    const tail = (file, n) => {
        const fd = fs.openSync(file, 'r');
        try { const size = fs.fstatSync(fd).size, b = Buffer.alloc(Math.min(n, size)); fs.readSync(fd, b, 0, b.length, size - b.length); return b.toString('utf8'); } finally { fs.closeSync(fd); }
    };
    const presser = createKnob({ write: (f, t) => fs.writeFileSync(f, t), tail, setTimeout, now: Date.now, log: (l) => log.info(l) });
    const touch = createTouch({
        knob: presser.press, turn: presser.turn,
        signs: {
            hold: () => (settings.get('signs') !== false && signs.list().length ? Number(settings.get('signMs')) || 500 : 0),
            begin: () => overlay.begin(tr('Draw your sign', 'Рисуйте знак')), line: overlay.line, done: drawn, cancel: overlay.hide, more: signs.more,
        },
        now: clock, setTimeout, hand, log: (l) => log.info(l), get: (k) => settings.get(k), screen: () => front,
        parked: () => stage === 'P' && !(speed >= 1),
        standing: () => speed < 1,
        setMode: (on) => (ccu ? signals.set(ccu, 'ccsControlTouchCCU', {
            aliveControlTouchZBEFrontSide: alive = (alive + 1) % 15, controlTouchActiveFrontSide: on ? 'TOUCH_AKTIV' : 'TOUCH_NICHT_AKTIV', controlIcon: 15 }, 3000)
            : Promise.reject(new Error('no connection to the knob'))),
        flag: (on) => { try { if (on) fs.writeFileSync(flagFile, '1'); else if (fs.existsSync(flagFile)) fs.unlinkSync(flagFile); } catch (e) { log.warn('pad file: ' + (e && e.message || e)); } },
    });
    const safe = (name, fn) => (v) => { try { fn(v); } catch (e) { log.warn(name + ': ' + (e && e.message || e)); } };
    let ready = false;
    const update = () => { if (ready) touch.update(); };
    const gear = (g) => { if (g === stage) return; stage = g; log.info('gear ' + g); update(); };
    settings.onChange(safe('settings', update));
    // one at a time: the binding takes its set-ups in turn (signals.js)
    Promise.resolve()
        .then(() => signals.watch(CCU, '1', { statusRotaryEncoderState: safe('knob', touch.onKnob) }, log))
        .then((s) => { if (s && s.error) log.warn('knob: ' + s.error); ccu = s && s.proxy; })
        .then(() => signals.watch(HMC, 'HMI_CID', { currentGraphicalContext: safe('screen in front', (v) => {
            const n = v && v.visibleContext !== undefined ? Number(v.visibleContext) : 0;
            context = v;
            if (n === front) return;
            front = n; touch.onScreen();
        }) }, log))
        .then(() => signals.watch(PAD, '1', { ZBETouchFrontSide: safe('pad', touch.feed) }, log))
        .then((s) => { if (s && s.error) log.warn('pad: ' + s.error); })
        .then(() => signals.watch(GEAR, '1', {
            statusGearboxDrive: safe('gear', (v) => { const x = v && v.statusActualStageDrive, g = { 1: 'P', 2: 'R', 3: 'N', 4: 'D' }[x] || x; if (/^[PRND]$/.test(g)) gear(g); }),
            DataPowerTrain2: safe('gear', (v) => { const g = Car.selectionOf(v && v.statusGearSelectionDrive); if (g && g.stage) gear(g.stage); }),
        }, log))
        .then(() => signals.watch(SPEED, '1', { statusCarSpeed2: safe('speed', (v) => {
            const x = v && v.speedVehicleCentreOfGravity, was = speed >= 1;
            speed = x === 65535 ? undefined : x * 0.015625;
            if ((speed >= 1) !== was) update();
        }) }, log))
        .then(() => {
            ready = true;
            try { log.info('the HMI listens for touches: ' + (listening(fs.readFileSync('/proc/net/udp', 'utf8')) ? 'yes' : 'no')); } catch (e) { /* not on this unit */ }
            // left on by a start that ended badly: off, or on again if the app may work now
            if (fs.existsSync(flagFile)) touch.off().catch(() => {});
            update();
        })
        // what signs open with; the finger works without them
        .then(() => signals.watch(CP, 'CarPlayManagerInst1', { entryButtonSetup: safe('iPhone', (v) => {
            const x = v && typeof v === 'object' ? (v.entryButtonSetup !== undefined ? v.entryButtonSetup : v.value) : v;
            if (x !== undefined && x !== null && x !== '' && typeof x !== 'boolean' && isFinite(Number(x))) iphone = Number(x);
        }) }, log))
        .then((s) => { if (s && s.error) log.warn('CarPlay: ' + s.error); cp = s && s.proxy; })
        .then(() => signals.watch(HMI, 'HMI_CID', {}, log))
        .then((s) => { if (s && s.error) log.warn('HMI: ' + s.error); hmi = s && s.proxy; screens.watch(); })
        .catch((e) => log.warn('start: ' + (e && e.message || e)));
    return {
        touch, signs,
        shown(on) { shown = on; if (!on) touch.record(null); },
        note: (l) => log.info('sign: ' + l),
        status: () => ({ enabled: settings.get('enabled') !== false, always: settings.get('when') === 'always', on: touch.on() }),
        reset() { (bg.spec.settings || []).forEach((s) => { if (settings.get(s.key) !== s.default) settings.set(s.key, s.default); }); log.info('all settings reset'); },
    };
}

mgu.run({
    background,
    async start(ctx) {
        const ui = ctx.ui, bgx = ctx.background;
        const logFile = path.join(ctx.dataDir || '.', LOG_FILE);
        const reset = () => { if (bgx) bgx.reset(); };
        // the drawn pages: loaded while the screen is open
        const screen = createScreen({ ctx, load: () => require('./pages'), failed: () => ui.open('MENU'), gc: collect, pages: { reset, logFile, signs: bgx && bgx.signs, touch: bgx && bgx.touch, note: bgx && bgx.note },
            unload: () => { forget(PAGE_FILES, require.cache); require('./kit/gauges').drop(); } });
        ui.onVisible((name, on) => {
            if (name === 'MAIN') { if (bgx) bgx.shown(on); if (on) screen.show(); else screen.hide(); }
            // the car's own menu lies over the drawn screen: the kit takes the picture away for its screen "SETTINGS" (display.js)
            if (name === 'MENU' && typeof ui._setVisible === 'function') ui._setVisible('SETTINGS', on);
        });
        ui.onClick('BTN_MENU', () => ui.open('MENU'));
        // written only while the menu is on the screen (and once at the start), and not while a drop-down covers it: as in
        // Auto Drive Mode (the HMI went black once with one open, 2026-12-25)
        const show = (always) => {
            if (!bgx || (always !== true && (!ui.isVisible('MENU') || (typeof ui.hasFocus === 'function' && !ui.hasFocus('MENU'))))) return Promise.resolve();
            return ui.text('STATUS', statusLine(bgx.status()));
        };
        show(true);
        ui.onVisible((name, on) => { if (name === 'MENU' && on) show(); });
        if (typeof ui.onFocus === 'function') ui.onFocus((name, on) => { if (name === 'MENU' && on) show(); });
        ctx.settings.onChange(() => show());
        // "Reset everything" in the menu: the first press asks, a second one within ARM_MS resets
        let armed = null;
        const RESET = () => tr('Reset everything', 'Сбросить всё');
        ui.onClick('BTN_RESET', () => {
            if (armed) {
                clearTimeout(armed); armed = null;
                reset();
                const t = setTimeout(() => ui.text('BTN_RESET', RESET()), 3000); if (t.unref) t.unref();
                return ui.text('BTN_RESET', tr('Done', 'Сброшено'));
            }
            armed = setTimeout(() => { armed = null; ui.text('BTN_RESET', RESET()); }, ARM_MS);
            if (armed.unref) armed.unref();
            return ui.text('BTN_RESET', tr('Press again to reset', 'Нажмите ещё раз для сброса'));
        });
        // the "Log" screen: read when it opens and on its buttons
        const showLog = (start) => { const lines = applog.rows(logFile, start); return Promise.all(Array.from({ length: applog.ROWS }, (x, i) => Promise.all([ui.text('LOG_' + i, lines[i] || ''), ui.visible('LOG_' + i, i < lines.length)]))); };
        ui.onClick('BTN_LOG', () => showLog().then(() => ui.open('LOG')));
        ui.onClick('BTN_LOG_REFRESH', () => showLog());
        ui.onClick('BTN_LOG_START', () => showLog(true));
        // the log as QR codes for a phone's camera (qrpage.js, as in Auto Drive Mode)
        const codes = createQrPage({ file: logFile, version: ctx.spec.version, name: 'idrive_touchpad' });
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
