'use strict';
/*
 * nophone.js - "No iPhone: open" (setting noPhone: Nothing by default, COM menu or Mobile devices): where a key or a hold
 * opens CarPlay and no iPhone is connected, that screen of the car opens instead, as that is where one is connected
 * (target(), COM when not given). No car or kit code: the tests
 * run it on a fake clock.
 *
 * Is an iPhone there? CarPlayManager.entryButtonSetup: 0 without a phone, another number (15) with one. That was seen in
 * another owner's car, so it is believed only once this car has said both (kept: seen). Until then, or without a value:
 * CarPlay is asked for as always, and if it has not come WAIT_MS later, COM opens. trace.js's last try is before that.
 * Believed and 0: COM at once, CarPlay is not asked for. The car's own screen for the key may still come over it, so the
 * screen is looked at CHECKS ms later and COM is asked for again if it is not in front.
 * Whatever the driver does meanwhile ends it: another key, the knob, or (seen only as another screen in front than at
 * LOOK_MS) the touch screen.
 */
const COM = { visibleContext: 20003, focusIndex: 0, listIndex: 0 };        // the HMI's number of its COM screen (BMW G30)
const WAIT_MS = 3000, LOOK_MS = 1500, CHECKS = [500, 1200];
const ZERO = 1, MORE = 2;                                                  // seen: what entryButtonSetup has been

/** the number in whatever form the binding gives a UInt64, or null */
function numberOf(v) {
    const x = v && typeof v === 'object' ? (v.entryButtonSetup !== undefined ? v.entryButtonSetup : v.value) : v;
    if (typeof x === 'boolean' || x === undefined || x === null || x === '') return null;
    const n = Number(x);
    return Number.isFinite(n) ? n : null;
}

/**
 * o: { on() -> the setting is on, target() -> the screen to open (COM if not given), up() -> is CarPlayManager there, seen() / see(bits) kept between starts, projected() -> CarPlay
 *      has the screen, read() -> Promise<{ context, app }> the screen in front, show(context) -> Promise,
 *      taken() before COM opens: nothing else may bring CarPlay back, setTimeout, log(line) }
 */
function createNoPhone(o) {
    let setup = null, turn = 0, busy = false, knob = null;
    const was = {};
    const target = () => (o.target ? o.target() : COM);
    const idOf = (r) => (r && r.context && r.context.visibleContext !== undefined ? Number(r.context.visibleContext) : null);
    const look = () => Promise.resolve().then(() => o.read()).catch(() => null);
    /** true / false, or null: not known */
    const phone = () => (setup === null || (Number(o.seen()) || 0) !== (ZERO | MORE) || !o.up() ? null : setup !== 0);
    const stop = () => { turn++; busy = false; };

    function openCom(why) {
        const t = target();
        o.log('no iPhone (' + why + '): ' + (t.visibleContext === COM.visibleContext ? 'COM' : t.visibleContext) + ' asked');
        return Promise.resolve().then(() => o.show(t)).then((r) => {
            const c = r ? r.errorCode : undefined;
            if (c !== undefined && ['OK', 'E_OK', 0].indexOf(c) < 0) throw new Error(c);
        }).catch((e) => o.log('no iPhone screen failed: ' + (e && e.message || e)));
    }
    function comNow() {
        stop();
        const mine = turn;
        o.taken();
        CHECKS.forEach((ms) => o.setTimeout(() => {
            if (mine !== turn) return;
            look().then((r) => { if (mine === turn && idOf(r) !== null && idOf(r) !== target().visibleContext) openCom('again'); });
        }, ms));
        return openCom('the car says so');
    }
    function wait() {
        if (busy) return;                                                  // CarPlay asked again for the same press
        busy = true;
        const mine = turn;
        let before = null;
        o.setTimeout(() => { if (mine === turn) look().then((r) => { before = idOf(r); }); }, LOOK_MS);
        o.setTimeout(() => {
            if (mine !== turn) return;
            look().then((r) => {
                if (mine !== turn) return;
                stop();
                const id = idOf(r);
                if (!o.on() || o.projected() || phone() === true || /carplay/i.test(String(r && r.app))) return;
                if (id === target().visibleContext || (before !== null && id !== null && id !== before)) return;
                o.taken();
                openCom('CarPlay did not come');
            });
        }, WAIT_MS);
    }
    return {
        phone,
        /** the car's iPhone number as it came (entryButtonSetup), or null: believed or not */
        signal: () => setup,
        /** CarPlay is wanted; ask() asks the car for it */
        carplay(ask) {
            if (!o.on()) return ask();
            const p = phone();
            if (p === false && !o.projected()) return comNow();
            if (p === null) wait();
            return ask();
        },
        /** is what carplay() opened in front? true / false / null; asked(): the answer when it is CarPlay */
        shown(asked) {
            if (!o.on() || phone() !== false || o.projected()) return asked();
            return look().then((r) => (idOf(r) === null ? null : idOf(r) === target().visibleContext));
        },
        /** CarPlayManager.entryButtonSetup */
        onSetup(v) {
            const n = numberOf(v);
            if (n === null || n === setup) return;
            setup = n;
            o.log('iPhone signal ' + n);
            const seen = Number(o.seen()) || 0, now = seen | (n === 0 ? ZERO : MORE);
            if (now !== seen) o.see(now);
        },
        /** FrontCCU.statusPushButtonsState: any key going down */
        onButtons(v) {
            if (!v || typeof v !== 'object') return;
            Object.keys(v).forEach((b) => {
                if (!/^frontOperationButton/.test(b)) return;
                const is = /GEDRUECKT$/.test(v[b]);
                if (is && !was[b]) stop();
                was[b] = is;
            });
        },
        /** FrontCCU.statusRotaryEncoderState: a turn, a push or a new tilt; letting a tilt go is not one */
        onKnob(v) {
            if (!v || typeof v !== 'object') return;
            const tilt = String(v.frontRotaryEncoderDeflection).split('_')[0];
            const now = { turn: v.frontRotaryEncoderOperation, push: v.frontRotaryEncoderPushButton, tilt: ['NORD', 'OST', 'SUED', 'WEST'].indexOf(tilt) >= 0 ? tilt : null };
            if (knob && (now.turn !== knob.turn || now.push !== knob.push || (now.tilt && now.tilt !== knob.tilt))) stop();
            knob = now;
        },
    };
}

module.exports = { createNoPhone, numberOf, COM, WAIT_MS, LOOK_MS, CHECKS };
