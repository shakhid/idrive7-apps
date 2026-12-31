'use strict';
/*
 * pad.js - the touchpad on top of the iDrive knob (settings "pad" and after it): scrolls BMW's lists and CarPlay's lists and pages, walks the frame over
 * CarPlay's icons, moves and zooms the maps, opens things by the person's own signs. Made and tried as the app iDrive Touchpad (2026-12-31,
 * apps/idrive_touchpad: touch.js, hand.js, signs.js, actions.js, knob.js, overlay.js and the pages are the same files; a test looks).
 *
 * Off (the default) nothing of it is loaded, connected or asked of the car: only the last values of signals that the app reads anyway are kept.
 * Switched on: the modules, two connections of its own (the pad, the gear), and touch mode, on in P (or always, setting "when").
 * Switched off again: touch mode off, the pad then sends nothing; the two connections stay till the next start.
 * MENU held 25 s (keyreset.js, a way out of a black screen) switches it off too, also without the buttons of the app; the signs and settings stay.
 * No other app may use the pad at the same time: iDrive Touchpad has to be uninstalled.
 */
const fs = require('fs');
const path = require('path');
const { createKeyReset } = require('./keyreset');
const { tr } = require('./view');

// a tap with two fingers pauses the song only on a screen of the music: BMW's MEDIA menu, one that belongs to such an application of the HMI (its names are
// not known for sure, so they are in the log), or one where a tap has started a song before
const MUSIC = /MEDIA|ENTERTAIN|AUDIO|MUSIC|TUNER/i, MEDIA_MENU = 20032, START_MS = 4000;
const PAD = 'de.bmw.infotainment.ControllerElements', GEAR = 'de.bmw.infrastructure.VehicleInformation';

/**
 * o: { settings, signals, log: { info, warn }, dataDir, name (of the files and of the renderer's connection), taken() - a sign opens something: whatever
 *      still brings CarPlay back after a press of NAV / MAP ends; press(key), track(name), music: buttons.js }
 */
