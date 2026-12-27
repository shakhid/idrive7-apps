'use strict';
/*
 * diagread.js - read one identifier of one control unit: UDS 22 (ReadDataByIdentifier) and nothing else, over the head
 * unit's own diagnostic transport (InternalTasu), on someip.js's queue. No session, write, routine or clear can leave
 * through here: the service byte is the constant below.
 *
 * After kit/runtime/diag.js of idrive7-apps (MIT, see LICENSE.idrive7-apps). The reply event is a frame with a 9-byte
 * header: [2] 0x7F: refused by the transport, [6] the unit that answered, the UDS reply from [9] on. Every client gets
 * every frame, so only the reply that repeats this identifier is ours. A refusal (7F 22 ..) names no identifier: it may
 * be another app's, so who asks takes one for his own only when it comes again and again (blindspot.js).
 */
const IFACE = 'com.harman.infotainment.systemfunctions.tasu.tasu.InternalTasu';
const INSTANCE = 'SystemFunctionsInternalTasuInst1';
const TESTER = 0xF2, READ_DID = 0x22, PENDING = 0x78;
const CALL_MS = 1500;

function toBytes(b) {
    if (!b) return [];
    if (Array.isArray(b) || b instanceof Uint8Array) return Array.from(b);
    if (b.data) return toBytes(b.data);
    return typeof b === 'object' && typeof b.length === 'number' ? Array.prototype.slice.call(b) : [];
}

/* the transport's word on a request: null, taken; else why not */
function refusal(r) {
    const v = r !== null && typeof r === 'object' ? (r.TasuErrorEnum !== undefined ? r.TasuErrorEnum :
        Object.keys(r).map((k) => r[k]).filter((x) => typeof x === 'string')[0]) : r;
    return v === undefined || v === null || ['NO_ERROR', 'REQUEST_PENDING', '0', '1'].indexOf(String(v)) >= 0 ? null : String(v);
}

/* read(ecu, did, timeoutMs) -> { data: [bytes after the identifier] }, { nrc } or { error }; one at a time, never rejects.
 * someip: someip.js's { open }; the link is opened by the first read */
function createDiagRead(someip, timers) {
    let link = null, busy = false, waiting = null;
    function onFrame(v) {
        const err = v !== null && typeof v === 'object' ? v.errorCode : undefined;
        if (!waiting || (err !== undefined && err !== 'NO_ERROR' && err !== 0)) return;
        const b = toBytes(v !== null && typeof v === 'object' && v.udsResponse !== undefined ? v.udsResponse : v);
        if (b.length < 12 || b[2] === 0x7F || b[6] !== waiting.ecu) return;
        const u = b.slice(9);
        if (u[0] === READ_DID + 0x40 && u[1] === waiting.did >> 8 && u[2] === (waiting.did & 0xFF)) waiting.done({ data: u.slice(3) });
        else if (u[0] === 0x7F && u[1] === READ_DID && u[2] !== PENDING) waiting.done({ nrc: u[2] });
    }
    function open() {
        if (!link) {
            link = someip.open(IFACE, INSTANCE, { sendTasuResponse: onFrame });
            link.catch(() => { link = null; });         // tried again by the next read
        }
        return link;
    }
    function read(ecu, did, timeoutMs) {
        if (busy) return Promise.resolve({ error: 'busy' });
        busy = true;
        return open().then((l) => new Promise((resolve) => {
            let t = null;
            waiting = { ecu, did, done: (r) => {
                if (t !== null) timers.clearTimeout(t);
                waiting = null;
                resolve(r);
            } };
            const mine = waiting, end = (r) => { if (waiting === mine) mine.done(r); };
            l.call('sendTasuRequest', { sourceAddress: TESTER, targetAddress: ecu, serviceID: READ_DID, subroutineID: 0,
                udsDataLength: 2, udsData: Buffer.from([did >> 8, did & 0xFF]), deadlockTime: 0 }, CALL_MS).then((r) => {
                const why = refusal(r);
                if (why) end({ error: why });
                else if (waiting === mine) t = timers.setTimeout(() => { t = null; end({ error: 'no reply' }); }, timeoutMs);
            }, (e) => end({ error: String(e && e.message ? e.message : e) }));
        }), (e) => ({ error: String(e && e.message ? e.message : e) })).then((r) => { busy = false; return r; });
    }
    return { read };
}

module.exports = { createDiagRead, IFACE };
