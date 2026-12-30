'use strict';
/*
 * tachorun.js - the rev scale while it runs: what the car sends, when the shift lights count and flash, and the pictures for the HUD. tacho.js says what is
 * shown and where, tachodraw.js draws it. Two image layers, made when the scale is switched on (hud.js): the scale, drawn again up to FPS times a
 * second and sent as the few boxes that changed, and the temperatures, drawn when a value changes. Nothing is drawn while the HUD does not show it.
 *
 *   signals, asked for once the scale is switched on (and kept, as the binding has no unsubscribing):
 *     CDS statusEngineSpeed2, statusEngineTemperature; VehicleInformation statusGearboxDrive, DataPowerTrain2; MDrive dataDisplayGearbox; Vehicle2 statusVehiclePartType;
 *     FES statusFESVehicleDynamicSwitchHMI, the driving mode, only for "Only in Sport"
 *   the power of the high-voltage battery, read (UDS 22, diagread.js) twice a second while its meter is shown and the engine runs or the car is in gear: volts x amps of the
 *     battery's own control unit; a car that does not know the question is not asked again
 *
 * The count of the lights (shiftCue), the smoothing between two readings and the numbers of the power reading are after hud.js and electrical.js of Redline
 * (cauliflowermossgrape's idrive7-apps, MIT, see LICENSE.idrive7-apps).
 */
const tacho = require('./tacho');
const drawing = require('./tachodraw');
const { drawTemps } = require('./extradraw');
const { distances } = require('./middle');
const { CLEAR } = require('./config');
const cardata = require('./cardata');
const { Canvas } = require('./tachocanvas');

const CDS = 'de.bmw.infotainment.vehicle.CDS', INFO = 'de.bmw.infrastructure.VehicleInformation', MDRIVE = 'de.bmw.infotainment.misc.MDrive', V2 = 'de.bmw.infotainment.vehicle.Vehicle2', FES = 'de.bmw.infotainment.drivingexcitement.FES';
const FRAME_MS = 50, SLOW_MS = 250, BLINK_MS = 100, LEAD_MS = 200;
/* under STOPPED rpm for STOP_MS the engine is off; the highest rpm stay marked for PEAK_MS */
const STOPPED = 400, STOP_MS = 3000, PEAK_MS = 15000;
const isNum = (x) => typeof x === 'number' && isFinite(x);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* st: kept between the calls ({}); rpm as read, show: as drawn (moved on between two readings). -> { from, at (rpm), shift: flashing now, limiter }.
 * at: the shift point less what the revs climb in LEAD_MS, 800 rpm at most; from: about a second of climb before it. The flashing, once begun, ends with the
 * next gear, with the revs 12 % under their highest or falling for 300 ms */
function shiftCue(st, rpm, show, t, shift, redline, gear) {
    if (!isNum(rpm)) { st.rpm = st.fall = null; st.rate = 0; st.on = false; return { from: shift - tacho.COUNT, at: shift, shift: false, limiter: false }; }
    let rising = false;
    const fresh = !isNum(st.rpm) || rpm !== st.rpm || t - st.t >= 500;
    if (fresh && isNum(st.rpm) && t > st.t) {
        const r = (rpm - st.rpm) * 1000 / (t - st.t);
        rising = r > 300;
        st.rate = r <= 0 ? (r < -500 ? 0 : (st.rate || 0) * 0.7) : st.rate ? st.rate * 0.5 + r * 0.5 : r;
        if (r >= -150) st.fall = null; else if (!isNum(st.fall)) st.fall = st.t;
    }
    if (fresh) { st.rpm = rpm; st.t = t; }
    const climbing = st.rate > 300;
    if (climbing && rising) { st.span = clamp(st.rate, 800, 2000); st.lead = Math.min(800, st.rate * LEAD_MS / 1000); }
    const at = shift - (st.lead || 0), from = at - (st.span || tacho.COUNT);
    if (!climbing && show <= from) st.span = st.lead = 0;
    const lifted = isNum(st.fall) && t - st.fall >= 300, changed = isNum(gear) && isNum(st.gear) && gear !== st.gear;
    if (isNum(gear)) st.gear = gear;
    if (changed) { st.on = false; st.span = st.lead = 0; }
    if (!st.on && show >= at && !lifted && !changed) { st.on = true; st.at = at; st.peak = rpm; } else if (st.on) {
        st.peak = Math.max(st.peak, rpm);
        if (rpm < st.peak * 0.88 || lifted) st.on = false;
    }
    return { from, at: st.on ? st.at : at, shift: !!st.on, limiter: rpm >= redline - 40 };
}

