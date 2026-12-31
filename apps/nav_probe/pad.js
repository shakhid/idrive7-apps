'use strict';
/*
 * pad.js - the Sensor page of NAV Probe: the touchpad on top of the iDrive knob. The car (2026-12-30, 0.5.6): the finger's
 * places arrive on this page and over CarPlay, and BMW leaves touch mode alone; sendTouchEvent moved nothing (removed).
 * Left to find out:
 *   1. can two fingers on the knob zoom CarPlay's map by presses of its own + and - (startAuto(map), only in P: opens CarPlay as it
 *      was left, presses that map's buttons, numbered, then 90 s in which the person's fingers do it; Waze: works, 0.6.0);
 *   2. the same with the finger on the knob (startScroll(), only in P, 90 s);
 *   3. why the owner saw no trace on this page: o.view() is logged after a stroke here.
 * A second press never stops a test (in 0.5.6 it did, and nothing was tested): leaving P, Clear or the time does.
 *
 * The pad (ControllerElements.ZBETouchFrontSide) sends places only in touch mode, statusSystemModeFrontSide 3, which BMW's
 * letter input turns on by FrontCCU.ccsControlTouchCCU. How that works was found by JustAnotherPU (Moonride, RideTube).
 * The code here is our own.
 * X / Y 0..about 470, Y grows upwards, 0 / 0 = no finger, each sample comes twice.
 *
 * Touch mode is on only while the page shows or a test runs, asked for at most MAX_ASKS times a turn (never a fight with
 * BMW), and off after; o.flag remembers it, so that a start after a crash turns it off.
 */
const { MAPS, auto: steps, tap } = require('./hand');
const MODE = 3, MAX_ASKS = 5, ASK_AGAIN_MS = 1500, QUIET_MS = 400, TAP_MS = 250, TAP_MOVE = 14, SWIPE = 90;
const SCROLL_MS = 90000, GO_MS = 12000, STEP_MS = 4500, PLAY_MS = 1200, VIEW_MS = 3000;
// two fingers: a press of + / - for every ZOOM_STEP the distance between them grows / shrinks, at most ZOOM_MAX waiting
// over BMW's screens: apart or together by PAIR, and more than the hand moved as a whole = a zoom, else the two scroll like one
const PAIR = 40, PAIR_MORE = 1.2;
// BMW's own map: there a second finger may still turn a drag into a zoom (the car's log: 5 of 20 zooms had begun as a drag)
const BMW_MAP = 20027;
/**
 * Which way a drag goes, [sideways, up and down], -1 = against the finger (the owner in the car, 0.6.2): in a map the view goes with the
 * finger, as BMW's menu does sideways; lists and CarPlay's pages go as on a phone. A map opened in CarPlay by hand cannot be told from a list.
 */
const AGAINST = { map: [-1, -1], bmw: [-1, 1], carplay: [1, 1] };
const ZOOM_STEP = 60, ZOOM_MAX = 5, PRESS_MS = 350;
// the map's mode with + and -: MODE_MS to open or close, closed again DONE_MS after the last press
const MODE_MS = 800, DONE_MS = 2500;
const PLACES = ['own', 'bmw', 'carplay'];
const T = {
    en: { idle: 'Draw on top of the knob', scrolling: 'Open BMW menus, CarPlay lists, the map: swipe on the knob', opening: 'Opening the screen, only watch', live: 'Two fingers on the knob: apart, together', watching: 'Watch the screen, step',
        own: 'This page', bmwRow: 'BMW screens', carplay: 'CarPlay', scrollRow: 'Scrolling', autoRow: 'Test by itself', skipped: 'skipped', bmwN: 'BMW', cpN: 'CarPlay', shown: 'shown', of: 'of', none: 'not checked', no: 'no finger seen', strokes: 'strokes', lost: 'BMW switched it off', park: 'Only in P', left: 's',
        tap: 'tap', up1: 'up', down1: 'down', left1: 'left', right1: 'right', drawn: 'drawing', two: 'two fingers', lastOne: 'Last', err: 'error' },
    ru: { idle: 'Рисуйте пальцем на шайбе', scrolling: 'Откройте меню BMW, списки CarPlay, карту: ведите по шайбе', opening: 'Открываю экран, только смотрите', live: 'Два пальца на шайбе: разведите, сведите', watching: 'Смотрите на экран, шаг',
        own: 'Эта страница', bmwRow: 'Экраны BMW', carplay: 'CarPlay', scrollRow: 'Листание', autoRow: 'Сама проверка', skipped: 'пропущено', bmwN: 'BMW', cpN: 'CarPlay', shown: 'показано', of: 'из', none: 'не проверено', no: 'палец не виден', strokes: 'касаний', lost: 'BMW выключала', park: 'Только в P', left: 'с',
        tap: 'касание', up1: 'вверх', down1: 'вниз', left1: 'влево', right1: 'вправо', drawn: 'рисунок', two: 'два пальца', lastOne: 'Последнее', err: 'ошибка' },
};

