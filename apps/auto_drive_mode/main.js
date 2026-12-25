'use strict';
/*
 * auto_drive_mode - "Auto Drive Mode" for a BMW plug-in hybrid with an MGU (iDrive 7): the driving mode by speed, for
 * example Hybrid at low speed and Sport Individual above 30 km/h. The settings are the app's screen; the work is
 * done in the background, started with the car (app.json autostart), with or without the screen opened.
 *
 * It reads the speed, the driving mode and the car's state, and asks for a mode the way the car's own switch does
 * (de.bmw.infotainment.drivingexcitement.FES fesVehicleDynamicSwitchHMI, as eDrive's Battery Control does). Nothing
 * runs while the car is not drive-ready: only the passive subscriptions, no timers, no reading of its own, so it
 * does not keep the car awake. What it decides is in logic.js. What it does goes to the kit's log file, with
 * the time of each step of the start; the "Log" screen shows the newest lines (applog.js) and
 * gives the log to a phone as QR codes (qrpage.js).
 *
 * "Pressing NAV" / "Pressing MAP" / "Pressing COM" / "Pressing MEDIA" (settings navCarplay, mapCarplay, comPress and mediaPress
 * (0.4.4): 'bmw' by default = BMW's own, CarPlay or one of its apps, a screen of the car; up to 0.4.0 checkboxes for CarPlay): as the iDrive Buttons app (carplay.js, its apps/idrive_buttons/logic.js with request(key) and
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
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
// the one drawn page (qrpage.js) goes to the HMI as a picture: no connection to the GPU renderer, no timer waiting for it
process.env.MGU_RENDERER = 'software';
const mgu = require('./kit/mgu');
const { createController } = require('./logic');
const { watchState } = require('./vehiclestate');
const { statusLines, request, tr } = require('./view');
const carplay = require('./carplay');
const { createHolds, SCREENS, CARPLAY, isCarplay } = require('./holds');
const { createScreens } = require('./screens');
const { createTrace } = require('./trace');
const { createNoPhone, COM } = require('./nophone');
const { createGate } = require('./gate');
const { createKeyReset } = require('./keyreset');
const applog = require('./applog');
const { createWake } = require('./wake');
const { createQrPage } = require('./qrpage');

const LOG_FILE = 'auto_drive_mode.log';           // the kit's, by the app's id
const FES = 'de.bmw.infotainment.drivingexcitement.FES';
const V2 = 'de.bmw.infotainment.vehicle.Vehicle2';
const CCU = 'de.bmw.infotainment.controlelements.FrontCCU';
const CP = 'de.bmw.infotainment.a4a.carplay.CarPlayManager';
const HMI = 'de.bmw.infotainment.hmi.hmicontrol.HMIControl';
const HMC = 'de.bmw.infotainment.hmi.hmicontext.HMIContext';
// the settings of the keys and the knob: in the menu only while "keys" is on
const KEY_ROWS = ['navCarplay', 'mapCarplay', 'comPress', 'mediaPress', 'carplaySecond', 'navHold', 'mapHold', 'menu', 'com', 'media', 'menuHold',
    'knobUp', 'knobDown', 'knobLeft', 'knobRight', 'knobHold', 'noPhone', 'noPhoneWhen'];
const HOME = { visibleContext: 20000, focusIndex: 0, listIndex: 0 };    // the HMI's Home screen (BMW G30)
const GONE_MS = 10000, BACK_MS = 1500;
const EMPTY_CP = 21238, EMPTY_MS = 2000;          // the HMI's CarPlay window, and how long it may be in front without CarPlay
const HOLDS = { menu: 'menu', com: 'com', media: 'media', up: 'knobUp', down: 'knobDown', left: 'knobLeft', right: 'knobRight' };
// the keys with a setting for their short press (0.4.4: COM and MEDIA too), and the setting of their hold
const PRESS = { nav: 'navCarplay', map: 'mapCarplay', com: 'comPress', media: 'mediaPress' };
const HOLD_OF = { nav: 'navHold', map: 'mapHold', com: 'com', media: 'media' };
const MAPS = ['nav', 'map'];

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
    });
    let cp = null, hmi = null, hmc = null, ccu = null;
    // the keys as they arrive after a start, for the log only (wake.js)
    const isUp = (s) => { try { return !!(s.proxy.isAvailable ? s.proxy.isAvailable() : s.available); } catch (e) { return false; } };
    const wake = createWake({
        now: () => Date.now(), log: (line) => log.info(line),
        setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); if (t && t.unref) t.unref(); return t; },
        up: () => { const all = { buttons: ccu, 'screen control': hmi, carplay: cp }, out = {}; Object.keys(all).forEach((n) => { if (all[n] && all[n].proxy) out[n] = isUp(all[n]); }); return out; },
    });
    wake.open();
    // up to 0.2.7 the MENU hold time went to 1500 ms: a longer saved time becomes the longest on offer (the kit keeps saved values as they are)
    if (Number(settings.get('menuHold')) > 1000) settings.set('menuHold', '1000');
    // up to 0.3.0 "menu" was a checkbox for Apps
    if (typeof settings.get('menu') === 'boolean') settings.set('menu', settings.get('menu') ? 'apps' : 'none');
    const showScreen = (context) => {
        if (!hmi || !hmi.proxy || typeof signals.call !== 'function') return Promise.reject(new Error('no HMI connection'));
        return signals.call(hmi.proxy, 'requestGraphicalContext', { initiator: 'SPEECH', context }, 3000);
    };
    // CarPlay asked for while the iPhone was going away left the screen black (the owner, 2026-12-25: joystick up held as
    // CarPlay was disconnected; MENU brought the picture back). So: not asked when the car says there is no iPhone, and
    // the iPhone gone within GONE_MS of a request: no more requests for it, and BMW's screen asked for (iPhoneGone below)
    let carplayAt = -Infinity;
    const askCarplay = (url) => {
        if (!cp || !cp.proxy || typeof signals.call !== 'function') return Promise.reject(new Error('no CarPlay connection'));
        if (noPhone.phone() === false) { log.info('CarPlay not asked: no iPhone'); return Promise.resolve({}); }
        carplayAt = Date.now();
        return signals.call(cp.proxy, 'requestProjectedScreen', { url: url || '' }, 4000);
    };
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
    // what a short press of NAV / MAP / COM / MEDIA does: 'bmw', 'carplay' or a screen of the car (holds.js SCREENS: Apps, Mobile devices, COM...)
    const pressOf = (key) => { const v = PRESS[key] ? settings.get(PRESS[key]) : undefined; return isCarplay(v) || (typeof v === 'string' && Object.prototype.hasOwnProperty.call(SCREENS, v)) ? v : v === true ? 'carplay' : 'bmw'; };
    // "No iPhone: works on": the screen in CarPlay's place for a short NAV / MAP press too, or for a hold only
    const pressNoPhone = () => settings.get('noPhoneWhen') !== 'hold';
    // a hold to tell apart from a short press? Not when both open CarPlay
    const holdCounts = (key) => { const h = settings.get(HOLD_OF[key]); return (MAPS.indexOf(key) < 0 || h !== 'carplay') && !(isCarplay(h) && h === pressOf(key)); };
    // what followed the last NAV / MAP presses, kept in memory only, and one more try for CarPlay's screen (trace.js)
    const field = (f) => (hmc && hmc.proxy ? hmc.proxy.getValue(f, 1500) : Promise.reject(new Error('no HMIContext')));
    const trace = createTrace({
        now: () => Date.now(), setTimeout,
        read: () => Promise.all([field('currentGraphicalContext'), field('currentActiveApplication').catch(() => null)]).then(([context, app]) => ({ context, app })),
        // CarPlay's window by its number is black (2026-12-25): CarPlay is asked for again instead, with the key's url
        show: (c) => (c && Number(c.visibleContext) === EMPTY_CP ? askCarplay(CARPLAY[lastPress] || '') : showScreen(c)),
        keep: (key) => isCarplay(pressOf(key.toLowerCase())) && settings.get('carplaySecond') !== true,
        hold: (key) => holdCounts(key.toLowerCase()),
    });
    let owner = null;                                  // CarPlayManager's screen owner: PROJECTED = CarPlay
    // without an iPhone: the COM screen in CarPlay's place (nophone.js); every request for CarPlay goes through it
    const noPhone = createNoPhone({
        on: () => settings.get('noPhone') === 'com' || settings.get('noPhone') === 'mobile',
        target: () => (settings.get('noPhone') === 'mobile' ? SCREENS.mobile : COM),
        up: () => isUp(cp || {}),
        seen: () => settings.get('_phoneSeen'), see: (bits) => settings.set('_phoneSeen', bits),
        projected: () => owner === 'PROJECTED',
        read: () => Promise.all([field('currentGraphicalContext'), field('currentActiveApplication').catch(() => null)]).then(([context, app]) => ({ context, app })),
        show: (c) => (c === SCREENS.mobile ? screens.show('mobile') : showScreen(c)),
        taken: () => { trace.taken(); keys.taken(); },
        setTimeout, log: (line) => log.info(line),
    });
    const wantCarplay = (url) => noPhone.carplay(() => askCarplay(url));
    let lastPress = 'carplay';                         // the CarPlay choice of the last NAV / MAP press (trace.js's try again)
    // NAV / MAP / COM / MEDIA -> CarPlay or a screen: each key by its own setting (PRESS; 'bmw' = BMW's own), at once when let go
    // (up to 0.4.3 a delay could be set, carplayDelay: an old saved value is not used)
    // a screen of the car on a short press: once for a press (carplay.js asks again in case the car's map came over CarPlay)
    let pressAt = -Infinity;
    const showPress = (name) => {
        if (Date.now() - pressAt < 2500) return Promise.resolve({});
        pressAt = Date.now();
        return screens.show(name);
    };
    // CarPlay on a short press: without an iPhone the screen in its place only if "works on" says so; else asked as with no setting
    const pressCarplay = (url) => (pressNoPhone() ? wantCarplay(url) : askCarplay(url));
    const keys = carplay.createController({
        get: (k, key) => (PRESS[k] ? pressOf(k) !== 'bmw'
            : k === 'hold' ? holdCounts(key) : k === 'second' ? settings.get('carplaySecond') === true && (key === undefined || MAPS.indexOf(key) >= 0) : k === 'delay' ? 0
                : k === 'longMs' ? (gate.words().split(' ').map((w) => w.replace('+', '')).indexOf(key) >= 0 ? 2000 : undefined) : true),
        now: () => Date.now(), setTimeout, clearTimeout,
        request: (key) => { const p = pressOf(key); if (!isCarplay(p)) return showPress(p); if (MAPS.indexOf(key) < 0) return pressCarplay(CARPLAY[p]); lastPress = p; return trace.asked(pressCarplay(CARPLAY[p])); },
        log: (line) => log.info(line),
    });
    // the keys and the knob held (holds.js), apart from "Enabled" like NAV / MAP
    const holdAction = (key) => (!PRESS[key] ? settings.get(HOLDS[key])
        : isCarplay(settings.get(HOLD_OF[key])) && settings.get(HOLD_OF[key]) === pressOf(key) ? 'none' : settings.get(HOLD_OF[key]));
    // the car's screens and where the knob stands on them (screens.js): the numbers read from the car are the one thing kept in a file
    const screensFile = path.join(bg.dataDir || '.', 'auto_drive_mode-screens.json');
    let saved = null;
    try { saved = JSON.parse(fs.readFileSync(screensFile, 'utf8')); } catch (e) { /* nothing read yet */ }
    const screens = createScreens({
        screens: SCREENS, saved, setTimeout,
        wanted: () => (keysOn() ? ['nav', 'map'].concat(Object.keys(HOLDS)).map(holdAction).concat(Object.keys(PRESS).map(pressOf),
            settings.get('noPhone') === 'mobile' ? ['mobile'] : []) : []),
        read: () => field('currentGraphicalContext'),
        ask: showScreen,
        save: (all) => { try { fs.writeFileSync(screensFile, JSON.stringify(all)); } catch (e) { /* read-only: read again after the next start */ } },
    });
    const holds = createHolds({
        action: holdAction,
        holdMs: (tilt) => settings.get(tilt ? 'knobHold' : 'menuHold'),
        setTimeout, clearTimeout,
        show: (action) => {
            log.info('hold: ' + action + ' asked');
            const t0 = Date.now();
            const p = Promise.resolve(screens.has(action) ? screens.show(action) : wantCarplay(CARPLAY[action]));
            // a refusal comes as an error or as an answer with an error code in it
            p.then((r) => { const c = r ? r.errorCode : undefined; if (c !== undefined && ['OK', 'E_OK', 0].indexOf(c) < 0) throw new Error(c); log.info('hold: ' + action + ' answered after ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s'); })
                .catch((e) => log.warn('hold: ' + action + ' failed: ' + (e && e.message || e)));
            return p;
        },
        shown: (action) => (screens.has(action) ? field('currentGraphicalContext').then((c) => screens.is(action, c))
            : noPhone.shown(() => (owner === null ? null : owner === 'PROJECTED'))),
        // the hold takes the screen: whatever still brings CarPlay back after a NAV / MAP press ends
        taken: () => { trace.taken(); keys.taken(); },
    });
    // NAV / MAP / COM / MEDIA hidden from the car's HMI (iDrive Buttons Service 0.2.1 for COM and MEDIA): a key set to a screen
    // of the car always, one set to CarPlay while CarPlay can come (an iPhone, or a screen of the car for none, if "works on" has
    // the press) and not as "Second press" would leave it to BMW. "+": its hold is the app's too
    const gateWords = () => (!keysOn() ? [] : Object.keys(PRESS).filter((k) => {
        const p = pressOf(k);
        if (p === 'bmw') return false;
        if (!isCarplay(p)) return true;              // a screen of the car
        if (settings.get('carplaySecond') === true && owner === 'PROJECTED' && MAPS.indexOf(k) >= 0) return false;
        const n = noPhone.signal();            // an iPhone there (as the car says; not yet believed is good enough here)
        return (n !== null && n !== 0) || (n === 0 && pressNoPhone() && (settings.get('noPhone') === 'com' || settings.get('noPhone') === 'mobile'));
    }).map((k) => { const h = settings.get(HOLD_OF[k]); return h === 'bmw' || h === 'none' || h === undefined ? k : k + '+'; }));
    const gate = createGate({
        file: process.env.MGU_NBG_GATE,                // (the tests' own file)
        words: gateWords,
        write: (f, text) => fs.writeFileSync(f, text),
        touch: (f) => { const t = new Date(); fs.utimesSync(f, t, t); },
        setTimeout, log: (line) => log.info(line),
    });
    // the button settings back to their defaults (0.4.4): the menu's "Reset buttons" (asks first), or MENU held 25 s (keyreset.js,
    // for a screen that cannot be used). The drive mode settings and the "iDrive button assignment" switch stay as they are
    const resetKeys = (why) => {
        holds.stop(); keys.taken(); trace.taken();
        const n = bg.spec.settings.filter((s) => KEY_ROWS.indexOf(s.key) >= 0 && settings.get(s.key) !== s.default);
        n.forEach((s) => settings.set(s.key, s.default));
        log.info('buttons reset (' + why + '): ' + (n.map((s) => s.key).join(', ') || 'all were default'));
    };
    const menuReset = createKeyReset({ setTimeout, clearTimeout, reset: () => resetKeys('MENU held 25 s') });
    // the iPhone went away right after CarPlay was asked for: whatever would ask again stops, and BACK_MS later the car's own
    // screen is asked for ("No iPhone: open" if set, else Home), so the screen is not left on CarPlay's empty picture
    const iPhoneGone = () => {
        if (Date.now() - carplayAt > GONE_MS) return;
        carplayAt = -Infinity;
        trace.taken(); keys.taken(); holds.stop();
        log.info('iPhone gone right after CarPlay was asked: no more requests');
        setTimeout(() => back('iPhone gone'), BACK_MS);
    };
    // CarPlay's window (EMPTY_CP) in front without CarPlay owning the screen is black (seen 2026-12-25: asked for by its
    // number, and as the iPhone went away; MENU brought the picture back). EMPTY_MS later still so, with CarPlay saying
    // NATIVE (not just unknown): the car's own screen
    let frontAt = null;
    const back = (why) => {
        const to = settings.get('noPhone') === 'mobile' ? SCREENS.mobile : settings.get('noPhone') === 'com' ? COM : HOME;
        log.info(why + ': ' + to.visibleContext + ' asked');
        return Promise.resolve().then(() => (to === SCREENS.mobile ? screens.show('mobile') : showScreen(to)))
            .catch((e) => log.warn(why + ': screen failed: ' + (e && e.message || e)));
    };
    const onFront = (v) => {
        const id = v && typeof v === 'object' ? Number(v.visibleContext) : null;
        if (id !== EMPTY_CP) { frontAt = null; return; }
        const mine = frontAt = {};
        setTimeout(() => { if (frontAt === mine && owner === 'NATIVE') { frontAt = null; back('CarPlay\'s window empty'); } }, EMPTY_MS);
    };
    const safe = (name, fn) => (v) => { try { fn(v); } catch (e) { log.warn(name + ': ' + (e && e.message || e)); } };
    // the first value of each signal, with its time since the app started: what a late start waits for
    const got = {};
    const first = (name, fn) => safe(name, (v) => { if (!got[name]) { got[name] = true; log.mark('first value: ' + name); } fn(v); });
    const connected = (name, s) => {
        if (s && s.proxy && !s.error) log.mark('connected: ' + name + (s.available ? '' : ', no answer yet'));
        else log.mark('not connected: ' + name + ': ' + (s && s.error || 'nothing'));
        return s;
    };
    settings.onChange(safe('settings', () => { ctrl.reload(); screens.watch(); }));
    // one at a time: the binding takes its set-ups in turn (signals.js)
    Promise.resolve()
        .then(() => signals.watch(V2, '1', { statusCarSpeed2: first('speed', ctrl.onSpeed) }, log))
        .then((s) => connected('speed', s))
        .then(() => signals.watch(FES, '1', { statusFESVehicleDynamicSwitchHMI: first('driving mode', ctrl.onMode) }, log))
        .then((s) => { fes = connected('driving mode', s); })
        .then(() => watchState(signals, log, first('car state', (n) => { log.info('car state ' + n); wake.onState(n); ctrl.onState(n); })))
        .then((s) => connected('car state', s))
        .then(() => signals.watch(CCU, '1', { statusPushButtonsState: first('buttons', (v) => { if (!keysOn()) return; menuReset.onButtons(v); wake.onButtons(v); noPhone.onButtons(v); trace.onButtons(v); holds.onButtons(v); keys.onButtons(v); }), statusRotaryEncoderState: first('joystick', (v) => { if (keysOn()) { wake.onKnob(v); noPhone.onKnob(v); holds.onKnob(v); } }) }, log))
        .then((s) => { ccu = connected('buttons', s); })
        .then(() => signals.watch(HMI, 'HMI_CID', {}, log))
        .then((s) => { hmi = connected('screen control', s); })
        .then(() => signals.watch(HMC, 'HMI_CID', { currentGraphicalContext: safe('screen in front', onFront) }, log))
        .then((s) => { hmc = connected('current screen', s); screens.watch(); })
        // CarPlay last: nothing else waits for it (it may answer late, or not at all without a phone)
        .then(() => signals.watch(CP, 'CarPlayManagerInst1', { entryButtonSetup: safe('iPhone signal', (v) => { const was = noPhone.signal(); noPhone.onSetup(v); if (was !== null && was !== 0 && noPhone.signal() === 0) iPhoneGone(); }) }, log))
        .then((s) => {
            cp = connected('carplay', s);
            return s && s.proxy && !s.error && typeof signals.on === 'function' ? signals.on(s.proxy, 'onScreenChange', safe('screen', (v) => { const x = v && typeof v === 'object' ? v.screenOwner : v; if (x === 'NATIVE' || x === 'PROJECTED') owner = x; trace.onScreen(v); keys.onScreen(v); }), log) : null;
        })
        .then(() => { log.mark('all connected'); gate.start(); })
        .catch((e) => log.warn('start: ' + (e && e.message || e)));
    return { ctrl, keys, trace, resetKeys, setListener: (fn) => { listener = fn; } };
}

