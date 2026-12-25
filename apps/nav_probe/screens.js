'use strict';
/*
 * screens.js - the Screens page of NAV Probe: which number the HMI gives the screens the person opens (a program from the
 * Store, a screen of BMW's), and whether asking for that number opens the same screen again, also after the head unit
 * restarted. While recording, the screen in front is read twice a second; one that stays STAY_MS becomes a row, once
 * per number (each program of the Store has its own, found on a BMW G30). NAV Probe is told by its number, not by the kit's
 * "visible", which could still say yes with another screen in front. Only the request that shows a screen is sent, on a press or a hold. No car or kit code (tests: a fake clock).
 */
const TICK_MS = 500, STAY_MS = 3000, AFTER_MS = 1500, RECORD_MS = 10 * 60000;
const KEEP = 6;
const SKIP = [20000, 20588];                         // the main menu and Apps: only passed through
const INITIATORS = ['SPEECH', 'A4A', 'HMI_HU'];      // SPEECH opened Apps on a BMW G30
const msg = (e) => String(e && e.message || e).slice(0, 60);
const two = (n) => (n < 10 ? '0' : '') + n;
const hm = (ms) => { const d = new Date(ms); return two(d.getHours()) + ':' + two(d.getMinutes()); };
const numberOf = (c) => (c && typeof c === 'object' && typeof c.visibleContext === 'number' ? c.visibleContext : null);
const okay = (r) => { const c = r && typeof r === 'object' ? r.errorCode : r; return c === 'OK' || c === 'E_OK' || c === 0; };

const RU = { empty: 'Пока ничего не записано', idle: 'Нажмите «Запись», откройте программу или экран на 5 секунд, вернитесь сюда', rec: 'Идёт запись: откройте экран, подождите 5 секунд, потом следующий',
    own: 'номер NAV Probe', screen: 'экран', untried: 'ещё не открывали', restarted: 'после перезапуска', opened: 'номер совпал', stayed: 'остался NAV Probe', other: 'другой экран', refused: 'отказ', unknown: 'экран не прочитан', wait: 'запрос отправлен' };
const EN = { empty: 'Nothing recorded yet', idle: 'Press Record, open a program or screen for 5 seconds, come back here', rec: 'Recording: open a screen, wait 5 seconds, then the next one',
    own: 'NAV Probe is', screen: 'screen', untried: 'not opened yet', restarted: 'after a restart', opened: 'same number', stayed: 'NAV Probe stayed', other: 'another screen', refused: 'refused', unknown: 'screen not read', wait: 'asked' };

/**
 * o: { read() -> Promise<context>, request(initiator, context) -> Promise<reply>, app() -> the HMI's application or null,
 *      own() -> is NAV Probe's page in front (asked only when Record is pressed there), boot (changes when the head unit restarts), saved, save(state), log(line),
 *      changed(), now, setTimeout, clearTimeout }
 */
const NEVER = [21238];

