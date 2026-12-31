'use strict';
/*
 * touch.js - what a finger on the touchpad on top of the iDrive knob does: two fingers (or one, a setting) scroll BMW's lists, one
 * or two CarPlay's lists and pages, two apart or together zoom the maps, the maps move. No car or kit code here; main.js connects it, hand.js touches the screen.
 *
 * The pad (ControllerElements.ZBETouchFrontSide) sends places only in touch mode, statusSystemModeFrontSide 3, which BMW's
 * letter input turns on by FrontCCU.ccsControlTouchCCU. How that works was found by JustAnotherPU (Moonride, RideTube); the
 * code here is our own, tried in the car with NAV Probe (docs/MAINTAINING.md).
 * X / Y 0..about 470, Y grows upwards, 0 / 0 = no finger, each sample comes twice.
 *
 * A finger that rests HOLD (a setting) long before it moves draws a sign (signs.js): o.signs gets its places, nothing is scrolled.
 *
 * Touch mode is on only while the app is allowed to work (the switch, and P unless chosen otherwise; a sign is recorded in any gear
 * while the car stands). It is asked for at most
 * MAX_ASKS times when BMW switches it off: never a fight. o.flag remembers it: a start after a crash turns it off (off()).
 */
const { MAPS, BMW_HERE, tap } = require('./hand');
const { pathOf } = require('./signs');
const MODE = 3, MAX_ASKS = 5, ASK_AGAIN_MS = 1500, HELD_MS = 10000, QUIET_MS = 400, TICK_MS = 50;
// a finger that rests stays within REST; it is given up only after REST_QUIET_MS without a sample (nothing is touched
// meanwhile). Longer than REST_MAX_MS it is a hand that lies on the knob: it scrolls as ever
const REST = 16, REST_QUIET_MS = 1500, REST_MAX_MS = 3000;
// a sign of several lines: the next one within PEN_MS after the finger was lifted, with no rest before it; shorter than DOT it is a slip
const PEN_MS = 800, DOT = 20;
// the numbers of the screens in front (HMIContext.currentGraphicalContext): CarPlay, and BMW's own map
const CARPLAY = 21238, BMW_MAP = 20027;
// two fingers: apart or together by PAIR and more than the hand moved as a whole = a zoom, moved by PAIR together = one drag
const PAIR = 40, PAIR_MORE = 1.2;
// CarPlay's zoom: a press of + / - for every ZOOM_STEP the distance between the fingers grows / shrinks, at most ZOOM_MAX waiting
const ZOOM_STEP = 60, ZOOM_MAX = 5, PRESS_MS = 350;
// the map's mode with + and -: MODE_MS to open or close, closed again DONE_MS after the last press (2.5 s closed it between two pinches)
const MODE_MS = 1000, DONE_MS = 4000;
// Waze hides its top bar, Done with it, some seconds after the last touch, and then a press there only brings it back (photos of 2026-12-31:
// the mode stayed open). Pressing Done twice would meet the microphone when the first one worked. So: HIDE_MS without a touch, the bar is hidden; a
// touch of the bare map brings it back; then Done. Should the bar still be there, that touch at worst hides it, and nothing else is pressed
const HIDE_MS = 6000;
// two fingers down and up again within TAP_MS, moved less than PAIR = a tap. It presses only a map that this app moved or zoomed in the last
// MOVED_MS: elsewhere in CarPlay the same places are other buttons and rows of lists
const TAP_MS = 500, MOVED_MS = 300000;
// in a list of BMW's the frame goes along with the scrolling (the owner's car), so a tap presses the knob: only within LIST_MS after the pad scrolled that very screen
const LIST_MS = 60000;
// surely a map in front: after a zoom or a sign that opened one, and MAP_MS after every stroke from then on. Then two fingers move it like one
// does (cpPages 'two'), else they would drag it as a list, the other way
const MAP_MS = 60000;

/**
 * o: { now(), setTimeout, setMode(on) -> Promise, screen() -> the number in front, parked() -> bool, standing() -> bool, get(key) -> a setting,
 *      hand: hand.js, log(line), flag(on),
 *      knob() - presses the knob (knob.js),
 *      signs: { hold() -> ms, 0 = no signs; begin(), line(pts), done(pts), cancel(), more(pts) -> may another line follow } }
 */
