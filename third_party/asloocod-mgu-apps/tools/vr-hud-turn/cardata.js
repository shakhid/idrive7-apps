'use strict';
/*
 * cardata.js - what the middle between the arrows shows, out of the car's values:
 *   the car's clock   de.bmw.infotainment.KombiIF statusShowTimeDate (the head unit's own clock runs in UTC, so its hours
 *                     are not the driver's); kept running on the monotonic clock between two values
 *   the date          the same value (displayDateYear, Month, Day); without it from the unit's clock (UTC) and the time shown
 *   outside           de.bmw.infrastructure.EnvironmentalInformation ExteriorTemperature temperatureExterior,
 *                     °C = raw * 0.5 - 40, 255: no value; good for TEMP_MS (as Redline takes it)
 *   Auto Hold         de.bmw.chassis.VehicleStabilizationManagement StandStillFunction statusAutoH (as Redline's
 *                     hud-signals.js; not yet seen on a car, so main.js logs each new raw value once)
 *   the range         KombiIF statusRangeTankStatus range (km, the petrol's as Cluster+ takes it; 4095: no value) and
 *                     displayRangeElectricVehicle (in the unit the cluster shows): the two together. Not yet compared
 *                     with a car's own total, so main.js logs the first values
 *   the fuel          the same statusRangeTankStatus' fluidLevelFuelTank (litres, 255: no value)
 *   the consumption   the average: KombiIF statusBordcomputerAverage consumptionAverage1BC1, in tenths of the unit
 *                     the car is set to, 4090 and up: no value
 *   the cabin         de.bmw.infotainment.climate.Climate2 statusTemperatureInside temperatureInside, °C = raw * 0.1 + 6, 251 and
 *                     up: no value (this and the two batteries as Cluster+ takes them; not yet seen on the owner's car)
 *   the batteries     high-voltage: Efficiencytainment2 statusChargeOfBatteryHybrid displayChargingConditionHighVoltageStorage; 12 V:
 *                     CDS statusBattery2 conditionBatteryChargingCondition; both %, above 100: no value
 *   oil and coolant   CDS statusEngineTemperature temperatureEngineOilDrive, temperatureEngineDrive, °C = raw - 48, 255: no value
 *                     (as Live Data takes them; not yet seen on the owner's car)
 *   the rev scale     CDS statusEngineSpeed2, VehicleInformation statusGearboxDrive and DataPowerTrain2, MDrive dataDisplayGearbox, Vehicle2
 *                     statusVehiclePartType (tachorun.js says which when)
 */
const TEMP_MS = 10 * 60 * 1000;
const DAY_S = 86400, DAY_MS = DAY_S * 1000;
/* the wall clock and the monotonic one apart by more than this since the last value: the unit slept, or its clock was set */
const DRIFT_MS = 2000;
/* the unit's wall clock before this (2024) was not set yet: no date */
const WALL_SET_MS = Date.UTC(2024, 0, 1);
/* the car's time is up to this far ahead of UTC, else behind it */
const AHEAD_MS = (14 * 60 + 7) * 60000;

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

/* the day the cluster shows, its midnight in ms as if in UTC, or null: not filled in, or no such day */
function dayOf(v) {
    const y = v.displayDateYear, m = v.displayDateMonth, d = v.displayDateDay;
    if (![y, m, d].every(Number.isInteger) || y < 2024 || y > 2099) return null;
    const t = Date.UTC(y, m - 1, d), at = new Date(t);
    return at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? t : null;
}