function createScreens(o) {
    const s = o.saved && Array.isArray(o.saved.rows) ? o.saved : {};
    const state = { rows: (s.rows || []).filter((r) => r && numberOf(r.context) !== null).slice(-KEEP), sel: 0, own: typeof s.own === 'number' ? s.own : null };
    state.sel = Math.max(0, Math.min(Number(s.sel) || 0, state.rows.length - 1));
    let rec = null;
    const changed = () => { if (o.changed) o.changed(); };
    const keep = () => { o.save(state); changed(); };

    function stop(why) {
        if (!rec) return;
        if (rec.timer) o.clearTimeout(rec.timer);
        rec = null;
        o.log('RECORD stopped (' + why + '), ' + state.rows.length + ' rows');
        keep();
    }
    function seen(r, c) {
        const id = numberOf(c), t = o.now();
        if (id === null) return;
        if (r.first) { r.first = false; if (o.own() && state.own !== id) { state.own = id; keep(); } }
        const own = id === state.own;
        if (id !== r.key) {
            r.key = id; r.since = t; r.row = null;
            o.log('SCREEN ' + JSON.stringify(c) + ' ' + (o.app() || '') + (own ? ' (NAV Probe in front)' : ''));
        }
        if (own || SKIP.indexOf(id) >= 0) return;
        if (r.row) { r.row.context = c; r.row.app = o.app(); return; }          // the last look at it, with its focus
        if (t - r.since < STAY_MS) return;
        r.row = state.rows.find((x) => numberOf(x.context) === id);
        if (r.row) { r.row.context = c; r.row.app = o.app(); return; }
        r.row = { context: c, app: o.app(), at: t, boot: o.boot, tries: [] };
        state.rows.push(r.row);
        if (state.rows.length > KEEP) { state.rows.shift(); state.sel = Math.max(0, state.sel - 1); }
        keep();
    }
    function tick(r) {
        if (rec !== r) return;
        Promise.resolve().then(() => o.read()).then((c) => { if (rec === r) seen(r, c); }, (e) => {
            if (rec === r && !r.failed) { r.failed = true; o.log('SCREEN read: ' + msg(e)); }
        }).then(() => {
            if (rec !== r) return;
            if (o.now() - r.start >= RECORD_MS) stop('time');
            else r.timer = o.setTimeout(() => tick(r), TICK_MS);
        });
    }
    return {
        recording: () => !!rec,
        toggle() {
            if (rec) { stop('button'); return; }
            rec = { start: o.now(), first: true, key: null, since: 0, row: null, timer: null, failed: false };
            o.log('---- record screens ----');
            changed();
            tick(rec);
        },
        next() { if (state.rows.length) { state.sel = (state.sel + 1) % state.rows.length; keep(); } },
        selected: () => state.rows[state.sel] || null,
        /** ask for the chosen screen, then look what is in front -> Promise<what happened> */
        show() {
            const row = state.rows[state.sel];
            if (!row) return Promise.resolve(null);
            if (rec) stop('opening');
            const want = numberOf(row.context), a = { boot: o.boot, at: o.now(), what: 'wait' };
            // CarPlay's window (21238) asked for by its number shows nothing but black (the owner, 2026-12-25): never asked for
            if (NEVER.indexOf(want) >= 0) { o.log('SHOW ' + want + ' not asked: CarPlay\'s window, black without CarPlay\'s request'); return Promise.resolve('not asked'); }
            // two results at most: in the run of the head unit it was recorded in, and the latest after a restart
            row.tries = row.tries.filter((x) => x.boot !== o.boot && x.boot === row.boot).concat(a);
            changed();
            const done = (what, more) => { a.what = what; a.more = more; o.log('SHOW ' + want + ' result: ' + what + (more === undefined ? '' : ' ' + more)); keep(); return what; };
            let last = '';
            return INITIATORS.reduce((p, who) => p.then((ok) => ok || Promise.resolve().then(() => o.request(who, row.context)).then((r) => {
                last = JSON.stringify(r === undefined ? null : r);
                o.log('SHOW ' + want + ' as ' + who + ': ' + last);
                return okay(r);
            }, (e) => { last = msg(e); o.log('SHOW ' + want + ' as ' + who + ' error: ' + last); return false; })), Promise.resolve(false)).then((ok) => {
                if (!ok) return done('refused', last.slice(0, 40));
                return new Promise((res) => o.setTimeout(res, AFTER_MS)).then(() => o.read()).then((c) => {
                    const id = numberOf(c);
                    if (id === want) return done('opened');
                    return id === state.own ? done('stayed') : done('other', id);
                }, () => done('unknown'));
            });
        },
        /** { status, rows: [{ big, small, selected }] } */
        page(lang) {
            const w = lang === 'ru' ? RU : EN;
            const result = (a) => hm(a.at) + ' ' + w[a.what] + (a.more === undefined ? '' : ' ' + a.more);
            return {
                status: (rec ? w.rec : w.idle) + (state.own === null ? '' : '  (' + w.own + ' ' + state.own + ')'),
                rows: state.rows.length ? state.rows.map((r, i) => ({
                    selected: i === state.sel,
                    big: (i + 1) + '. ' + w.screen + ' ' + numberOf(r.context) + (r.app ? '  ' + r.app : '') + '  ' + hm(r.at),
                    small: r.tries.length ? r.tries.map((a, k) => (a.boot !== r.boot ? w.restarted + ': ' : '') + result(a)).join(';  ') : w.untried,
                })) : [{ big: w.empty, small: '', selected: false }],
            };
        },
    };
}

module.exports = { NEVER, createScreens, TICK_MS, STAY_MS, AFTER_MS, RECORD_MS, KEEP };