/** What one touch was: tap, up / down / left / right (a straight swipe), else drawn. pts = [[x, y], ...], pad units. */
function kind(pts, ms) {
    const a = pts[0], b = pts[pts.length - 1];
    let path = 0, far = 0;
    pts.forEach((p, i) => { if (i) path += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); far = Math.max(far, Math.hypot(p[0] - a[0], p[1] - a[1])); });
    if (far <= TAP_MOVE) return ms <= TAP_MS ? 'tap' : 'drawn';
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
    if (d < SWIPE || path > d * 1.25) return 'drawn';
    if (Math.abs(dx) > 2 * Math.abs(dy)) return dx > 0 ? 'right1' : 'left1';
    if (Math.abs(dy) > 2 * Math.abs(dx)) return dy > 0 ? 'up1' : 'down1';
    return 'drawn';
}

/** At most n points of a trace, the first and the last always there. */
const thin = (pts, n) => (pts.length <= n ? pts : Array.from({ length: n }, (_, i) => pts[Math.round(i * (pts.length - 1) / (n - 1))]));

/**
 * o: { now(), setMode(on) -> Promise, go(where) -> opens 'map' | 'own', view() -> text, parked() -> bool, place() -> own | bmw | carplay,
 *      hand: hand.js, label: the number over the screen { show(text, now), hide() }, screen() -> the number in front, log(line), changed(), flag(on), wasOn, setTimeout }
 */