/* the car sends the rpm 10 to 20 times a second: between two readings moved on along the last climb, for 150 ms at most and never past max */
function createSmooth() {
    let r = null, at = 0, rate = 0, every = 0;
    return {
        /* a reading */
        read(rpm, t) {
            const dt = t - at;
            rate = r !== null && rpm !== null && dt > 15 && dt < 300 ? (rpm - r) * 1000 / dt : 0;
            if (Math.abs(rate) > 8000) rate = 0;
            if (r !== null && dt > 15 && dt < 300) every = every ? every * 0.95 + dt * 0.05 : dt;
            r = rpm; at = t;
        },
        now(t, max) {
            if (r === null || Math.abs(rate) < 200 || t - at > Math.min(every ? every * 1.2 : 100, 150)) return r;
            return clamp(Math.round(r + rate * (t - at) / 1000), 0, Math.max(r, max));
        },
    };
}

/* the boxes that differ between two pictures w x h, one a band, and their rows packed one after another (client.pixels) */
const BANDS = 4;
function changed(a, b, w, h) {
    const A = new Uint32Array(a.buffer, a.byteOffset, w * h), B = new Uint32Array(b.buffer, b.byteOffset, w * h), rects = [];
    for (let n = 0; n < BANDS; n++) {
        let x0 = w, x1 = -1, y0 = -1, y1 = -1;
        for (let y = Math.floor(h * n / BANDS); y < Math.floor(h * (n + 1) / BANDS); y++) {
            const row = y * w;
            let l = 0, r = w - 1;
            while (l < w && A[row + l] === B[row + l]) l++;
            if (l === w) continue;
            while (A[row + r] === B[row + r]) r--;
            if (y0 < 0) y0 = y;
            y1 = y; x0 = Math.min(x0, l); x1 = Math.max(x1, r);
        }
        if (y1 >= 0) rects.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
    }
    return rects;
}
function pack(d, w, rects) {
    const out = Buffer.allocUnsafe(rects.reduce((a, r) => a + r.w * r.h * 4, 0));
    let to = 0;
    rects.forEach((r) => { for (let y = r.y; y < r.y + r.h; y++) { const at = (y * w + r.x) * 4; to += d.copy(out, to, at, at + r.w * 4); } });
    return out;
}

/* one scale at one place and size: draw(f) -> the picture; f: tacho.js frame() */
function createPicture(p, ground, bright) {
    const base = new Canvas(p.w, p.h);
    let baseKey = '', cur = new Canvas(p.w, p.h), last = new Canvas(p.w, p.h), whole = true, black = null, blackKey = '';
    const on = (cv, dim) => drawing.scaled(cv, p.k, p.ox, p.oy, dim);
    /* black under all the scale can light and CLEAR px round it */
    function groundOf(f) {
        const key = [f.look, f.gear !== null, f.mode !== null, f.lights, f.digits, f.letter, f.tall, f.power !== null, f.room, f.alone, f.max].join(' ');
        if (key === blackKey) return black;
        const cv = new Canvas(p.w, p.h), lit = on(cv, 1), full = Object.assign({}, f, { rpm: f.max, peak: 0, blink: true, cue: { from: 0, at: 1, flash: true, limiter: false, full: false }, gear: f.gear && '8', mode: f.mode && 'M' });
        drawing.draw(lit, full);
        if (f.look === 'dial' && !f.alone) lit.circle(200, 70, 60, '#ffffff');
        const some = Buffer.alloc(p.w * p.h);
        for (let i = 0; i < some.length; i++) some[i] = cv.d[i * 4 + 3] ? 1 : 0;
        const d = distances(some, p.w, p.h);
        black = Buffer.alloc(p.w * p.h * 4);
        for (let i = 0; i < d.length; i++) black[i * 4 + 3] = Math.round(255 * clamp(CLEAR + 0.5 - Math.sqrt(d[i]), 0, 1));
        blackKey = key;
        return black;
    }
    return {
        place: p,
        draw(f) {
            const key = JSON.stringify([f.look, f.redline, f.max, f.lights, f.lightLook, f.digits, f.letter, f.tall, f.gear !== null, f.mode !== null, f.power !== null, f.room, f.alone]);
            if (key !== baseKey) {
                baseKey = key;
                if (ground) groundOf(f).copy(base.d); else base.d.fill(0);
                drawing.draw(on(base, bright), f, 'bg');
            }
            base.d.copy(cur.d);
            drawing.draw(on(cur, bright), f, 'fg');
        },
        /* what to send since the last time: { rects (null: all), px }, or null: nothing */
        take() {
            const rects = whole ? null : changed(cur.d, last.d, p.w, p.h), px = whole ? cur.d : rects.length ? pack(cur.d, p.w, rects) : null;
            if (!px) return null;
            const t = last; last = cur; cur = t; whole = false;
            return { rects, px };
        },
    };
}

