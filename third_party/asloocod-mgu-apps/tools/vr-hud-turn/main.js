'use strict';
/*
 * main.js - vr-hud-turn: the turn indicators as arrows on the HUD of a BMW with an MGU (iDrive 7), drawn by
 * cluster-render. A root service (vr-hud-turn.service), Node 8. Reads the car only: SOME/IP subscriptions, and
 * the mirror lamps with a diagnostic read (diagread.js).
 *
 *   de.bmw.body.Light StatusFunctionsIndicators   -> the direction, sent on change
 *   de.bmw.body.Light StatusFunctionsIndicators2  -> the direction, and sent at every flash start: re-syncs the flash
 *   (the direction also comes from the car's own flashing: driver assistance, hazard after emergency braking, signal.js)
 *   blinker.js -> lit or not now -> hud.js -> cluster-render's `hud` target, shown only during a turn; the arrow(s) not
 *   lit stay on in gray or white (the app's setting) while a turn signal or the hazard lights are on
 *   the vr_hud_turn app (iDrive) -> its offsets (appsettings.js); "show" on its socket (control.js) lights both arrows
 *   de.bmw.infotainment.vehicle.Vehicle2 statusCarSpeed2 -> "show" only while (nearly) standing
 *   KombiIF statusShowTimeDate, EnvironmentalInformation ExteriorTemperature, VehicleStabilizationManagement
 *   StandStillFunction -> the time, the outside temperature and Auto Hold between the arrows (cardata.js, middle.js):
 *   a picture of its own, always there or with the arrows only (the app's settings); each optional
 *   KombiIF statusRangeTankStatus, statusBordcomputerAverage -> the range, the fuel level and the consumption there too
 *   the extra items at a place of their own (extras.js): the same values, and the temperatures of the cabin, the oil and the coolant and the two batteries'
 *   charge, each subscribed to only once it is chosen
 *   the rev scale with the oil and coolant temperatures (tachorun.js): a picture of its own up to 30 times a second (tacho_fps) while the engine runs; what it
 *   needs of the car is subscribed to only once it is switched on
 *   the car's lane departure warning and its steering assistant -> the cluster's green lane sign (lanewatch.js, lane.js), subscribed to only once it is switched on
 *   the car's doors -> a car from above with what is open in red, until it is closed (doorwatch.js, doors.js); the belts of the driver and the passenger -> two people, red without the belt, as long as one of them is
 *   the car's lane change warning -> a mark beside the arrows while a car is in the blind spot (blindspot.js), with or
 *   without a turn signal
 *   the app's "rec start / stop" -> every event into record.log (recorder.js); "share" -> a page on the car's hotspot
 *   to take the log to a phone (share.js)
 *
 * A value that says nothing (unfilled, error) changes nothing; no valid event for stale_ms during a turn, or the
 * provider gone, ends it. Raw values are logged when they change.
 * Settings: /var/opt/vr-hud-turn/config.json (config.js). Log: journalctl -u vr-hud-turn, and the same lines in
 * /var/opt/vr-hud-turn/log/events.log (+ .1), which outlive the journal's few minutes.
 */
const config = require('./config');
const signal = require('./signal');
const { createBlinker } = require('./blinker');
const { shader } = require('./arrow');
const { createHud, middlePlace } = require('./hud');
const middle = require('./middle');
const cardata = require('./cardata');
const extras = require('./extras');
const extradraw = require('./extradraw');
const tacho = require('./tacho');
const { createTacho } = require('./tachorun');
const { createSomeip } = require('./someip');
const { createDiagRead } = require('./diagread');
const { createBlindSpot } = require('./blindspot');
const lane = require('./lane');
const { createLaneWatch } = require('./lanewatch');
const doors = require('./doors');
const CARS = { car: doors, line: require('./doors2'), metal: require('./doors3') };      // the looks of the open doors
const { createDoorWatch, createBeltWatch } = require('./doorwatch');
const oapgen = require('./oapgen');
const { createEventLog } = require('./eventlog');
const appsettings = require('./appsettings');
const control = require('./control');
const { createRecorder } = require('./recorder');
const { createShare } = require('./share');

const VERSION = '0.5.9';
/* one flash of a blind spot mark, lit + dark, by blind_flash: 2.5, 3 or 4 a second (the car does not tell how fast the lamps in the mirrors are) */
const MARK_FLASH_MS = { '2.5': 400, '3': 334, '4': 250 };
/* the recording of the app's "Start log recording": it stops by itself at half a megabyte or after 15 minutes */
const RECORD_LIMITS = { maxBytes: 512 * 1024, maxMs: 15 * 60 * 1000 };

