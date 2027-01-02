'use strict';
/*
 * doorwatch.js - which doors are open, and the search for what the car says of the bonnet, the boot and the belts.
 *   de.bmw.body.DoorsWindowsRoofMirrors CentralLockingSystemAndPanelStatus: statusDoorSwitchDRD / PSD / DRDR / PSDR, open = 1 or ..._OFFEN. The names and the
 *     values are those of ambient_config (snorkmitzumi's idrive-apps, MIT), read only.
 * NOT SEEN ON THE OWNER'S CAR YET (2027-01-01): the first raw values and every change go to the log. A bonnet or a boot is taken from the same message when it
 * has a switch whose name says so; a name with "lock" or "button" in it is none. Until then they never show as open.
 * For the belts no signal is known: createSearch looks through the names in the unit's own catalog once, writes them to the log, and listens to the few that
 * are about belts. Nothing of it is shown on the HUD: it is there to find the signal.
 */
const DOORS = 'de.bmw.body.DoorsWindowsRoofMirrors', FIELD = 'CentralLockingSystemAndPanelStatus';
const SWITCHES = { statusDoorSwitchDRD: 'FL', statusDoorSwitchPSD: 'FR', statusDoorSwitchDRDR: 'RL', statusDoorSwitchPSDR: 'RR' };
const NOT = /lock|button|taster|request|handle|window|roof/i, IS_SWITCH = /switch|contact|kontakt/i;
const HOOD = /hood|bonnet|front_?lid|front_?klappe|motorhaube|switchFKL|switchFLP/i, BOOT = /trunk|tail_?gate|rear_?lid|boot_?lid|heck_?klappe|luggage|switchHKL|switchRTL/i;
const RAW_FIRST = 3, RAW_MOST = 60;

const plain = (v) => (v !== null && typeof v === 'object' ? (v.name !== undefined ? v.name : v.value) : v);
const isOpen = (v) => { const x = plain(v); return x === 1 || x === true || (typeof x === 'string' && /(^|_)(OFFEN|OPEN|OPENED)$/.test(x) && !/(NICHT|NOT)_(OFFEN|OPEN|OPENED)$/.test(x)); };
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

const BELT = /belt|buckle|gurt/i, NAMES = /belt|buckle|gurt|occupan|hood|bonnet|front_?lid|front_?klappe|motorhaube|trunk|tail_?gate|rear_?lid|heck_?klappe|check_?control|DoorsWindows/i;
const SHOWN = 90, ASKED = 5;
/* the catalog ({ interfaces: { name: { fields, events } } }) -> { lines: what its names say of belts, lids and messages, ask: [{ iface, fields, events }] the belts' own } */
function find(db) {
    const lines = [], ask = [], all = (db && db.interfaces) || {};
    Object.keys(all).sort().forEach((iface) => {
        const i = all[iface] || {}, fields = Object.keys(i.fields || {}), events = Object.keys(i.events || {}), own = iface.slice(iface.lastIndexOf('.') + 1);
        const whole = NAMES.test(own), named = fields.concat(events).filter((k) => whole || NAMES.test(k));
        if (named.length) lines.push(iface + ': ' + named.slice(0, 30).join(' '));
        const belt = (k) => BELT.test(own) || BELT.test(k), f = fields.filter((k) => belt(k) && i.fields[k] && i.fields[k].notifier), e = events.filter(belt);
        if (f.length + e.length) ask.push({ iface, fields: f.slice(0, 6), events: e.slice(0, 6) });
    });
    return { lines: lines.slice(0, SHOWN), more: Math.max(0, lines.length - SHOWN), ask: ask.slice(0, ASKED) };
}
/* d: { catalog() -> the catalog, prepare(catalog, iface, { attributes, broadcasts, instances }) makes its config, watch, log, trace } */
function createSearch(d) {
    let done = false;
    return {
        start() {
            if (done) return;
            done = true;
            let r, db;
            try { db = d.catalog(); r = find(db); } catch (e) { d.log('search: no catalog: ' + String(e && e.message || e).slice(0, 120)); return; }
            r.lines.forEach((l) => d.log('search: ' + l));
            d.log('search: ' + r.lines.length + ' interfaces' + (r.more ? ', ' + r.more + ' more' : '') + ', listening to ' + (r.ask.map((q) => q.iface).join(' ') || 'none'));
            const raw = rawLog(d);
            r.ask.forEach((q) => {
                try {
                    const attributes = {}, handlers = {};
                    q.fields.forEach((k) => { attributes[k] = 's'; });
                    d.prepare(db, q.iface, { attributes, broadcasts: q.events, instances: '1' });
                    q.fields.concat(q.events).forEach((k) => { handlers[k] = (v) => raw('belt? ' + q.iface.slice(q.iface.lastIndexOf('.') + 1) + '.' + k, v); });
                    d.watch(q.iface, handlers, () => {});
                } catch (e) { d.log('search: ' + q.iface + ' left out: ' + String(e && e.message || e).split('\n')[0].slice(0, 120)); }
            });
        },
    };
}

module.exports = { createDoorWatch, createSearch, openOf, find, DOORS, FIELD };
