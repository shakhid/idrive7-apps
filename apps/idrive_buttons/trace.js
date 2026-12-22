'use strict';
/*
 * trace.js - what happened after the last three NAV / MAP presses, for the "NAV/MAP check" screen (one photo of it tells
 * why BMW's map stayed), without car or kit code. Nothing is written to a file. Two rows for each press:
 *   1 NAV was P | ask 0 ok, 501 ok | N 130, P 480       the screen owner before the press (P CarPlay, N the car, ? unknown),
 *                                                       CarPlay's requests and answers, the car's reports; ms since the press
 *   HMI 101 NAVI 20140, 802 CARP 21000                  the screen in front, read from the HMI (HMIContext) when it changed
 * keep(): one more try, 2.7 s after a press that should have left CarPlay. If the HMI shows another screen than it did when
 * CarPlay came up, the HMI is asked for that screen by its number, as for Apps ("show" in the first row).
 */
const READS = [100, 400, 800, 1100, 1700, 2500, 3500];
const SHOW_MS = 2700, LEARN_MS = 900, SHORT_MS = 700, KEEP = 3;
const KEYS = { frontOperationButton6: 'NAV', frontOperationButton7: 'MAP' };

const idOf = (c) => (c && typeof c === 'object' && c.visibleContext !== undefined && c.visibleContext !== null ? Number(c.visibleContext) : null);

/** o: { now, setTimeout, read() -> Promise<{ app, context }>, show(context) -> Promise<reply>, keep(key), hold(key), changed() } */
function createTrace(o) {
    const recs = [], was = {};
    let owner = '?', turn = 0, count = 0, carplay = null;
    const down = (s) => s === 'TASTE_KURZ_GEDRUECKT' || s === 'TASTE_LANG_GEDRUECKT';
    const changed = () => { if (o.changed) { try { o.changed(); } catch (e) { /* the screen is gone */ } } };
    const cur = () => (recs[0] && !recs[0].over ? recs[0] : null);
    const ms = (r) => o.now() - r.at;
    const word = (e) => String(e && e.message || e).slice(0, 24);
    const answer = (list, r, p) => {
        const x = { ms: ms(r), text: '...' };
        list.push(x);
        return Promise.resolve(p).then((v) => {
            const err = v && typeof v === 'object' ? v[Object.keys(v)[0]] : v;
            x.text = err === undefined || err === null || err === 0 || err === 'NO_ERROR' || err === 'OK' ? 'ok' : word(err);
        }, (e) => { x.text = word(e); }).then(changed);
    };

    function read(r) {
        return Promise.resolve().then(() => o.read()).then((v) => {
            const id = idOf(v && v.context), text = String(v && v.app || '?').slice(0, 4) + ' ' + (id === null ? '?' : id);
            r.id = id;
            if (r.hmi.length === 0 || r.hmi[r.hmi.length - 1].text !== text) r.hmi.push({ ms: ms(r), text });
        }, (e) => { if (!r.hmi.length) r.hmi.push({ ms: ms(r), text: word(e) }); }).then(changed);
    }
    function press(key) {
        const mine = ++turn, r = { n: ++count, key, at: o.now(), was: owner, asks: [], shows: [], events: [], hmi: [], id: null, heldFor: null, over: false };
        recs.unshift(r);
        recs.length = Math.min(recs.length, KEEP);
        READS.forEach((t) => o.setTimeout(() => { if (mine === turn) read(r); }, t));
        o.setTimeout(() => {
            if (mine !== turn || !carplay || r.id === null || r.id === idOf(carplay) || !o.keep(key)) return;
            if (o.hold(key) && (r.heldFor === null || r.heldFor >= SHORT_MS)) return;          // a long press: BMW's own
            answer(r.shows, r, Promise.resolve().then(() => o.show(carplay)));
        }, SHOW_MS);
        changed();
    }
    return {
        onButtons(v) {
            if (!v || typeof v !== 'object') return;
            Object.keys(v).forEach((b) => {
                if (!/^frontOperationButton/.test(b)) return;
                const is = down(v[b]), before = down(was[b]);
                was[b] = v[b];
                if (is && !before) {
                    if (KEYS[b]) press(KEYS[b]);
                    else { turn++; if (recs[0]) recs[0].over = true; }                       // the driver goes elsewhere
                } else if (!is && before && KEYS[b] && cur() && cur().key === KEYS[b]) cur().heldFor = ms(cur());
            });
        },
        /** another action took the screen: the last press is over */
        taken() { turn++; if (recs[0]) recs[0].over = true; },
        onScreen(v) {
            const x = v && typeof v === 'object' ? v.screenOwner : v;
            if (x !== 'NATIVE' && x !== 'PROJECTED') return;
            owner = x === 'PROJECTED' ? 'P' : 'N';
            const r = cur();
            if (r && ms(r) < 10000) r.events.push({ ms: ms(r), text: owner });
            if (owner === 'P') {
                const mine = turn;
                o.setTimeout(() => {
                    if (mine !== turn || owner !== 'P') return;
                    Promise.resolve().then(() => o.read()).then((c) => { if (mine === turn && owner === 'P' && idOf(c && c.context) !== null) carplay = c.context; }).catch(() => {});
                }, LEARN_MS);
            }
            changed();
        },
        /** a request to CarPlay: noted, and passed on as it is */
        asked(p) {
            const r = recs[0];
            if (r) answer(r.asks, r, p);
            return p;
        },
        /** the rows of the screen, the oldest press first, two for each */
        rows() {
            const list = (l) => l.map((x) => x.ms + ' ' + x.text).join(', ') || '-';
            const out = [];
            recs.slice().reverse().forEach((r) => {
                out.push(r.n + ' ' + r.key + ' was ' + r.was + ' | ask ' + list(r.asks) + (r.shows.length ? ' | show ' + list(r.shows) : '') + ' | ' + r.events.map((x) => x.text + ' ' + x.ms).join(', '));
                out.push('HMI ' + list(r.hmi));
            });
            while (out.length < KEEP * 2) out.push('');
            return out;
        },
        learned: () => idOf(carplay),
    };
}

module.exports = { createTrace, READS, SHOW_MS, LEARN_MS, KEEP };