function createPad(o) {
    const { settings, signals, log } = o;
    const file = (f) => path.join(o.dataDir || '.', o.name + '-pad' + f), FLAG = file('.on');
    const isOn = () => settings.get('pad') === true;
    // what the app's own subscriptions told last, for a pad switched on later
    const last = {};
    let links = {}, core = null, shown = false, started = false;
    const safe = (name, fn) => (v) => { try { fn(v); } catch (e) { log.warn(name + ': ' + (e && e.message || e)); } };
    // JSON files of our own: a broken or missing one is as none, and a new one takes the old one's place whole
    const load = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
    const save = (f, v) => { try { fs.writeFileSync(f + '.tmp', JSON.stringify(v)); fs.renameSync(f + '.tmp', f); } catch (e) { log.warn(path.basename(f) + ': ' + (e && e.message || e)); } };

    function build() {
        const Car = require('./kit/car');
        const { createTouch, CARPLAY, BMW_MAP } = require('./touch');
        const { createHand, MAPS, sender, listening } = require('./hand');
        const { createSigns } = require('./signs');
        const { createActions, IDS, KEYS, SCREENS } = require('./actions');
        const { createKnob } = require('./knob');
        const { createScreens } = require('./screens');
        const { createOverlay } = require('./overlay');
        let alive = 0, stage, speed, front = 0, context = null, iphone, ready = false;
        const clock = () => { const h = process.hrtime(); return h[0] * 1000 + h[1] / 1e6; };
        const udp = sender((l) => log.warn(l));
        const hand = createHand({
            now: clock, setTimeout, send: udp.send, log() {}, middle: () => (front === CARPLAY ? 1200 : 960),
            gain: () => (Number(settings.get('speed')) || 100) / 100, coast: () => settings.get('glide') !== false,
        });
        const proxy = (k) => links[k] && links[k].proxy;
        const call = (k, method, args, ms) => (proxy(k) ? signals.call(proxy(k), method, args, ms) : Promise.reject(new Error('no connection')));
        const signs = createSigns({ acts: IDS, load: () => load(file('-signs.json')), save: (l) => { save(file('-signs.json'), l); screens.watch(); } });
        const screens = createScreens({
            screens: SCREENS, saved: load(file('-screens.json')), save: (v) => save(file('-screens.json'), v), setTimeout,
            wanted: () => (isOn() ? signs.list().map((s) => (KEYS[s.act] ? KEYS[s.act][1] : s.act)) : []), read: () => Promise.resolve(context),
            ask: (c) => call('hmi', 'requestGraphicalContext', { initiator: 'SPEECH', context: c }, 3000),
        });
        // a button asked for by a sign: what the app has for it, else BMW's own press through the service, else BMW's screen by its number
        let did = null;
        const key = (k, screen) => Promise.resolve(o.press ? o.press(k) : { did: 'bmw' }).then((r) => {
            if (r.did !== 'bmw') { did = r.did; log.info('sign: button ' + k + ' does ' + r.did); return r.reply; }
            return presser.key(k).then((ok) => (ok ? undefined : screens.show(screen)));
        });
        const actions = createActions({
            key, track: (a) => (o.track ? o.track(a) : Promise.reject(new Error('no player'))),
            log: (l) => log.info(l), phone: () => iphone !== 0, screen: (n) => screens.show(n), carplay: (url) => call('cp', 'requestProjectedScreen', { url }, 4000) });
        const overlay = createOverlay({
            client: () => new (require('./kit/renderd').RenderClient)(o.name + '_sign', log), recorder: (w, h) => new (require('./kit/record').Recorder)(w, h),
            setTimeout, clearTimeout, log: (l) => log.warn(l), place: () => settings.get('signPlace'), closed: () => { if (!shown) require('./kit/gauges').drop(); },
        });
        // a sign opened something: a map of CarPlay is then also the one whose buttons are pressed, unless the person chooses it
        const opened = (act) => {
            if (settings.get('signMap') !== false && MAPS[act] && settings.get('map') !== act) { settings.set('map', act); log.info('map in CarPlay: ' + MAPS[act].name); }
            touch.map(!!MAPS[act] || act === 'cpmaps');
        };
        const drawn = (pts) => {
            const s = signs.match(pts);
            if (!s) { const n = signs.nearest(pts); log.info('sign: not known' + (n ? ', nearest ' + n : ', too small')); overlay.end(tr('Unknown sign', 'Знак не узнан'), false); return; }
            overlay.end(actions.title(s.act, tr), true);
            if (o.taken) o.taken();
            did = null;
            actions.open(s.act).then((r) => { if (r === 'ok') opened(did || s.act); else overlay.end(r === 'phone' ? tr('No iPhone connected', 'iPhone не подключён') : tr('Did not open', 'Не открылось'), false); });
        };
        const tail = (f, n) => {
            const fd = fs.openSync(f, 'r');
            try { const size = fs.fstatSync(fd).size, b = Buffer.alloc(Math.min(n, size)); fs.readSync(fd, b, 0, b.length, size - b.length); return b.toString('utf8'); } finally { fs.closeSync(fd); }
        };
        const presser = createKnob({ write: (f, t) => fs.writeFileSync(f, t), tail, setTimeout, now: Date.now, log: (l) => log.info(l) });
        const songs = {};
        let choseAt = -Infinity, choseOn = 0;
        const music = o.music && {
            listed: () => o.music.listen(() => {
                if (clock() - choseAt > START_MS) return;
                choseAt = -Infinity; songs[choseOn] = true;
                setTimeout(() => { if (front !== CARPLAY && front !== BMW_MAP) songs[front] = true; }, 1000);      // BMW may go on to the song's own screen
            }),
            chosen: (n) => { choseAt = clock(); choseOn = n; },
            music: (n) => Promise.resolve().then(o.music.app).catch(() => null).then((a) => {
                const app = String(a && typeof a === 'object' ? a.name || a.value || a.currentActiveApplication || '' : a || '').slice(0, 40);
                const yes = n === MEDIA_MENU || songs[n] || MUSIC.test(app);
                log.info('tap: ' + (yes ? 'the song' : 'nothing to do') + ', screen ' + n + ' ' + (app || '?'));
                if (yes) o.music.toggle();
                return !!yes;
            }).catch((e) => { log.warn('tap: ' + (e && e.message || e)); return true; }),
        };
        const touch = createTouch(Object.assign({}, music, {
            knob: presser.press, turn: presser.turn,
            signs: {
                hold: () => (settings.get('signs') !== false && signs.list().length ? Number(settings.get('signMs')) || 500 : 0),
                begin: () => overlay.begin(tr('Draw your sign', 'Рисуйте знак')), line: overlay.line, done: drawn, cancel: overlay.hide, more: signs.more,
            },
            now: clock, setTimeout, hand, log: (l) => log.info(l), get: (k) => (k === 'enabled' ? isOn() : settings.get(k)), screen: () => front,
            parked: () => stage === 'P' && !(speed >= 1),
            standing: () => isOn() && speed < 1,
            setMode: (on) => (proxy('ccu') ? signals.set(proxy('ccu'), 'ccsControlTouchCCU', {
                aliveControlTouchZBEFrontSide: alive = (alive + 1) % 15, controlTouchActiveFrontSide: on ? 'TOUCH_AKTIV' : 'TOUCH_NICHT_AKTIV', controlIcon: 15 }, 3000)
                : Promise.reject(new Error('no connection to the knob'))),
            flag: (on) => { try { if (on) fs.writeFileSync(FLAG, '1'); else if (fs.existsSync(FLAG)) fs.unlinkSync(FLAG); } catch (e) { log.warn('pad file: ' + (e && e.message || e)); } },
        }));
        const update = () => { if (ready) touch.update(); };
        const gear = (g) => { if (g === stage) return; stage = g; log.info('gear ' + g); update(); };
        const on = {
            knob: touch.onKnob,
            front(v) {
                const n = v && v.visibleContext !== undefined ? Number(v.visibleContext) : 0;
                context = v;
                if (n === front) return;
                front = n; touch.onScreen();
            },
            speed(v) {
                const x = v && v.speedVehicleCentreOfGravity, was = speed >= 1;
                speed = x === 65535 || x === undefined ? undefined : x * 0.015625;
                if ((speed >= 1) !== was) update();
            },
            phone(v) {
                const x = v && typeof v === 'object' ? (v.entryButtonSetup !== undefined ? v.entryButtonSetup : v.value) : v;
                if (x !== undefined && x !== null && x !== '' && typeof x !== 'boolean' && isFinite(Number(x))) iphone = Number(x);
            },
        };
        ['front', 'speed', 'phone'].forEach((k) => { if (last[k] !== undefined) on[k](last[k]); });
        // one at a time: the binding takes its set-ups in turn (signals.js)
        Promise.resolve()
            .then(() => signals.watch(PAD, '1', { ZBETouchFrontSide: safe('pad', touch.feed) }, log))
            .then((s) => { if (s && s.error) log.warn('pad: ' + s.error); })
            .then(() => signals.watch(GEAR, '1', {
                statusGearboxDrive: safe('gear', (v) => { const x = v && v.statusActualStageDrive, g = { 1: 'P', 2: 'R', 3: 'N', 4: 'D' }[x] || x; if (/^[PRND]$/.test(g)) gear(g); }),
                DataPowerTrain2: safe('gear', (v) => { const g = Car.selectionOf(v && v.statusGearSelectionDrive); if (g && g.stage) gear(g.stage); }),
            }, log))
            .then(() => {
                ready = true;
                try { log.info('the HMI listens for touches: ' + (listening(fs.readFileSync('/proc/net/udp', 'utf8')) ? 'yes' : 'no')); } catch (e) { /* not on this unit */ }
                // left on by a start that ended badly: off, or on again if it may work now
                if (fs.existsSync(FLAG)) touch.off().catch(() => {});
                update(); screens.watch();
            })
            .catch((e) => log.warn('pad: ' + (e && e.message || e)));
        return { on, update, overlay, screens, parts: { signs, touch, note: (l) => log.info('sign: ' + l) } };
    }
    const need = () => { if (!core && started) { try { core = build(); } catch (e) { log.warn('pad: ' + (e && e.message || e)); } } return core; };
    const tell = (k, v) => { last[k] = v; if (core) core.on[k](v); };
    const menu = createKeyReset({ setTimeout, clearTimeout, holdMs: o.menuMs, reset: () => { if (isOn()) { log.info('touchpad off: MENU held 25 s'); settings.set('pad', false); } } });
    let was = isOn();
    return {
        /** FrontCCU.statusPushButtonsState */
        onButtons: safe('buttons', (v) => { if (isOn()) menu.onButtons(v); }),
        /** the services, as the app's subscriptions give them: ccu, hmi, cp */
        use(what) { links = Object.assign({}, links, what); },
        /** everything else is connected */
        start() { started = true; if (isOn() || fs.existsSync(FLAG)) need(); },
        /** a setting changed */
        changed() {
            const now = isOn();
            if (now) need();
            if (core) { if (now !== was) { log.info('touchpad switched ' + (now ? 'on' : 'off')); if (!now) core.overlay.hide(); core.screens.watch(); } core.update(); }
            was = now;
        },
        onKnob: safe('knob', (v) => { if (core) core.on.knob(v); }),
        /** HMIContext.currentGraphicalContext, Vehicle2.statusCarSpeed2, CarPlayManager.entryButtonSetup */
        onFront: safe('screen in front', (v) => tell('front', v)), onSpeed: safe('speed', (v) => tell('speed', v)), onSetup: safe('iPhone', (v) => tell('phone', v)),
        /** for its page: { signs, touch, note(line) }, null while there is nothing (off) */
        parts() { const c = isOn() ? need() : core; return c && c.parts; },
        /** the app's screen is open or closed */
        shown(on) { shown = on; if (!on && core) core.parts.touch.record(null); },
    };
}

module.exports = { createPad };