mgu.run({
    background,
    async start(ctx) {
        const ui = ctx.ui;
        const bgx = ctx.background;
        const showKeys = () => Promise.all(KEY_ROWS.map((k) => ui.visible('SET_' + k.toUpperCase(), ctx.settings.get('keys') === true))
            .concat(ui.visible('BTN_RESET_KEYS', ctx.settings.get('keys') === true)));
        // "Reset buttons": the first press asks (the row says so for ARM_MS), a second one within it resets
        const ARM_MS = 5000, RESET = () => tr('Reset buttons', 'Сбросить кнопки');
        let armed = null;
        ui.onClick('BTN_RESET_KEYS', () => {
            if (armed) {
                clearTimeout(armed); armed = null;
                if (bgx) bgx.resetKeys('menu');
                const t = setTimeout(() => ui.text('BTN_RESET_KEYS', RESET()), 3000); if (t.unref) t.unref();
                return ui.text('BTN_RESET_KEYS', tr('Buttons reset', 'Кнопки сброшены'));
            }
            armed = setTimeout(() => { armed = null; ui.text('BTN_RESET_KEYS', RESET()); }, ARM_MS);
            if (armed.unref) armed.unref();
            return ui.text('BTN_RESET_KEYS', tr('Press again to reset', 'Нажмите ещё раз для сброса'));
        });
        ctx.settings.onChange((key) => { if (key === 'keys') showKeys(); });
        // The two status lines are written only while the menu is on the screen, a changed line only, one write at a time: up to
        // 0.3.8 every km/h went to the HMI, also with the menu closed, and it stopped answering at the start of a drive (the
        // owner's log, 2026-12-24)
        let written = [], writing = false, again = false;
        const show = (always) => {
            // not while a drop-down (an HMI popup) covers the menu: the HMI went black once with one open (2026-12-25, cause
            // not known); the lines are written when the menu has the focus again
            if (!bgx || (always !== true && (!ui.isVisible('MAIN') || (typeof ui.hasFocus === 'function' && !ui.hasFocus('MAIN'))))) return Promise.resolve();
            if (writing) { again = true; return Promise.resolve(); }
            writing = true;
            const lines = statusLines(bgx.ctrl.status()), was = written;
            written = lines;
            return Promise.all(['STATUS', 'LAST'].map((n, i) => (lines[i] !== was[i] ? ui.text(n, lines[i]) : null)))
                .catch(() => { written = []; })
                .then(() => { writing = false; if (again) { again = false; return show(); } return null; });
        };
        show(true);
        if (bgx) bgx.setListener(() => show());
        ui.onVisible((name, on) => { if (name === 'MAIN' && on) { written = []; show(); } });
        if (typeof ui.onFocus === 'function') ui.onFocus((name, on) => { if (name === 'MAIN' && on) show(); });
        // the "Log" screen: read when it opens and on its two buttons
        const logFile = path.join(ctx.dataDir || '.', LOG_FILE);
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
        await showKeys();
    },
});

