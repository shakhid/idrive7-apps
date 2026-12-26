'use strict';
/*
 * tracks.js - "Next track" / "Previous track" on a key or the knob, without car or kit code (tests run it on a stand-in).
 * BMW's MediaPlayer has sendButtonEvent({ button: ITEM_NEXT | ITEM_PREV, action: PRESS | RELEASE }), as the steering wheel's
 * keys do it (tried in the car with NAV Probe 0.5.5 on 2026-12-26, CarPlay playing). One PRESS and a RELEASE PRESS_MS later, never a
 * PRESS without its RELEASE: a held one winds.
 * That is what a hold does with "Fast-forward / rewind on hold" (windHold, Auto Drive Mode 0.4.9): the RELEASE waits until the key
 * or the knob is let go, WIND_MS at the longest, and is sent again if it was refused: a lost one would wind on.
 * Each player is an instance of its own (CarPlayMedia, ExternalDeviceBtA...). The one that plays: what MediaSource says; the
 * radio has none, so nothing is sent. MediaSource not answering: the first of PLAYERS that says it plays, else CarPlay's.
 * No name of a song or a phone is logged (a source's id can hold one).
 *
 * createTrackKeys: a short press of NAV, MAP, COM or MEDIA set to a track. Apart from carplay.js, which takes several presses
 * in a row for one and asks again for a lost screen; here each press is one track. It counts when the key is let go.
 */
const PRESS_MS = 200, STATE_MS = 400, QUEUE = 5, WIND_MS = 60000, AGAIN_MS = 300, TRIES = 3;
const PLAYERS = ['CarPlayMedia', 'ExternalDeviceBtA', 'ExternalDeviceBtB', 'ExternalDeviceUsbFrontA', 'ExternalDeviceUsbFrontB', 'AndroidAutoProjected'];
const text = (x) => (typeof x === 'string' ? x.replace(/\0/g, '').trim() : '');
const why = (e) => String(e && e.message || e).slice(0, 80);

/** MediaPlayer.playerState: does it play? */
function plays(v) {
    const x = v && typeof v === 'object' ? (v.name !== undefined ? v.name : v.value) : v;
    return typeof x === 'number' ? x === 1 || x === 4 || x === 5 : /(^|_)PLAY$|FAST_(FORWARD|BACKWARD)/i.test(String(x));
}

/**
 * o: { watch(handlers) -> Promise: MediaSource's sources and activeSourceId, player(instance) -> Promise<{ call(method, args), get(field, ms) }>
 *      (the same one again for the same instance), setTimeout, clearTimeout (for a wind only), log(line) }
 */
function createTracks(o) {
    let active = '', list = null, started = false, waiting = 0, last = Promise.resolve();
    const wait = (ms) => new Promise((res) => o.setTimeout(res, ms));
    const warm = (inst) => Promise.resolve().then(() => o.player(inst)).catch(() => { /* tried again on the press */ });
    /** the playing source's player, '' when it has none (the radio), null when not known */
    function named() {
        const s = active && list ? list.find((x) => x && text(x.sourceId) === active) : null;
        return s ? text(s.instanceId) : null;
    }
    async function find() {
        const states = await Promise.all(PLAYERS.map((inst) => Promise.race([
            Promise.resolve().then(() => o.player(inst)).then((p) => p.get('playerState', STATE_MS)).then(plays).catch(() => false),
            wait(STATE_MS).then(() => false)])));
        const i = states.indexOf(true);
        return PLAYERS[i < 0 ? 0 : i];
    }
    /** until the hold is let go, WIND_MS at the longest */
    const letGo = (until) => new Promise((res) => {
        const t = o.setTimeout(() => { o.log('held ' + WIND_MS / 1000 + ' s: let go'); res(); }, WIND_MS);
        until.then(() => { o.clearTimeout(t); res(); });
    });
    async function send(button, until) {
        const known = named(), inst = known === null ? await find() : known;
        if (!inst) { o.log(button + ': the source has no player'); return; }
        const p = await o.player(inst);
        const quiet = (x) => Promise.resolve(x).then(() => null, (e) => e);
        const down = quiet(p.call('sendButtonEvent', { button, action: 'PRESS' }));
        const t0 = o.now ? o.now() : 0;
        await wait(PRESS_MS);
        if (until) await letGo(until);
        let up = null;
        for (let i = 0; i < (until ? TRIES : 1); i++) {
            if (i) await wait(AGAIN_MS);
            up = await quiet(p.call('sendButtonEvent', { button, action: 'RELEASE' }));
            if (!up) break;
        }
        const bad = (await down) || up;
        if (bad) throw bad;
        o.log(button + ': sent to ' + inst + (known === null ? ' (found by its state)' : '') + (until && o.now ? ', held ' + ((o.now() - t0) / 1000).toFixed(1) + ' s' : ''));
    }
    return {
        /** a key is set to a track: connect ahead of the first press (a service answers only some time after). Once */
        start() {
            if (started) return;
            started = true;
            Promise.resolve().then(() => o.watch({
                sources: (v) => { const l = Array.isArray(v) ? v : v && v.sources; if (Array.isArray(l)) { list = l; if (named()) warm(named()); } },
                activeSourceId: (v) => { active = text(v && typeof v === 'object' ? v.activeSourceId || v.value : v); if (named()) warm(named()); },
            })).catch((e) => o.log('sources: ' + why(e))).then(() => PLAYERS.reduce((p, inst) => p.then(() => warm(inst)), Promise.resolve()));
        },
        /** one track on; quick presses one after the other. until: a Promise, kept pressed until it is done (a wind) */
        play(button, until) {
            if (waiting >= QUEUE) return Promise.resolve();
            waiting++;
            last = last.then(() => send(button, until)).catch((e) => o.log(button + ' failed: ' + why(e))).then(() => { waiting--; });
            return last;
        },
    };
}

/** o: { keys: { button: key }, action(key) -> the track of its short press or null, longMs(key), now, play(action) } */
function createTrackKeys(o) {
    const was = {}, at = {};
    return {
        /** FrontCCU.statusPushButtonsState */
        onButtons(v) {
            if (!v || typeof v !== 'object') return;
            Object.keys(o.keys).forEach((b) => {
                const is = v[b] === 'TASTE_KURZ_GEDRUECKT' || v[b] === 'TASTE_LANG_GEDRUECKT', key = o.keys[b];
                if (is === !!was[b]) return;
                was[b] = is;
                if (is) { const a = o.action(key); if (a) at[b] = { a, t: o.now() }; else delete at[b]; return; }
                const d = at[b];
                delete at[b];
                if (d && o.now() - d.t < o.longMs(key)) o.play(d.a);
            });
        },
        /** the key's hold did something: its release is no press */
        taken() { Object.keys(at).forEach((b) => { delete at[b]; }); },
    };
}

module.exports = { createTracks, createTrackKeys, plays, PLAYERS, PRESS_MS, STATE_MS, QUEUE, WIND_MS, TRIES };
