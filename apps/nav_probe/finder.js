'use strict';
/*
 * finder.js - what the head unit's SOME/IP interface catalog (/etc/oap/someip/someip-interfaces.json) says about the
 * controller's buttons, CarPlay / Android Auto and the HMI's screens and applications: the interfaces, their fields
 * (with access: r read, s subscribe, w set), methods and events, and the types of a few fields. Read only; no car code.
 * The aim: find what decides that the NAV button opens CarPlay, and whether anything lets a program open CarPlay.
 *
 * The catalog: { interfaces: { '<interface>': { fields: { name: { getter, notifier, setter, dataRef } }, methods, events } },
 * instanceIDs: { '<interface>': { '<instance>': id } }, ...types }; methods and events are a list of { name } or an
 * object keyed by name; both are accepted. (The same reading as Regen Probe's finder.js, in git history.)
 */
// interfaces listed with their counts
const WIDE = /(carplay|a4a|projected|androidauto|controlelements|frontccu|hmicontext|remotehmi|hmi|applicationmanager|appmanager|lifecycle|guidance|mainmenu|hardkey|keypanel|smartphone|mirror|sdi\.|displaymanager|screen|context|focus|navigation\.(?!traffic))/i;
// interfaces listed whole: every field, method and event
const CORE = /(carplay|a4a\.|projected|androidauto|controlelements|frontccu|hmicontext|remotehmi|applicationmanager|appmanager|hmiapplication|mainmenu|hardkey|screenmanager|displaymanager|contextmanager|focus)/i;
const MAX_LINES = 400;
const WIDTH = 84;

const last = (iface) => String(iface).split('.').pop();
const short = (iface) => String(iface).replace(/^de\.bmw\.(infotainment\.)?/, '');
const names = (x) => (x && typeof x === 'object' ? (Array.isArray(x) ? x.map((e) => e && e.name).filter(Boolean) : Object.keys(x)) : []);
const access = (f) => (f && typeof f === 'object' ? (f.getter ? 'r' : '') + (f.notifier ? 's' : '') + (f.setter ? 'w' : '') : '');
const json = (x) => { try { return JSON.stringify(x); } catch (e) { return String(x); } };
const wrap = (text) => {
    const out = [];
    for (let i = 0; i < text.length; i += WIDTH) out.push((i ? '  ' : '') + text.slice(i, i + WIDTH));
    return out.length ? out : [''];
};
const ifacesOf = (db) => (db && typeof db === 'object' && db.interfaces && typeof db.interfaces === 'object' ? db.interfaces : {});

/** The catalog's shape, for when the matches come out empty: its top-level keys and the first interface's. */
function shape(db) {
    if (!db || typeof db !== 'object') return ['catalog: ' + typeof db];
    const top = Object.keys(db), ifs = ifacesOf(db), first = Object.keys(ifs)[0];
    return wrap('keys: ' + top.slice(0, 12).join(',') + ' | interfaces: ' + Object.keys(ifs).length +
        (first ? ' | first: ' + short(first) + ' ' + Object.keys(ifs[first] || {}).join(',') : ''));
}

/** Items joined into lines of at most WIDTH, the prefix on the first. */
function packed(prefix, items) {
    const out = [];
    let cur = prefix;
    items.forEach((it) => {
        if (cur.length + it.length + 1 > WIDTH && cur.length > 2) { out.push(cur); cur = '  '; }
        cur += (cur.trim().length ? ' ' : '') + it;
    });
    if (cur.trim().length) out.push(cur);
    return out;
}

/**
 * scan(db) -> { total, ifaces[], core[] } as screen lines
 *   ifaces: every interface that matches WIDE, with its counts: fields, writable fields, methods, events
 *   core:   the interfaces that match CORE, whole: F fields with access, M methods, E events
 */