function createTouch(o) {
    const { hand, get, log } = o;
    let on = false, mode = -1, modeAt = 0, asks = 0, askedAt = -ASK_AGAIN_MS, ticket = 0, sending = Promise.resolve(), gaveUp = false;
    let s = null, knob = null, ticking = false;
    let presses = [], nextAt = 0, usedAt = 0, opened = null, again = false, closing = false;     // closing: the bar was brought back, Done is next
    // home: what a tap still has to do ('mode' = close the mode that may be open, or go through it to its own Reset, 'done' = close it, 'here' = back to the car's place, 'here2' = once more)
    let home = '', movedAt = -Infinity, unsure = false, mapAt = -Infinity, bmwAt = -Infinity;     // bmwAt: BMW's own map was moved or zoomed
    let listed = null;                                 // the last list of BMW's that the pad scrolled: { at, screen }
    let pen = null;                                    // a drawing between two of its lines: { pts, rec, at }
    let rec = null;                                    // a new sign is being drawn on the app's page: fn(pts, finished)

    /* ---------- touch mode ---------- */
    const allowed = () => get('enabled') !== false && (get('when') === 'always' || o.parked() || (!!rec && o.standing()));
    function ask(v) {
        askedAt = o.now(); asks++;
        if (o.flag) o.flag(true);                      // until the car took "off"
        const mine = ++ticket;
        sending = sending.then(() => o.setMode(v)).then(() => { if (mine !== ticket) return; if (!v && o.flag) o.flag(false); log('touch mode ' + (v ? 'on' : 'off')); }, (e) => {
            log('touch mode ' + (v ? 'on' : 'off') + ' failed: ' + String(e && e.message || e).slice(0, 80));
            if (mine === ticket && asks < MAX_ASKS) o.setTimeout(() => { if (mine === ticket) ask(v); }, ASK_AGAIN_MS);
        });
        return sending;
    }
    /** a setting, the gear or the speed changed */
    function update() {
        const w = allowed();
        if (w === on) return sending;
        on = w; asks = 0; gaveUp = false; mode = -1;
        if (!w) { end(true); penUp(true); hand.stop(); left(); }
        return ask(w);
    }

    /* ---------- where the finger works, and which way ---------- */
    const place = () => { const n = o.screen(); return !n ? null : n === CARPLAY ? 'carplay' : n === BMW_MAP ? 'map' : 'bmw'; };
    const way = (key) => (get(key) === 'reverse' ? -1 : 1);
    // [sideways, up and down] for hand.js: 1 = the drag goes with the finger, as on a phone; -1 = against it, so the view goes with it; 0 = none
    const DIRS = {
        bmw: () => [{ finger: -1, reverse: 1 }[get('bmwMenu')] || 0, get('bmwLists') === 'off' ? 0 : way('lists')],
        carplay: () => [way('pages'), way('lists')],
        map: () => [-way('pan'), -way('pan')],
    };

    /* ---------- strokes ---------- */
    const holdMs = () => (o.signs ? o.signs.hold() : 0);
    /** stopped: nothing more is to come of it */
    function end(stopped) {
        const f = s;
        s = null;
        if (!f) return;
        if (f.rec || f.sign) {
            if (f.rec ? f.rec !== rec : f.dead) return;
            if (f.from && pathOf(f.pts.slice(f.from)) < DOT) f.pts.length = f.from;
            pen = { pts: stopped || f.dead ? [] : f.pts, rec: f.rec, at: f.at };
            if (stopped || f.dead || !(f.rec || o.signs.more(f.pts))) penUp(stopped); else run();
            return;
        }
        if (!f.dead) hand.lift();
        const q = f.two;
        if (!stopped && !f.dead && f.place === 'carplay' && q && q.alone && !q.act && f.at - f.t <= TAP_MS) tapped(f.at);
        if (!stopped && !f.dead && f.place === 'map' && q && !f.did && f.at - f.t <= TAP_MS) tappedBmw(f.at);
        if (f.did && f.place === 'map') bmwAt = f.at;
        if (!stopped && !f.dead && f.place === 'bmw' && f.pair && !f.did && f.at - f.t <= TAP_MS) tappedList(f);
        if (f.did === 'scroll' && f.place === 'bmw') listed = { at: f.at, screen: f.screen };
        if (f.did && f.place === 'carplay' && /^(map|zoom)/.test(f.did)) movedAt = f.at;
        if (f.did && !f.zoom && f.place === 'carplay') usedAt = Math.max(usedAt, f.at);     // it touched the map
        if (f.did && f.place === 'carplay' && (f.zoom || f.at - mapAt <= MAP_MS)) mapAt = f.at;
        if (!f.did) return;
        log('finger: ' + f.did + (f.zoom ? ' ' + f.zoom.from + ' > ' + f.zoom.last : '') + (f.why || '') + ', ' + f.place + ' ' + f.screen + ', ' + Math.round(f.at - f.t) + ' ms');
    }
    /** the drawing is over */
    function penUp(stopped) {
        const p = pen;
        pen = null;
        if (!p) return;
        if (p.rec) { if (p.rec === rec) rec(stopped ? [] : p.pts, true); } else if (stopped) o.signs.cancel(); else o.signs.done(p.pts);
    }
    /** a tap with two fingers: the map back to the car's place (setting tap2) */
    function tapped(now) {
        if (get('tap2') === 'off' || now - movedAt > MOVED_MS) { log('tap: two fingers, nothing to do'); return; }
        log('tap: two fingers');
        presses = []; home = opened || unsure || (MAPS[get('map')] || MAPS.waze).back ? 'mode' : 'here';
        run();
    }
    /** the same on BMW's own map: its button is there only while the map is moved or zoomed */
    function tappedBmw(now) {
        if (get('tap2') === 'off' || now - bmwAt > MOVED_MS) { log('tap: two fingers, nothing to do'); return; }
        log('tap: two fingers'); log('press: centre of BMW');
        bmwAt = -Infinity;
        hand.play(tap, BMW_HERE);
    }
    /** the same in a list of BMW's: the knob is pressed, so the row in the frame is chosen. Once for each scrolling: the next screen is another one */
    function tappedList(f) {
        if (get('tap2') !== 'home' || !listed || listed.screen !== f.screen || f.at - listed.at > LIST_MS) { log('tap: two fingers, nothing to do'); return; }
        log('tap: two fingers'); log('press: knob of BMW');
        listed = null;
        o.knob();
    }
    /** this stroke does nothing more, until every finger is up */
    const kill = (why) => { if (s && !s.dead) { if (s.sign) o.signs.cancel(); hand.lift(true); s.dead = true; s.why = ', stopped: ' + why; } };
    const drag = (x, y, dirs, what) => { if (hand.finger(x, y, dirs)) s.did = what; };

    function feed(v) {
        if (!v || !on) return;
        const now = o.now(), m = v.statusSystemModeFrontSide;
        if (m !== mode) { if (mode === MODE && now - modeAt >= HELD_MS) { asks = 0; gaveUp = false; } mode = m; modeAt = now; }
        if (m !== MODE) {
            end(true); penUp(true);
            if (now - askedAt > ASK_AGAIN_MS) { if (asks < MAX_ASKS) ask(true); else if (!gaveUp) { gaveUp = true; log('BMW keeps touch mode off'); } }
            return;
        }
        const x1 = v.touchCoordinatesX1FrontSide | 0, y1 = v.touchCoordinatesY1FrontSide | 0;
        const x2 = (v.touchCcoordinatesX2FrontSide || v.touchCoordinatesX2FrontSide) | 0, y2 = v.touchCoordinatesY2FrontSide | 0;
        // Z1 2: no finger though the places are not 0 (measured by Moonride)
        if (!(x1 || y1) || (v.touchCoordinatesZ1FrontSide | 0) === 2) { end(); return; }
        const p = place();
        if (!s) { s = { t: now, at: now, place: p, screen: o.screen(), did: '', dead: !p, two: null, zoom: null, sign: false, still: !!p && holdMs() > 0, pts: [[x1, y1]], rec };
            if (rec) s.dead = false;
            if (pen && pen.rec === rec) { s.from = pen.pts.length; s.pts = pen.pts.concat([[x1, y1, 1]]); s.sign = !rec; s.still = false; s.dead = false; }
            pen = null;
            run();
        }
        s.at = now;
        if (!s.sign && !s.rec && p !== s.place) kill('another screen');
        if (s.dead) return;
        const two = !!(x2 || y2);
        if (s.rec || s.sign) { line(x1, y1); return; }
        const go = (a, b) => { if (p === 'carplay') carplay(a, b, x2, y2, two, now); else bmw(p, a, b, x2, y2, two); };
        if (s.still) {
            const q = s.pts[0], rested = now - s.t;
            if (!two && Math.hypot(x1 - q[0], y1 - q[1]) <= REST) { s.last = [x1, y1]; return; }
            s.still = false;
            if (!two && rested >= holdMs() && rested <= REST_MAX_MS) { hand.lift(true); s.sign = true; s.pts = [s.last || q]; o.signs.begin(); line(x1, y1); return; }
            if (!two) go(q[0], q[1]);                    // it scrolls, from where it came down
        }
        go(x1, y1);
    }

    /** the next place of a sign; each sample comes twice */
    function line(x, y) {
        const l = s.pts[s.pts.length - 1];
        if (l[0] === x && l[1] === y) return;
        if (s.pts.length < 1000) s.pts.push([x, y]);
        if (s.rec) s.rec(s.pts, false); else o.signs.line(s.pts);
    }

    /** BMW's screens. Two fingers apart or together zoom (two fingers on the screen), else they scroll; one does with bmwLists 'one' */
    function bmw(p, x1, y1, x2, y2, two) {
        if (two) s.pair = true;
        if (get('bmwMap') !== false && zoomBmw(p, x1, y1, x2, y2, two)) return;
        if (p === 'map') { if (get('bmwMap') !== false) drag(x1, y1, DIRS.map(), 'map moved'); return; }
        const dirs = DIRS.bmw();
        // (one of the two gone: the rest of the stroke does nothing, and end() lets it glide)
        if ((dirs[0] || dirs[1]) && (two || get('bmwLists') === 'one')) drag(x1, y1, dirs, 'scroll');
    }
    /** true = they zoom, and nothing is dragged until both are up. On BMW's map also when a drag has begun (the second finger came late) */
    function zoomBmw(p, x1, y1, x2, y2, two) {
        const d = Math.hypot(x2 - x1, y2 - y1), mx = (x1 + x2) / 2, my = (y1 + y2) / 2, q = s.two;
        if (s.zoom) { if (!two) { if (!s.zoom.over) { s.zoom.over = true; hand.lift(); } } else if (!s.zoom.over) { s.zoom.last = Math.round(d); hand.pinch(d); } return true; }
        if (!two) return false;
        if (!q) { s.two = { d, mx, my, a: Math.atan2(y2 - y1, x2 - x1) }; return false; }
        if ((hand.busy() && p !== 'map') || Math.abs(d - q.d) < PAIR || Math.abs(d - q.d) < PAIR_MORE * Math.hypot(mx - q.mx, my - q.my)) return false;
        s.zoom = { from: Math.round(q.d), last: Math.round(d) }; s.did = 'zoom';
        hand.pinch(q.d, q.a); hand.pinch(d);
        return true;
    }

    /** CarPlay: two fingers are first watched for a moment: apart or together = zoom. What one finger, and two together one way, do is
     *  the setting cpPages: a list and a map cannot be told apart, so one way scrolls and the other moves the map */
    function inCarplay(x, y, two, first) {
        const m = get('cpPages'), map = m === (two ? 'one' : 'two') || (two && (m === 'off' || (m === 'two' && s.t - mapAt <= MAP_MS)));
        if (!map && m === 'off') return;
        const dirs = map ? DIRS.map() : DIRS.carplay(), what = map ? 'map moved' : 'scroll';
        if (first) drag(first.mx, first.my, dirs, what);
        drag(x, y, dirs, what);
    }
    function carplay(x1, y1, x2, y2, two, now) {
        const free = !presses.length && now >= nextAt;                       // no press of the map's buttons is on its way
        if (!two) { if (!s.two && free) inCarplay(x1, y1, false); return; }
        const d = Math.hypot(x2 - x1, y2 - y1), mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        // (a press on its way is not cut short: half a press on the arrows would leave their mode closed)
        if (!s.two) { if (free) hand.lift(true); s.two = { d, mx, my, act: null, alone: !s.did }; s.did = ''; return; }
        const q = s.two, far = Math.abs(d - q.d), moved = Math.hypot(mx - q.mx, my - q.my);
        if (!q.act) {
            if (far >= PAIR && far >= PAIR_MORE * moved) { q.act = 'zoom'; s.did = 'zoom'; s.zoom = { from: Math.round(q.d), last: 0, done: 0 }; } else if (moved >= PAIR && moved > far) q.act = 'move'; else return;
        }
        if (q.act === 'zoom') { zoomCarplay(d); return; }
        if (!free) return;
        inCarplay(mx, my, true, q.began ? null : q);
        q.began = true;
    }
    function zoomCarplay(d) {
        const z = s.zoom, n = Math.trunc((d - z.from) / ZOOM_STEP);
        z.last = Math.round(d);
        while (z.done !== n) {
            const plus = n > z.done;
            z.done += plus ? 1 : -1;
            // turned back before its press went out: the two cancel out
            if (presses.length && presses[presses.length - 1] !== plus) presses.pop(); else if (presses.length < ZOOM_MAX) presses.push(plus);
        }
    }
    /**
     * The waiting presses, one at a time. The first opens the mode with the buttons (Apple Maps needs none); some time after the last,
     * with no finger on the knob, Done closes it. We only close what we opened: elsewhere Done's place is another button.
     */
    function press(now) {
        if (place() !== 'carplay') { left(); return; }
        if (now < nextAt) return;
        const hit = (c, ms, what) => { nextAt = now + ms; usedAt = now; log('press: ' + what + ' of ' + (opened || map).name); hand.play(tap, c); };
        const map = opened || MAPS[get('map')] || MAPS.waze;
        const done = () => { hit(map.done, MODE_MS, 'Done'); opened = null; unsure = false; closing = false; };
        const quiet = () => !s && now - usedAt >= (map.bar ? HIDE_MS : DONE_MS);
        if (closing) { done(); if (home) home = 'here'; return; }
        if ((presses.length || home === 'mode') && map.pan && !opened) { opened = map; again = !!map.bar; hit(map.pan, MODE_MS, 'arrows'); return; }
        if (again) { again = false; hit(map.pan, MODE_MS, 'arrows'); return; }
        if (home === 'mode' && map.back) { hit(map.back, MODE_MS, 'Reset'); home = 'done'; return; }
        if (home === 'mode' && map.bar) {
            if (presses.length) home = ''; else { if (quiet()) { closing = true; hit(map.pan, MODE_MS, 'bar'); } return; }
        }
        if (home === 'mode' || home === 'done') { done(); home = map.here ? 'here' : ''; if (!home) movedAt = -Infinity; return; }
        if (home) {                                        // (Waze's buttons may hide like its bar: twice there; the second meets only the map)
            const more = home === 'here' && !!map.bar;
            home = more ? 'here2' : '';
            hit(map.here, MODE_MS, 'centre');
            if (!home) movedAt = -Infinity;
            return;
        }
        if (presses.length) { const plus = presses.shift(); hit(plus ? map.plus : map.minus, PRESS_MS, plus ? '+' : '-'); } else if (opened && quiet()) { if (map.bar) { closing = true; hit(map.pan, MODE_MS, 'bar'); } else done(); }
    }
    /** CarPlay is gone from the screen, or the pad is switched off */
    function left() { presses = []; opened = null; again = false; closing = false; home = ''; unsure = false; movedAt = mapAt = -Infinity; }

    /** runs only while a finger is on the knob or a press waits: nothing ticks otherwise */
    function run() {
        if (ticking) return;
        ticking = true;
        const step = () => {
            ticking = false;
            const now = o.now();
            if (s && now - s.at > (s.still || s.sign || s.rec ? REST_QUIET_MS : QUIET_MS)) end();
            if (!s && pen && now - pen.at > PEN_MS) penUp();
            if (!on) return;
            press(now);
            hand.tick();
            if (s || pen || presses.length || opened || home) { ticking = true; o.setTimeout(step, TICK_MS); }
        };
        o.setTimeout(step, TICK_MS);
    }

    return {
        feed, update,
        /** fn(pts, finished) gets every stroke in place of the screen, null = no more: a new sign is drawn on the app's page */
        record(fn) { if (s && s.rec) s.dead = true; pen = null; rec = fn || null; update(); },
        /** a sign opened a map in CarPlay, or something else */
        map(yes) { mapAt = yes ? o.now() : -Infinity; },
        /** left on by a start that ended badly */
        off: () => (on ? sending : ask(false)),
        on: () => on,
        /** FrontCCU.statusRotaryEncoderState: the knob turned, pushed or tilted: the finger on it is not scrolling */
        onKnob(v) {
            if (!v || typeof v !== 'object') return;
            const now = [v.frontRotaryEncoderOperation, v.frontRotaryEncoderPushButton, v.frontRotaryEncoderDeflection].join(' ');
            // the person works the knob: another screen of CarPlay may come, so nothing more is pressed there, Done neither
            if (knob !== null && now !== knob) { kill('the knob was used'); penUp(true); if (opened) unsure = true; presses = []; opened = null; again = false; closing = false; home = ''; mapAt = -Infinity; }
            knob = now;
        },
        /** another screen in front: BMW may give the pad back after its letter input */
        onScreen() { if (place() !== 'carplay') left(); if (on && mode !== MODE && asks >= MAX_ASKS) { asks = MAX_ASKS - 1; gaveUp = false; } },
    };
}

module.exports = { createTouch, CARPLAY, BMW_MAP, MAX_ASKS };
