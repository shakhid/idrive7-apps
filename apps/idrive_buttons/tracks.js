'use strict';
/*
 * tracks.js - "Next track" / "Previous track" on a key or the knob, without car or kit code (tests run it on a stand-in).
 * BMW's MediaPlayer has sendButtonEvent({ button: ITEM_NEXT | ITEM_PREV, action: PRESS | RELEASE }), as the steering wheel's
 * keys do it (tried in the car with NAV Probe 0.5.5 on 2026-12-26, CarPlay playing). One PRESS and a RELEASE PRESS_MS later, never a
 * PRESS without its RELEASE. With ITEM_NEXT kept pressed nothing winds (the car, 2026-12-26, 0.4.9).
 * "Fast-forward / rewind on hold" (windHold): a hold let go within AFTER_MS more is a track. Held on, the player gets the buttons
 * it has for that, FAST_FWD / FAST_BWD, PRESS now and RELEASE on letting go; its playerState LOOK_MS later says whether it
 * winds, if not SCAN_NEXT / SCAN_PREV is tried (names from other authors' code; what the player says is in the log). WIND_MS at
 * the longest; a refused RELEASE is sent again: a lost one would wind on.
 * Each player is an instance of its own (CarPlayMedia, ExternalDeviceBtA...). The one that plays: what MediaSource says; the
 * radio has none, so nothing is sent. MediaSource not answering (the owner's car): the first of PLAYERS that says it plays; none
 * does (paused): the one that played last (each one's playerState is listened to), else one that says it is paused, else CarPlay's.
 * Up to 0.5.3 a paused song on USB or Bluetooth sent the track to CarPlay's player: nothing happened.
 * toggle() (0.6.0, a tap on the touchpad): the one that plays gets PAUSE, the paused one PLAY. The names are from another author's code (JustAnotherPU's ridetube).
 * The owner's USB player took PAUSE without an error and played on (2026-12-31), so since 0.6.1 its playerState is looked at LOOK_MS later and the next
 * button is tried: one of the car's own for both (o.names: the buttons in BMW's description of the player), PAUSE, PLAY (as one that switches over), STOP
 * last. What worked is asked first the next time. Taps while it tries are left out: they would switch the song on again.
 * No name of a song or a phone is logged (a source's id can hold one).
 *
 * createTrackKeys: a short press of NAV, MAP, COM or MEDIA set to a track. Apart from carplay.js, which takes several presses
 * in a row for one and asks again for a lost screen; here each press is one track. It counts when the key is let go.
 */
const PRESS_MS = 200, STATE_MS = 400, QUEUE = 5, WIND_MS = 60000, AGAIN_MS = 300, TRIES = 3, AFTER_MS = 600, LOOK_MS = 800;
const WINDS = { ITEM_NEXT: ['FAST_FWD', 'SCAN_NEXT'], ITEM_PREV: ['FAST_BWD', 'SCAN_PREV'] };
const PLAYERS = ['CarPlayMedia', 'ExternalDeviceBtA', 'ExternalDeviceBtB', 'ExternalDeviceUsbFrontA', 'ExternalDeviceUsbFrontB', 'AndroidAutoProjected'];
const text = (x) => (typeof x === 'string' ? x.replace(/\0/g, '').trim() : '');
const why = (e) => String(e && e.message || e).slice(0, 80);

/** MediaPlayer.playerState: does it play? */
function plays(v) {
    const x = v && typeof v === 'object' ? (v.name !== undefined ? v.name : v.value) : v;
    return typeof x === 'number' ? x === 1 || x === 4 || x === 5 : /(^|_)PLAY$|FAST_(FORWARD|BACKWARD)/i.test(String(x));
}

/** MediaPlayer.playerState: is it paused? */
function paused(v) {
    const x = v && typeof v === 'object' ? (v.name !== undefined ? v.name : v.value) : v;
    return typeof x === 'number' ? x === 2 : /PAUSE/i.test(String(x));
}

/** MediaPlayer.playerState: does it wind? */
function winds(v) {
    const x = v && typeof v === 'object' ? (v.name !== undefined ? v.name : v.value) : v;
    return typeof x === 'number' ? x === 4 || x === 5 : /FAST_(FORWARD|BACKWARD)/i.test(String(x));
}