const LIGHT = 'de.bmw.body.Light';
const V2 = 'de.bmw.infotainment.vehicle.Vehicle2';
const KOMBI = 'de.bmw.infotainment.KombiIF';
const ENVIRONMENT = 'de.bmw.infrastructure.EnvironmentalInformation';
const STABILITY = 'de.bmw.chassis.VehicleStabilizationManagement';
const LANE = 'de.bmw.dass.driverassistanceapplications.LateralCollisionAvoidance';
/* the car's clock read again this often, against the unit's clock running off */
const CLOCK_READ_MS = 10 * 60 * 1000;
const OPTIONAL_RETRY_MS = 5 * 60 * 1000;
const APP_RETRY_MS = 60000;
/* the log page on the car's hotspot: the interface and the way of the Store's phone page (its port 8470, ours 8471) */
const SHARE = { port: 8471, iface: 'wlan_bridge', open_ms: 10 * 60 * 1000 };
const RETRY_MS = 30000;
const BOOT_RETRY_MS = 60000;
const PATHS = {
    config: '/var/opt/vr-hud-turn/config.json',
    events: '/var/opt/vr-hud-turn/log/events.log',
    record: '/var/opt/vr-hud-turn/log/record.log',
    catalog: '/etc/oap/someip/someip-interfaces.json',
    someipDir: '/run/vr-hud-turn/someip',
    sock: '/run/vr-hud-turn/ctl.sock',
    client: '/var/opt/cluster-render/current/cluster_render_client.js',
    binding: '/usr/lib/someip.node',
};

/* deps: { cfg, client, someip, now, wall (the unit's wall clock, ms; Date.now when left out), setTimeout, clearTimeout, log, appSettings() -> the app's offsets (optional),
 * readDid(ecu, did, ms) (diagread.js, optional),
 * listen(handle) -> the app's socket (optional), recorder (recorder.js, optional), share (share.js, optional) };
 * resolves once the subscriptions were tried */
