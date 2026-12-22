'use strict';
/*
 * context.js - learn which HMI screen ("graphical context") the car's Apps menu is, and ask the HMI to show it again.
 *
 * The HMI numbers its screens: HMIContext.currentGraphicalContext { visibleContext, focusIndex, listIndex } is the one
 * in front, HMIControl.requestGraphicalContext asks for one. learn() reads the context twice a second while the person
 * opens Apps by hand and stays there: the screen that stayed longest, other than the one it started from, is taken.
 * show() asks for it. Only the request that shows a screen is ever sent (never executeFunction, which runs a function).
 * No car or kit code here: the reads and the call come in as functions, so the tests run it on their own clock.
 */
const TICK_MS = 500, LEARN_MS = 90000, STAY_MS = 3000;
const INITIATORS = ['SPEECH', 'A4A', 'HMI_HU'];      // asked one after another until the HMI says E_OK
const msg = (e) => String(e && e.message || e).slice(0, 90);

/** the screen's number in a context of either interface version, as text */
const idOf = (c) => {
    if (!c || typeof c !== 'object') return null;
    const v = c.visibleContext !== undefined ? c.visibleContext : c.VisualContext;
    return v === undefined || v === null ? null : JSON.stringify(v);
};

/**
 * o: { sources: [{ name, read() -> Promise<context>, request(initiator, context) -> Promise<reply> }], log(line),
 *      changed(), now, setTimeout, clearTimeout, target (a saved { source, context }), save(target) }
 */
function createContexts(o) {
    let target = o.target || null, session = null, busy = false, current = null;
    const changed = () => { if (o.changed) o.changed(); };
    const usable = (c) => (idOf(c) === null ? Promise.reject(new Error('no context: ' + JSON.stringify(c === undefined ? null : c))) : c);
    const read = (s) => Promise.resolve().then(() => s.read()).then(usable);

    /** the first source that answers; the others' errors are logged */
    const pick = () => o.sources.reduce((p, s) => p.then((found) => found || read(s).then((c) => {
        o.log('CTX ' + s.name + ' ' + JSON.stringify(c));
        return { source: s, context: c };
    }, (e) => { o.log('CTX ' + s.name + ' error: ' + msg(e)); return null; })), Promise.resolve(null));

    function finish(why) {
        const s = session;
        if (!s) return;
        session = null;
        if (s.timer) o.clearTimeout(s.timer);
        const ids = Object.keys(s.stay).filter((k) => k !== s.home && s.stay[k].ms >= STAY_MS).sort((a, b) => s.stay[b].ms - s.stay[a].ms);
        if (ids.length) {
            target = { source: s.source.name, context: s.stay[ids[0]].context };
            if (o.save) o.save(target);
            o.log('LEARN done (' + why + '): Apps = ' + ids[0] + ', stayed ' + s.stay[ids[0]].ms + ' ms');
        } else o.log('LEARN done (' + why + '): no other screen stayed ' + STAY_MS + ' ms');
        changed();
    }
    function tick(s) {
        if (session !== s) return;
        read(s.source).then((c) => {
            if (session !== s) return;
            const id = idOf(c), t = o.now();
            if (s.lastId !== null) s.stay[s.lastId].ms += t - s.at;       // the time since the last read counts for the screen seen then
            if (!s.stay[id]) s.stay[id] = { ms: 0, context: c };
            if (id !== s.lastId) o.log('CTX ' + JSON.stringify(c));
            s.lastId = id; s.at = t; current = c;
            const other = Object.keys(s.stay).some((k) => k !== s.home && s.stay[k].ms >= STAY_MS);
            if (id === s.home && other) finish('back');
        }, (e) => { if (session === s && !s.failed) { s.failed = true; o.log('CTX read: ' + msg(e)); } }).then(() => {
            if (session !== s) return;
            if (o.now() - s.start >= LEARN_MS) finish('time');
            else s.timer = o.setTimeout(() => tick(s), TICK_MS);
        });
    }
    return {
        learning: () => !!session || busy,
        target: () => target,
        targetId: () => (target ? idOf(target.context) : null),
        current: () => current,
        /** start learning; pressed again: stop and take what there is */
        learn() {
            if (session) { finish('button'); return Promise.resolve(); }
            if (busy) return Promise.resolve();
            busy = true;
            o.log('---- find Apps ----');
            changed();
            return pick().then((f) => {
                busy = false;
                if (!f) { o.log('LEARN: the car does not tell its screen'); changed(); return; }
                const id = idOf(f.context);
                session = { source: f.source, home: id, start: o.now(), at: o.now(), lastId: id, stay: {}, timer: null, failed: false };
                session.stay[id] = { ms: 0, context: f.context };
                session.timer = o.setTimeout(((s) => () => tick(s))(session), TICK_MS);
                changed();
            });
        },
        /** ask the HMI for the learned screen -> Promise<bool>: did it say E_OK */
        show() {
            const s = target && o.sources.find((x) => x.name === target.source);
            if (!s) { o.log('SHOW: no Apps screen learned'); return Promise.resolve(false); }
            return INITIATORS.reduce((p, who) => p.then((ok) => ok || Promise.resolve().then(() => s.request(who, target.context)).then((reply) => {
                const r = reply && typeof reply === 'object' ? (reply.errorCode !== undefined ? reply.errorCode : reply) : reply;
                o.log('SHOW ' + idOf(target.context) + ' as ' + who + ': ' + JSON.stringify(r === undefined ? null : r));
                return r === 'E_OK';
            }, (e) => { o.log('SHOW as ' + who + ' error: ' + msg(e)); return false; })), Promise.resolve(false))
                .then((ok) => {
                    // what is in front a second later: did it really open
                    o.setTimeout(() => read(s).then((c) => o.log('AFTER ' + JSON.stringify(c)), (e) => o.log('AFTER error: ' + msg(e))), 1000);
                    return ok;
                });
        },
    };
}

module.exports = { createContexts, idOf, TICK_MS, LEARN_MS, STAY_MS, INITIATORS };