function createPad(o) {
    const seen = {};
    let trace = [], second = [], finger = null, last = null, lastKind = '', mode = -1;
    let visible = false, on = false, asks = 0, askedAt = 0, modeError = '';
    let test = null, why = '', scrolled = null, auto = null, viewAt = -VIEW_MS, ticket = 0;
    let pinch = null, presses = [], nextAt = 0, usedAt = 0, opened = false, zoomed = null, zooms = 0;
    PLACES.forEach((p) => { seen[p] = { n: 0, two: 0, lost: 0, tried: false }; });
    const changed = () => { if (o.changed) o.changed(); };

    /* ---------- touch mode ---------- */
    const ask = (v) => {
        askedAt = o.now();
        if (v) asks++;
        if (o.flag) o.flag(true);                      // until the car took "off"
        const mine = ++ticket;
        return Promise.resolve().then(() => o.setMode(v)).then(() => { modeError = ''; if (!v && mine === ticket && o.flag) o.flag(false); o.log('PAD touch mode ' + (v ? 'on' : 'off')); },
            (e) => { modeError = String(e && e.message || e).slice(0, 60); o.log('PAD touch mode ' + (v ? 'on' : 'off') + ' error: ' + modeError); changed(); });
    };
    const want = () => {
        const w = visible || !!(test && (test.kind === 'scroll' || test.live));
        if (w === on) return Promise.resolve();
        on = w; asks = 0;
        if (!w) lift();
        return ask(w);
    };
    const boot = o.wasOn ? ask(false) : Promise.resolve();

    /* ---------- strokes ---------- */
    function lift() {
        const f = finger;
        finger = null; last = null;
        if (f && test && (test.kind === 'scroll' || test.live)) o.hand.lift();
        if (!f) return;
        if (pinch) { o.log('PAD pinch ' + f.place + ' ' + pinch.from + ' > ' + pinch.last + ' (' + pinch.min + '..' + pinch.max + '), presses ' + pinch.done); pinch = null; }
        const s = seen[f.place], ms = f.at - f.t, k = f.two ? 'two' : kind(f.pts, ms);
        s.n++; if (f.two) s.two++;
        lastKind = k;
        o.log('PAD ' + f.place + ' ' + o.screen() + ' ' + k.replace('1', '') + ' ' + ms + ' ms ' + f.pts.length + ' pts: ' + thin(f.pts, 24).map((p) => p.join(',')).join(' ') + (f.two ? ' | second: ' + thin(second, 16).map((p) => p.join(',')).join(' ') : ''));
        if (f.place === 'own' && o.view && o.now() - viewAt >= VIEW_MS) { viewAt = o.now(); o.log('PAD view ' + o.view()); }
        changed();
    }
    function feed(v) {
        if (!v || !on) return;
        const now = o.now(), m = v.statusSystemModeFrontSide, place = o.place();
        seen[place].tried = true;
        if (m !== mode) { o.log('PAD mode ' + m + ' on ' + place); if (mode === MODE && now - askedAt > ASK_AGAIN_MS) seen[place].lost++; mode = m; changed(); }
        if (m !== MODE) {
            lift();
            if (now - askedAt > ASK_AGAIN_MS && asks < MAX_ASKS) ask(true);
            return;
        }
        const x1 = v.touchCoordinatesX1FrontSide | 0, y1 = v.touchCoordinatesY1FrontSide | 0;
        const x2 = (v.touchCcoordinatesX2FrontSide || v.touchCoordinatesX2FrontSide) | 0, y2 = v.touchCoordinatesY2FrontSide | 0;
        // Z1 2: no finger though the places are not 0 (measured by Moonride)
        if (!(x1 || y1) || (v.touchCoordinatesZ1FrontSide | 0) === 2) { lift(); return; }
        if (!finger) { finger = { t: now, at: now, pts: [], two: false, place }; trace = finger.pts; second = []; }
        finger.at = now;
        if (x2 || y2) { finger.two = true; second.push([x2, y2]); if (second.length > 600) second.shift(); }
        if (test && test.live && place === 'carplay') { if (x2 || y2) zoom(Math.round(Math.hypot(x2 - x1, y2 - y1))); else if (!finger.two && !presses.length && now >= nextAt) o.hand.finger(x1, y1, AGAINST.map); }
        // not over this page: a finger there would press our own buttons
        if (test && test.kind === 'scroll' && finger.place !== 'own' && !(finger.place === 'bmw' && pair(x1, y1, x2, y2)) && o.hand.finger(x1, y1, AGAINST[o.screen() === BMW_MAP ? 'map' : finger.place])) { scrolled[finger.place]++; changed(); }
        if (last && last[0] === x1 && last[1] === y1) return;                       // each sample comes twice
        last = [x1, y1];
        finger.pts.push(last); if (finger.pts.length > 600) finger.pts.shift();
        changed();
    }

    /** two fingers over a BMW screen: true = they zoom, and nothing is dragged until both are up */
    function pair(x1, y1, x2, y2) {
        const d = Math.hypot(x2 - x1, y2 - y1), mx = (x1 + x2) / 2, my = (y1 + y2) / 2, there = !!(x2 || y2);
        const p = finger.pair;
        if (p && p.on) { if (!there) { if (!p.over) { p.over = true; o.hand.lift(); } } else if (!p.over) o.hand.pinch(d); return true; }
        if (!there) return false;
        if (!p) { finger.pair = { d, mx, my, a: Math.atan2(y2 - y1, x2 - x1) }; return false; }
        if ((o.hand.busy() && o.screen() !== BMW_MAP) || Math.abs(d - p.d) < PAIR || Math.abs(d - p.d) < PAIR_MORE * Math.hypot(mx - p.mx, my - p.my)) return false;
        p.on = true; zooms++;
        o.hand.pinch(p.d, p.a); o.hand.pinch(d);
        changed();
        return true;
    }

    /** the distance of the two fingers now: each ZOOM_STEP further apart or closer is one press */
    function zoom(d) {
        if (!pinch) { o.hand.lift(true); pinch = { from: d, last: d, min: d, max: d, done: 0 }; return; }
        pinch.last = d; pinch.min = Math.min(pinch.min, d); pinch.max = Math.max(pinch.max, d);
        const n = Math.trunc((d - pinch.from) / ZOOM_STEP);
        while (pinch.done !== n) {
            const plus = n > pinch.done;
            pinch.done += plus ? 1 : -1;
            // turned back before its press went out: the two cancel out
            if (presses.length && presses[presses.length - 1] !== plus) presses.pop(); else if (presses.length < ZOOM_MAX) presses.push(plus);
        }
    }
    /**
     * The waiting presses, one at a time, the sign over the screen. The first opens the mode with the buttons (Apple Maps needs none); some time after the
     * last, with no finger on the knob, Done closes it (over: at once). We only close what we opened: elsewhere Done's place is
     * another button.
     */
    function press(now, over) {
        if (now < nextAt) return;
        const hit = (c, ms, what) => { nextAt = now + ms; usedAt = now; o.log('PAD zoom ' + what + ' on ' + o.screen()); o.hand.play(tap, c); };
        const map = MAPS[test.map];
        if (presses.length && map.pan && !opened) { opened = true; hit(map.pan, MODE_MS, 'open'); return; }
        if (presses.length) {
            const plus = presses.shift();
            zoomed[plus ? 'plus' : 'minus']++;
            test.sign = plus ? '+' : '–'; test.signAt = now;
            hit(plus ? map.plus : map.minus, PRESS_MS, plus ? '+' : '-'); changed();
        } else if (opened && (over || (!finger && now - usedAt >= DONE_MS))) { opened = false; hit(map.done, MODE_MS, 'done'); }
    }

    /* ---------- the tests ---------- */
    const begin = (t) => { why = ''; test = Object.assign({ t0: o.now(), stage: '' }, t); o.log('PAD test ' + test.kind + (test.map ? ' ' + test.map : '') + ' starts'); asks = 0; const p = want(); changed(); return p; };
    function stop(reason) {
        if (!test) return Promise.resolve();
        lift();
        o.log('PAD test ' + test.kind + ' over' + (reason ? ': ' + reason : '') + '; ' + JSON.stringify(seen));
        if (test.kind === 'scroll') o.log('PAD scrolled ' + JSON.stringify(scrolled) + ', BMW zooms ' + zooms);
        const back = test.kind === 'auto' && !reason;
        o.hand.stop(); o.label.hide();
        presses = []; pinch = null; opened = false;
        test = null; why = reason === 'park' ? 'park' : '';
        const p = want(); changed();
        if (back) o.go('own');
        return p;
    }
    /** a second press leaves a test alone; none starts out of P */
    const starter = (fn) => (map) => {
        if (test) { o.log('PAD press during ' + test.kind + ': it goes on'); return Promise.resolve(); }
        if (!o.parked()) { why = 'park'; changed(); return Promise.resolve(); }
        return begin(fn(map));
    };
    const startScroll = starter(() => { o.hand.start(); scrolled = { bmw: 0, carplay: 0 }; zooms = 0; return { kind: 'scroll', end: SCROLL_MS }; });
    const startAuto = starter((map) => { const list = steps(MAPS[map]); auto = { shown: 0, skipped: 0, of: list.filter((x) => x.at).length }; zoomed = { plus: 0, minus: 0 }; return { kind: 'auto', map, list, end: Infinity, at: -1, step: 0 }; });
    /** the next line of the map's test; after the last one the test is over */
    const next = () => {
        const x = test.list[++test.at];
        if (test.live) { lift(); test.live = false; presses = []; o.hand.stop(); want(); }
        test.since = o.now(); test.there = test.played = false;
        if (!x) { stop(''); return; }
        if (x.go) { o.label.hide(); test.step = 0; o.log('PAD open ' + x.go); o.go(x.go); } else if (x.live) { test.live = true; test.sign = ''; opened = false; nextAt = 0; asks = 0; o.hand.start(); o.log('PAD two fingers, ' + x.live + ' ms'); want(); } else test.step++;
        changed();
    };
    const autoTick = (now) => {
        if (test.at < 0) { next(); return; }
        const x = test.list[test.at], here = o.place() === x.where;
        if (x.go) {
            if (here && !test.there) { test.there = true; test.since = now; o.log('PAD there: ' + x.go + ' ' + o.screen()); }
            if (now - test.since >= (test.there ? x.settle : GO_MS)) { if (!test.there) o.log('PAD not opened: ' + x.go + ', in front ' + o.screen()); next(); }
            return;
        }
        if (x.live) {
            const left = Math.ceil((x.live - now + test.since) / 1000);
            if (left <= 0) { presses = []; if (here && (opened || now < nextAt)) press(now, true); else next(); return; }
            o.hand.tick();
            if (here) { press(now); o.label.show(test.sign && now - test.signAt < 900 ? test.sign : String(left), now); } else { presses = []; o.label.hide(); }
            if (left !== test.left) { test.left = left; changed(); }
            return;
        }
        const n = test.list.slice(0, test.at + 1).filter((y) => y.at).length;
        if (n !== test.step) { test.step = n; changed(); }
        if (!test.played && !here) { auto.skipped++; o.log('PAD step ' + n + ' ' + x.name + ' skipped: in front ' + o.screen()); next(); return; }
        o.label.show(String(n), now);                      // the number first, the gesture a moment later
        if (!test.played && now - test.since >= PLAY_MS) { test.played = true; auto.shown++; o.log('PAD step ' + n + ' ' + x.name + ' on ' + o.screen()); o.hand.play(x.at, x.c); }
        if (now - test.since >= STEP_MS) next();
    };
    /** 20 times a second while tick is needed: the stages, the made-up swipes, a pad gone quiet. */
    function tick() {
        const now = o.now();
        if (finger && now - finger.at > QUIET_MS) lift();
        if (!test) return;
        const t = now - test.t0;
        if (!o.parked()) { stop('park'); return; }
        if (test.kind === 'scroll') o.hand.tick();
        if (test.kind === 'auto') { autoTick(now); return; }
        if (t >= test.end) { stop(''); return; }
        const s = Math.ceil((test.end - t) / 1000);
        if (s !== test.shown) { test.shown = s; changed(); }
    }

    return {
        feed, tick, startScroll, startAuto, stop, boot,
        show(v) { visible = !!v; return want(); },
        busy: () => !!(test || finger),
        testing: () => (test ? test.kind : null),
        clear() { trace = []; second = []; lastKind = ''; PLACES.forEach((p) => { seen[p] = { n: 0, two: 0, lost: 0, tried: false }; }); scrolled = auto = null; why = ''; const p = stop('clear'); changed(); return p; },
        trace: () => ({ one: trace, two: second }),
        page(lang) {
            const w = T[lang === 'ru' ? 'ru' : 'en'];
            const head = why === 'park' ? w.park : !test ? w.idle : test.kind === 'auto' ? (test.live ? w.live + ', ' + (test.left || '') + ' ' + w.left : test.step ? w.watching + ' ' + test.step + ' ' + w.of + ' ' + auto.of : w.opening) : w.scrolling + ', ' + (test.shown || Math.ceil(test.end / 1000)) + ' ' + w.left;
            const row = (name, s) => ({ name, good: s.n > 0, text: (s.n ? w.strokes + ': ' + s.n + (s.two ? ', ' + w.two : '') : s.tried ? w.no : w.none) + (s.lost ? '  (' + w.lost + ': ' + s.lost + ')' : '') });
            const rows = [row(w.own, seen.own), row(w.bmwRow, seen.bmw), row(w.carplay, seen.carplay)];
            rows.push({ name: w.scrollRow, good: !!(scrolled && scrolled.bmw + scrolled.carplay), text: scrolled ? w.bmwN + ': ' + scrolled.bmw + ', ' + w.cpN + ': ' + scrolled.carplay : w.none });
            rows.push({ name: w.autoRow, good: !!(auto && auto.shown), text: auto ? w.shown + ' ' + auto.shown + ' ' + w.of + ' ' + auto.of + (auto.skipped ? ', ' + w.skipped + ' ' + auto.skipped : '') + ',  +' + zoomed.plus + '  –' + zoomed.minus : w.none });
            return { head, rows, last: modeError ? w.err + ': ' + modeError : lastKind ? w.lastOne + ': ' + w[lastKind] : '', active: !!test };
        },
    };
}

module.exports = { createPad, kind, thin, SCROLL_MS, GO_MS, STEP_MS, PLAY_MS };
