'use strict';
/*
 * media.js - next / previous track for a test (0.5.5), without car or kit code (tests run it on a stand-in).
 * BMW's MediaPlayer has sendButtonEvent({ button: ITEM_NEXT | ITEM_PREV, action: PRESS | RELEASE }) for each of its
 * players (CarPlayMedia, ExternalDeviceBtA, ...). The player is the one MediaSource names as playing; until it says
 * so, CarPlay's. One PRESS, a RELEASE PRESS_MS later. Whether the song changed is judged by its metadata before and
 * CHECK_MS after; the song's name is never logged, nor a source's (it can hold the phone's name).
 */
const PRESS_MS = 200, CHECK_MS = 2000, FIRST = 'CarPlayMedia';
const text = (x) => (typeof x === 'string' ? x.replace(/\0/g, '').trim() : '');

/** o: { player: async (instance) -> { call(method, args), get(field) }, log, changed, setTimeout } */
function createMedia(o) {
    let active = '', list = [], busy = false;
    const st = { last: '' };
    const wait = (ms) => new Promise((res) => o.setTimeout(res, ms));
    const why = (e) => String(e && e.message || e).slice(0, 80);
    /** the playing source's player; '' when it is no media player (the radio) */
    function instance() {
        const s = list.find((x) => text(x && x.sourceId) === active);
        return active && s ? text(s.instanceId) : FIRST;
    }
    const song = (p) => p.get('currentItemMetadata').then((v) => { try { return JSON.stringify(v); } catch (e) { return null; } }, () => null);
    async function press(button) {
        if (busy) return st.last;
        busy = true;
        const inst = instance(), name = button + ' ' + (inst || 'no player');
        const say = (x) => { st.last = name + ': ' + x; o.log('TRACK ' + st.last); if (o.changed) o.changed(); return st.last; };
        try {
            if (!inst) return say('not sent, the source has no player');
            const p = await o.player(inst);
            const before = await song(p);
            const answer = (r) => JSON.stringify(r === undefined ? null : r).slice(0, 80);
            let a;
            try { a = await p.call('sendButtonEvent', { button, action: 'PRESS' }); } finally {
                await wait(PRESS_MS);
                await p.call('sendButtonEvent', { button, action: 'RELEASE' });         // never left pressed
            }
            say('sent ' + answer(a));
            await wait(CHECK_MS);
            const after = await song(p);
            return say(before === null || after === null ? 'sent, the song is not known' : before === after ? 'sent, the same song' : 'song changed');
        } catch (e) { return say('error ' + why(e)); } finally { busy = false; }
    }
    return {
        onSources(v) { const l = Array.isArray(v) ? v : v && v.sources; if (Array.isArray(l)) list = l; },
        onActive(v) { const s = text(v && typeof v === 'object' ? v.activeSourceId || v.value : v); if (s) active = s; },
        instance, next: () => press('ITEM_NEXT'), prev: () => press('ITEM_PREV'), last: () => st.last,
    };
}

module.exports = { createMedia };