async function run(deps) {
    const cfg = deps.cfg, log = deps.log, now = deps.now;
    const recorder = deps.recorder || null;
    /* a line for the recording only (log() lines reach it too) */
    const trace = (line) => { if (recorder) recorder.write(line); };
    const blinker = createBlinker(cfg);
    const hud = createHud(deps.client, shader(), log, { setTimeout: deps.setTimeout, clearTimeout: deps.clearTimeout,
        image: { w: middle.IW, h: middle.IH } });
    const readApp = () => (deps.appSettings ? deps.appSettings() : {});
    const lastRaw = {};
    let timer = null, staleTimer = null;
    // idrive7-ru 0.2.7: one place in every driving mode; the driving mode is not read
    let speedKmh = null, app = readApp(), lastPlace = '';
    // "show" from the app: both arrows until a turn signal, "hide" or driving off; showUntil: Infinity while the car's
    // speed is known, else (driving off would not be seen) the time it ends by itself; 0: off
    let showUntil = 0;
    // what stands between the arrows: the car's clock, the outside temperature { c, at }, the range, Auto Hold
    const clock = cardata.createClock(now, deps.wall || Date.now);
    const range = cardata.createRange();
    let average = null;
    const own = { cabin: null, oil: null, coolant: null, soc: null, aux: null }, watched = {};      // cardata.js EXTRA
    let lastExtra = '', laneNext = null;       // laneNext: when the lane sign flashes on
    let outside = null, hold = null, midTimer = null, kombi = null, clockRead = 0, lastMiddle = '';
    let flashFrom = null;           // when the marks began to flash
    const showing = (t) => t < showUntil && blinker.direction() === 'none';

    const middleData = (t) => ({ clock: clock.text(), date: clock.date(), outside: outside && t - outside.at < cardata.TEMP_MS ? outside.c : null,
        range: range.value(), petrol: range.petrol(), electric: range.electric(), litres: range.litres(), average,
        hold: hold === 'holding', cabin: own.cabin, oil: own.oil, coolant: own.coolant, soc: own.soc, aux: own.aux });

    /* the picture between the arrows, centred on the pair p; with the arrows only: while a turn signal or "show" is on */
    function placeMiddle(t, p) {
        const data = middleData(t), on = app.middle_when !== 'turn' || blinker.direction() !== 'none' || showing(t) || cfg.test_pattern;
        const view = on ? middle.viewOf(app, data) : null;
        if (view) {
            const room = p.cx - p.margin - Math.round(p.size * 0.55) - Math.round(p.size * 0.5);     // up to the arrows
            const at = middlePlace(p.cx, p.y - middle.liftOf(app, view), middle.IW, middle.IH), arrows = config.baseColor(cfg, app);
            const key = JSON.stringify([view, at.dx, at.dy, app.text_color, app.top_scale, app.bottom_scale, app.top_brightness, app.bottom_brightness, app.fuel_brightness, app.fuel_long, app.fuel_thick, app.fuel_room, arrows, app.clear, room]);
            hud.setMiddle({ at, key, draw: () => middle.draw(app, view, at, arrows, room) });
        } else hud.setMiddle(null);
        // the time and the range's number are left out: a line a minute would push everything else out of events.log
        const text = view ? [view.layout].concat(view.what.map((w, n) => (view.rows[n] ? (w === 'temp' ? view.rows[n] : w) : '')), view.flake[0] || view.flake[1] ? 'snowflake' : '', view.hold ? 'Auto Hold' : '', view.fuel !== null ? 'fuel level' : '').filter(Boolean).join(' ') : 'nothing';
        if (text !== lastMiddle) {
            if (lastMiddle || view) log('middle: ' + text);
            lastMiddle = text;
        }
    }

    /* the extra items, all the time, or while a turn signal or "show" is on (the app's settings) */
    function placeExtras(t) {
        const ids = extras.on(app), now = app.extra_when !== 'turn' || blinker.direction() !== 'none' || showing(t) || cfg.test_pattern;
        const view = ids.length && now ? extras.viewOf(app, middleData(t)) : null;
        if (view) {
            const arrows = config.baseColor(cfg, app);
            const key = JSON.stringify([view.S, view.M, view.parts.map((p) => [p.id, p.text, p.cold, p.level, p.x, p.mid, p.word]), app.extra_color, app.extra_brightness, app.extra_word_brightness, app.extra_icon_brightness, app.extra_clear, app.fuel_look, app.fuel_long, app.fuel_thick, arrows]);
            hud.setExtra({ cx: view.cx, cy: view.cy, w: view.w, h: view.h, key, draw: (w, h, at) => extradraw.draw(app, view, w, h, at, arrows) });
        } else hud.setExtra(null, !ids.length);
        const text = view ? view.parts.map((p) => p.id).join(' ') + ' at ' + view.cx + ',' + view.cy : 'nothing';
        if (text !== lastExtra) {
            if (lastExtra || view) log('extra: ' + text);
            lastExtra = text;
        }
    }

    /* the lane sign: as the cluster has it, lit while "show" or the test picture is on. In the dark half of a flash the map stays away too */
    function placeLane(t) {
        laneNext = null;
        if (app.lane !== true) { hud.setLane(null, true); return; }
        const s = showing(t) || cfg.test_pattern ? { on: true, dark: false, next: null } : laneWatch.state(app.lane_when, t), clear = app.lane_clear === true;
        laneNext = s.next;
        if (!s.on || (s.dark && !clear)) { hud.setLane(null); return; }
        const p = lane.place(app), k = app.lane_brightness / 100, pad = clear ? 4 : 0;
        hud.setLane({ cx: p.cx, cy: p.cy, w: p.size + 2 * pad, h: p.size + 2 * pad, key: [p.size, k, clear, s.dark && clear].join(' '), draw: (w, h, at) => extradraw.drawLane(p.size, k, s.dark, clear ? pad : null, w, h, at) });
    }

    /* the open doors, as long as one is open; the two in front as long as one of them has no belt on, parked or driving. Of both the example while "show" or the test picture is on */
    function placeDoors(t) {
        const ex = showing(t) || cfg.test_pattern, draw1 = (what, set, on, name, list, box) => {
            if (app[what] !== true) { set(null, true); return; }
            if (!on) { set(null); return; }
            const p = doors.place(app, what), k = app[what + '_brightness'] / 100, pad = app[what + '_clear'] === true ? 4 : null, more = 2 * (pad || 0);
            set({ cx: p.cx, cy: p.cy, w: p.w + more, h: p.h + more, key: [name, p.w, p.h, k, pad].join(' '), draw: (w, h, at) => extradraw.drawDoors(list(), box, p, k, pad, w, h, at) });
        };
        const open = ex ? ['FL', 'boot'] : doorWatch.open();
        draw1('doors', hud.setDoors, open.length > 0, app.doors_look + ' ' + open.join(), () => (CARS[app.doors_look] || doors).car(open), doors.CAR);
        const who = ex ? [true, false] : beltWatch.off();
        draw1('belts', hud.setBelts, !!who, String(who), () => doors.belts(who[0], who[1]), doors.PAIR);
    }

    /* the next minute or the end of the temperature, whichever is first; not at all with the middle off */
    function armMiddle(t) {
        if (midTimer !== null) deps.clearTimeout(midTimer);
        midTimer = null;
        if (!middle.widthOf(app, middleData(t)) && !extras.on(app).length) return;
        const left = outside ? outside.at + cardata.TEMP_MS - t : 0;
        const waits = [clock.untilMinute(), left > 0 ? left : null].filter((x) => x !== null);
        if (!waits.length) return;
        midTimer = deps.setTimeout(() => {
            midTimer = null;
            const at = now();
            if (kombi && (clock.doubtful() || at - clockRead >= CLOCK_READ_MS)) {
                clockRead = at;
                kombi.refresh();
            }
            if (outside && at - outside.at >= cardata.TEMP_MS) {
                outside = null;
                log('outside temperature: nothing for ' + cardata.TEMP_MS / 60000 + ' min');
            }
            update();
        }, Math.min.apply(null, waits));
    }

    /* the blind spot marks beside the arrows at p; both amber while "show" or the test picture is on; on the side signalled to
     * (without waiting for the car's own urgent warning) flashing, or red (blind_alert). True: one is on */
    function placeMarks(t, p) {
        const on = app.blind === true, both = on && (showing(t) || cfg.test_pattern), l = blind.levels(), dir = blinker.direction();
        const urgent = (side) => on && !!l[side] && (l[side] === 'acute' || dir === side), red = app.blind_alert === 'red', ms = MARK_FLASH_MS[app.blind_flash];
        // the flashing starts with the lit half; both sides in step
        if (red || !(urgent('left') || urgent('right'))) flashFrom = null; else if (flashFrom === null) flashFrom = t;
        const dark = flashFrom !== null && (t - flashFrom) % ms >= ms / 2;
        const level = (side) => (!on ? 0 : urgent(side) ? (red ? 2 : dark ? 3 : 1) : l[side] || both ? 1 : 0);
        const left = level('left'), right = level('right'), k = Number.isInteger(app.blind_brightness) ? app.blind_brightness / 100 : 1;
        hud.setMarks(config.marksPlace(p, app), left, right, k, app.blind_clear === true);
        return left + right > 0;
    }

    /* true: a blind spot mark is lit */
    function place(t) {
        const p = config.placement(cfg, 'normal', app, middle.widthOf(app, middleData(t)));
        const rgb = config.look(cfg, app);
        const ghost = config.ghostLook(app);
        const text = 'y ' + p.y + ' margin ' + p.margin + ' cx ' + p.cx + ' size ' + p.size + ' color ' + rgb.join(',') +
            ' ghost ' + (ghost ? ghost.join(',') : 'off');
        if (text !== lastPlace) {
            lastPlace = text;
            log('place ' + text);
        }
        hud.setGeometry(p);
        hud.setColor(rgb);
        hud.setGhostColor(config.ghostLook(app));
        placeMiddle(t, p);
        placeExtras(t);
        placeLane(t);
        placeDoors(t);
        armMiddle(t);
        return placeMarks(t, p);
    }
    // flash starts this turn: an Indicators2 event that repeats the previous Indicators2 value, at least half a cycle after
    // the last flash start (or the turn's start). Only a car that sends them (X6 G06: one every 640 ms) can be judged stale;
    // one that sends on change only (X5 G05) cannot. A changed value is a state change, never a flash start: the G05 sends
    // TIPP -> DAUERBLINKEN -> DAUER_EIN 0.3-1.6 s into a turn (Nikita's log 2026-11-15), and the value has nothing that
    // changes with the lamp (control / active / overlay only), so the G06's flash starts all carry the same value.
    let lastFlash = 0, flashStarts = false;

    function update() {
        const t = now();
        const show = showing(t);
        const marked = place(t);
        const lit = show ? { left: true, right: true } : blinker.state(t);
        // the arrow that is not flashing stays on, gray or white, for as long as a turn signal or the hazard lights are on
        // the map stays away in the dark half of a flash too
        const dir = blinker.direction(), all = show || cfg.test_pattern || dir === 'both' || (dir !== 'none' && config.ghostLook(app) !== null);
        hud.show({ left: lit.left, right: lit.right, ghost: dir !== 'none', clearLeft: app.clear === true && (all || dir === 'left'), clearRight: app.clear === true && (all || dir === 'right') });
        hud.setActive(blinker.direction() !== 'none' || cfg.test_pattern || show || marked);
        tach.update();
        if (timer !== null) deps.clearTimeout(timer);
        timer = null;
        let next = blinker.nextChange(t);
        if (flashFrom !== null) {
            const half = MARK_FLASH_MS[app.blind_flash] / 2, turn = t + half - (t - flashFrom) % half;
            if (next === null || turn < next) next = turn;
        }
        if (laneNext !== null && (next === null || laneNext < next)) next = laneNext;
        if (show && isFinite(showUntil) && (next === null || next > showUntil)) next = showUntil;
        if (next !== null) timer = deps.setTimeout(() => { timer = null; update(); }, Math.max(0, next - t));
    }

    const tach = createTacho({ hud, app: () => app, showing: () => showing(now()) || cfg.test_pattern, speed: () => speedKmh, read: deps.readDid, now, setTimeout: deps.setTimeout, clearTimeout: deps.clearTimeout, log,
        watch: (iface, handlers, onAvail) => watchOptional(iface, handlers, onAvail), temps: () => ({ oil: own.oil, coolant: own.coolant }) });

    function setDirection(dir, why) {
        const t = now();
        if (dir === blinker.direction()) return;
        blinker.setDirection(dir, t);
        if (dir !== 'none') showUntil = 0;      // a turn ends a "show"
        lastFlash = t;
        flashStarts = false;
        log('direction ' + dir + ' at ' + Math.round(t) + (why ? ' (' + why + ')' : ''));
    }

    /* a valid event during a turn holds it for stale_ms more, on a car seen sending flash starts this turn */
    function armStale() {
        if (staleTimer !== null) deps.clearTimeout(staleTimer);
        staleTimer = null;
        if (!cfg.stale_ms || !flashStarts || blinker.direction() === 'none') return;
        staleTimer = deps.setTimeout(() => {
            staleTimer = null;
            setDirection('none', 'stale: no indicator event for ' + cfg.stale_ms + ' ms');
            update();
        }, cfg.stale_ms);
    }

    function onLight(field, payload) {
        const t = now();
        let raw;
        try { raw = JSON.stringify(payload); } catch (e) { raw = String(payload); }
        const repeat = lastRaw[field] === raw;
        if (!repeat) {
            lastRaw[field] = raw;
            log('Light.' + field + ' ' + raw + ' at ' + Math.round(t));
        } else trace('Light.' + field + ' ' + raw + ' at ' + Math.round(t));
        const dir = signal.decode(payload);
        if (dir === null) return;
        setDirection(dir);
        if (field === 'StatusFunctionsIndicators2' && repeat && dir !== 'none' && t - lastFlash >= cfg.period_ms / 2) {
            lastFlash = t;
            flashStarts = true;
            if (cfg.phase === 'light2') blinker.cycle(t);
        }
        armStale();
        update();
    }

    function onAvailability(available) {
        if (available) return;
        setDirection('none', 'provider gone');
        armStale();
        update();
    }


    /* km/h, or null: no signal (65535: not available) */
    function onSpeed(payload) {
        const v = payload !== null && typeof payload === 'object' ? payload.speedVehicleCentreOfGravity : payload;
        const before = speedKmh === null ? null : Math.round(speedKmh);
        speedKmh = typeof v === 'number' && isFinite(v) && v >= 0 && v < 65535 ? v * 0.015625 : null;
        const after = speedKmh === null ? null : Math.round(speedKmh);
        if (after !== before) trace('speed ' + (after === null ? 'none' : after + ' km/h') + ' at ' + Math.round(now()));
        speedForShow();
        blind.check();
        if ((before > 0) !== (after > 0)) tach.update();
    }

    /* each new raw value logged once: the names and numbers differ by car */
    const seen = {};
    function once(what, raw) {
        const text = raw === undefined ? 'undefined' : JSON.stringify(raw), k = what + ' ' + text;
        if (seen[k] || Object.keys(seen).length >= 48) return;
        seen[k] = true;
        log(k);
    }
    const blind = createBlindSpot({ read: deps.readDid, speed: () => speedKmh, enabled: () => app.blind === true,
        onChange: () => update(), now, setTimeout: deps.setTimeout, log, once, trace });
    const laneWatch = createLaneWatch({ watch: (iface, handlers, onAvail) => watchOptional(iface, handlers, onAvail), now, setTimeout: deps.setTimeout, clearTimeout: deps.clearTimeout, log, trace, onChange: () => update() });
    const doorWatch = createDoorWatch({ watch: (iface, handlers, onAvail) => watchOptional(iface, handlers, onAvail), log, trace, onChange: () => update() });
    const beltWatch = createBeltWatch({ catalog: () => { if (!deps.catalog) throw new Error('no catalog'); return deps.catalog(); }, prepare: deps.prepare, watch: (iface, handlers, onAvail) => watchOptional(iface, handlers, onAvail), log, now, setTimeout: deps.setTimeout, onChange: () => update() });
    function onClock(v) {
        const known = clock.text() !== null;
        if (!clock.set(v)) { once('car clock: no time in', v); return; }
        clockRead = now();
        if (!known) log('car clock: ' + clock.text() + ', date ' + [v.displayDateYear, v.displayDateMonth, v.displayDateDay].join('-'));
        update();
    }
    function onTemperature(v) {
        const c = cardata.tempOf(v);
        if (c === null) { once('outside temperature: no value in', v); return; }
        if (!outside || outside.c !== c) trace('outside ' + c);
        outside = { c, at: now() };
        update();
    }
    /* the first value of each logged as the car sends it (to compare with the cluster), the others in a recording only */
    const rangeSeen = {};
    const onRange = (field, set) => (v) => {
        const all = () => JSON.stringify([range.value(), range.petrol(), range.electric(), range.litres(), average]), before = all();
        set(v);
        const line = 'range ' + field + ': ' + JSON.stringify(v), after = all();
        if (!rangeSeen[field]) { rangeSeen[field] = true; log(line); } else if (after !== before) trace(line);
        if (after !== before) update();
    };
    const onAverage = onRange('statusBordcomputerAverage', (v) => { range.setUnit(v); average = cardata.averageOf(v); });
    function onStandStill(v) {
        once('Auto Hold statusAutoH', v !== null && typeof v === 'object' ? v.statusAutoH : v);
        const next = cardata.autoHoldOf(v);
        if (next === hold) return;
        hold = next;
        update();
    }

    /* the app's recording buttons */
    function rec(cmd) {
        if (!recorder) return { on: false, sec: 0, bytes: 0 };
        if (cmd === 'start') {
            recorder.start(['vr-hud-turn ' + VERSION, 'config ' + JSON.stringify(cfg), 'app settings ' + JSON.stringify(app),
                'direction ' + blinker.direction() + ', place ' + lastPlace]);
            log('recording started');
        } else if (cmd === 'stop') recorder.stop('button');
        return recorder.status();
    }

    /* the app's "show": both arrows and marks lit until a turn signal, "hide" or driving off (one place in every mode:
     * always 'normal'); 'turn': a turn signal is on, nothing to light */
    const shown = () => showing(now());
    function show() {
        if (blinker.direction() !== 'none') return 'turn';
        const was = shown();
        showUntil = speedKmh === null ? now() + cfg.show_ms : Infinity;
        if (!was) log('show' + (speedKmh === null ? ' for ' + cfg.show_ms + ' ms (no speed)' : ''));
        update();
        return 'normal';
    }
    function hide(why) {
        if (!showUntil) return;
        showUntil = 0;
        log('show ended: ' + why);
        update();
    }
    /* a "show" and the speed: driving ends it, an unknown speed puts the time limit back, a known one takes it away */
    function speedForShow() {
        if (!shown()) return;
        if (speedKmh === null) {
            if (!isFinite(showUntil)) { showUntil = now() + cfg.show_ms; update(); }
        } else if (speedKmh >= cfg.show_max_kmh) hide('driving');
        else showUntil = Infinity;
    }
    function reload() {
        app = readApp();
        log('app settings ' + JSON.stringify(app));
        blind.check();
        update();
        watchExtras();
    }

    function watch(iface, handlers, onAvail) {
        return deps.someip.watch(iface, '1', handlers, onAvail).then((res) => {
            if (res.error) {
                log(iface + ': ' + res.error + ', again in ' + RETRY_MS / 1000 + ' s');
                deps.setTimeout(() => { watch(iface, handlers, onAvail); }, RETRY_MS);
            }
            return res;
        });
    }

    /* a signal the arrows do without: said once when it is not there, tried again now and then */
    function watchOptional(iface, handlers, onAvail, again) {
        return deps.someip.watch(iface, '1', handlers, onAvail).then((res) => {
            if (res.error) {
                if (!again) log(iface + ': ' + res.error + ' (optional)');
                deps.setTimeout(() => { watchOptional(iface, handlers, onAvail, true); }, OPTIONAL_RETRY_MS);
            } else if (iface === KOMBI) kombi = res;
            return res;
        });
    }

    /* what only the extra items, or the rev scale, show: subscribed to when it is chosen first, kept until the service ends (the binding has no unsubscribing); not looked at while it is not shown */
    function watchExtras() {
        tach.start();
        if (app.lane === true) laneWatch.start();
        if (app.doors === true) doorWatch.start();
        if (app.belts === true) beltWatch.start();
        extras.on(app).concat(tacho.temps(app), tacho.on(app) ? 'oil' : []).filter((id) => cardata.EXTRA[id] && !watched[id]).forEach((id) => {
            const q = cardata.EXTRA[id];
            let told = false;
            if (watched[id]) return;            // named twice
            watched[id] = true;
            const take = (raw) => { const v = q.shown ? q.shown(raw, own[id]) : raw; if (v !== own[id]) { own[id] = v; if (extras.on(app).indexOf(id) >= 0) update(); else tach.update(); } };
            watchOptional(q.iface, { [q.field]: (v) => {
                const n = q.of(v);
                if (n === null) once('extra ' + id + ': no value in', v);
                else if (!told) { told = true; log('extra ' + id + ': ' + JSON.stringify(v)); } else if (n !== own[id]) trace('extra ' + id + ' ' + n);
                take(n);
            } }, (a) => { if (!a) take(null); });
        });
    }

    log('vr-hud-turn: ' + JSON.stringify(cfg));
    log('app settings ' + JSON.stringify(app));
    hud.start();
    update();
    const handle = control.createHandler(cfg, { speedKmh: () => speedKmh, reload, show, hide: () => hide('app'), shown, rec,
        share: deps.share ? () => deps.share.open() : null });
    if (deps.listen) deps.listen((line) => handle(line).then((reply) => {
        // the app asks "state" every second while the arrows are shown
        if (line.trim() !== 'state') log('app: ' + line + ' -> ' + reply);
        return reply;
    }));
    await watch(LIGHT, {
        StatusFunctionsIndicators: (p) => onLight('StatusFunctionsIndicators', p),
        StatusFunctionsIndicators2: (p) => onLight('StatusFunctionsIndicators2', p),
    }, onAvailability);
    await watch(V2, { statusCarSpeed2: onSpeed }, (a) => { if (!a) { speedKmh = null; speedForShow(); blind.check(); } });
    await watchOptional(KOMBI, { statusShowTimeDate: onClock, statusRangeTankStatus: onRange('statusRangeTankStatus', range.setPetrol),
        displayRangeElectricVehicle: onRange('displayRangeElectricVehicle', range.setElectric), statusBordcomputerAverage: onAverage });
    await watchOptional(ENVIRONMENT, { ExteriorTemperature: onTemperature });
    await watchOptional(STABILITY, { StandStillFunction: onStandStill }, (a) => { if (!a && hold !== null) { hold = null; update(); } });
    await watchOptional(LANE, { lateralCollisionAvoidanceQualifiers: blind.onStatus, requestWarningSteeringWheelExteriorMirror: blind.onMirror },
        (a) => { if (!a) blind.gone(); });
    watchExtras();
    return { onLight, onAvailability, onSpeed, handle };
}

