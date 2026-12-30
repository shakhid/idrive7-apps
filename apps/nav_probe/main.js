'use strict';
/*
 * nav_probe - "NAV Probe": a test program for finding out how the NAV button could always open CarPlay. It subscribes
 * to a few values and reads a file; the one request it sends is the Open CarPlay button's (below), on a press only.
 * Since 0.3 it also looks for a way to open the car's own Apps menu when MENU is held (see Apps search).
 *
 *   - Events: what the car reports while you press the buttons and start or stop a route in CarPlay: the controller's
 *     buttons (FrontCCU.statusPushButtonsState: which id is NAV), CarPlay's and Android Auto's "the phone is guiding"
 *     (projectedGuidanceActive, projectedGuidanceMetadataAvailable) and BMW's guidance (guidanceState, guidingProvider).
 *     Each change once, with the time to the millisecond; kept in the app's data folder (nav_probe-events.txt), so a
 *     restart of the head unit does not lose them. Mark puts a numbered line in between, to tell the steps apart.
 *   - Since 0.2: CarPlay's screen changes (onScreenChange), its speech / telephony flags, the HMI's application in
 *     front (HMIContext.currentActiveApplication, currentGraphicalContext); the Methods page: what the catalog and the
 *     app's installed interface say about requestProjectedScreen and the rest; and the Open CarPlay button, which
 *     calls CarPlayManager.requestProjectedScreen ONCE per press (the only request this app ever sends).
 *   - Since 0.3, Apps search: every interface of the catalog that could open one of the HMI's screens, with the arguments
 *     of its methods (finder.js openers), and the HMI's use cases (UseCaseRegistry.useCaseIds, read once). How long
 *     MENU (frontOperationButton1) was held goes to the events.
 *   - Since 0.3.1, Find Apps: learns the number of the car's Apps screen while the person opens it by hand (context.js),
 *     then turns the Hold MENU test on: MENU held 0.7 s asks the HMI for that screen (HMIControl.requestGraphicalContext).
 *     Without a learned screen the test opens this app's own screen. Open Apps asks for the screen once.
 *   - Since 0.4, Buttons (the first page): the number of any key pressed, how long it was held, what came on the screen,
 *     and the hold test: COM or MEDIA held asks for the Apps screen (buttons.js); since 0.4.1 the knob's tilts too. For adding them to the other apps.
 *   - Since 0.5, Screens (the first page): records the numbers of the screens the person opens (a Store program, a screen of
 *     BMW's) and asks for the chosen one again (screens.js); the hold test opens it too. For choosing what a hold opens.
 *   - Since 0.5.1: the QR events end with the HMI log of the NAV button gate (tool nav-buttongate, hmilog.js): what the
 *     HMI itself receives for the buttons, written down inside it. Step 1 of hiding NAV/MAP from BMW's map: only read.
 *   - Since 0.5.2: Open CarPlay sends a different url on each press, round and round (URLS: "", maps:, music:,
 *     nowplaying:, mobilephone:): which CarPlay app opens for which (for CarPlay maps / audio on a button); the screen
 *     shows the url sent. Record (Screens) and the events show what BMW's own "CarPlay maps" / "CarPlay audio" open.
 *   - Since 0.5.3: Open CarPlay is the first button (the car shows only the first few) and opens its own page: every press
 *     with its time, url and answer in large letters, and the next url, for one photo.
 *   - Since 0.5.6, Sensor (the first page): the touchpad on top of the knob (pad.js): the finger's trace on this page, over
 *     BMW's screens and CarPlay; in P Start test (0.5.7: opens CarPlay's map and music and BMW's list of apps and plays
 *     numbered gestures there) and Scroll (the finger on the knob), sent to the HMI as the display's own touches (hand.js),
 *     and Search maps: requestProjectedScreen with a search in the url (FIND), one a press.
 *     Writes touch mode of the controller, off again after.
 *   - Interfaces, Details, Types: what the head unit's SOME/IP catalog (/etc/oap/someip/someip-interfaces.json) has
 *     about the buttons, CarPlay and the HMI's screens and applications (finder.js).
 *   - QR events, QR catalog: the same as QR codes (the kit's QR log: kit/runtime/qrlog.js) for phone photos or a
 *     video (Auto: a page every 3 seconds); kit/tools/qrlog_decode.py turns them back into text.
 *
 * Started with the car (app.json autostart), so the events are there with or without the screen opened.
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const qr = require('./kit/qr');
const qrlog = require('./kit/qrlog');
const { createContexts, INITIATORS } = require('./context');
const { createButtons } = require('./buttons');
const { createScreens } = require('./screens');
const { createMedia } = require('./media');
const { createPad } = require('./pad');
const { createHand, label, listening, sender, SIZE } = require('./hand');
const { RenderClient } = require('./kit/renderd');
const { Recorder } = require('./kit/record');
const Car = require('./kit/car');
const hmilog = require('./hmilog');
const { t, getLanguage } = require('./kit/i18n');
const { scan, detail, shape, eventLines, services, calls, buildArgs, json, openers, wrap, voice } = require('./finder');

const CATALOG = process.env.MGU_SOMEIP_CATALOG || '/etc/oap/someip/someip-interfaces.json';
const AUTO_MS = 3000;     // the QR pages' slide show: a page every 3 seconds, round and round
// what is watched (read only); the instance from the catalog when it names one, else this one
const LIVE = [
    { iface: 'de.bmw.infotainment.controlelements.FrontCCU', inst: '1', fields: ['statusPushButtonsState', 'statusRotaryEncoderState'] },
    { iface: 'de.bmw.infotainment.a4a.carplay.CarPlayManager', inst: 'CarPlayManagerInst1', fields: ['projectedGuidanceActive', 'projectedGuidanceMetadataAvailable', 'projectedSpeechActive', 'projectedTelephonyActive', 'entryButtonSetup'], events: ['onScreenChange'] },
    { iface: 'de.bmw.infotainment.sdi.aap.androidautoprojectedmanager.AndroidAutoProjectedManager', inst: 'AndroidAutoProjectedManagerInst1', fields: ['projectedGuidanceActive', 'projectedGuidanceMetadataAvailable'] },
    { iface: 'de.bmw.infotainment.navigation.guiding.Guidance', inst: 'Main_Instance', fields: ['guidanceState', 'guidingProvider'] },
    { iface: 'de.bmw.infotainment.hmi.hmicontext.HMIContext', inst: 'HMI_CID', fields: ['currentActiveApplication', 'currentGraphicalContext'] },
    // 0.5.4: the wheel's voice key and BMW's assistant
    { iface: 'de.bmw.infotainment.controlelements.SteeringWheelPushButton', inst: '1', fields: ['statusPTTButton1', 'statusSearchSwitch1'] },
    { iface: 'de.bmw.infotainment.speech.dialog.Dialog', inst: 'HMISpeechHU', fields: ['dialogState'] },
];
// the voice key test: what its page shows (the others stay in the QR events), and what its short QR text keeps
const VOICE = { 'WHEEL.statusPTTButton1': 'Voice key', 'WHEEL.statusSearchSwitch1': 'Track keys', 'CP.projectedSpeechActive': 'Siri', 'VOICE.dialogState': 'BMW assistant' };
const VOICE_LINES = /(^====|^----|^no |WHEEL\.|VOICE\.| CP\.| TRACK )/;
const SOURCES = 'de.bmw.infotainment.entertainment.mediasource.MediaSource', PLAYER = 'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer';
const PAD = 'de.bmw.infotainment.ControllerElements', CCU = 'de.bmw.infotainment.controlelements.FrontCCU', CP_WINDOW = 21238;
const CP = 'de.bmw.infotainment.a4a.carplay.CarPlayManager', OPEN = 'requestProjectedScreen';
// requestProjectedScreen's url, one after another per press of Open CarPlay ("" = CarPlay as it was left)
const URLS = ['', 'maps:', 'music:', 'nowplaying:', 'mobilephone:'];
// 0.5.6: does a maps app in CarPlay take a search with the request that opens it
const FIND = ['maps://?q=airport', 'maps:?q=airport', 'http://maps.apple.com/?q=airport', 'waze://?q=airport', 'comgooglemaps://?q=airport'];
const SHORT = { FrontCCU: 'BTN', CarPlayManager: 'CP', AndroidAutoProjectedManager: 'AA', Guidance: 'NAV', HMIContext: 'HMI', SteeringWheelPushButton: 'WHEEL', Dialog: 'VOICE' };
const UCR = 'de.bmw.infotainment.hmi.usecasemanagement.UseCaseRegistry';
const MENU_KEY = 'frontOperationButton1', HOLD_MS = 700;
const MAX_EVENTS = 600, QR_NEWEST = 200;
const HMI = 'de.bmw.infotainment.hmi.', DIAG = 'de.bmw.infotainment.systemfunctions.diagnostics.job.HMI.DiagHMI';
const APPS = { visibleContext: 20588, focusIndex: 23259, listIndex: 1 };     // the Apps screen on a BMW G30, when Find Apps has not learned one
// BMW's list of apps (the car, 2026-12-30): asked for by Start test, the main menu (APPS) when the HMI refuses
const APP_LIST = { visibleContext: 20974, focusIndex: 100020, listIndex: 2 };
const SECTIONS = ['Screens', 'QR events', 'Buttons', 'Events', 'Methods', 'Interfaces', 'Details', 'Types', 'Services', 'Apps search', 'QR catalog'];
const SCREENS_VIEW = 0, QR_EVENTS = 1, BUTTONS_VIEW = 2, EVENTS_VIEW = 3, METHODS_VIEW = 4, SERVICES_VIEW = 8, APPS_VIEW = 9, QR_CATALOG = 10;
const W = 1600, H = 520, PITCH = 33, TOP = 112, LINES = 12;
const SIZES = ['large', 'medium', 'small'];

const two = (n) => (n < 10 ? '0' : '') + n;
const stamp = (d) => two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()) + '.' + String(d.getMilliseconds() + 1000).slice(1);

function load(log) {
    let db;
    try { db = JSON.parse(fs.readFileSync(CATALOG, 'utf8')); } catch (e) {
        const why = String(e && e.message || e);
        log.warn('catalog: ' + why);
        return { db: null, total: 0, ifaces: ['(no catalog: ' + why.slice(0, 70) + ')'], core: ['(no catalog)'], types: ['(no catalog)'], calls: ['(no catalog)'], openers: ['(no catalog)'], shape: [] };
    }
    const r = scan(db);
    r.db = db;
    r.types = detail(db);
    r.calls = calls(db);
    r.shape = shape(db);
    r.openers = openers(db);
    r.voice = voice(db);
    log.info('catalog: ' + r.total + ' interfaces, ' + r.ifaces.length + ' interface lines, ' + r.core.length + ' detail lines');
    return r;
}

function background(bg) {
    const { log } = bg;
    const result = load(log);
    const file = path.join(bg.dataDir || '.', 'nav_probe-events.txt');
    // the events kept from earlier runs (oldest first), then this run's
    let events = [];
    try { events = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.length).slice(-MAX_EVENTS); } catch (e) { /* the first run */ }
    const lastValue = {}, latest = {}, subs = {}, said = [];
    let listener = null, marks = 0;
    const save = () => {
        try { fs.writeFileSync(file, events.join('\n') + '\n'); } catch (e) { log.warn('events: ' + (e && e.message || e)); }
    };
    const push = (lines) => {
        events.push(...lines);
        if (events.length > MAX_EVENTS) events = events.slice(-MAX_EVENTS);
        save();
        if (listener) { try { listener(); } catch (e) { /* the screen is gone */ } }
    };
    push(['==== start ' + bg.spec.version + ' ' + new Date().toISOString().slice(0, 10) + ' ' + stamp(new Date())]);
    const instanceOf = (it) => {
        const ids = result.db && result.db.instanceIDs && result.db.instanceIDs[it.iface];
        const names = ids && typeof ids === 'object' ? Object.keys(ids) : [];
        return names.indexOf(it.inst) >= 0 || !names.length ? it.inst : names[0];
    };
    // MENU held HOLD_MS (still down): the Apps screen, once learned; before that this app's own screen (test on only)
    let menuAt = null, menuTimer = null, holdTest = false, openSelf = null, contexts = null, screens = null, isOwn = () => false;
    const isDown = (s) => s === 'TASTE_KURZ_GEDRUECKT' || s === 'TASTE_LANG_GEDRUECKT';
    const held = () => {
        menuTimer = null;
        if (!holdTest) return;
        const apps = contexts && contexts.target();
        push([stamp(new Date()) + ' HOLD: ' + (apps ? 'show Apps' : 'open own screen')]);
        Promise.resolve().then(() => (apps ? contexts.show() : openSelf ? openSelf() : null)).then(() => push([stamp(new Date()) + ' HOLD: asked']),
            (e) => push(['HOLD error: ' + String(e && e.message || e).slice(0, 120)]));
    };
    const menuKey = (v) => {
        const down = !!v && isDown(v[MENU_KEY]);
        if (down) {
            if (menuAt === null) { menuAt = Date.now(); menuTimer = setTimeout(held, HOLD_MS); }
            return;
        }
        if (menuAt === null) return;
        const ms = Date.now() - menuAt;
        menuAt = null;
        if (menuTimer) { clearTimeout(menuTimer); menuTimer = null; }
        push([stamp(new Date()) + ' MENU held ' + ms + ' ms']);
    };
    const buttons = createButtons({
        now: () => Date.now(), setTimeout, clearTimeout,
        ask: () => { if (screens && screens.selected()) return screens.show(); const c = contexts && contexts.target(); return request(HMI + 'hmicontrol.HMIControl', 'HMI_CID')('SPEECH', c && c.context || APPS); },
        log: (l) => push([stamp(new Date()) + ' ' + l]),
        changed: () => { if (listener) { try { listener(); } catch (e) { /* the screen is gone */ } } },
    });
    // the buttons that are down, not the eight idle ones each time
    const pressedOnly = (v) => {
        if (!v || typeof v !== 'object') return v;
        const o = {};
        Object.keys(v).forEach((k) => { if (v[k] !== 'KEINE_BETAETIGUNG' && v[k] !== 'SIGNAL_UNBEFUELLT') o[k] = v[k]; });
        return o;
    };
    // the knob: a message with every turn, so it is not kept as an event
    const handler = (name) => (name === 'BTN.statusRotaryEncoderState' ? buttons.onKnob : (v) => {
        const key = json(v);
        latest[name] = v;
        if (lastValue[name] === key) return;   // the car repeats itself: each change once
        lastValue[name] = key;
        if (VOICE[name]) {
            const one = v && typeof v === 'object' && Object.keys(v).length === 1 ? v[Object.keys(v)[0]] : v;
            said.push([stamp(new Date()), VOICE[name], typeof one === 'string' ? one : json(one)]);
            if (said.length > 40) said.shift();
        }
        push(eventLines(stamp(new Date()), name, name === 'BTN.statusPushButtonsState' ? pressedOnly(v) : v));
        if (name === 'BTN.statusPushButtonsState') { menuKey(v); buttons.onButtons(v); }
        if (name === 'HMI.currentGraphicalContext') buttons.onScreen(v);
        if (name === 'HMI.currentActiveApplication') buttons.onApp(v);
    });
    // read only: subscriptions, one interface at a time
    const watching = LIVE.reduce((p, it) => p.then(() => {
        const handlers = {}, tag = SHORT[it.iface.split('.').pop()];
        it.fields.forEach((f) => { handlers[f] = handler(tag + '.' + f); });
        return bg.signals.watch(it.iface, instanceOf(it), handlers, log)
            .then((sub) => {
                subs[it.iface] = sub || null;
                if (sub && sub.error) { push(['no ' + it.iface.split('.').pop() + ': ' + String(sub.error).slice(0, 70)]); return null; }
                // the events (broadcasts): each one logged as it comes, with its arguments
                return (it.events || []).reduce((q, ev) => q.then(() => {
                    if (!sub || !sub.proxy || typeof bg.signals.on !== 'function') return null;
                    return bg.signals.on(sub.proxy, ev, function () { push(eventLines(stamp(new Date()), tag + '.' + ev + '!', [].slice.call(arguments))); }, log)
                        .catch((e) => push(['no event ' + ev + ': ' + String(e && e.message || e).slice(0, 70)]));
                }), Promise.resolve());
            });
    }).catch((e) => push(['watch: ' + String(e && e.message || e).slice(0, 80)])), Promise.resolve());
    // the HMI's use cases (its screens and functions by id), read once per registry instance
    let useCases = ['(not read yet)'];
    const readUseCases = () => {
        const ids = result.db && result.db.instanceIDs && result.db.instanceIDs[UCR];
        const insts = (ids ? Object.keys(ids) : []).slice(0, 4);
        if (!insts.length || typeof bg.signals.proxy !== 'function') { useCases = ['(no UseCaseRegistry)']; return Promise.resolve(); }
        useCases = [];
        const readIds = {};
        const put = (l) => { useCases.push(...l); if (listener) { try { listener(); } catch (e) { /* the screen is gone */ } } };
        return insts.reduce((p, inst) => p.then(() => bg.signals.proxy(UCR, inst))
            .then((px) => {
                let done = false;
                return bg.signals.onAvailable(px, (up) => {
                    if (!up || done) return;
                    done = true;
                    px.getValue('useCaseIds', 4000).then((v) => {
                        const text = json(v), same = readIds[text];
                        readIds[text] = readIds[text] || inst;
                        put(same ? ['useCaseIds ' + inst + ': as ' + same] : wrap('useCaseIds ' + inst + ' ' + text).slice(0, 250));
                    },
                        (e) => put(['useCaseIds ' + inst + ': ' + String(e && e.message || e).slice(0, 70)]));
                });
            }).catch((e) => put(['registry ' + inst + ': ' + String(e && e.message || e).slice(0, 70)])), Promise.resolve());
    };
    // the HMI's screens: read and asked for on the first interface that answers
    const proxies = {};
    const proxyOf = (key, inst, iface) => proxies[key] || (proxies[key] = bg.signals.proxy(iface || key, inst).catch((e) => { delete proxies[key]; throw e; }));
    const field = (iface, inst) => proxyOf(iface, inst).then((p) => p.getValue('currentGraphicalContext', 1500));
    const request = (iface, inst) => (who, context) => proxyOf(iface, inst).then((p) => bg.signals.call(p, 'requestGraphicalContext', { initiator: who, context }, 3000));
    const targetFile = path.join(bg.dataDir || '.', 'nav_probe-apps.json');
    let saved = null;
    try { saved = JSON.parse(fs.readFileSync(targetFile, 'utf8')); } catch (e) { /* not learned yet */ }
    contexts = createContexts({
        sources: [
            { name: 'HMIContext', read: () => field(HMI + 'hmicontext.HMIContext', 'HMI_CID'), request: request(HMI + 'hmicontrol.HMIControl', 'HMI_CID') },
            { name: 'HMIContext2', read: () => field(HMI + 'hmicontext2.HMIContext2', '1'), request: request(HMI + 'hmicontrol2.HMIControl2', '1') },
            // the same number from the HMI's diagnosis (its status job, which only reads)
            { name: 'DiagHMI', read: () => proxyOf(DIAG, 'Inst1').then((p) => bg.signals.call(p, 'StatusGraphicalContext', buildArgs(result.db, DIAG, 'StatusGraphicalContext').value || {}, 3000))
                .then((r) => {
                    if (!r || r.STAT_VISIBLE_CONTEXT_WERT === undefined) throw new Error('answer ' + json(r === undefined ? null : r));
                    return { visibleContext: r.STAT_VISIBLE_CONTEXT_WERT, focusIndex: r.STAT_FOCUS_INDEX_WERT, listIndex: r.STAT_LIST_INDEX_WERT };
                }), request: request(HMI + 'hmicontrol.HMIControl', 'HMI_CID') },
        ],
        now: () => Date.now(), setTimeout, clearTimeout,
        log: (l) => push(wrap(stamp(new Date()) + ' ' + l)),
        changed: () => { if (listener) { try { listener(); } catch (e) { /* the screen is gone */ } } },
        target: saved,
        save: (x) => { holdTest = true; try { fs.writeFileSync(targetFile, JSON.stringify(x)); } catch (e) { log.warn('apps: ' + (e && e.message || e)); } },
    });
    // the screens the person opens: recorded, and asked for again
    const screensFile = path.join(bg.dataDir || '.', 'nav_probe-screens.json');
    let kept = null, boot = '';
    try { kept = JSON.parse(fs.readFileSync(screensFile, 'utf8')); } catch (e) { /* none yet */ }
    try { boot = fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(); } catch (e) { log.warn('boot id: ' + (e && e.message || e)); }
    screens = createScreens({
        read: () => field(HMI + 'hmicontext.HMIContext', 'HMI_CID'), request: request(HMI + 'hmicontrol.HMIControl', 'HMI_CID'),
        app: () => { const a = latest['HMI.currentActiveApplication']; return a === undefined || a === null ? null : String(a); },
        own: () => isOwn(), boot, saved: kept,
        save: (x) => { try { fs.writeFileSync(screensFile, JSON.stringify(x)); } catch (e) { log.warn('screens: ' + (e && e.message || e)); } },
        log: (l) => push(wrap(stamp(new Date()) + ' ' + l)),
        changed: () => { if (listener) { try { listener(); } catch (e) { /* the screen is gone */ } } },
        now: () => Date.now(), setTimeout, clearTimeout,
    });
    // 0.5.5: next / previous track, on a button of the page only
    const player = (inst) => proxyOf(PLAYER + '/' + inst, inst, PLAYER);
    const media = createMedia({
        setTimeout,
        player: (inst) => player(inst).then((p) => ({ call: (m, a) => bg.signals.call(p, m, a, 3000), get: (f) => p.getValue(f, 1500) })),
        log: (l) => {
            push(wrap(stamp(new Date()) + ' ' + l));
            said.push([stamp(new Date()), 'Track', l.replace(/^TRACK ITEM_/, '')]);
        },
        changed: () => { if (listener) { try { listener(); } catch (e) { /* the screen is gone */ } } },
    });
    const warm = () => { const i = media.instance(); if (i) player(i).catch((e) => log.warn('player: ' + (e && e.message || e))); };
    const watchSources = () => bg.signals.watch(SOURCES, '1', {
        sources: (v) => { media.onSources(v); warm(); }, activeSourceId: (v) => { media.onActive(v); warm(); },
    }, log).then((sub) => { subs[SOURCES] = sub || null; warm(); });
    // 0.5.6: the touchpad on the knob
    const padFile = path.join(bg.dataDir || '.', 'nav_probe-pad.on');
    let alive = 0, ownScreen = 0, stage, speed, view = () => 'no screen';
    const front = () => { const c = latest['HMI.currentGraphicalContext']; return c && c.visibleContext !== undefined ? Number(c.visibleContext) : 0; };
    // this page's own number, known from a press on it (isVisible alone was wrong at times, 2026-12-23)
    const inFront = () => isOwn() && (!ownScreen || front() === ownScreen);
    const padLog = (l) => push(wrap(stamp(new Date()) + ' ' + l));
    const sign = new Recorder(SIZE, SIZE);
    const drawStep = (n) => { const c = SIZE / 2; return sign.reset().clear([0, 0, 0, 0]).circle(c, c, c - 2, '#0b0d13').circle(c, c, c - 6, '#1c69d4').text(n, c, c + 21, 60, '#ffffff', { font: 'bold', align: 'center', literal: true }); };
    const udp = sender(padLog);
    const clock = () => { const h = process.hrtime(); return h[0] * 1000 + h[1] / 1e6; };
    const hand = createHand({ now: clock, send: udp.send, log: padLog, setTimeout });
    const pad = createPad({
        now: clock, setTimeout, hand, label: label(() => new RenderClient('nav_probe_step', log), drawStep),
        setMode: (on) => proxyOf(CCU, '1').then((p) => bg.signals.set(p, 'ccsControlTouchCCU', {
            aliveControlTouchZBEFrontSide: alive = (alive + 1) % 15, controlTouchActiveFrontSide: on ? 'TOUCH_AKTIV' : 'TOUCH_NICHT_AKTIV', controlIcon: 15 }, 3000)),
        view: () => view(),
        go: (where) => {
            if (where === 'own') { if (openSelf) openSelf(); return; }
            if (where !== 'menu') {
                if (where === 'map') { try { padLog('HAND port ' + (listening(fs.readFileSync('/proc/net/udp', 'utf8')) ? 'open' : 'nobody listens')); } catch (e) { padLog('HAND port not known: ' + (e && e.message || e)); } }
                open(where === 'map' ? 'maps:' : 'music:');
                return;
            }
            const ask = request(HMI + 'hmicontrol.HMIControl', 'HMI_CID');
            [APP_LIST, APPS].reduce((p, c) => p.then((ok) => ok || INITIATORS.reduce((q, who) => q.then((y) => y || ask(who, c).then((r) => {
                const a = r && r.errorCode !== undefined ? r.errorCode : r;
                padLog('PAD asked for ' + c.visibleContext + ' as ' + who + ': ' + json(a === undefined ? null : a));
                return a === 'E_OK';
            }, (e) => { padLog('PAD asked for ' + c.visibleContext + ' as ' + who + ' error: ' + String(e && e.message || e).slice(0, 80)); return false; })), Promise.resolve(false))), Promise.resolve(false));
        },
        parked: () => stage === 'P' && !(speed >= 1), screen: front,
        place: () => (front() === CP_WINDOW ? 'carplay' : inFront() ? 'own' : 'bmw'),
        wasOn: fs.existsSync(padFile),
        flag: (on) => { try { if (on) fs.writeFileSync(padFile, '1'); else if (fs.existsSync(padFile)) fs.unlinkSync(padFile); } catch (e) { log.warn('pad: ' + (e && e.message || e)); } },
        log: padLog,
        changed: () => { if (listener) { try { listener(); } catch (e) { /* the screen is gone */ } } },
    });
    const watchPad = () => bg.signals.watch(PAD, '1', { ZBETouchFrontSide: (v) => pad.feed(v) }, log).then((sub) => { subs[PAD] = sub || null; })
        .then(() => bg.signals.watch('de.bmw.infrastructure.VehicleInformation', '1', {
            statusGearboxDrive: (v) => { const x = v && v.statusActualStageDrive, s = { 1: 'P', 2: 'R', 3: 'N', 4: 'D' }[x] || x; if (/^[PRND]$/.test(s)) stage = s; },
            DataPowerTrain2: (v) => { const s = Car.selectionOf(v && v.statusGearSelectionDrive); if (s && s.stage) stage = s.stage; },
        }, log))
        .then(() => bg.signals.watch('de.bmw.infotainment.vehicle.Vehicle2', '1', { statusCarSpeed2: (v) => { const x = v && v.speedVehicleCentreOfGravity; speed = x === 65535 ? undefined : x * 0.015625; } }, log));
    // connected ahead of the first press: a service answers only some time after its proxy is made
    const connect = () => [['hmicontext.HMIContext', 'HMI_CID'], ['hmicontext2.HMIContext2', '1'], ['hmicontrol.HMIControl', 'HMI_CID'], ['hmicontrol2.HMIControl2', '1'], [DIAG, 'Inst1']]
        .reduce((p, x) => p.then(() => proxyOf(x[0] === DIAG ? DIAG : HMI + x[0], x[1])).catch((e) => log.warn(x[0] + ': ' + (e && e.message || e))), Promise.resolve());
    watching.then(watchPad).catch((e) => log.warn('pad: ' + (e && e.message || e))).then(watchSources).catch((e) => log.warn('sources: ' + (e && e.message || e))).then(readUseCases).then(connect).catch((e) => log.warn('use cases: ' + (e && e.message || e)));
    // what the app's installed interface (someipInterfaces, made at install) says about the call and the event
    const installed = () => {
        try {
            const cfg = bg.signals.loadConfig ? bg.signals.loadConfig(CP) : null;
            if (!cfg) return ['(no installed interface)'];
            const pick = (x, n) => (x && typeof x === 'object' ? (Array.isArray(x) ? x.find((e) => e && e.name === n) : x[n]) : undefined);
            return [].concat(...[['methods', OPEN], ['broadcasts', 'onScreenChange'], ['events', 'onScreenChange']].map(([k, n]) => {
                const e = pick(cfg[k], n);
                return e === undefined ? [] : eventLines('installed', k + '.' + n, e);
            }), eventLines('installed', 'keys', Object.keys(cfg)));
        } catch (e) { return ['installed: ' + String(e && e.message || e).slice(0, 80)]; }
    };
    let opening = false, urlAt = 0, findAt = 0;
    /** Open CarPlay: CarPlayManager.requestProjectedScreen, once, with the catalog's arguments at their defaults; logged with the answer. */
    const open = (find) => {
        if (opening) return Promise.resolve('busy');
        const sub = subs[CP];
        if (!sub || !sub.proxy || typeof bg.signals.call !== 'function') { push(['OPEN not sent: no CarPlayManager connection']); return Promise.resolve('no connection'); }
        const b = buildArgs(result.db, CP, OPEN);
        const args = b.ok ? b.value : {};
        const url = find || URLS[urlAt];
        if (!find) urlAt = (urlAt + 1) % URLS.length;
        args.url = url;
        const said = '"' + url + '" ';
        opening = true;
        push(eventLines(stamp(new Date()), 'OPEN ' + OPEN + ' sent' + (b.ok ? '' : ' (' + b.why + ', no arguments)'), args));
        return bg.signals.call(sub.proxy, OPEN, args, 4000)
            .then((reply) => { push(eventLines(stamp(new Date()), 'OPEN answer', reply === undefined ? 'ok (no reply value)' : reply)); return said + 'sent'; },
                (e) => { push(['OPEN error ' + stamp(new Date()) + ': ' + String(e && e.message || e).slice(0, 160)]); return said + 'error'; })
            .then((x) => { opening = false; return x; });
    };
    return {
        result: () => result,
        installed,
        open,
        nextUrl: () => URLS[urlAt],
        // 0.5.6: the next maps search, in P only
        nextFind: () => FIND[findAt],
        find: () => {
            if (stage !== 'P' || speed >= 1) return Promise.resolve(null);
            const u = FIND[findAt]; findAt = (findAt + 1) % FIND.length;
            return open(u);
        },
        events: () => events,
        // 0.5.4: the voice key, Siri and BMW's assistant: the changes for the page, and the short QR text
        said: () => said,
        media,
        pad,
        inFront,
        pressedHere: () => { ownScreen = front(); },
        voiceEvents: () => {
            let keep = false;
            return events.filter((l) => (/^  /.test(l) ? keep : (keep = VOICE_LINES.test(l)))).slice(-120);
        },
        padEvents: () => {
            let keep = false;
            return events.filter((l) => (/^  /.test(l) ? keep : (keep = /(^====|^----|^no | PAD | HAND | OPEN |^OPEN |HMI\.currentGraphicalContext)/.test(l)))).slice(-260);
        },
        // the latest value of each field on top, then the changes, newest first
        live: () => {
            const now = [];
            LIVE.forEach((it) => it.fields.forEach((f) => {
                const n = SHORT[it.iface.split('.').pop()] + '.' + f;
                now.push(...eventLines('now', n, latest[n] === undefined ? '-' : latest[n]));
            }));
            return now.concat(['-- changes, newest first:'], events.slice().reverse());
        },
        mark: () => { marks++; push(['---- mark ' + marks + ' ' + stamp(new Date()) + ' ----']); },
        services: () => services(subs),
        apps: () => result.openers.concat(['-- use cases'], useCases),
        contexts,
        buttons,
        screens,
        holdTest: () => holdTest,
        toggleHold: () => { holdTest = !holdTest; push(['---- hold MENU test ' + (holdTest ? 'on' : 'off') + ' ----']); },
        setOpenSelf: (fn) => { openSelf = fn; },
        setOwn: (fn) => { isOwn = fn; },
        setView: (fn) => { view = fn; },
        setListener: (fn) => { listener = fn; },
    };
}

