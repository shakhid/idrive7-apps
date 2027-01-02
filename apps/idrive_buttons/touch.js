'use strict';
/*
 * touch.js - what a finger on the touchpad on top of the iDrive knob does, on maps alone: one moves the map (setting panBy: two side by side, and one
 * does nothing, against touches by chance), two apart or together zoom it, a tap
 * with two brings it back to the car, and so does the clock if the person wants it (setting mapBack). Lists and CarPlay's pages are not scrolled any more (the owner,
 * 2026-12-31). No car or kit code here; main.js connects it, hand.js touches the screen.
 *
 * The pad (ControllerElements.ZBETouchFrontSide) sends places only in touch mode, statusSystemModeFrontSide 3, which BMW's
 * letter input turns on by FrontCCU.ccsControlTouchCCU. How that works was found by JustAnotherPU (Moonride, RideTube); the
 * code here is our own, tried in the car with NAV Probe (docs/MAINTAINING.md).
 * X / Y 0..about 470, Y grows upwards, 0 / 0 = no finger, each sample comes twice.
 *
 * A finger that rests HOLD (a setting) long before it moves draws a sign (signs.js): o.signs gets its places, nothing is moved.
 *
 * Touch mode is on only while the app is allowed to work (the switch, and P unless chosen otherwise; a sign is recorded in any gear
 * while the car stands). It is asked for at most
 * MAX_ASKS times when BMW switches it off: never a fight. o.flag remembers it: a start after a crash turns it off (off()).
 */
const { MAPS, BMW_HERE, tap } = require('./hand');
const { pathOf } = require('./signs');
const MODE = 3, MAX_ASKS = 5, ASK_AGAIN_MS = 1500, WAITS = [1500, 1500, 1500, 3000, 5000, 10000], HELD_MS = 10000, QUIET_MS = 400, TICK_MS = 50;
// a finger that rests stays within REST; it is given up only after REST_QUIET_MS without a sample (nothing is touched
// meanwhile). Longer than REST_MAX_MS it is a hand that lies on the knob: it moves the map as ever
const REST = 16, REST_QUIET_MS = 1500, REST_MAX_MS = 3000;
// a sign of several lines: the next one within PEN_MS after the finger was lifted, with no rest before it; shorter than DOT it is a slip
const PEN_MS = 800, DOT = 20;
// the numbers of the screens in front (HMIContext.currentGraphicalContext): CarPlay, and BMW's own map
const CARPLAY = 21238, BMW_MAP = 20027;
// two fingers: apart or together by PAIR and more than the hand moved as a whole = a zoom, moved by PAIR together = nothing (CarPlay)
const PAIR = 40, PAIR_MORE = 1.2;
// CarPlay's zoom: a press of + / - for every ZOOM_STEP the distance between the fingers grows / shrinks, at most ZOOM_MAX waiting
const ZOOM_STEP = 60, ZOOM_MAX = 5, PRESS_MS = 350;
// the map's mode with + and -: MODE_MS to open or close, closed again DONE_MS after the last press (2.5 s closed it between two pinches)
const MODE_MS = 1000, DONE_MS = 4000;
// Waze's top bar, Done with it. Outside the mode it hides itself some seconds after the last touch (more than 4: the owner's video of 2026-12-31,
// 21:47), and a touch of the bare map switches it over, there or gone. INSIDE the mode it may stay (that video: Done stood there 12 s, twice) or hide
// too (his video of 2027-01-01, on a route: gone about 5 s after it came, and neither + nor Centre kept it). So nobody knows, and a tap does what ends
// well either way: the place of the arrows twice, then Done (wazeBack). In the mode "Centre" stands at that place. Bar hidden: shown, centred, Done.
// Bar there: centred twice, Done. Bar there without Centre: hidden, shown, Done. Only hidden and without Centre needs a second tap.
// A button of a bar that has just come takes no touch for about half a second: it goes to the map, and the bar is gone again (his video of 2027-01-01, 22:58, on
// a route: shown, hidden 0.46 s later by our second press, twice of three times). So BAR_MS before the second press (0.6.5: 0.5 s), and FLY_MS before Done, for the
// map flies to the car for about a second and no Done was taken meanwhile. All of it well within the 5 s that the bar stays.
// To open the mode: the bar shown for sure (SHOWN_MS after our own Done) = one press on the arrows; hidden (some seconds without a touch) = two,
// the first only brings it back. In between, after a drag, or after a finger on the screen, which we do not see, two as well: the mode is open then
// too, but the bar may be gone. A second tap within DOUBT_MS goes the same way again (whatever the
// bar does, the mode is open after the arrows twice, and never is Done's place the microphone). The same when the mode was left open and CarPlay went away or the
// knob was used (stays), or nothing was pressed for LONG_MS: the person may have closed it by hand.
// Waze's mode is not closed by itself (the owner, 0.6.1: "leave it as it is in the original"): only a tap with two fingers presses Done. Taps while
// this goes on, or within REPEAT_MS after Done, are the same wish: a second tap opened the mode again (his log, 0.6.0).
// 1.2 s (0.6.5: 2): Done now comes 2 s after the tap, and a tap that is needed after all must be through before the bar hides again
const REPEAT_MS = 1200, SHOWN_MS = 3500, DOUBT_MS = 30000, LONG_MS = 60000, BAR_MS = 900, FLY_MS = 1200;
// two fingers down and up again within TAP_MS (CarPlay: TAP_CP_MS), moved less than PAIR = a tap; apart by less than one press of the zoom it is one too. It presses only a map that this app moved or zoomed in the last
// MOVED_MS, or whose mode it left open: elsewhere in CarPlay the same places are other buttons and rows of lists
const TAP_MS = 500, TAP_CP_MS = 800, MOVED_MS = 300000;
// the map goes back by itself (setting mapBack, off by default) mapBackAfter seconds after the last move or zoom: 7 to 20, else 10. While a finger is on the
// knob, or something is still being pressed, it is looked at again every BUSY_MS
const BACK_MIN = 7, BACK_MAX = 20, BACK_S = 10, BUSY_MS = 1000;