/* Start, trying again in this process every BOOT_RETRY_MS while something it needs is missing (cluster-render's
 * client, the SOME/IP binding, MainApp's generator): no restart loop. The cheap requires go first.
 * d: { requireClient, requireBinding, generate, start(ClusterRender, binding), log, setTimeout } */
function boot(d) {
    let ClusterRender, binding;
    try {
        ClusterRender = d.requireClient();
        binding = d.requireBinding();
        d.generate();
    } catch (e) {
        d.log('vr-hud-turn: cannot start yet: ' + String(e && e.message ? e.message : e).split('\n')[0] +
            ', again in ' + BOOT_RETRY_MS / 1000 + ' s');
        d.setTimeout(() => boot(d), BOOT_RETRY_MS);
        return;
    }
    Promise.resolve(d.start(ClusterRender, binding)).catch((e) => d.log('vr-hud-turn: ' + (e && e.stack ? e.stack : e)));
}

/* a monotonic clock in ms: the unit sets its wall clock after boot */
function monotonicMs() {
    const h = process.hrtime();
    return h[0] * 1e3 + h[1] / 1e6;
}

/* the recording and events.log as one text, for the phone */
function logText(fs) {
    const part = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return '(none)\n'; } };
    return 'vr-hud-turn ' + VERSION + ' log, ' + new Date().toISOString() + '\n\n== record.log ==\n' + part(PATHS.record) +
        '\n== events.log.1 ==\n' + part(PATHS.events + '.1') + '\n== events.log ==\n' + part(PATHS.events);
}

