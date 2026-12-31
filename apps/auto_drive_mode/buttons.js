'use strict';
/*
 * buttons.js - the controller's keys and knob, as Auto Drive Mode ("iDrive button assignment") and iDrive Buttons have them:
 * one file in both apps (a test keeps them equal). It wires the parts that decide (carplay.js, holds.js, trace.js, nophone.js,
 * screens.js, gate.js, keyreset.js) to the car. The app subscribes to the signals and hands over what arrives.
 *
 * A short press of NAV, MAP, COM or MEDIA (settings navCarplay, mapCarplay, comPress, mediaPress: 'bmw' = BMW's own, CarPlay
 * or one of its apps, a screen of the car) acts when the key is let go; a key held 0.7 s or longer is left to BMW. With iDrive
 * Buttons Service (the library nav-buttongate in the car's HMI) the car does not see such a short press at all, so BMW's
 * screen does not come first; held 2 s it does, and then the key is BMW's (a press of up to 2 s is the app's).
 * NAV, MAP, MENU, COM, MEDIA held, or the knob tilted: navHold, mapHold, menu, com, media, knobUp... (holds.js).
 * "No iPhone: open" (noPhone, noPhoneWhen): nophone.js. "Second press of NAV/MAP opens BMW map": carplaySecond.
 * 'next' / 'prev' for a press or a hold: a track on or back (tracks.js). "Voice key on the wheel (with CarPlay)" (voiceKey: 'siri'):
 * the service lets the wheel's voice key start Siri on a press and BMW's assistant on a hold, only while the car says an iPhone is on.
 * "Fast-forward / rewind on hold" (windHold, Auto Drive Mode 0.4.9): a hold set to a track that is held on winds until it is let go (tracks.js).
 * "Reset buttons" (asks first) and MENU held 25 s (keyreset.js, no question: for a black screen): every key back to the car's own.
 */
const fs = require('fs');
const path = require('path');
const carplay = require('./carplay');
const { createHolds, SCREENS, CARPLAY, isCarplay, TRACKS, isTrack, TILT_MS } = require('./holds');
const { createScreens } = require('./screens');
const { createTrace } = require('./trace');
const { createNoPhone, COM } = require('./nophone');
const { createGate } = require('./gate');
const { createKeyReset } = require('./keyreset');
const { createTracks, createTrackKeys } = require('./tracks');
const { tr } = require('./view');

const HOME = { visibleContext: 20000, focusIndex: 0, listIndex: 0 };    // the HMI's Home screen (BMW G30)
const GONE_MS = 10000, BACK_MS = 1500;
const EMPTY_CP = 21238, EMPTY_MS = 2000;          // the HMI's CarPlay window, and how long it may be in front without CarPlay
const HOLDS = { menu: 'menu', com: 'com', media: 'media', up: 'knobUp', down: 'knobDown', left: 'knobLeft', right: 'knobRight' };
// the keys with a setting for their short press, and the setting of their hold
const PRESS = { nav: 'navCarplay', map: 'mapCarplay', com: 'comPress', media: 'mediaPress' };
const HOLD_OF = { nav: 'navHold', map: 'mapHold', com: 'com', media: 'media' };
const MAPS = ['nav', 'map'];
const SOURCES = 'de.bmw.infotainment.entertainment.mediasource.MediaSource', PLAYER = 'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer';
const TILT_WORD = { up: 'tn', right: 'te', down: 'ts', left: 'tw' };
const ARM_MS = 5000;                               // "Reset buttons": how long the second press is waited for

/** what "Reset buttons" puts back: the car's own where a setting has it, else the setting's default */
function originalOf(s) {
    const has = (v) => (s.options || []).some((x) => x[0] === v);
    return has('bmw') ? 'bmw' : has('none') ? 'none' : s.default;
}