mgu.run({
    background,
    async start(ctx) {
        const { ui, log } = ctx;
        const bgx = ctx.background;
        const r = bgx.result();
        const none = (s) => [s];
        const methods = () => ['-- installed interface:'].concat(bgx.installed(), ['-- catalog:'], r.calls);
        const lines = (m) => [[], [], [], bgx.live(), methods(), r.ifaces.length ? r.ifaces : none('(no matching interfaces)'),
            r.core.length ? r.core : none('(no matching interfaces)'), r.types, bgx.services(), bgx.apps()][m] || [];
        // the QR texts: the events oldest first (the newest stay when they don't all fit), and the catalog's sections
        // 0.5.7: what the app's own log says about its picture (the owner saw no trace, 2026-12-30)
        const appLog = () => {
            try { return qrlog.logText(path.join(ctx.dataDir || '.', 'nav_probe.log')).split('\n').filter((l) => /WARN|ERROR|display|renderd|state |shutdown/.test(l)).slice(-30).map((l) => l.slice(0, 200)); } catch (e) { return ['(no app log)']; }
        };
        const padText = () => ['== Services'].concat(bgx.services(), ['== Sensor'], bgx.padEvents(), ['== App log'], appLog()).join('\n');
        const voiceText = () => ['== Services'].concat(bgx.services(), ['== Voice key'], bgx.voiceEvents(), hmilog.lines({ wheel: true, newest: 100 }), ['== Voice catalog'], r.voice || []).join('\n');
        const qrText = (m) => (m === QR_EVENTS ? padQr ? padText() : voiceQr ? voiceText() : ['== Services'].concat(bgx.services(), ['== Events'], bgx.events().slice(-QR_NEWEST), hmilog.lines()).join('\n')
            : ['== Catalog', r.total + ' interfaces'].concat(r.shape || [], ['== Interfaces'], r.ifaces, ['== Details'], r.core, ['== Types'], r.types, ['== Methods'], methods(), ['== Apps search'], bgx.apps()).join('\n'));
        let lastOpen = '', openView = false;
        let padView = true, padQr = false;                          // 0.5.6: the first page
        let voiceView = false, voiceQr = false;       // 0.5.4: the first page; QR codes with only the voice key's lines
        const finds = []; let finding = false;       // 0.5.6: the maps searches sent
        const opens = [];         // the Open CarPlay presses of this start, for the CarPlay page (0.5.3)
        let m = 0, n = 0, size = 1, qrList = null, qrCodes = {}, dirty = true, auto = false, flipAt = 0;
        const isQr = () => m === QR_EVENTS || m === QR_CATALOG;
        const qrLoad = () => {
            const codes = (text, what) => qrlog.pages(text, SIZES[size], 'nav_probe ' + ctx.spec.version + ' ' + what);
            qrList = codes(qrText(m), m === QR_EVENTS ? 'events' : 'catalog');
            qrCodes = {}; n = Math.min(n, qrList.length - 1);
        };
        const pageCount = () => (isQr() ? (qrList ? qrList.length : 1) : Math.max(1, Math.ceil(lines(m).length / LINES)));

        /* 0.5.6: the finger's trace on the left, what was seen where on the right */
        let padFrames = 0;
        function drawPad(cv, th) {
            padFrames++;
            const p = bgx.pad.page(getLanguage()), tr = bgx.pad.trace(), S = 372, x0 = 40, y0 = 124, k = S / 480;
            cv.text(p.head, 40, 108, 30, p.active ? th.accent : th.text, { font: 'bold', literal: true });
            cv.strokeRoundRect(x0, y0, S, S, 24, 2, th.dim);
            const at = (q) => [x0 + Math.min(480, q[0]) * k, y0 + S - Math.min(480, q[1]) * k];
            [[tr.one, th.accent], [tr.two, th.text]].forEach(([pts, c]) => {
                if (pts.length > 1) cv.polyline(pts.map(at), 7, c);
                if (pts.length) { const e = at(pts[pts.length - 1]); cv.circle(e[0], e[1], 9, c); }
            });
            p.rows.forEach((x, i) => {
                const x0 = 460 + Math.floor(i / 3) * 520, y = 156 + i % 3 * 100;
                cv.text(x.name, x0, y, 30, th.text, { font: 'bold', literal: true });
                cv.text(x.text, x0, y + 34, 26, x.good ? th.accent : th.dim, { literal: true });
            });
            if (p.last) cv.text(p.last, 460, 482, 30, th.accent, { font: 'bold', literal: true });
        }

        function drawQr(cv, th) {
            if (!qrList) qrLoad();
            const ver = qrlog.SIZES[SIZES[size]].version;
            const q = qrCodes[n] || (qrCodes[n] = qr.encode(qrList[n], { version: ver, ecl: 'L' }));
            // as big as the page allows, black on white with its quiet zone (4 modules), each module a whole number of screen pixels
            const box = H - 100, sc = cv.textScale || 1, cnt = q.size + 8;
            const dev = Math.max(1, Math.floor(box * sc / cnt)), side = dev * cnt / sc;
            const x0 = 40, y0 = 88;
            const ox = Math.round((x0 + (box - side) / 2) * sc), oy = Math.round((y0 + (box - side) / 2) * sc);
            const at = (o, k) => (o + k * dev) / sc;
            cv.fillRect(at(ox, 0), at(oy, 0), side, side, '#ffffff');
            for (let y = 0; y < q.size; y++) {
                for (let x = 0; x < q.size;) {
                    if (!q.get(x, y)) { x++; continue; }
                    let e = x;
                    while (e < q.size && q.get(e, y)) e++;
                    cv.fillRect(at(ox, x + 4), at(oy, y + 4), (e - x) * dev / sc, dev / sc, '#000000');
                    x = e;
                }
            }
            const tx = x0 + box + 60;
            cv.text(t('Page') + ' ' + (n + 1) + ' / ' + qrList.length, tx, 150, 34, th.text, { font: 'bold', literal: true });
            ['Easiest: press Auto and film the screen', 'for one round (every page, 3 s each).', 'Or photograph every page.', '',
                'Size: large is the easiest to scan,', 'small holds the most text per code.'].forEach((h, i) => cv.text(h, tx, 206 + i * 34, 24, th.dim));
            cv.text(t('Size') + ': ' + t(SIZES[size]) + '     ' + t('Auto') + ': ' + t(auto ? 'on' : 'off'), tx, 440, 28, th.accent, { font: 'bold', literal: true });
        }

        /* large enough for a photo: the last presses, two lines each */
        function drawButtons(cv, th) {
            const p = bgx.buttons.page(getLanguage());
            cv.text(p.test, 40, 112, 32, bgx.buttons.testing() ? th.accent : th.dim, { literal: true });
            p.rows.forEach((x, i) => {
                cv.text(x.big, 40, 156 + i * 54, 32, th.text, { font: 'bold', literal: true });
                cv.text(x.small, 40, 179 + i * 54, 21, th.dim, { literal: true });
            });
        }

        /* the recorded screens, two lines each; the chosen one in the accent colour */
        function drawScreens(cv, th) {
            const p = bgx.screens.page(getLanguage());
            cv.text(p.status, 40, 112, 25, bgx.screens.recording() ? th.accent : th.dim, { literal: true });
            p.rows.forEach((x, i) => {
                cv.text((x.selected ? '> ' : '') + x.big, 40, 160 + i * 61, 34, x.selected ? th.accent : th.text, { font: 'bold', literal: true });
                cv.text(x.small, 40, 187 + i * 61, 24, th.dim, { literal: true });
            });
        }

        /* 0.5.3: the CarPlay url test, large for one photo: each press with its url and answer, then the next url */
        function drawOpen(cv, th) {
            if (finding) {
                cv.text(t('Search maps: after each press look whether the search opened'), 40, 112, 30, th.accent, { font: 'bold' });
                finds.slice(-5).forEach((x, i) => cv.text(x, 40, 172 + i * 56, 34, th.text, { font: 'bold', literal: true }));
                cv.text(t('next') + ': ' + bgx.nextFind(), 40, 478, 28, th.dim, { literal: true });
                return;
            }
            cv.text(t('Open CarPlay') + ': ' + t('next') + ' "' + bgx.nextUrl() + '"', 40, 116, 34, th.accent, { font: 'bold', literal: true });
            opens.slice(-6).forEach((x, i) => cv.text(x, 40, 176 + i * 56, 38, th.text, { font: 'bold', literal: true }));
        }

        /* 0.5.4: the voice key test, large for a photo: the newest changes, the last one at the bottom */
        function drawVoice(cv, th) {
            const rows = bgx.said().slice(-7);
            cv.text(t('Voice key, track keys on the wheel, then QR codes') + '   ' + t('Player') + ': ' + (bgx.media.instance() || '-'), 40, 112, 30, th.dim);
            rows.forEach((x, i) => cv.text(x[0] + '   ' + t(x[1]) + ': ' + x[2], 40, 166 + i * 48, 34, x[1] === 'Voice key' ? th.accent : th.text, { font: 'bold', literal: true }));
        }

        async function render() {
            const th = ctx.theme();
            const cv = ctx.canvas(W, H).clear(th.bg);
            // the section on the left, next to the title: the page's right edge is off the car's screen
            cv.text('NAV Probe ' + ctx.spec.version, 40, 52, 34, th.text, { font: 'bold', literal: true });
            cv.text(padView ? t('Sensor') : openView && finding && !isQr() ? t('Search maps') : voiceView ? t('Voice key') : t(SECTIONS[m]) + '   ' + (n + 1) + '/' + pageCount() + (lastOpen ? '   ' + t('Open CarPlay') + ': ' + lastOpen : '') + (bgx.contexts.learning() ? '   ' + t('Open Apps and wait 5 seconds') : bgx.contexts.targetId() !== null ? '   Apps: ' + bgx.contexts.targetId() : '') + (bgx.buttons.testing() ? '   ' + t('Hold test') + ': ' + t('on') : '') + (bgx.holdTest() ? '   MENU: ' + t('on') : ''), 330, 52, 30, th.accent, { font: 'bold', literal: true });
            cv.fillRect(24, 68, W - 48, 2, th.tick);
            if (padView) drawPad(cv, th);
            else if (voiceView) drawVoice(cv, th);
            else if (openView && !isQr()) drawOpen(cv, th);
            else if (isQr()) drawQr(cv, th);
            else if (m === SCREENS_VIEW) drawScreens(cv, th);
            else if (m === BUTTONS_VIEW) drawButtons(cv, th);
            else lines(m).slice(n * LINES, (n + 1) * LINES).forEach((l, i) => cv.text(l, 40, TOP + i * PITCH, 25, th.text, { literal: true }));
            dirty = false;                                    // before the wait: a change meanwhile draws again
            await ui.image('MAIN_GFX', cv);
        }
        const go = () => { dirty = true; return render(); };
        const track = (fn) => () => { voiceView = true; padView = false; auto = false; go(); return fn().then(go); };
        ui.onClick('BTN_TNEXT', track(bgx.media.next));
        ui.onClick('BTN_TPREV', track(bgx.media.prev));
        // 0.5.6: the pad: touch mode while its page is in front, and through a test wherever the person goes
        const onPad = (fn) => () => { bgx.pressedHere(); padView = true; voiceView = false; openView = false; auto = false; go(); return Promise.resolve(fn()).then(go); };
        ui.onClick('BTN_PAD', onPad(bgx.pad.startAuto));
        ui.onClick('BTN_SCROLL', onPad(bgx.pad.startScroll));
        ui.onClick('BTN_FINDMAP', () => {
            bgx.pressedHere(); padView = false; voiceView = false; openView = true; finding = true; m = SCREENS_VIEW; auto = false; go();
            const at = new Date().toTimeString().slice(0, 8);
            return bgx.find().then((x) => { finds.push(x === null ? t('Only in P') : finds.length + 1 + '. ' + at + '  ' + x); return go(); });
        });
        ui.onClick('BTN_PADNEW', onPad(bgx.pad.clear));
        const padTimer = setInterval(() => { bgx.pad.show(padView && bgx.inFront()); bgx.pad.tick(); }, 50);
        if (padTimer.unref) padTimer.unref();
        if (ctx.app && ctx.app.on) ctx.app.on('shutdown', () => { clearInterval(padTimer); bgx.pad.stop('the app closes'); bgx.pad.show(false); });
        ui.onClick('BTN_VOICE', () => { voiceView = true; padView = false; auto = false; return go(); });
        ui.onClick('BTN_QR', () => { padQr = padView || (openView && finding); voiceView = false; padView = false; openView = false; voiceQr = true; m = QR_EVENTS; n = 0; auto = true; flipAt = Date.now(); qrLoad(); return go(); });
        ui.onClick('BTN_REC', () => { voiceView = false; padView = false; openView = false; bgx.screens.toggle(); m = SCREENS_VIEW; n = 0; auto = false; return go(); });
        ui.onClick('BTN_SHOW', () => { voiceView = false; padView = false; openView = false; m = SCREENS_VIEW; n = 0; auto = false; go(); return bgx.screens.show().then(go); });
        bgx.setView(() => {
            const d = ctx.display, g = d && d.gpu, yes = (x) => (x ? 1 : 0);
            return 'frames ' + padFrames + (d && d.active ? ' active ' + yes(d.active()) + ' blocked ' + yes(d.blocked) : '') + (g ? ' ready ' + yes(g.ready) + ' shown ' + yes(g.visible) + ' onScreen ' + yes(g.onScreen) + ' waiting ' + yes(g.waiting) : ' no renderer');
        });
        bgx.setOwn(() => ui.isVisible('MAIN'));
        // on the Screens page: the next row
        ui.onClick('BTN_NEXT', () => { voiceView = false; padView = false; if (m === SCREENS_VIEW) bgx.screens.next(); else n = (n + 1) % pageCount(); return go(); });
        ui.onClick('BTN_PREV', () => { voiceView = false; padView = false; n = (n + pageCount() - 1) % pageCount(); return go(); });
        ui.onClick('BTN_OPEN', () => {
            voiceView = false; padView = false; lastOpen = '...'; openView = true; finding = false; auto = false; go();
            const at = new Date().toTimeString().slice(0, 8);
            return bgx.open().then((x) => { lastOpen = x; opens.push(opens.length + 1 + '. ' + at + '  ' + x); if (m === QR_EVENTS) qrLoad(); return go(); });
        });
        bgx.setOpenSelf(() => ui.open('MAIN'));
        ui.onClick('BTN_KEYS', () => { voiceView = false; padView = false; openView = false; bgx.buttons.toggle(); if (!bgx.screens.selected()) m = BUTTONS_VIEW; n = 0; auto = false; return go(); });
        ui.onClick('BTN_FIND', () => { voiceView = false; padView = false; m = EVENTS_VIEW; n = 0; auto = false; return bgx.contexts.learn().then(go); });
        ui.onClick('BTN_APPS', () => bgx.contexts.show().then(go));
        ui.onClick('BTN_HOLD', () => { bgx.toggleHold(); return go(); });
        ui.onClick('BTN_MARK', () => { bgx.mark(); if (m === QR_EVENTS) qrLoad(); return go(); });
        ui.onClick('BTN_MODE', () => { voiceView = false; padView = false; padQr = false; voiceQr = false; openView = false; m = (m + 1) % SECTIONS.length; n = 0; auto = isQr(); flipAt = Date.now(); if (isQr()) qrLoad(); return go(); });
        ui.onClick('BTN_SIZE', () => { size = (size + 1) % SIZES.length; if (isQr()) { n = 0; qrLoad(); } return go(); });
        ui.onClick('BTN_AUTO', () => {
            voiceView = false; padView = false; auto = !auto; flipAt = Date.now();
            if (auto && !isQr()) m = QR_EVENTS;
            if (auto) { n = 0; qrLoad(); }
            return go();
        });
        bgx.setListener(() => { if (padView || voiceView || m === SCREENS_VIEW || m === BUTTONS_VIEW || m === EVENTS_VIEW || m === SERVICES_VIEW || m === METHODS_VIEW || m === APPS_VIEW) dirty = true; });
        // redraws only when something changed (a button, a new event on the events page, the slide show)
        ctx.loop('MAIN', 10, () => {
            if (auto && isQr() && Date.now() - flipAt >= AUTO_MS) { flipAt = Date.now(); n = (n + 1) % pageCount(); dirty = true; }
            return dirty ? render() : null;
        });
        render().then(() => log.info('first frame done')).catch((e) => log.warn('first render: ' + e));
    },
});
