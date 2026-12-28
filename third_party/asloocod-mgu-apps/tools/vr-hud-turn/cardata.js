'use strict';
/*
 * cardata.js - what the middle between the arrows shows, out of the car's values:
 *   the car's clock   de.bmw.infotainment.KombiIF statusShowTimeDate (the head unit's own clock runs in UTC, so its hours
 *                     are not the driver's); kept running on the monotonic clock between two values
 *   outside           de.bmw.infrastructure.EnvironmentalInformation ExteriorTemperature temperatureExterior,
 *                     °C = raw * 0.5 - 40, 255: no value; good for TEMP_MS (as Redline takes it)
 *   Auto Hold         de.bmw.chassis.VehicleStabilizationManagement StandStillFunction statusAutoH (as Redline's
 *                     hud-signals.js; not yet seen on a car, so main.js logs each new raw value once)
 *   the range         KombiIF statusRangeTankStatus range (km, the petrol's as Cluster+ takes it; 4095: no value) and
 *                     displayRangeElectricVehicle (in the unit the cluster shows): the two together. Not yet compared
 *                     with a car's own total, so main.js logs the first values
 *   the fuel          the same statusRangeTankStatus' fluidLevelFuelTank (litres, 255: no value)
 *   the consumption   average: KombiIF statusBordcomputerAverage consumptionAverage1BC1; present: ResetLogic
 *                     currentConsumption consumptionCombustionCurrentDigit, as the car's trip data shows it (the name
 *                     as in averageConsumption, which Cluster+ reads; not yet seen on a car); both in tenths of the
 *                     unit the car is set to, 4090 and up: no value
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

const KM_IN_MILE = 1.609344;
const kmOf = (v, k) => {
    const n = v !== null && typeof v === 'object' ? v[k] : v;
    return typeof n === 'number' && n >= 0 && n < 4095 ? n : null;
};

/* the range the car can go, petrol and electricity together */
function createRange() {
    let litres = null, petrol = null, electric = null, miles = false, burns = false;
    const inUnit = () => (petrol || 0) / (miles ? KM_IN_MILE : 1);
    const shown = (n) => ({ n: Math.round(n), unit: miles ? 'mi' : 'km' });
    return {
        /* values of statusRangeTankStatus, displayRangeElectricVehicle and statusBordcomputerAverage */
        setPetrol(v) {
            petrol = kmOf(v, 'range');
            if (petrol !== null) burns = true;
            const l = v !== null && typeof v === 'object' ? v.fluidLevelFuelTank : null;
            litres = typeof l === 'number' && l >= 0 && l < 255 ? l : null;
        },
        setElectric(v) { electric = kmOf(v, 'displayRangeElectricVehicle'); },
        setUnit(v) {
            const u = v !== null && typeof v === 'object' ? v.statusUnitOfMeasurementSpeedBC : null;
            if (typeof u === 'string') miles = /MPH/i.test(u);
        },
        /* { n, unit: 'km' | 'mi' }, or null: not known. A car that has told a petrol range never shows the electric one alone */
        value() {
            if (petrol === null && (burns || electric === null)) return null;
            return shown(inUnit() + (electric || 0));
        },
        /* one of the two alone */
        petrol: () => (petrol === null ? null : shown(inUnit())),
        litres: () => litres,
        electric: () => (electric === null ? null : shown(electric)),
    };
}

/* { n, litres: true for l/100 km }, or null: no value; zero: what 0 means (true: a value, coasting; false: none yet) */
function useOf(raw, unit, zero) {
    if (typeof raw !== 'number' || !isFinite(raw) || raw < 0 || raw >= 4090 || (raw === 0 && !zero)) return null;
    if (/UNGUELTIG|UNBEFUELLT|INVALID/i.test(String(unit)) || unit === 7) return null;
    return { n: Math.round(raw) / 10, litres: !(unit === 2 || unit === 3 || unit === 4 || /MPG|_US|_UK|KM_?S_?L|KML/i.test(String(unit))) };
}
const field = (v, k) => (v !== null && typeof v === 'object' ? v[k] : undefined);
/* the value under the name k, also one or two levels down */
function find(v, k, depth) {
    if (v === null || typeof v !== 'object') return undefined;
    if (v[k] !== undefined) return v[k];
    return depth ? Object.keys(v).map((n) => find(v[n], k, depth - 1)).filter((x) => x !== undefined)[0] : undefined;
}
const averageOf = (v) => useOf(field(v, 'consumptionAverage1BC1'), field(v, 'statusUnitOfMeasurementConsumptionBC'), false);
const currentOf = (v) => useOf(find(v, 'consumptionCombustionCurrentDigit', 2), find(v, 'combustionUnit', 2), true);

module.exports = { averageOf, currentOf, TEMP_MS, createRange, tempOf, autoHoldOf, clockOf, createClock };