function scan(db) {
    const ifs = ifacesOf(db);
    const list = [], core = [];
    const put = (arr, lines) => lines.forEach((l) => { if (arr.length < MAX_LINES) arr.push(l); });
    for (const iface of Object.keys(ifs).sort()) {
        if (!WIDE.test(iface)) continue;
        const u = ifs[iface] || {};
        const fs = u.fields && typeof u.fields === 'object' ? Object.keys(u.fields) : [];
        const ms = names(u.methods), es = names(u.events || u.broadcasts);
        const w = fs.filter((n) => access(u.fields[n]).indexOf('w') >= 0);
        put(list, wrap(short(iface) + ' ' + fs.length + 'f ' + w.length + 'w ' + ms.length + 'm ' + es.length + 'e'));
        if (!CORE.test(iface)) continue;
        const inst = db.instanceIDs && db.instanceIDs[iface] ? Object.keys(db.instanceIDs[iface]) : [];
        put(core, wrap('# ' + short(iface) + (inst.length ? ' [' + inst.join(',') + ']' : '')));
        if (fs.length) put(core, packed('F', fs.map((n) => n + ':' + access(u.fields[n]))));
        if (ms.length) put(core, packed('M', ms));
        if (es.length) put(core, packed('E', es));
    }
    return { total: Object.keys(ifs).length, ifaces: list, core };
}

/* where the catalog defines a type: the first object (up to depth 6) that has the type as a key, or is named so */
function findDef(root, ref) {
    const lastName = ref.split('.').pop();
    const queue = [{ v: root, depth: 0 }];
    let seen = 0;
    while (queue.length && seen++ < 200000) {
        const { v, depth } = queue.shift();
        if (!v || typeof v !== 'object' || depth > 6) continue;
        for (const k of Object.keys(v)) {
            if (k === ref || k === lastName) return v[k];
            const c = v[k];
            if (c && typeof c === 'object') {
                if (!Array.isArray(v) && (c.name === lastName || c.name === ref)) return c;
                queue.push({ v: c, depth: depth + 1 });
            }
        }
    }
    return null;
}
const refsOf = (x, out) => {
    out = out || [];
    if (x && typeof x === 'object') for (const k of Object.keys(x)) {
        if (k === 'dataRef' && typeof x[k] === 'string' && out.indexOf(x[k]) < 0) out.push(x[k]);
        else refsOf(x[k], out);
    }
    return out;
};
/** a catalog type in one short line: the value names of an enum, the member names of a struct (nested types by name) */
function brief(d) {
    if (!d || typeof d !== 'object') return String(d);
    const en = d.items || d.enumerators;
    let s;
    if (en && typeof en === 'object') s = 'enum ' + (Array.isArray(en) ? en.map((e) => (e && e.name) || e) : Object.keys(en)).join(',');
    else if (Array.isArray(d.members)) s = 'struct ' + d.members.map((m) => (m && m.name) + (m && m.dataRef ? ':' + last(m.dataRef) : '')).join(', ');
    else s = json(d);
    return s.length > 360 ? s.slice(0, 360) + '...' : s;
}
// the fields whose types are written out: the buttons, and CarPlay's own state (any field of CarPlayManager)
const TARGETS = [
    ['FrontCCU', ['statusPushButtonsState']],
    ['CarPlayManager', null],
    ['AndroidAutoProjectedManager', ['projectedGuidanceActive']],
    ['Guidance', ['guidingProvider', 'guidanceState']],
];
/**
 * detail(db) -> lines: what the catalog says about those fields, short: the field and the types it uses (the value
 * names of an enum, the members of a struct), one type per entry. null as the field list: every field of the
 * interface. Read only.
 */