/* now(): monotonic ms, wall(): the unit's wall clock, ms */
function createClock(now, wall) {
    let base = null;    // { sec, day, mono, wall }
    const secondsAt = (t) => ((base.sec + (t - base.mono) / 1000) % DAY_S + DAY_S) % DAY_S;
    return {
        /* a value of statusShowTimeDate; true when it was a time */
        set(v) {
            const sec = clockOf(v);
            if (sec === null) return false;
            base = { sec, day: dayOf(v), mono: now(), wall: wall() };
            return true;
        },
        /* 'HH:MM', 24 h, or null while the car has not told the time */
        text() {
            if (!base) return null;
            const min = Math.floor(secondsAt(now()) / 60), two = (n) => (n < 10 ? '0' : '') + n;
            return two(Math.floor(min / 60)) + ':' + two(min % 60);
        },
        /* { wd: 0-6 from Sunday, d, m }: the day of the time shown, or null. The cluster's date; without one the unit's clock (UTC) has
         * it, and the time shown says how far the driver's time is from UTC */
        date() {
            if (!base) return null;
            const utc = wall();
            let at = base.day === null ? null : base.day + base.sec * 1000 + now() - base.mono;
            if (at === null) {
                if (!(utc >= WALL_SET_MS)) return null;
                let ahead = ((secondsAt(now()) * 1000 - utc) % DAY_MS + DAY_MS) % DAY_MS;
                if (ahead > AHEAD_MS) ahead -= DAY_MS;
                at = utc + ahead;
            }
            const t = new Date(Math.round(at));
            return { wd: t.getUTCDay(), d: t.getUTCDate(), m: t.getUTCMonth() + 1 };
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

/* { n, litres: true for l/100 km }, or null: no value (0: none yet) */
function useOf(raw, unit) {
    if (typeof raw !== 'number' || !isFinite(raw) || raw <= 0 || raw >= 4090) return null;
    if (/UNGUELTIG|UNBEFUELLT|INVALID/i.test(String(unit)) || unit === 7) return null;
    return { n: Math.round(raw) / 10, litres: !(unit === 2 || unit === 3 || unit === 4 || /MPG|_US|_UK|KM_?S_?L|KML/i.test(String(unit))) };
}
const field = (v, k) => (v !== null && typeof v === 'object' ? v[k] : undefined);
const cabinOf = (v) => {
    const raw = v !== null && typeof v === 'object' ? v.temperatureInside : v;
    return typeof raw === 'number' && raw >= 0 && raw < 251 ? Math.round(raw + 60) / 10 : null;
};
/* the cabin as it is shown: by half a degree (the owner, 2027-01-01), and the next half only when it is clearly nearer, so that it does not go to and fro between two; was: the last one shown */
const halfOf = (c, was) => (c === null || c === undefined ? null : typeof was === 'number' && Math.abs(c - was) < 0.35 - 1e-6 ? was : Math.round(c * 2) / 2 + 0);
const percentOf = (key) => (v) => {
    const raw = v !== null && typeof v === 'object' ? v[key] : v;
    return typeof raw === 'number' && raw >= 0 && raw <= 100 ? Math.round(raw) : null;
};
const engineOf = (key) => (v) => {
    const raw = field(v, key);
    return typeof raw === 'number' && raw >= 0 && raw < 255 ? Math.round(raw) - 48 : null;
};
/* the values that only the extra items show: asked for when one of them is chosen */
const EXTRA = {
    cabin: { iface: 'de.bmw.infotainment.climate.Climate2', field: 'statusTemperatureInside', of: cabinOf, shown: halfOf },
    oil: { iface: 'de.bmw.infotainment.vehicle.CDS', field: 'statusEngineTemperature', of: engineOf('temperatureEngineOilDrive') },
    coolant: { iface: 'de.bmw.infotainment.vehicle.CDS', field: 'statusEngineTemperature', of: engineOf('temperatureEngineDrive') },
    soc: { iface: 'de.bmw.infotainment.drivingexcitement.Efficiencytainment2', field: 'statusChargeOfBatteryHybrid', of: percentOf('displayChargingConditionHighVoltageStorage') },
    aux: { iface: 'de.bmw.infotainment.vehicle.CDS', field: 'statusBattery2', of: percentOf('conditionBatteryChargingCondition') },
};
const averageOf = (v) => useOf(field(v, 'consumptionAverage1BC1'), field(v, 'statusUnitOfMeasurementConsumptionBC'));

/* ---- for the rev scale (tachorun.js), as Redline of idrive7-apps takes them ---- */
/* rpm, or null: no value */
const rpmOf = (v) => {
    const raw = v !== null && typeof v === 'object' ? v.actualValueRPMEngineCrankshaft : v;
    return typeof raw === 'number' && raw >= 0 && raw < 65535 ? raw * 0.25 : null;
};
/* the gear in use from statusActualGearDrive: 1-10, -1 R, 0 N or P, or null; the lever's place from statusActualStageDrive; both by name or by number */
const gearOf = (x) => (typeof x === 'number' ? (x >= 3 && x <= 12 ? x - 2 : x === 1 ? -1 : x === 2 ? 0 : null) : /^G([1-9]|10)$/.test(x) ? Number(x.slice(1)) : x === 'R' ? -1 : x === 'N_OR_P' ? 0 : null);
const STAGES = { P: 'P', R: 'R', N: 'N', D: 'D', 1: 'P', 2: 'R', 3: 'N', 4: 'D' };
const stageOf = (x) => STAGES[x] || null;
/* both in one, DataPowerTrain2 statusGearSelectionDrive: { stage, gear }, or null: says nothing */
function selectionOf(x) {
    const n = typeof x === 'number' ? x : { N: 1, R: 2, P: 3, NP: 4 }[x] || (/^_[1-9]$/.test(String(x)) ? 4 + Number(String(x).slice(1)) : 0);
    if (n >= 5 && n <= 13) return { stage: 'D', gear: n - 4 };
    return n >= 1 && n <= 4 ? { stage: [null, 'N', 'R', 'P', null][n], gear: n === 2 ? -1 : 0 } : null;
}
/* what stands in the scale: P, R, N, the gear, D while none is engaged, or null */
const gearText = (gear, stage) => (stage === 'P' || stage === 'R' || stage === 'N' ? stage : gear === -1 ? 'R' : gear > 0 ? String(gear) : stage === 'D' ? 'D' : gear === 0 ? 'N' : null);
/* the gearbox's programme, MDrive dataDisplayGearbox displayProgramGearbox: 'D', 'S', 'M', or null */
const PROGRAMS = { S_MINUS_PROGRAMM: 'S', 1: 'S', M_MINUS_PROGRAMM: 'M', 2: 'M' };
const programOf = (raw) => PROGRAMS[raw] || (raw === 0 || /^D/i.test(String(raw)) ? 'D' : null);
/* 'petrol', 'diesel', or null, Vehicle2 statusVehiclePartType typeEngine */
const engineTypeOf = (raw) => (raw === 6 || raw === 7 || /^DIESEL/.test(String(raw)) ? 'diesel' : [4, 5, 8, 9].indexOf(raw) >= 0 || /^(BENZIN|HYBRID|ELEKTRO)/.test(String(raw)) ? 'petrol' : null);

/* is the driving mode a Sport one, FES statusFESVehicleDynamicSwitchHMI actualValueModeDrivingExperience, by name or by number (as Redline takes it): 1-3 Sport, 15, 16, 23 those
 * of a plug-in hybrid, 28 XtraBoost; null: not a mode */
const sportOf = (raw) => {
    if (raw === null || raw === undefined || raw === '') return null;
    const n = Number(raw);
    if (!isNaN(n)) return [1, 2, 3, 15, 16, 23, 28].indexOf(n) >= 0 ? true : (n >= 4 && n <= 10) || (n >= 17 && n <= 22) ? false : null;
    return /SPORT|BOOST/i.test(raw) ? true : /HYBRID|ELECTRIC|BATTERY|ADAPTIV|ECO|COMFORT|TRAFFIC/i.test(raw) ? false : null;
};

module.exports = { halfOf, sportOf, rpmOf, gearOf, stageOf, selectionOf, gearText, programOf, engineTypeOf, averageOf, EXTRA, TEMP_MS, createRange, tempOf, autoHoldOf, clockOf, createClock };