/* volts, the first of these the battery's unit answers; amps. [DID, bytes, factor] */
const SME = 0x07, VOLTS = [[0xDDB4, 2, 0.01], [0xDD68, 2, 0.01], [0xDD66, 2, 0.01], [0xDDEF, 2, 1], [0xE54D, 2, 0.01]], AMPS = [0xDD69, 4, 0.01];
const POWER_MS = 500, READ_MS = 800, POWER_STALE_MS = 3000, AGAIN_MS = 60000, TRIES = 3;
/* d: { read, now, setTimeout, log }; wanted() */
function createPower(d, wanted) {
    let timer = null, at = 0, volts = null, voltsAt = 0, kw = null, kwAt = 0, known = false, fails = 0, waitTill = 0, told = false;
    const value = (r, q) => {
        if (!r.data || r.data.length < q[1]) return null;
        let n = 0;
        for (let i = 0; i < q[1]; i++) n = n * 256 + r.data[i];
        if (q === AMPS && n >= 0x80000000) n -= 0x100000000;
        return n * q[2];
    };
    function arm(ms) { if (timer === null) timer = d.setTimeout(ask, ms); }
    function ask() {
        timer = null;
        if (!wanted()) return;
        const t = d.now();
        if (t < waitTill) { arm(waitTill - t); return; }
        const q = volts === null || t - voltsAt > 4 * POWER_MS ? VOLTS[at] : AMPS;
        d.read(SME, q[0], READ_MS).then((r) => {
            if (r.error === 'busy') { arm(60); return; }        // the mirror lamps are being read
            const v = value(r, q), ok = v !== null && (q === AMPS ? Math.abs(v) <= 800 : v >= 150 && v <= 500), t1 = d.now();
            if (ok && q !== AMPS) { volts = v; voltsAt = t1; arm(20); return; }
            if (ok) {
                kw = -volts * v / 1000; kwAt = t1; known = true; fails = 0;
                if (!told) { told = true; d.log('power: ' + Math.round(volts) + ' V, ' + v.toFixed(1) + ' A (' + VOLTS[at][0].toString(16) + ')'); }
                arm(POWER_MS);
                return;
            }
            if (q !== AMPS && !known && at < VOLTS.length - 1) { at++; arm(100); return; }
            if (q !== AMPS && !known) at = 0;
            if (++fails >= TRIES) {
                if (fails === TRIES) d.log('power: not read (' + (r.error || (r.nrc !== undefined ? 'NRC ' + r.nrc.toString(16) : 'no such value')) + ')');
                // a car without such a battery: a look once in ten minutes
                waitTill = t1 + (known ? AGAIN_MS : 10 * AGAIN_MS);
            }
            arm(POWER_MS);
        });
    }
    return {
        check() { if (d.read && wanted()) arm(0); },
        /* kW, + drives, - recovers; null: known, but not now; undefined: never read, no meter */
        value: () => (!known ? undefined : d.now() - kwAt < POWER_STALE_MS ? kw : null),
    };
}