function detail(db, targets) {
    const root = db && typeof db === 'object' ? db : {};
    const ifs = ifacesOf(root);
    const lines = [];
    const add = (s) => { wrap(s).forEach((l) => { if (lines.length < 300) lines.push(l); }); };
    const seen = {};
    for (const [name, wanted] of targets || TARGETS) {
        for (const iface of Object.keys(ifs).sort()) {
            if (last(iface) !== name) continue;
            const u = ifs[iface] || {};
            const fieldNames = wanted || Object.keys(u.fields || {});
            for (const fn of fieldNames) {
                const f = u.fields && u.fields[fn];
                if (!f) { add('# ' + name + '.' + fn + ': not in the catalog'); continue; }
                const queue = refsOf(f);
                add('# ' + name + '.' + fn + ' ' + access(f) + (queue.length ? ' : ' + queue.map(last).join(',') : ' ' + json(f)));
                for (let i = 0; i < queue.length && i < 12; i++) {
                    const ref = queue[i];
                    if (seen[ref]) continue;
                    seen[ref] = true;
                    const d = findDef(root, ref);
                    add('T ' + last(ref) + ' ' + (d ? brief(d) : '(not found)'));
                    if (d) refsOf(d).forEach((r) => { if (queue.indexOf(r) < 0) queue.push(r); });
                }
            }
        }
    }
    return lines.length ? lines : ['(none of those fields in the catalog)'];
}


const PRIMS = { Bool: true, Boolean: true, String: '', ByteBuffer: '' };
/** A default value of a catalog type, for a test call: an enum's first value, a struct's members, 0 for a number. */
function defaultOf(root, ref, depth) {
    const name = last(ref);
    if (Object.prototype.hasOwnProperty.call(PRIMS, name)) return PRIMS[name];
    if (/^(Utf8|Utf16|String)/i.test(name)) return '';      // Utf8D (requestProjectedScreen's url): an empty string
    if (/^(U?Int(8|16|32|64)|Float|Double)$/.test(name)) return 0;
    if ((depth || 0) > 6) return null;
    const d = findDef(root, ref);
    if (!d || typeof d !== 'object') return null;
    const en = d.items || d.enumerators;
    if (en && typeof en === 'object') { const list = Array.isArray(en) ? en.map((e) => (e && e.name) || e) : Object.keys(en); return list.length ? list[0] : null; }
    if (Array.isArray(d.members)) {
        const o = {};
        d.members.forEach((m) => { if (m && m.name) o[m.name] = m.dataRef ? defaultOf(root, m.dataRef, (depth || 0) + 1) : null; });
        return o;
    }
    if (d.dataRef) return defaultOf(root, d.dataRef, (depth || 0) + 1);
    return null;
}
/** a method's (or event's) entry in an interface: methods / events as a list of { name } or keyed by name */
function entryOf(u, kind, name) {
    const x = u && u[kind];
    if (!x || typeof x !== 'object') return null;
    if (Array.isArray(x)) return x.find((e) => e && e.name === name) || null;
    return Object.prototype.hasOwnProperty.call(x, name) ? (x[name] || {}) : null;
}
/** the in-arguments of a method entry, whatever the catalog calls them: [{ name, dataRef }] */
function inArgs(m) {
    if (!m || typeof m !== 'object') return [];
    const a = m.in || m.inArgs || m.inArguments || m.inputs || m.input || m.arguments || m.args || m.params || m.parameters;
    if (Array.isArray(a)) return a.filter((e) => e && typeof e === 'object');
    if (a && typeof a === 'object') return Object.keys(a).map((k) => Object.assign({ name: k }, typeof a[k] === 'object' ? a[k] : { dataRef: a[k] }));
    return [];
}
/**
 * buildArgs(db, iface, method) -> { ok, value, why }: the argument struct for a test call, from the catalog (every
 * in-argument at its default). No catalog or no such method: not built.
 */