/**
 * o: { watch(handlers) -> Promise: MediaSource's sources and activeSourceId, player(instance) -> Promise<{ call(method, args), get(field, ms),
 *      on(field, fn) (may be missing) }> (the same one again for the same instance), setTimeout, clearTimeout (for a wind only), log(line),
 *      names() (optional) -> the names of the player's buttons in the car,
 *      onPlay() (optional): a player says that it plays }
 */
function createTracks(o) {
    let active = '', list = null, started = false, played = '', waiting = 0, last = Promise.resolve();
    const wait = (ms) => new Promise((res) => o.setTimeout(res, ms));
    const heard = {};
    /** listens to a player's state once: which one played last */
    const listen = (inst, p) => {
        if (heard[inst] === p || typeof p.on !== 'function') return;
        heard[inst] = p;
        Promise.resolve().then(() => p.on('playerState', (v) => { if (plays(v)) { played = inst; if (o.onPlay) o.onPlay(); } })).catch(() => { delete heard[inst]; });
    };
    const warm = (inst) => Promise.resolve().then(() => o.player(inst)).then((p) => listen(inst, p)).catch(() => { /* tried again on the press */ });
    /** the playing source's player, '' when it has none (the radio), null when not known */
    function named() {
        const s = active && list ? list.find((x) => x && text(x.sourceId) === active) : null;
        return s ? text(s.instanceId) : null;
    }
    /** -> [the player, how it was found] */
    async function find() {
        const states = await Promise.all(PLAYERS.map((inst) => Promise.race([
            Promise.resolve().then(() => o.player(inst)).then((p) => p.get('playerState', STATE_MS)).catch(() => null),
            wait(STATE_MS).then(() => null)])));
        const on = PLAYERS[states.findIndex(plays)], still = PLAYERS[states.findIndex(paused)];
        if (on) { played = on; return [on, 'found by its state']; }
        if (played) return [played, 'played last, state ' + JSON.stringify(states[PLAYERS.indexOf(played)])];
        return still ? [still, 'paused'] : [PLAYERS[0], 'none plays'];
    }
    async function where(button) {
        const known = named(), found = known === null ? await find() : null, inst = found ? found[0] : known;
        if (!inst) { o.log(button + ': the source has no player'); return null; }
        return { p: await o.player(inst), to: inst + (found ? ' (' + found[1] + ')' : '') };
    }
    const quiet = (x) => Promise.resolve(x).then(() => null, (e) => e);
    const press = (p, button) => quiet(p.call('sendButtonEvent', { button, action: 'PRESS' }));
    async function release(p, button, tries) {
        let bad = null;
        for (let i = 0; i < tries; i++) {
            if (i) await wait(AGAIN_MS);
            bad = await quiet(p.call('sendButtonEvent', { button, action: 'RELEASE' }));
            if (!bad) break;
        }
        return bad;
    }
    async function send(button) {
        const w = await where(button);
        if (!w) return;
        const down = press(w.p, button);
        await wait(PRESS_MS);
        const up = await release(w.p, button, 1), bad = (await down) || up;
        if (bad) throw bad;
        o.log(button + ': sent to ' + w.to);
    }
    /** a hold: until is done when it is let go */
    async function hold(button, until) {
        let gone = false, timer = null;
        const end = new Promise((res) => {
            timer = o.setTimeout(() => { gone = true; o.log('held ' + WIND_MS / 1000 + ' s: let go'); res(); }, WIND_MS);
            until.then(() => { gone = true; o.clearTimeout(timer); res(); });
        });
        await Promise.race([end, wait(AFTER_MS)]);
        if (gone) return send(button);
        const w = await where(button);
        for (const b of w ? WINDS[button] : []) {
            if (gone) break;
            const down = press(w.p, b);
            await Promise.race([end, wait(LOOK_MS)]);
            const state = gone ? null : await w.p.get('playerState', STATE_MS).catch(() => null), refused = gone ? null : await Promise.race([down, wait(STATE_MS).then(() => null)]);
            const on = !refused && (state === null || winds(state));
            if (!gone) o.log(b + ': ' + w.to + ', ' + (refused ? 'refused: ' + why(refused) : 'state ' + JSON.stringify(state)));
            if (on) await end;
            const bad = await release(w.p, b, TRIES);
            if (bad) o.log(b + ' RELEASE failed: ' + why(bad));
            if (on) break;
        }
        return end;                                    // the next one waits until this is let go
    }
    const good = {};                                   // what worked: a player's name and 'on' or 'off' -> button
    let toggling = false, told = false, stopped = '';  // stopped: the player that toggle() silenced
    async function toggle() {
        const known = named(), found = known === null ? await find() : [known, ''], inst = found[0];
        if (!inst) { o.log('PAUSE: the source has no player'); return; }
        const p = await o.player(inst), look = () => p.get('playerState', STATE_MS).catch(() => null), state = await look(), off = plays(state);
        // stopped by somebody else, or nobody said that it played: which one is meant is not known
        if (!off && !(stopped === inst || paused(state) && (known !== null || played === inst))) { o.log('PAUSE: nothing plays, ' + inst + ' state ' + JSON.stringify(state)); return; }
        let names = [];
        try { names = (o.names && o.names()) || []; } catch (e) { /* the usual ones */ }
        if (!told) { told = true; o.log('buttons of the player: ' + (names.join(' ') || '?')); }
        const both = names.filter((n) => /PLAY.*PAUSE|PAUSE.*PLAY|TOGGLE/i.test(n)), key = inst + (off ? ' off' : ' on');
        const all = [good[key]].concat(both, off ? ['PAUSE', 'PLAY', 'STOP'] : ['PLAY', 'PAUSE']).filter((b, i, l) => b && l.indexOf(b) === i);
        for (const button of all) {
            const down = press(p, button);
            await wait(PRESS_MS);
            const held = await look(), up = await release(p, button, TRIES), bad = (await down) || up;
            await wait(LOOK_MS);
            const now = await look(), done = now !== null && plays(now) !== off;
            o.log(button + ': ' + (bad ? 'refused by ' : 'sent to ') + inst + ', state ' + JSON.stringify(state) + ' > ' + JSON.stringify(held) + ' > ' + JSON.stringify(now) + (bad ? ', ' + why(bad) : ''));
            if (done) { good[key] = button; played = inst; stopped = off ? inst : ''; return; }
            if (now === null) return;                  // it does not say: nothing more is tried blindly
        }
        o.log('PAUSE: ' + inst + ' does not listen');
    }
    return {
        /** the song paused, or on again */
        toggle() {
            if (toggling || waiting >= QUEUE) return Promise.resolve();
            waiting++; toggling = true;
            last = last.then(toggle).catch((e) => o.log('PAUSE failed: ' + why(e))).then(() => { waiting--; toggling = false; });
            return last;
        },
        /** a key is set to a track: connect ahead of the first press (a service answers only some time after). Once */
        start() {
            if (started) return;
            started = true;
            Promise.resolve().then(() => o.watch({
                sources: (v) => { const l = Array.isArray(v) ? v : v && v.sources; if (Array.isArray(l)) { list = l; if (named()) warm(named()); } },
                activeSourceId: (v) => { active = text(v && typeof v === 'object' ? v.activeSourceId || v.value : v); if (named()) warm(named()); },
            })).catch((e) => o.log('sources: ' + why(e))).then(() => PLAYERS.reduce((p, inst) => p.then(() => warm(inst)), Promise.resolve()));
        },
        /** one track on; quick presses one after the other. until: a Promise, done when the hold is let go (winds if held on) */
        play(button, until) {
            if (waiting >= QUEUE) return Promise.resolve();
            waiting++;
            last = last.then(() => (until ? hold(button, until) : send(button))).catch((e) => o.log(button + ' failed: ' + why(e))).then(() => { waiting--; });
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

module.exports = { createTracks, createTrackKeys, plays, paused, PLAYERS, PRESS_MS, STATE_MS, QUEUE, WIND_MS, TRIES, winds };