/** the gate file (gate.js): writable by either app, whichever made it. Never O_CREAT on another's file (sticky folder) */
function writeGate(file, text) {
    let fd = null;
    try { fd = fs.openSync(file, 'r+'); } catch (e) {
        fs.writeFileSync(file, text);
        try { fs.chmodSync(file, 0o666); } catch (e2) { /* as it is */ }
        return;
    }
    try { fs.ftruncateSync(fd, 0); fs.writeSync(fd, text, 0); } finally { fs.closeSync(fd); }
}

/**
 * o: { settings, signals, spec, log: { info, warn }, dataDir, screensName (the file for the screens' numbers), on() -> are the
 *      keys the app's, rows: the settings "Reset buttons" puts back, isUp(watched) -> is that service there }
 */
function createButtons(o) {
    const { settings, signals, log, on, isUp } = o;
    let cp = null, hmi = null, hmc = null;
    // up to Auto Drive Mode 0.2.7 / iDrive Buttons 0.1.8 the MENU hold time went to 1500 ms: a longer saved time becomes the longest on offer
    if (Number(settings.get('menuHold')) > 1000) settings.set('menuHold', '1000');
    // older versions: "menu" was a checkbox for Apps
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
    // what a short press of NAV / MAP / COM / MEDIA does: 'bmw', 'carplay' or a screen of the car (holds.js SCREENS: Apps, Mobile devices, COM...)
    const pressOf = (key) => { const v = PRESS[key] ? settings.get(PRESS[key]) : undefined; return isCarplay(v) || isTrack(v) || (typeof v === 'string' && Object.prototype.hasOwnProperty.call(SCREENS, v)) ? v : v === true ? 'carplay' : 'bmw'; };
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
    // a track on or back (tracks.js): BMW's own players, connected only once a key is set to a track
    const players = {};
    const player = (inst) => {
        if (!players[inst]) {
            if (typeof signals.proxy !== 'function') return Promise.reject(new Error('no player connection'));
            players[inst] = signals.proxy(PLAYER, inst).then((p) => ({ call: (m, a) => signals.call(p, m, a, 3000), get: (f, ms) => p.getValue(f, ms), on: (f, fn) => signals.on(p, f, fn, log) }));
            players[inst].catch(() => { delete players[inst]; });
        }
        return players[inst];
    };
    // the names of a player's buttons in the car's own description of it, for tracks.js: any object there that has ITEM_NEXT, as a key or a value
    const buttonNames = () => {
        const seen = (x, d) => {
            if (!x || typeof x !== 'object' || d > 12) return null;
            const keys = Object.keys(x), vals = keys.map((k) => x[k]), own = (v) => (typeof v === 'string' ? v : v && typeof v.name === 'string' ? v.name : '');
            if (keys.indexOf('ITEM_NEXT') >= 0) return keys;
            if (vals.some((v) => own(v) === 'ITEM_NEXT')) return vals.map(own);
            for (const v of vals) { const r = seen(v, d + 1); if (r) return r; }
            return null;
        };
        return typeof signals.loadConfig === 'function' ? (seen(signals.loadConfig(PLAYER), 0) || []).filter((n) => /^[A-Z_]{3,30}$/.test(n)).slice(0, 40) : [];
    };
    let onPlay = null;                                 // told when a player starts (pad.js)
    const tracks = createTracks({ watch: (h) => signals.watch(SOURCES, '1', h, log), player, setTimeout, clearTimeout, log: (line) => log.info('track: ' + line), names: buttonNames, onPlay: () => { if (onPlay) onPlay(); } });
    let windEnd = null;                                // lets go of the track a hold keeps pressed
    const endWind = () => { const f = windEnd; windEnd = null; if (f) f(); };
    const longMs = (key) => (gate.words().split(' ').map((w) => w.replace('+', '')).indexOf(key) >= 0 ? 2000 : undefined);
    const trackKeys = createTrackKeys({
        keys: carplay.KEYS, action: (key) => (isTrack(pressOf(key)) ? pressOf(key) : null), longMs: (key) => longMs(key) || carplay.LONG_MS,
        now: () => Date.now(), play: (a) => tracks.play(TRACKS[a]),
    });
    // the keys whose short press is a track are not there for what brings a screen (carplay.js, trace.js, nophone.js)
    const screenKeys = (v) => {
        if (!v || typeof v !== 'object') return v;
        const mine = Object.keys(carplay.KEYS).filter((b) => isTrack(pressOf(carplay.KEYS[b])));
        if (!mine.length) return v;
        const left = Object.assign({}, v);
        mine.forEach((b) => { if (left[b] !== undefined) left[b] = 'KEINE_BETAETIGUNG'; });
        return left;
    };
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
                : k === 'longMs' ? longMs(key) : true),
        now: () => Date.now(), setTimeout, clearTimeout,
        request: (key) => { const p = pressOf(key); if (!isCarplay(p)) return showPress(p); if (MAPS.indexOf(key) < 0) return pressCarplay(CARPLAY[p]); lastPress = p; return trace.asked(pressCarplay(CARPLAY[p])); },
        log: (line) => log.info(line),
    });
    // the keys and the knob held (holds.js), apart from "Enabled" like NAV / MAP
    const holdAction = (key) => (!PRESS[key] ? settings.get(HOLDS[key])
        : isCarplay(settings.get(HOLD_OF[key])) && settings.get(HOLD_OF[key]) === pressOf(key) ? 'none' : settings.get(HOLD_OF[key]));
    // the car's screens and where the knob stands on them (screens.js): the numbers read from the car are the one thing kept in a file
    const screensFile = path.join(o.dataDir || '.', o.screensName);
    let saved = null;
    try { saved = JSON.parse(fs.readFileSync(screensFile, 'utf8')); } catch (e) { /* nothing read yet */ }
    const screens = createScreens({
        screens: SCREENS, saved, setTimeout,
        wanted: () => (on() ? ['nav', 'map'].concat(Object.keys(HOLDS)).map(holdAction).concat(Object.keys(PRESS).map(pressOf),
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
            if (isTrack(action)) {
                endWind();
                return tracks.play(TRACKS[action], settings.get('windHold') === true ? new Promise((res) => { windEnd = res; }) : undefined);
            }
            const t0 = Date.now();
            const p = Promise.resolve(screens.has(action) ? screens.show(action) : wantCarplay(CARPLAY[action]));
            // a refusal comes as an error or as an answer with an error code in it
            p.then((r) => { const c = r ? r.errorCode : undefined; if (c !== undefined && ['OK', 'E_OK', 0].indexOf(c) < 0) throw new Error(c); log.info('hold: ' + action + ' answered after ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s'); })
                .catch((e) => log.warn('hold: ' + action + ' failed: ' + (e && e.message || e)));
            return p;
        },
        ended: endWind,
        shown: (action) => (screens.has(action) ? field('currentGraphicalContext').then((c) => screens.is(action, c))
            : noPhone.shown(() => (owner === null ? null : owner === 'PROJECTED'))),
        // the hold takes the screen: whatever still brings CarPlay back after a NAV / MAP press ends
        taken: () => { trace.taken(); keys.taken(); trackKeys.taken(); },
    });
    // NAV / MAP / COM / MEDIA hidden from the car's HMI (iDrive Buttons Service 0.2.1 for COM and MEDIA): a key set to a screen
    // of the car always, one set to CarPlay while CarPlay can come (an iPhone, or a screen of the car for none, if "works on" has
    // the press) and not as "Second press" would leave it to BMW. "+": its hold is the app's too
    // the voice key: only with an iPhone on CarPlay as the car says it now; else every press is BMW's as in the original
    let siri = false;                                  // CarPlayManager.projectedSpeechActive: then a press must stop it, as in the original
    const voiceSwap = () => settings.get('voiceKey') === 'siri' && isUp(cp || {}) && noPhone.signal() !== null && noPhone.signal() !== 0;
    // a tilt with an action of its own: with its hold time, so BMW does not act on it once it was held (0.2.5 of the service)
    const tiltWords = () => Object.keys(TILT_WORD).filter((k) => { const a = holdAction(k); return isCarplay(a) || isTrack(a) || screens.has(a); })
        .map((k) => TILT_WORD[k] + (Number(settings.get('knobHold')) || TILT_MS));
    const gateWords = () => (!on() ? [] : Object.keys(PRESS).filter((k) => {
        const p = pressOf(k);
        if (p === 'bmw') return false;
        if (!isCarplay(p)) return true;              // a screen of the car, or a track
        if (settings.get('carplaySecond') === true && owner === 'PROJECTED' && MAPS.indexOf(k) >= 0) return false;
        const n = noPhone.signal();            // an iPhone there (as the car says; not yet believed is good enough here)
        return (n !== null && n !== 0) || (n === 0 && pressNoPhone() && (settings.get('noPhone') === 'com' || settings.get('noPhone') === 'mobile'));
    }).map((k) => { const h = settings.get(HOLD_OF[k]); return h === 'bmw' || h === 'none' || h === undefined ? k : k + '+'; }).concat(tiltWords(), voiceSwap() ? [siri ? 'speech' : 'voice'] : []));
    const gate = createGate({
        file: process.env.MGU_NBG_GATE,                // (the tests' own file)
        words: gateWords,
        rest: () => !on() || (settings.get('voiceKey') !== 'siri' && !tiltWords().length && Object.keys(PRESS).every((k) => pressOf(k) === 'bmw')),
        write: writeGate,
        // another app (Auto Drive Mode or iDrive Buttons) may have written the file since, or made it (its time cannot be set
        // then): written again in both cases
        touch: (f) => {
            const t = new Date();
            try { if (fs.readFileSync(f, 'utf8') === gate.words()) { fs.utimesSync(f, t, t); return; } } catch (e) { /* written below */ }
            writeGate(f, gate.words());
        },
        setTimeout, log: (line) => log.info(line),
    });
    // the button settings back to their defaults (0.4.4): the menu's "Reset buttons" (asks first), or MENU held 25 s (keyreset.js,
    // for a screen that cannot be used). The drive mode settings and the "iDrive button assignment" switch stay as they are
    const resetKeys = (why) => {
        holds.stop(); keys.taken(); trace.taken(); trackKeys.taken();
        const n = o.spec.settings.filter((s) => o.rows.indexOf(s.key) >= 0 && settings.get(s.key) !== originalOf(s));
        n.forEach((s) => settings.set(s.key, originalOf(s)));
        log.info('buttons reset (' + why + '): ' + (n.map((s) => s.key).join(', ') || "all were the car's own"));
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
    let started = false;
    const wantTracks = () => { if (on() && ['nav', 'map'].concat(Object.keys(HOLDS)).map(holdAction).concat(Object.keys(PRESS).map(pressOf)).some(isTrack)) tracks.start(); };
    const safe = (name, fn) => (v) => { try { fn(v); } catch (e) { log.warn(name + ': ' + (e && e.message || e)); } };
    const front = safe('screen in front', onFront);
    return {
        keys, trace, resetKeys,
        /** the services, as the app's subscriptions give them */
        use(what) { if (what.cp !== undefined) cp = what.cp; if (what.hmi !== undefined) hmi = what.hmi; if (what.hmc !== undefined) hmc = what.hmc; },
        /** FrontCCU.statusPushButtonsState */
        onButtons(v) { if (!on()) return; const s = screenKeys(v); menuReset.onButtons(v); noPhone.onButtons(s); trace.onButtons(s); holds.onButtons(v); keys.onButtons(s); trackKeys.onButtons(v); },
        /** FrontCCU.statusRotaryEncoderState */
        onKnob(v) { if (!on()) return; noPhone.onKnob(v); holds.onKnob(v); },
        /** HMIContext.currentGraphicalContext */
        onFront: front,
        /** CarPlayManager.entryButtonSetup */
        onSetup(v) { const was = noPhone.signal(); noPhone.onSetup(v); if (noPhone.signal() === 0) siri = false; if (was !== null && was !== 0 && noPhone.signal() === 0) iPhoneGone(); },
        /** CarPlayManager.projectedSpeechActive: is Siri on */
        onSpeech(v) { const x = v && typeof v === 'object' ? (v.projectedSpeechActive !== undefined ? v.projectedSpeechActive : v.value) : v; siri = x === true || x === 1 || x === 'true'; },
        /** CarPlayManager.onScreenChange */
        onScreen(v) { const x = v && typeof v === 'object' ? v.screenOwner : v; if (x === 'NATIVE' || x === 'PROJECTED') owner = x; trace.onScreen(v); keys.onScreen(v); },
        /** a setting changed: a screen of the car may have to be read, the players connected */
        watchScreens: () => { if (!on()) holds.stop(); screens.watch(); if (started) { wantTracks(); gate.start(); } },
        /** everything is connected */
        startGate: () => { started = true; gate.start(); wantTracks(); },
        /** a sign on the touchpad (pad.js) set to the button key: what a short press of it does here -> Promise<{ did: the action, 'bmw' = nothing done, BMW's own; reply }> */
        press(key) {
            const p = on() && PRESS[key] ? pressOf(key) : 'bmw';
            const done = (reply) => ({ did: p, reply });
            if (p === 'bmw') return Promise.resolve(done());
            if (isTrack(p)) return this.track(p).then(done);
            return Promise.resolve(isCarplay(p) ? pressCarplay(CARPLAY[p]) : screens.show(p)).then(done);
        },
        track(a) { tracks.start(); return tracks.play(TRACKS[a]); },
        /** the players for the touchpad: listen(fn) connects them, fn() when one starts to play; toggle(): pause, and on again; app(): whose screen is in front */
        music: { listen(fn) { onPlay = fn; tracks.start(); }, toggle: () => { tracks.start(); return tracks.toggle(); }, app: () => field('currentActiveApplication') },
        /** what the keys do now: { press: [keys with their own short press], held: [keys and tilts with a hold] } */
        assigned() {
            if (!on()) return { press: [], held: [] };
            const act = (a) => isCarplay(a) || isTrack(a) || screens.has(a);
            return { press: Object.keys(PRESS).filter((k) => pressOf(k) !== 'bmw'), held: ['nav', 'map'].concat(Object.keys(HOLDS)).filter((k) => act(holdAction(k))) };
        },
    };
}

/** the menu's "Reset buttons" (BTN_RESET_KEYS): the first press asks (the row says so for ARM_MS), a second one within it resets */
function wireReset(ui, reset) {
    const RESET = () => tr('Reset buttons', 'Сбросить кнопки');
    let armed = null;
    ui.onClick('BTN_RESET_KEYS', () => {
        if (armed) {
            clearTimeout(armed); armed = null;
            reset();
            const t = setTimeout(() => ui.text('BTN_RESET_KEYS', RESET()), 3000); if (t.unref) t.unref();
            return ui.text('BTN_RESET_KEYS', tr('Buttons reset', 'Кнопки сброшены'));
        }
        armed = setTimeout(() => { armed = null; ui.text('BTN_RESET_KEYS', RESET()); }, ARM_MS);
        if (armed.unref) armed.unref();
        return ui.text('BTN_RESET_KEYS', tr('Press again to reset', 'Нажмите ещё раз для сброса'));
    });
}

module.exports = { createButtons, wireReset, originalOf, writeGate, PRESS, HOLD_OF, HOLDS };