function buildArgs(db, iface, method) {
    const u = ifacesOf(db)[iface];
    if (!u) return { ok: false, why: 'no ' + last(iface) + ' in the catalog' };
    const m = entryOf(u, 'methods', method);
    if (!m) return { ok: false, why: 'no ' + method + ' in the catalog' };
    const value = {};
    inArgs(m).forEach((a) => { if (a.name) value[a.name] = a.dataRef ? defaultOf(db, a.dataRef, 0) : null; });
    return { ok: true, value };
}
// the methods and events written out whole: their entries and the types they use
const CALLS = [
    ['de.bmw.infotainment.a4a.carplay.CarPlayManager', 'methods', ['requestProjectedScreen', 'requestNativeScreen', 'configureScreen', 'setLimitedUi', 'displayOnOffStateChanged']],
    ['de.bmw.infotainment.a4a.carplay.CarPlayManager', 'events', ['onScreenChange', 'requestDisplayOn']],
    ['de.bmw.infotainment.am.carplay.CarPlay', 'events', ['changeModes']],
    ['de.bmw.infotainment.am.carplay.CarPlay', 'methods', ['changeModesRejected', 'modesChanged']],
    ['de.bmw.infotainment.hmi.hmicontext.HMIContext', 'fields', ['currentActiveApplication', 'currentGraphicalContext']],
    ['de.bmw.infotainment.a4a.carplay.CarPlayManager', 'fields', ['entryButtonSetup']],
];
/** calls(db) -> lines: each method / event / field above as the catalog has it (its entry, short), then its types */
function calls(db, list) {
    const root = db && typeof db === 'object' ? db : {};
    const ifs = ifacesOf(root);
    const lines = [];
    const add = (s) => { wrap(s).forEach((l) => { if (lines.length < 300) lines.push(l); }); };
    for (const [iface, kind, wanted] of list || CALLS) {
        const u = ifs[iface];
        if (!u) { add('# ' + short(iface) + ': not in the catalog'); continue; }
        for (const n of wanted) {
            const e = entryOf(u, kind, n);
            if (!e) { add('# ' + last(iface) + '.' + n + ' (' + kind + '): not in the catalog'); continue; }
            const s = json(e);
            add('# ' + last(iface) + '.' + n + ' (' + kind + ') ' + (s.length > 400 ? s.slice(0, 400) + '...' : s));
            const queue = refsOf(e), seen = {};
            for (let i = 0; i < queue.length && i < 12; i++) {
                const ref = queue[i];
                if (seen[ref]) continue;
                seen[ref] = true;
                const d = findDef(root, ref);
                add('T ' + last(ref) + ' ' + (d ? brief(d) : '(not found)'));
                if (d) refsOf(d).forEach((r) => { if (queue.indexOf(r) < 0) queue.push(r); });
            }
        }
    }
    return lines.length ? lines : ['(nothing)'];
}

// interfaces that may let a program open one of the HMI's own screens: written out with every method's arguments
const OPENERS = /(usecase|hmi\.entrypoint|oapcontroller|oap\.(appbookmarks|privateentrypoint|triggerscontrol)|diaghmi|hmi\.remote2?\.remotehmiapplication|bookmark|favou?rite|launcher|appstore|hmicontrol|mainmenu)/i;
// methods anywhere in the catalog whose name says they open or show something
const OPENING = /^(open|show|launch|goto|goTo|jump|activate|switchTo|bring|navigateTo|enter|start|trigger|request|execute)\w*(app|screen|menu|context|usecase|entry|state|hmi|view|page|dialog|bookmark|key|button)/i;
/** 'name(arg:Type, ...) -> out:Type' of a method or event entry */
function signature(name, e) {
    const list = (a) => (Array.isArray(a) ? a : []).map((x) => (x && x.name) + (x && x.dataRef ? ':' + last(x.dataRef) : '')).join(', ');
    const out = list(e && (e.outputs || e.out));
    return name + '(' + list(inArgs(e)) + ')' + (out ? ' -> ' + out : '');
}
/**
 * openers(db) -> lines for "how can a program open the car's Apps menu": the methods anywhere whose names say open or
 * show, every hmi.* interface by name, then the interfaces of OPENERS whole (instances, fields, methods and events
 * with their arguments, the types those use). Read only.
 */
