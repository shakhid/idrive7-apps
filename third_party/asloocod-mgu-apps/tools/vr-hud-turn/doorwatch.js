'use strict';
/*
 * doorwatch.js - which doors are open, and who in front has no belt on.
 *   de.bmw.body.DoorsWindowsRoofMirrors CentralLockingSystemAndPanelStatus: statusDoorSwitchDRD / PSD / DRDR / PSDR, statusContactBonnet, statusContactBootLid;
 *     open = 1 or ..._OFFEN. Read only. Seen on the owner's G30 (2027-01-02): FAT_IST_OFFEN, BEIFAHRERTUER_IST_OFFEN; the rear doors, the bonnet
 *     (MOTORHAUBE_GESCHLOSSEN) and the boot (HK_IST_GESCHLOSSEN) only shut so far.
 *   de.bmw.dass.BeltContactSeatOccupancy StatusBeltContactSeatOccupying, five times a second: statusBeltBuckleSwitchDR (driver) / PS (passenger)
 *     SCHALTER_GURTSCHLOSS_GESTECKT or ..._NICHT_GESTECKT, statusSeatOccupyingPS SITZ_NICHT_BELEGT. Found in the owner's log of 2027-01-02, the driver's buckle
 *     seen both ways. A passenger counts only when the car says the seat is taken; the driver always. What the car says of it otherwise is no warning.
 */
const DOORS = 'de.bmw.body.DoorsWindowsRoofMirrors', FIELD = 'CentralLockingSystemAndPanelStatus';
const SWITCHES = { statusDoorSwitchDRD: 'FL', statusDoorSwitchPSD: 'FR', statusDoorSwitchDRDR: 'RL', statusDoorSwitchPSDR: 'RR' };
const NOT = /lock|button|taster|request|handle|window|roof/i, IS_SWITCH = /switch|contact|kontakt/i;
const HOOD = /hood|bonnet|front_?lid|front_?klappe|motorhaube|switchFKL|switchFLP/i, BOOT = /trunk|tail_?gate|rear_?lid|boot_?lid|heck_?klappe|luggage|switchHKL|switchRTL/i;
const RAW_FIRST = 3, RAW_MOST = 60;

const plain = (v) => (v !== null && typeof v === 'object' ? (v.name !== undefined ? v.name : v.value) : v);
const isOpen = (v) => { const x = plain(v); return x === 1 || x === true || (typeof x === 'string' && /(^|_)(OFFEN|GEOEFFNET|OPEN|OPENED)$/.test(x) && !/(NICHT|NOT)_(OFFEN|GEOEFFNET|OPEN|OPENED)$/.test(x)); };
/* a message -> what of doors.js OPEN is open, in its order; null: no message */
function openOf(v) {
    if (v === null || typeof v !== 'object') return null;
    const out = [], add = (id) => { if (out.indexOf(id) < 0) out.push(id); };
    Object.keys(v).forEach((k) => {
        if (!isOpen(v[k])) return;
        if (SWITCHES[k]) add(SWITCHES[k]); else if (IS_SWITCH.test(k) && !NOT.test(k)) { if (HOOD.test(k)) add('hood'); else if (BOOT.test(k)) add('boot'); }
    });
    return ['FL', 'FR', 'RL', 'RR', 'hood', 'boot'].filter((id) => out.indexOf(id) >= 0);
}

/* raw values for the log: the first ones of each, then changes only, and an end to it */
function rawLog(d) {
    const seen = {};
    return (what, v) => {
        const q = seen[what] || (seen[what] = { n: 0, last: '' }), text = String(JSON.stringify(v)).slice(0, 900);
        if (text === q.last) return;
        q.last = text;
        if (q.n++ < RAW_MOST) d.log(what + ' raw ' + text); else d.trace(what + ' raw ' + text);
    };
}

/* d: { watch(iface, handlers, onAvail), log, trace, onChange() } */
function createDoorWatch(d) {
    let open = [], started = false;
    const raw = rawLog(d);
    const set = (list) => { if (list.join() === open.join()) return; open = list; d.log('doors open: ' + (list.join(' ') || 'none')); d.onChange(); };
    return {
        /* asked for once the doors are switched on, kept until the service ends (the binding has no unsubscribing) */
        start() {
            if (started) return;
            started = true;
            d.watch(DOORS, { [FIELD]: (v) => { raw('doors', v); const l = openOf(v); if (l) set(l); } }, (a) => { if (!a) set([]); });
        },
        open: () => open,
    };
}

const BELTS = 'de.bmw.dass.BeltContactSeatOccupancy', BELT_FIELD = 'StatusBeltContactSeatOccupying', STALE_MS = 3000;
const buckled = (v) => { const x = String(plain(v)); return /NICHT_GESTECKT$/.test(x) ? false : /(^|_)GESTECKT$/.test(x) ? true : null; };
const taken = (v) => { const x = String(plain(v)); return /BELEGT/.test(x) && !/(NICHT|UN)_?BELEGT/.test(x); };
/* a message -> [driver, passenger] true = sits there without the belt (doors.js belts()); null: nobody does */
function beltsOf(v) {
    if (v === null || typeof v !== 'object') return null;
    const driver = buckled(v.statusBeltBuckleSwitchDR) === false, other = taken(v.statusSeatOccupyingPS) && buckled(v.statusBeltBuckleSwitchPS) === false;
    return driver || other ? [driver, other] : null;
}

/* d: { catalog() -> the unit's catalog, prepare(catalog, iface, { attributes, broadcasts, instances }) makes its config, watch, log, trace, now, setTimeout, onChange() } */
function createBeltWatch(d) {
    let now = null, started = false, at = 0, timer = null, words = null;
    const set = (b) => { if (String(b) === String(now)) return; now = b; d.log('belts off: ' + (b ? [b[0] ? 'driver' : '', b[1] ? 'passenger' : ''].filter(Boolean).join(' ') : 'none')); d.onChange(); };
    /* no message any more: no sign that nobody takes away */
    const look = () => { timer = null; if (!now) return; if (d.now() - at >= STALE_MS) set(null); else timer = d.setTimeout(look, STALE_MS); };
    return {
        /* asked for once the belts are switched on, kept until the service ends */
        start() {
            if (started) return;
            started = true;
            try {
                const db = d.catalog(), i = (db && db.interfaces && db.interfaces[BELTS]) || {}, field = !!(i.fields && i.fields[BELT_FIELD]);
                d.prepare(db, BELTS, { attributes: field ? { [BELT_FIELD]: 's' } : {}, broadcasts: field ? [] : [BELT_FIELD], instances: '1' });
            } catch (e) { d.log('belts: not in this car: ' + String(e && e.message || e).split('\n')[0].slice(0, 120)); return; }
            d.watch(BELTS, { [BELT_FIELD]: (v) => {
                at = d.now();
                // the words the car has for it, each change once: the seat taken was not seen yet
                const w = v !== null && typeof v === 'object' ? ['statusBeltBuckleSwitchDR', 'statusBeltBuckleSwitchPS', 'statusSeatOccupyingPS'].map((k) => plain(v[k])).join(' ') : String(v);
                if (w !== words) { words = w; d.log('belts raw ' + w.slice(0, 200)); }
                set(beltsOf(v));
                if (now && timer === null) timer = d.setTimeout(look, STALE_MS);
            } }, (a) => { if (!a) set(null); });
        },
        off: () => now,
    };
}

module.exports = { createDoorWatch, createBeltWatch, openOf, beltsOf, DOORS, FIELD, BELTS, BELT_FIELD };
