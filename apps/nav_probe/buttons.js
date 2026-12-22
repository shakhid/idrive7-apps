'use strict';
/*
 * buttons.js - the Buttons page of NAV Probe: which number a key of the controller has, how long it was held and what BMW
 * showed on the screen meanwhile; and the test of a hold: with "Hold test" on, any key but MENU, NAV and MAP (so COM and
 * MEDIA) held HOLD_MS asks for the Apps screen while it is still down. The knob's tilts (up, right, down, left) are shown and
 * tested the same way, with a longer hold (TILT_MS): the knob is also tilted in menus. No car or kit code (tests: a fake clock).
 */
const NAMES = { 1: 'MENU', 4: 'COM', 5: 'MEDIA', 6: 'NAV', 7: 'MAP' };          // found on a BMW G30
const BMW_ONLY = [1, 6, 7];                                // not in the hold test
const TILT = /^(NORD|OST|SUED|WEST)_(\w+)_GEDRUECKT$/;     // FrontCCU.statusRotaryEncoderState.frontRotaryEncoderDeflection
const KEY = /^frontOperationButton(\d+)$/;
const SHORT = 'TASTE_KURZ_GEDRUECKT', LONG = 'TASTE_LANG_GEDRUECKT';
const HOLD_MS = 400, TILT_MS = 1000;
const AFTER_MS = 1500;       // a screen change this long after the release still belongs to the press
const KEEP = 7;
const RU = { NORD: 'Джойстик вверх', OST: 'Джойстик вправо', SUED: 'Джойстик вниз', WEST: 'Джойстик влево', button: 'Кнопка', down: 'нажата', held: 'держали', long: 'долгое', s: 'с', none: 'BMW: экран не менялся', at: 'BMW: ', sent: 'запрос Apps',
    first: 'Нажмите кнопку или наклоните джойстик', off: 'Тест удержания выключен', on: 'Тест удержания включён: COM, MEDIA или джойстик открывает Apps' };
const EN = { NORD: 'Knob up', OST: 'Knob right', SUED: 'Knob down', WEST: 'Knob left', button: 'Button', down: 'pressed', held: 'held', long: 'long', s: 's', none: 'BMW: the screen did not change', at: 'BMW: ', sent: 'Apps asked',
    first: 'Press a button or tilt the knob', off: 'Hold test is off', on: 'Hold test is on: COM, MEDIA or a tilt held opens Apps' };

/** o: { now(), setTimeout, clearTimeout, ask() -> the Apps screen, changed(), log(line) } */
function createButtons(o) {
    const list = [], open = {};          // the last presses, newest first; those still down by number
    let test = false, app = null, screen = null, tilt = null;

    function press(n) {
        const p = { n, at: o.now(), ms: null, long: false, sent: false, seen: [] };
        open[n] = p;
        list.unshift(p);
        if (list.length > KEEP) list.pop();
        if (!test || BMW_ONLY.indexOf(n) >= 0) return;
        p.timer = o.setTimeout(() => {
            if (open[n] !== p || !test) return;
            p.sent = true;
            o.log('HOLD ' + n + ': show Apps');
            Promise.resolve().then(() => o.ask()).then((r) => o.log('HOLD answer ' + JSON.stringify(r === undefined ? null : r)),
                (e) => o.log('HOLD error: ' + String(e && e.message || e).slice(0, 120)));
            o.changed();
        }, typeof n === 'number' ? HOLD_MS : TILT_MS);
    }
    function release(n) {
        const p = open[n];
        delete open[n];
        p.ms = o.now() - p.at;
        if (p.timer) o.clearTimeout(p.timer);
    }
    /* what came on the screen: to the newest press, while it is down or just after it */
    function note() {
        const p = list[0];
        if (!p || screen === null || (p.ms !== null && o.now() - p.at - p.ms > AFTER_MS)) return;
        const last = p.seen[p.seen.length - 1];
        if (last && last.screen === screen) { last.app = app; return; }
        if (p.seen.length < 4) p.seen.push({ ms: o.now() - p.at, screen, app, sent: p.sent });
    }
    return {
        /** FrontCCU.statusPushButtonsState */
        onButtons(v) {
            if (!v || typeof v !== 'object') return;
            Object.keys(v).forEach((k) => {
                const m = KEY.exec(k);
                if (!m) return;
                const n = Number(m[1]), down = v[k] === SHORT || v[k] === LONG;
                if (down && !open[n]) press(n);
                if (down && v[k] === LONG) open[n].long = true;
                if (!down && open[n]) release(n);
            });
            o.changed();
        },
        /** FrontCCU.statusRotaryEncoderState: comes with every turn of the knob too, only a change of the tilt counts */
        onKnob(v) {
            const m = TILT.exec(v && v.frontRotaryEncoderDeflection), d = m && m[1], long = !!m && m[2] !== 'KURZ';
            if (d === tilt && !(d && long && !open[d].long)) return;
            if (d !== tilt) {
                if (tilt) release(tilt);
                tilt = d;
                if (d) press(d);
            }
            if (d && long) open[d].long = true;
            o.changed();
        },
        /** HMIContext.currentGraphicalContext, currentActiveApplication */
        onScreen(v) {
            const s = v && v.visibleContext;
            if (s === undefined || s === screen) return;
            const first = screen === null;
            screen = s;
            if (!first) note();
            o.changed();
        },
        onApp(v) {
            app = v === undefined || v === null ? null : String(v);
            const p = list[0], last = p && p.seen[p.seen.length - 1];
            if (last && last.screen === screen) last.app = app;
            o.changed();
        },
        /** "Hold test" on or off. */
        toggle() { test = !test; o.changed(); return test; },
        testing: () => test,
        /** The page: { test (the line about the test), rows: [{ big, small }] }, newest press first. */
        page(lang) {
            const w = lang === 'ru' ? RU : EN, sec = (ms) => { const s = (ms / 1000).toFixed(1); return (lang === 'ru' ? s.replace('.', ',') : s) + ' ' + w.s; };
            const name = (n) => (typeof n === 'string' ? w[n] : w.button + ' ' + n + (NAMES[n] ? ' (' + NAMES[n] + ')' : ''));
            return {
                test: test ? w.on : w.off,
                rows: list.length ? list.map((p) => ({
                    big: name(p.n) + ': ' + (p.ms === null ? w.down : w.held + ' ' + sec(p.ms)) + (p.long ? ', ' + w.long : '') + (p.sent ? ', ' + w.sent : ''),
                    small: p.seen.length ? w.at + p.seen.map((x) => sec(x.ms) + ' ' + (x.app ? x.app + ' ' : '') + x.screen).join(';  ') : w.none,
                })) : [{ big: w.first, small: '' }],
            };
        },
    };
}

module.exports = { createButtons, HOLD_MS, TILT_MS, NAMES };