function openers(db) {
    const root = db && typeof db === 'object' ? db : {};
    const ifs = ifacesOf(root), all = Object.keys(ifs).sort();
    const lines = [];
    const add = (arr) => arr.forEach((l) => { if (lines.length < MAX_LINES) lines.push(l); });
    add(['-- methods that open or show']);
    all.forEach((iface) => {
        const ms = names((ifs[iface] || {}).methods).filter((m) => OPENING.test(m));
        if (ms.length && !OPENERS.test(iface) && lines.length < 150) add(packed(short(iface) + ':', ms));
    });
    add(['-- hmi interfaces']);
    add(packed('', all.filter((i) => /\.hmi\./i.test(i)).map(short)));
    add(['-- whole']);
    const queue = [], seen = {};
    all.filter((i) => OPENERS.test(i)).forEach((iface) => {
        const u = ifs[iface] || {};
        const inst = root.instanceIDs && root.instanceIDs[iface] ? Object.keys(root.instanceIDs[iface]) : [];
        add(wrap('# ' + short(iface) + ' [' + inst.slice(0, 3).join(',') + (inst.length > 3 ? ',... ' + inst.length : '') + ']'));
        const fs = u.fields && typeof u.fields === 'object' ? Object.keys(u.fields) : [];
        if (fs.length) add(packed('F', fs.map((n) => n + ':' + access(u.fields[n]) + ':' + refsOf(u.fields[n]).map(last).join('/'))));
        [['M', 'methods'], ['E', u.events ? 'events' : 'broadcasts']].forEach(([tag, kind]) => names(u[kind]).forEach((n) => add(wrap(tag + ' ' + signature(n, entryOf(u, kind, n))))));
        refsOf(u).forEach((r) => { if (queue.indexOf(r) < 0) queue.push(r); });
    });
    for (let i = 0; i < queue.length && i < 120; i++) {
        const name = last(queue[i]);
        if (seen[queue[i]] || /^(U?Int\d+|Bool|Boolean|Float|Double|Utf\w*|String|ByteBuffer)$/.test(name)) continue;
        seen[queue[i]] = true;
        const d = findDef(root, queue[i]);
        if (!d) continue;
        add(wrap('T ' + name + ' ' + brief(d)));
        refsOf(d).forEach((r) => { if (queue.indexOf(r) < 0) queue.push(r); });
    }
    return lines;
}

/**
 * voice(db) -> lines for "can Siri be started, and what is the wheel's voice key" (0.5.4): the key's and the BMW
 * assistant's fields with their ids and types, then every interface about speech, voice or CarPlay with its methods.
 */
const VOICE = [
    ['de.bmw.infotainment.controlelements.SteeringWheelPushButton', 'fields', ['statusPTTButton1']],
    ['de.bmw.infotainment.speech.dialog.Dialog', 'fields', ['dialogState', 'mode']],
];
const VOICE_NAMES = /(speech|voice|siri|ptt|pushtotalk|assistant|carplay)/i;
function voice(db) {
    const ifs = ifacesOf(db);
    const lines = calls(db, VOICE);
    Object.keys(ifs).sort().forEach((iface) => {
        const u = ifs[iface] || {};
        const ms = names(u.methods), hit = VOICE_NAMES.test(iface) ? ms : ms.filter((n) => VOICE_NAMES.test(n));
        if (lines.length < 140 && (VOICE_NAMES.test(iface) || hit.length)) lines.push(...packed(short(iface) + ' M', hit.map((n) => signature(n, entryOf(u, 'methods', n)))));
    });
    return lines;
}

/** one live value as screen lines: 'HH:MM:SS.mmm name {json}' wrapped. */
const eventLines = (time, name, value) => wrap(time + ' ' + name + ' ' + json(value === undefined ? null : value));

/** one line per interface: does the car offer it right now (read only: what the watch reported) */
function services(subs) {
    const out = [];
    for (const k of Object.keys(subs || {})) {
        const s = subs[k];
        const name = last(k);
        if (!s) out.push(name + ': not connected');
        else if (s.error) out.push(name + ': error ' + String(s.error).slice(0, 60));
        else out.push(name + ': ' + (s.available ? 'available' : 'NOT available'));
    }
    return out.length ? out : ['(no services yet)'];
}

module.exports = { scan, detail, shape, findDef, refsOf, TARGETS, eventLines, services, WIDE, CORE, packed, calls, CALLS, buildArgs, defaultOf, json, openers, signature, wrap, voice };
