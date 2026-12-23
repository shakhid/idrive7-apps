'use strict';
/*
 * cardata.js - what the middle between the arrows shows, out of the car's values:
 *   the car's clock   de.bmw.infotainment.KombiIF statusShowTimeDate (the head unit's own clock runs in UTC, so its hours
 *                     are not the driver's); kept running on the monotonic clock between two values
 *   outside           de.bmw.infrastructure.EnvironmentalInformation ExteriorTemperature temperatureExterior,
 *                     °C = raw * 0.5 - 40, 255: no value; good for TEMP_MS (as Redline takes it)
 *   Auto Hold         de.bmw.chassis.VehicleStabilizationManagement StandStillFunction statusAutoH (as Redline's
 *                     hud-signals.js; not yet seen on a car, so main.js logs each new raw value once)
 */
const TEMP_MS = 10 * 60 * 1000;
const DAY_S = 86400;
/* the wall clock and the monotonic one apart by more than this since the last value: the unit slept, or its clock was set */
const DRIFT_MS = 2000;

/* °C, or null: no value */
function tempOf(v) {
    const raw = v !== null && typeof v === 'object' ? v.temperatureExterior : v;
    return typeof raw === 'number' && raw >= 0 && raw < 255 ? raw * 0.5 - 40 : null;
}

/* 'holding' (the car is held), 'on' (switched on, not holding) or null (off, no value) */
const AUTO_H = { AUTOH_AKTIVIERT_UND_HAELT_FAHRZEUG: 'holding', AUTOH_AKTIVIERT_UND_HAELT_FAHRZEUG_NICHT: 'on', 2: 'holding', 1: 'on' };
function autoHoldOf(v) {
    const x = v !== null && typeof v === 'object' ? v.statusAutoH : v;
    return (typeof x === 'number' || typeof x === 'string') && Object.prototype.hasOwnProperty.call(AUTO_H, x) ? AUTO_H[x] : null;
}

/* the second of the day the cluster shows, or null: it shows --:-- (even), 15 or another field not filled in */
function clockOf(v) {
    const st = v !== null && typeof v === 'object' ? v.statusDisplayClockTimeDate : null;
    if (typeof st !== 'number' || st === 15 || st % 2 !== 1) return null;
    const h = v.displayHour, m = v.displayMinute, s = v.displaySecond;
    if (!(Number.isInteger(h) && h >= 0 && h < 24 && Number.isInteger(m) && m >= 0 && m < 60)) return null;
    return (h * 60 + m) * 60 + (Number.isInteger(s) && s >= 0 && s < 60 ? s : 0);
}

/* now(): monotonic ms, wall(): the unit's wall clock, ms */
function createClock(now, wall) {
    let base = null;    // { sec, mono, wall }
    const secondsAt = (t) => ((base.sec + (t - base.mono) / 1000) % DAY_S + DAY_S) % DAY_S;
    return {
        /* a value of statusShowTimeDate; true when it was a time */
        set(v) {
            const sec = clockOf(v);
            if (sec === null) return false;
            base = { sec, mono: now(), wall: wall() };
            return true;
        },
        /* 'HH:MM', 24 h, or null while the car has not told the time */
        text() {
            if (!base) return null;
            const min = Math.floor(secondsAt(now()) / 60), two = (n) => (n < 10 ? '0' : '') + n;
            return two(Math.floor(min / 60)) + ':' + two(min % 60);
        },
        /* ms until the minute changes, or null */
        untilMinute() {
            if (!base) return null;
            return Math.max(1, Math.ceil((60 - secondsAt(now()) % 60) * 1000));
        },
        /* the unit slept or its clock was set since the last value: the car's clock should be read again */
        doubtful() {
            return base !== null && Math.abs((wall() - base.wall) - (now() - base.mono)) > DRIFT_MS;
        },
    };
}

module.exports = { TEMP_MS, tempOf, autoHoldOf, clockOf, createClock };
