'use strict';
/*
 * tyrerun.js - the tyre pressures while they run: what the car sends (TPMS, only listened to and only once it is chosen) and the picture for the HUD, drawn
 * again when a number changes (tyres.js). The scaling is that of Redline's tyres.js (cauliflowermossgrape's idrive7-apps, MIT, see LICENSE.idrive7-apps):
 *
 *   TPMS statusTyrePressure, statusTargetTyrePressure   actualValuePressureTyreFLH / FRH / RLH / RRH, targetPressureTyre...: raw x 0.1 in the car's unit, 65532 and up: none
 *   TPMS statusTyreTemperature                          actualValueTemperatureTyre...: the car's degrees + 40, 65535: none
 *   Vehicle statusNewCurrentUnitsStatusExt              the car's units; until it says, the pressure's is told from its value: bar, psi and kPa do not overlap
 */
const tyres = require('./tyres');
const drawing = require('./tachodraw');
const { Canvas } = require('./tachocanvas');

const TPMS = 'de.bmw.infotainment.vehicle.TPMS', VEHICLE = 'de.bmw.infotainment.vehicle.Vehicle';
const STALE_MS = 10 * 60 * 1000, PSI = 14.5038;
const isNum = (v) => typeof v === 'number' && isFinite(v);
const PRESSURES = { 1: 'bar', 2: 'kpa', 3: 'psi', BAR: 'bar', KPA: 'kpa', PSI: 'psi' }, DEGREES = { 1: 'c', 2: 'f', C: 'c', F: 'f' };

/* [bar, unit] or null */
function pressureOf(raw, unit) {
    if (!isNum(raw) || raw >= 65532) return null;
    const v = raw * 0.1, u = unit || (v >= 0.5 && v <= 6 ? 'bar' : v >= 7 && v < 60 ? 'psi' : v >= 60 && v <= 600 ? 'kpa' : null), bar = u === 'bar' ? v : u === 'psi' ? v / PSI : u === 'kpa' ? v / 100 : null;
    return bar !== null && bar >= 0.5 && bar <= 6 ? [bar, u] : null;
}
function degreesOf(raw, fahrenheit) {
    if (!isNum(raw) || raw === 65535) return null;
    const c = fahrenheit ? (raw - 40 - 32) * 5 / 9 : raw - 40;
    return c >= -40 && c <= 150 ? c : null;
}

/* d: { hud, app(), showing(), now, setTimeout, clearTimeout, log, watch(iface, handlers, onAvailability) } */
function createTyres(d) {
    const got = { p: {}, tgt: {}, t: {} }, seen = {};     // corner -> [value, when]
    let unit = null, degrees = null, psi = false, started = false, timer = null, was = false;
    const first = (what, raw) => { if (!seen[what]) { seen[what] = true; d.log('tyres: ' + what + ' ' + JSON.stringify(raw)); } };

    function data() {
        const t = d.now(), out = { p: {}, tgt: {}, t: {}, unit: psi ? 'psi' : 'bar' };
        Object.keys(got).forEach((k) => tyres.CORNERS.forEach((c) => { const q = got[k][c]; out[k][c] = q && t - q[1] < STALE_MS ? q[0] : null; }));
        return out;
    }
    function update() {
        if (timer !== null) d.clearTimeout(timer);
        timer = null;
        const app = d.app(), now = data(), any = tyres.wanted(app) && tyres.CORNERS.some((c) => now.p[c] !== null), on = any && (tyres.shows(app, now, was) || d.showing());
        if (on !== was) { was = on; d.log('tyres: ' + (on ? 'shown ' + JSON.stringify(now.p) + ' of ' + JSON.stringify(now.tgt) : 'hidden')); }
        if (!on) { d.hud.setTyres(null, !tyres.wanted(app)); return; }
        // the car stopped sending: gone in the end
        timer = d.setTimeout(update, STALE_MS);
        const v = tyres.view(app, now), round1 = (k, f) => tyres.CORNERS.map((c) => (now[k][c] === null ? null : Math.round(now[k][c] * f)));
        d.hud.setTyres({ cx: v.cx, cy: v.cy, w: v.w, h: v.h, key: JSON.stringify([round1('p', now.unit === 'psi' ? 10 * PSI : 100), round1('tgt', 100), round1('t', 1), now.unit, v.w, v.h, v.k, v.dim, app.tyres_temp, app.tyres_target, app.tyres_clear, app.lang]), draw: (w, h, at) => {
            const cv = new Canvas(w, h), x = w / 2 + at.dx, y = h / 2 + at.dy;
            if (app.tyres_clear !== false) tyres.round(cv, x - v.w / 2, y - v.h / 2, v.w, v.h, Math.min(16, v.h / 2), '#000000');
            tyres.draw(drawing.scaled(cv, v.k, x, y, v.dim), app, now);
            return cv.d;
        } });
    }
    const take = (kind, prefix, of) => (v) => {
        if (v === null || typeof v !== 'object') return;
        const raw = tyres.CORNERS.map((c) => v[prefix + c + 'H']);
        first(kind, raw);
        tyres.CORNERS.forEach((c, i) => { const n = of(raw[i]); if (n !== null) got[kind][c] = [n, d.now()]; });
        update();
    };
    const bar = (raw) => { const q = pressureOf(raw, unit); if (!q) return null; psi = q[1] === 'psi'; return q[0]; };

    return {
        update,
        /* the subscriptions, once it is chosen */
        start() {
            if (started || !tyres.wanted(d.app())) return;
            started = true;
            d.watch(TPMS, { statusTyrePressure: take('p', 'actualValuePressureTyre', bar), statusTargetTyrePressure: take('tgt', 'targetPressureTyre', bar),
                statusTyreTemperature: take('t', 'actualValueTemperatureTyre', (raw) => degreesOf(raw, degrees ? degrees === 'f' : psi)) });
            d.watch(VEHICLE, { statusNewCurrentUnitsStatusExt: (v) => {
                if (v === null || typeof v !== 'object') return;
                const u = PRESSURES[v.unitOfMeasurementAirPressure] || null, g = DEGREES[v.unitOfMeasurementTemperature] || null;
                if (u !== unit || g !== degrees) d.log('tyres: the car\'s units ' + u + ' ' + g);
                unit = u; degrees = g;
            } });
        },
    };
}

module.exports = { createTyres, pressureOf, degreesOf };