/**
 * o: { now(), setTimeout, setMode(on) -> Promise, screen() -> the number in front, parked() -> bool, standing() -> bool, get(key) -> a setting,
 *      hand: hand.js, log(line), flag(on),
 *      signs: { hold() -> ms, 0 = no signs; begin(), line(pts), done(pts), cancel(), more(pts) -> may another line follow } }
 */
function createTouch(o) {
    const { hand, get, log } = o;
    let on = false, mode = -1, modeAt = 0, asks = 0, askedAt = -ASK_AGAIN_MS, ticket = 0, sending = Promise.resolve(), gaveUp = false;
    let lost = false, waits = 0, round = 0, waiting = false;       // lost: the car says that touch mode is not there, or refused it
    let s = null, knob = null, ticking = false;
    let presses = [], nextAt = 0, usedAt = -Infinity, opened = null, again = 0;     // again: presses of the arrows still to go
    // home: what a tap still has to do ('mode' = close the mode that may be open, or go through it to its own Reset, 'centre' and 'close' = the next two steps of that in Waze, 'done' = close it, 'here' = back to the car's place, 'here2' = once more)
    let home = '', movedAt = -Infinity, unsure = false, stays = false, bmwAt = -Infinity;     // bmwAt: BMW's own map was moved or zoomed
    let barAt = -Infinity, shownAt = -Infinity, doneAt = -Infinity;     // Waze's bar: our last touch that may have moved it, when it was there for sure, and the last Done of a tap
    let pen = null;                                    // a drawing between two of its lines: { pts, rec, at }
    let backs = 0, backTo = null;                      // the map that goes back by itself: which one waits for it
    let rec = null;                                    // a new sign is being drawn on the app's page: fn(pts, finished)

    /* ---------- touch mode ---------- */
    const allowed = () => get('enabled') !== false && (get('when') === 'always' || o.parked() || (!!rec && o.standing()));
    /*
     * BMW's own letter input takes touch mode and switches it off when it is done, now and then more than once, and in the end the pad is silent: so the
     * mode is asked for by the clock, not only when the pad says something (the owner's car, 2026-12-31: after BMW's letters no gesture worked until the
     * switch was turned off and on). Less and less often, every 10 s in the end, and from the start again with another screen
     */
    function retry() {
        if (!on || waiting) return;
        waiting = true;
        const mine = ++round;
        o.setTimeout(() => {
            if (mine !== round) return;
            waiting = false;
            if (!on || !lost) return;
            if (asks >= MAX_ASKS && !gaveUp) { gaveUp = true; log('BMW keeps touch mode off'); }
            ask(true); retry();
        }, WAITS[Math.min(waits++, WAITS.length - 1)]);
    }
    const fresh = () => { round++; waiting = false; waits = 0; asks = 0; gaveUp = false; };
    function ask(v) {
        askedAt = o.now(); asks++;
        if (o.flag) o.flag(true);                      // until the car took "off"
        const mine = ++ticket;
        sending = sending.then(() => o.setMode(v)).then(() => { if (mine !== ticket) return; if (!v && o.flag) o.flag(false); log('touch mode ' + (v ? 'on' : 'off')); }, (e) => {
            log('touch mode ' + (v ? 'on' : 'off') + ' failed: ' + String(e && e.message || e).slice(0, 80));
            if (mine !== ticket) return;
            if (v) { lost = true; retry(); } else if (asks < MAX_ASKS) o.setTimeout(() => { if (mine === ticket) ask(v); }, ASK_AGAIN_MS);
        });
        return sending;
    }
    /** a setting, the gear or the speed changed */
    function update() {
        const w = allowed();
        if (w === on) return sending;
        on = w; fresh(); lost = false; mode = -1;
        if (!w) { end(true); penUp(true); hand.stop(); left(); noBack(); }
        return ask(w);
    }

    /* ---------- where the finger works, and which way ---------- */
    const place = () => { const n = o.screen(); return !n ? null : n === CARPLAY ? 'carplay' : n === BMW_MAP ? 'map' : 'bmw'; };
    // the switches of the two kinds of things (Auto Drive Mode X); the settings below them stay as they are
    const maps = () => get('padMaps') !== false, bmwMap = () => maps() && get('bmwMap') !== false;
    // [sideways, up and down] for hand.js: 1 = the drag goes with the finger, as on a phone; -1 = against it, so the view goes with it
    const pan = () => (get('pan') === 'reverse' ? [1, 1] : [-1, -1]);
    // how many fingers move the map
    const byTwo = () => get('panBy') === 'two';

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
        if (!stopped && !f.dead && f.place === 'carplay' && q && q.alone) {
            const ms = f.at - f.t, still = !q.act || (q.act === 'zoom' && !f.zoom.done && Math.abs(f.zoom.last - f.zoom.from) < ZOOM_STEP);
            if (still && ms <= TAP_CP_MS) { f.did = ''; tapped(f.at); } else if (!q.act) log('tap: two fingers, too long, ' + Math.round(ms) + ' ms');
        }
        if (!stopped && !f.dead && f.place === 'map' && q && !f.did && f.at - f.t <= TAP_MS) tappedBmw(f.at);
        if (f.did && f.place === 'map') bmwAt = f.at;
        if (f.did && f.place === 'carplay' && /^(map|zoom)/.test(f.did)) movedAt = f.at;
        if (f.did && (f.place === 'map' || f.place === 'carplay' && /^(map|zoom)/.test(f.did))) backLater(f.place);
        if (f.did && !f.zoom && f.place === 'carplay') { usedAt = Math.max(usedAt, f.at); barAt = f.at; }     // it touched the map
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
        if (get('tap2') !== 'off' && (home || !opened && now - doneAt < REPEAT_MS)) { log('tap: two fingers, under way already'); return; }
        if (get('tap2') === 'off' || !opened && now - movedAt > MOVED_MS) { log('tap: two fingers, nothing to do'); return; }
        log('tap: two fingers');
        homeward(now);
    }
    function homeward(now) {
        noBack();
        if (opened && opened.bar && now - usedAt > LONG_MS) { opened = null; stays = true; }
        presses = []; home = opened || unsure || (stays || now - doneAt <= DOUBT_MS) && (MAPS[get('map')] || MAPS.waze).bar || (MAPS[get('map')] || MAPS.waze).back ? 'mode' : 'here';
        run();
    }
    /** the same on BMW's own map: its button is there only while the map is moved or zoomed */
    function tappedBmw(now) {
        if (get('tap2') === 'off' || now - bmwAt > MOVED_MS) { log('tap: two fingers, nothing to do'); return; }
        log('tap: two fingers');
        homeBmw();
    }
    function homeBmw() {
        noBack();
        log('press: centre of BMW');
        bmwAt = -Infinity;
        hand.play(tap, BMW_HERE);
    }
    /** the same by itself, some time after the last move or zoom. Another screen, the knob, a sign or a tap with two fingers ends the waiting */
    function noBack() { backs++; backTo = null; }
    function backLater(where) {
        noBack();
        if (get('mapBack') !== true) return;
        const mine = backs, n = Number(get('mapBackAfter')), sec = n >= BACK_MIN && n <= BACK_MAX ? n : BACK_S;
        backTo = where;
        const look = () => {
            if (mine !== backs) return;
            if (!on || get('mapBack') !== true || !(where === 'map' ? bmwMap() : maps()) || place() !== where) { noBack(); return; }
            if (s || pen || presses.length || again || home) { o.setTimeout(look, BUSY_MS); return; }
            log('the map goes back by itself, ' + sec + ' s');
            if (where === 'map') homeBmw(); else homeward(o.now());
        };
        o.setTimeout(look, sec * 1000);
    }
    /** this stroke does nothing more, until every finger is up */
    const kill = (why) => { if (s && !s.dead) { if (s.sign) o.signs.cancel(); hand.lift(true); s.dead = true; s.why = ', stopped: ' + why; } };
    const drag = (x, y, dirs, what) => { if (hand.finger(x, y, dirs)) s.did = what; };

    function feed(v) {
        if (!v || !on) return;
        const now = o.now(), m = v.statusSystemModeFrontSide;
        if (m !== mode) {
            if (mode === MODE && now - modeAt >= HELD_MS) fresh();
            if (mode === MODE) log('touch mode lost: ' + m + ', screen ' + o.screen()); else if (lost && m === MODE) log('touch mode is back');
            mode = m; modeAt = now; lost = m !== MODE;
        }
        if (m !== MODE) {
            end(true); penUp(true);
            if (!waiting) { if (now - askedAt > ASK_AGAIN_MS) ask(true); retry(); }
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
            if (!two) go(q[0], q[1]);                    // it moves the map, from where it came down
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

    /** panBy two: the middle between the two fingers drags, from where they came down; one of them up = the drag is over, until both are */
    function dragTwo(x1, y1, x2, y2, two) {
        const q = s.two;
        if (q.over) return;
        if (!two) { q.over = true; hand.lift(); return; }
        if (!q.from) { q.from = true; drag(q.mx, q.my, pan(), 'map moved'); }
        drag((x1 + x2) / 2, (y1 + y2) / 2, pan(), 'map moved');
    }

    /** BMW's screens: only the map. Two fingers apart or together zoom it (two fingers on the screen), else it moves */
    function bmw(p, x1, y1, x2, y2, two) {
        if (p !== 'map' || !bmwMap()) return;
        const q = s.two;
        if (q && q.act === 'move') { dragTwo(x1, y1, x2, y2, two); return; }
        if (zoomBmw(x1, y1, x2, y2, two)) return;
        if (byTwo()) {
            if (!two || !q) return;
            const moved = Math.hypot((x1 + x2) / 2 - q.mx, (y1 + y2) / 2 - q.my);
            if (moved >= PAIR && moved > Math.abs(Math.hypot(x2 - x1, y2 - y1) - q.d)) { q.act = 'move'; dragTwo(x1, y1, x2, y2, two); }
            return;
        }
        drag(x1, y1, pan(), 'map moved');
    }
    /** true = they zoom, and nothing is dragged until both are up. Also when a drag has begun (the second finger came late) */
    function zoomBmw(x1, y1, x2, y2, two) {
        const d = Math.hypot(x2 - x1, y2 - y1), mx = (x1 + x2) / 2, my = (y1 + y2) / 2, q = s.two;
        if (s.zoom) { if (!two) { if (!s.zoom.over) { s.zoom.over = true; hand.lift(); } } else if (!s.zoom.over) { s.zoom.last = Math.round(d); hand.pinch(d); } return true; }
        if (!two) return false;
        if (!q) { s.two = { d, mx, my, a: Math.atan2(y2 - y1, x2 - x1) }; return false; }
        if (Math.abs(d - q.d) < PAIR || Math.abs(d - q.d) < PAIR_MORE * Math.hypot(mx - q.mx, my - q.my)) return false;
        s.zoom = { from: Math.round(q.d), last: Math.round(d) }; s.did = 'zoom';
        hand.pinch(q.d, q.a); hand.pinch(d);
        return true;
    }

    /** CarPlay: one finger moves the map (or whatever is there: a list and a map cannot be told apart). Two are first watched for a moment: apart or
     *  together = zoom; both one way = nothing, or with panBy two they move it */
    function carplay(x1, y1, x2, y2, two, now) {
        const free = !presses.length && now >= nextAt;                       // no press of the map's buttons is on its way
        if (!two) { if (s.two && s.two.from) dragTwo(x1, y1, x2, y2, two); else if (!s.two && free && maps() && !byTwo()) drag(x1, y1, pan(), 'map moved'); return; }
        const d = Math.hypot(x2 - x1, y2 - y1), mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        // (a press on its way is not cut short: half a press on the arrows would leave their mode closed)
        if (!s.two) { if (free) hand.lift(true); s.two = { d, mx, my, act: null, alone: !s.did && now - s.t <= TAP_MS }; s.did = ''; return; }
        const q = s.two, far = Math.abs(d - q.d), moved = Math.hypot(mx - q.mx, my - q.my);
        if (!q.act) {
            if (far >= PAIR && far >= PAIR_MORE * moved) { q.act = 'zoom'; s.did = 'zoom'; s.zoom = { from: Math.round(q.d), last: 0, done: 0 }; } else if (moved >= PAIR && moved > far) q.act = 'move'; else return;
        }
        if (q.act === 'zoom') zoomCarplay(d); else if (byTwo() && maps() && (q.from || free)) dragTwo(x1, y1, x2, y2, two);
    }
    function zoomCarplay(d) {
        if (!maps()) return;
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
     * with no finger on the knob, Done closes it (Waze: only a tap does). We only close what we opened: elsewhere Done's place is another button.
     */
    function press(now) {
        if (place() !== 'carplay') { left(); return; }
        if (now < nextAt) return;
        const hit = (c, ms, what) => { nextAt = now + ms; usedAt = now; if (what !== '+' && what !== '-') barAt = now; log('press: ' + what + ' of ' + (opened || map).name); hand.play(tap, c); };
        const map = opened || MAPS[get('map')] || MAPS.waze;
        const done = () => { hit(map.done, MODE_MS, 'Done'); if (map.bar) { stays = false; shownAt = now; } opened = null; unsure = false; };
        const quiet = () => !s && now - usedAt >= DONE_MS;
        const waze = home && !!map.bar;
        if ((presses.length || home === 'mode') && map.pan && !opened && !waze) {
            const there = !unsure && !stays && home !== 'mode' && barAt <= shownAt && now - shownAt <= SHOWN_MS;
            opened = map; again = map.bar && !there ? 1 : 0;
            hit(map.pan, MODE_MS, 'arrows');
            return;
        }
        if (again) { again--; hit(map.pan, MODE_MS, 'arrows'); return; }
        if (home === 'mode' && map.back) { hit(map.back, MODE_MS, 'Reset'); home = 'done'; return; }
        // Waze (wazeBack, above). Not surely open: the second press may open the mode, so it gets its time before Done
        if (waze && home === 'mode') { home = 'centre'; opened = map; hit(map.pan, BAR_MS, 'Centre'); return; }
        if (home === 'centre') { home = 'close'; hit(map.pan, FLY_MS, 'Centre'); return; }
        if (home === 'close') { done(); home = ''; doneAt = movedAt = now; return; }
        if (home === 'mode' || home === 'done') { done(); home = map.here ? 'here' : ''; if (!home) movedAt = -Infinity; return; }
        if (home) {                                        // (Waze's buttons may hide like its bar: twice there; the second meets only the map)
            const more = home === 'here' && !!map.bar;
            home = more ? 'here2' : '';
            hit(map.here, MODE_MS, 'centre');
            if (!home) movedAt = -Infinity;
            return;
        }
        if (presses.length) { const plus = presses.shift(); hit(plus ? map.plus : map.minus, PRESS_MS, plus ? '+' : '-'); } else if (opened && !map.bar && quiet()) done();
    }
    /** the mode we opened is no longer surely in front: nothing more is pressed for it. Waze's stays open */
    function drop() { if (opened && opened.bar) stays = true; presses = []; opened = null; again = 0; home = ''; }
    /** CarPlay is gone from the screen, or the pad is switched off */
    function left() { drop(); unsure = false; shownAt = doneAt = movedAt = -Infinity; }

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
            if (s || pen || presses.length || again || opened && !opened.bar || home) { ticking = true; o.setTimeout(step, TICK_MS); }
        };
        o.setTimeout(step, TICK_MS);
    }

    return {
        feed, update,
        /** fn(pts, finished) gets every stroke in place of the screen, null = no more: a new sign is drawn on the app's page */
        record(fn) { if (s && s.rec) s.dead = true; pen = null; rec = fn || null; update(); },
        /** a sign opened a map in CarPlay, or something else */
        map() { noBack(); drop(); barAt = o.now(); },
        /** left on by a start that ended badly */
        off: () => (on ? sending : ask(false)),
        on: () => on,
        /** FrontCCU.statusRotaryEncoderState: the knob turned, pushed or tilted: the finger on it moves no map */
        onKnob(v) {
            if (!v || typeof v !== 'object') return;
            const now = [v.frontRotaryEncoderOperation, v.frontRotaryEncoderPushButton, v.frontRotaryEncoderDeflection].join(' ');
            // the person works the knob: another screen of CarPlay may come, so nothing more is pressed there, Done neither
            if (knob !== null && now !== knob) { kill('the knob was used'); penUp(true); if (opened) unsure = true; drop(); noBack(); barAt = o.now(); }
            knob = now;
        },
        /** another screen in front: BMW may give the pad back after its letter input */
        onScreen() { barAt = o.now(); if (backTo && place() !== backTo) noBack(); if (place() !== 'carplay') left(); if (on && lost) { fresh(); if (o.now() - askedAt > ASK_AGAIN_MS) ask(true); retry(); } },
    };
}

module.exports = { createTouch, CARPLAY, BMW_MAP, MAX_ASKS };