/* the IPv4 address of a network interface, or null */
function ifaceAddr(name) {
    const list = require('os').networkInterfaces()[name] || [];
    const a = list.filter((x) => x.family === 'IPv4' && !x.internal)[0];
    return a ? a.address : null;
}

/* the app's socket, owned by the app's group; an app installed later is found every APP_RETRY_MS and given the socket */
function listenForApp(handle, findApp, log) {
    const fs = require('fs'), net = require('net');
    const app = findApp();
    if (!app) log('app ' + appsettings.APP_ID + ' not installed: its socket is root only for now');
    control.listen(PATHS.sock, app ? app.gid : null, handle, { net, fs }).then(() => {
        if (app) return;
        const retry = setInterval(() => {
            const a = findApp();
            if (!a) return;
            clearInterval(retry);
            try {
                fs.chownSync(PATHS.sock, 0, a.gid);
                log('app ' + appsettings.APP_ID + ' found: socket for its group ' + a.gid);
            } catch (e) { log('socket chown: ' + e); }
        }, APP_RETRY_MS);
    }, (e) => log('socket: ' + e));
}

function main() {
    const fs = require('fs');
    const events = createEventLog(PATHS.events, 128 * 1024, fs, Date.now);
    const recorder = createRecorder(PATHS.record, fs, Date.now, RECORD_LIMITS);
    const log = (line) => { console.log(line); events.write(line); recorder.write(line); };
    const loaded = config.load(PATHS.config, fs.readFileSync);
    if (loaded.warning) log(loaded.warning);
    boot({
        log, setTimeout,
        requireClient: () => require(process.env.CLUSTER_RENDER_CLIENT || PATHS.client).ClusterRender,
        requireBinding: () => require(process.env.SOMEIP_NODE || PATHS.binding),
        generate: () => oapgen.generate(PATHS.catalog, PATHS.someipDir, {
            readFileSync: fs.readFileSync, writeFileSync: fs.writeFileSync, mkdirSync: fs.mkdirSync,
            existsSync: fs.existsSync, log, generator: oapgen.loadGenerator(process.env.OAP_APPMGMT || oapgen.APPMGMT, fs.readFileSync),
        }),
        start: (ClusterRender, binding) => {
            const client = new ClusterRender('vr-hud-turn');
            process.on('SIGTERM', () => { client.close(); process.exit(0); });
            const someip = createSomeip(binding, PATHS.someipDir, fs.readFileSync, log);
            const findApp = () => appsettings.findApp(appsettings.OAP_ROOT, appsettings.APP_ID, fs);
            let generator = null;
            return run({
                catalog: () => JSON.parse(fs.readFileSync(PATHS.catalog, 'utf8')), prepare: (db, iface, proxy) => {
                    generator = generator || oapgen.loadGenerator(process.env.OAP_APPMGMT || oapgen.APPMGMT, fs.readFileSync);
                    oapgen.prepare(db, PATHS.someipDir, iface, proxy, { writeFileSync: fs.writeFileSync, generator });
                },
                cfg: loaded.config, client, someip, readDid: createDiagRead(someip, { setTimeout, clearTimeout }).read,
                now: monotonicMs, setTimeout, clearTimeout, log,
                appSettings: () => { const a = findApp(); return appsettings.read(a ? a.dir : null, fs); },
                listen: (handle) => listenForApp(handle, findApp, log),
                recorder,
                share: createShare(SHARE, {
                    http: require('http'), ifaceAddr, logText: () => logText(fs), log, setTimeout, clearTimeout,
                    code: () => require('crypto').randomBytes(4).toString('hex'),
                    nft: (args) => new Promise((resolve, reject) => require('child_process').execFile('nft', args,
                        { timeout: 15000, maxBuffer: 4 << 20 }, (err, out, errText) => (err ? reject(new Error('nft ' + args.join(' ') + ': ' +
                            String(errText || err.message).trim())) : resolve(out)))),
                }),
            });
        },
    });
}

if (require.main === module) main();
module.exports = { run, boot, PATHS, VERSION, RECORD_LIMITS };