/* d: { hud, app(), showing(), speed() (km/h or null), read (optional), now, setTimeout, clearTimeout, log, watch(iface, handlers, onAvailability), temps(): { oil, coolant } } */
function createTacho(d) {
    const cue = {}, smooth = createSmooth();
    let rpm = null, gear = null, stage = null, selected = false, mode = null, type = null, sport = null;
    let started = false, modes = false, timer = null, runs = false, lowSince = null, peak = 0, peakAt = 0, picture = null, pictureKey = '', lastKey = '', lastText = '', failed = false;
    /* driving, or in gear, whatever the engine does */
    const rolling = () => { const g = cardata.gearText(gear, stage); return d.speed() > 0 || (g !== null && g !== 'P'); };
    /* is the battery's power wanted now: it is read then */
    const powered = (app) => { const k = tacho.powerOf(app); return k !== 'off' && (runs ? k === 'always' : rolling()); };
    const power = createPower(d, () => shown() !== null && powered(d.app()));

    /* the engine has run in the last STOP_MS */
    function engine(t) {
        if (isNum(rpm) && rpm >= STOPPED) { runs = true; lowSince = null; } else if (runs) {
            if (lowSince === null) lowSince = t;
            if (t - lowSince >= STOP_MS) runs = false;
        }
        return runs;
    }
    /* why it is not there in this driving mode, or null. No mode told yet: not there */
    const calm = (app) => (app.tacho_when !== 'sport' || sport ? null : sport === null ? 'no driving mode yet' : 'not in Sport');
    /* what is there now: 'scale', 'power' (the engine is off, the scale is hidden and the car drives on electricity: the battery's power by itself) or null */
    function shown() {
        const app = d.app();
        if (!tacho.on(app)) return null;
        const on = engine(d.now());
        if (d.showing()) return 'scale';
        if (calm(app) !== null) return null;
        return on || app.tacho_stop === false ? 'scale' : powered(app) ? 'power' : null;
    }

    /* "Show on HUD": the example of the app's own picture, with the lights lit, to place and size it by; a car that drives has its own revs */
    const example = () => d.showing() && !(d.speed() > 0);

    /* the picture of now, and when the next one is due */
    function tick() {
        if (timer !== null) d.clearTimeout(timer);
        timer = null;
        const app = d.app(), t = d.now(), what = shown(), on = what === 'scale';
        // a car whose battery is not read: nothing, but it is asked
        const alone = what === 'power' && power.value() !== undefined;
        const text = !tacho.on(app) ? 'off' : on ? 'shown, ' + app.tacho_look : alone ? 'the power only' : 'hidden, ' + (calm(app) || 'the engine is off');
        if (text !== lastText) { if (lastText || tacho.on(app)) d.log('tachometer: ' + text); lastText = text; }
        try { temps(app, on); scale(app, t, on || alone, alone); } catch (e) {
            // never at the arrows' cost
            if (!failed) { failed = true; d.log('tachometer: ' + (e && e.stack || e)); }
            d.hud.setTacho(null); d.hud.setTemps(null);
            return;
        }
        if (what === null) return;
        power.check();
        // driving on electricity only the power meter moves
        if (rpm > 0 || runs) timer = d.setTimeout(tick, FRAME_MS); else if (powered(app)) timer = d.setTimeout(tick, SLOW_MS);
    }
    function scale(app, t, on, alone) {
        if (!on) { d.hud.setTacho(null, !tacho.on(app)); if (!tacho.on(app)) { picture = null; pictureKey = ''; } lastKey = ''; return; }
        const oil = d.temps().oil, l = tacho.limits(app, type, oil), show = smooth.now(t, l.redline - 50), c = shiftCue(cue, rpm, show, t, l.shift, l.redline, gear);
        if (isNum(rpm) && rpm >= STOPPED && rpm >= peak) { peak = rpm; peakAt = t; } else if (peak && t - peakAt > PEAK_MS) peak = 0;
        const p = tacho.place(app), pk = JSON.stringify([p, app.tacho_clear, app.tacho_brightness]);
        const kw = power.value();
        const f = example() ? tacho.example(app, type) : tacho.frame(app, { rpm: show === null ? null : Math.round(show / 25) * 25, gear: cardata.gearText(gear, stage), mode, type, oil, blink: t % (2 * BLINK_MS) < BLINK_MS, peak: Math.round(peak / 25) * 25,
            cue: { from: Math.round(c.from / 25) * 25, at: Math.round(c.at / 25) * 25, shift: c.shift, limiter: c.limiter }, power: isNum(kw) ? Math.round(kw) : kw, runs, alone });
        if (!f.cue.flash && !f.cue.limiter) f.blink = false;
        if (pk !== pictureKey) { picture = createPicture(p, app.tacho_clear !== false, (Number.isInteger(app.tacho_brightness) ? app.tacho_brightness : 100) / 100); pictureKey = pk; lastKey = ''; }
        const key = JSON.stringify(f);
        // parked behind something of BMW's: the last picture stays, nothing is drawn or sent
        if (d.hud.paused() && lastKey) return;
        if (key !== lastKey) { lastKey = key; picture.draw(f); d.hud.setTacho({ x: p.x, y: p.y, w: p.w, h: p.h, key: pictureKey, take: picture.take }); } else d.hud.setTacho({ x: p.x, y: p.y, w: p.w, h: p.h, key: pictureKey, take: () => null });
    }
    function temps(app, on) {
        const v = on ? example() ? tacho.tempsView(app, tacho.exampleHeat(app), true) : tacho.tempsView(app, d.temps(), d.showing()) : null;
        if (!v) { d.hud.setTemps(null, !tacho.temps(app).length); return; }
        const ground = app.tacho_clear !== false;
        d.hud.setTemps({ cx: v.cx, cy: v.cy, w: v.w, h: v.h, key: JSON.stringify([v.parts, ground]), draw: (w, h, at) => drawTemps(v, w, h, at, ground) });
    }

    /* the first few different raw values of each */
    const seen = {};
    function first(what, raw) {
        const text = JSON.stringify(raw), q = seen[what] || (seen[what] = []);
        if (q.length >= 4 || q.indexOf(text) >= 0) return;
        q.push(text);
        d.log(what + ' ' + text);
    }
    function start() {
        if (!tacho.on(d.app())) return;
        if (!modes && d.app().tacho_when === 'sport') {
            modes = true;
            d.watch(FES, { statusFESVehicleDynamicSwitchHMI: (v) => {
                const raw = v ? v.actualValueModeDrivingExperience : null, s = cardata.sportOf(raw);
                first('driving mode', raw);
                // not a mode, as while the car switches off: the last one stays
                if (s === null || s === sport) return;
                sport = s;
                tick();
            } });
        }
        if (started) return;
        started = true;
        d.watch(CDS, { statusEngineSpeed2: ((v) => {
            const n = cardata.rpmOf(v), was = rpm;
            if (n === null || was === null) first('engine speed', v);
            rpm = n;
            smooth.read(n, d.now());
            // the engine starts: the scale is there at once, not with the next look at the battery
            if (timer === null || (!runs && n >= STOPPED)) tick();
        }) }, (a) => { if (!a) { rpm = null; smooth.read(null, d.now()); tick(); } });
        d.watch(INFO, { statusGearboxDrive: ((v) => {
            const g = cardata.gearOf(v && v.statusActualGearDrive), s = cardata.stageOf(v && v.statusActualStageDrive);
            first('gear', [v && v.statusActualGearDrive, v && v.statusActualStageDrive]);
            if (s !== null) stage = s;
            if (g !== null) { gear = g; selected = false; }
            if (timer === null) tick();
        }), DataPowerTrain2: ((v) => {
            const raw = v ? v.statusGearSelectionDrive : null, s = cardata.selectionOf(raw);
            first('gear selection', raw);
            // a manual sends R in reverse and "nothing" otherwise: its last R does not hold then
            if (!s) { if (selected) { gear = stage = null; selected = false; } return; }
            if (s.stage !== null) stage = s.stage;
            gear = s.gear; selected = true;
            if (timer === null) tick();
        }) }, (a) => { if (!a) gear = stage = null; });
        d.watch(MDRIVE, { dataDisplayGearbox: ((v) => { const raw = v ? v.displayProgramGearbox : null; first('gearbox programme', raw); mode = cardata.programOf(raw); if (timer === null) tick(); }) }, (a) => { if (!a) mode = null; });
        d.watch(V2, { statusVehiclePartType: ((v) => { const raw = v ? v.typeEngine : null; first('engine type', raw); type = cardata.engineTypeOf(raw) || type; if (timer === null) tick(); }) });
    }

    return {
        /* the settings, a temperature, or "show" changed */
        update: tick,
        /* the subscriptions, once the scale is switched on */
        start,
        /* for the tests */
        state: () => ({ sport, rpm, gear, stage, mode, type, runs, peak }),
    };
}

module.exports = { createTacho, createPower, createPicture, createSmooth, shiftCue, changed, pack };
