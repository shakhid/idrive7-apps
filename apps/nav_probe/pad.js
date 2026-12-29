'use strict';
/*
 * pad.js - the Sensor page of NAV Probe (0.5.6): the touchpad on top of the iDrive knob. The questions for the car:
 *   1. does the finger's trace arrive while this page is in front;
 *   2. does it still arrive over BMW's screens and CarPlay, does BMW leave it alone, and can it scroll there: BMW's menus,
 *      CarPlay's lists, its map (startScroll(), only in P, 90 s: hand.js, a finger on the display);
 *   3. what zooms CarPlay's map (startZoom(), only in P: 15 s to open the map, then the gestures of hand.js's ZOOM, numbered);
 *   4. the other way to CarPlay, its own call (startCarPlay(), only in P: two swipes by itself, then the pad as the finger).
 *
 * The pad (ControllerElements.ZBETouchFrontSide) sends places only in touch mode, statusSystemModeFrontSide 3, which BMW's
 * letter input turns on by FrontCCU.ccsControlTouchCCU. How that works was found by JustAnotherPU (Moonride, RideTube);
 * the CarPlay call (MediaPlayer.sendTouchEvent) was first tried by arefahmad (Touchpad). The code here is our own.
 * X / Y 0..about 470, Y grows upwards, 0 / 0 = no finger, each sample comes twice.
 *
 * Touch mode is on only while the page shows or a test runs, asked for at most MAX_ASKS times a turn (never a fight with
 * BMW), and off after; o.flag remembers it, so that a start after a crash turns it off.
 */
const { ZOOM } = require('./hand');
const MODE = 3, MAX_ASKS = 5, ASK_AGAIN_MS = 1500, QUIET_MS = 400, TAP_MS = 250, TAP_MOVE = 14, SWIPE = 90;
const SCROLL_MS = 90000, ZOOM_WAIT = 15000, ZOOM_STEP = 5000, ZOOM_PLAY = 1500;
const CP_WAIT = 15000, CP_DOWN = 20000, CP_LIVE = 25000, CP_END = 85000;
const PLACE = { x: 800, y: 300 }, BOX = { x0: 40, x1: 1240, y0: 30, y1: 450 }, GAP_MS = 25;
const PLACES = ['own', 'bmw', 'carplay'];
const T = {
    en: { idle: 'Draw on top of the knob', scrolling: 'Open BMW menus, CarPlay lists, the map: swipe on the knob', zoomWait: 'Open the map in CarPlay and look at it', zooming: 'Look at the map, step', wait: 'Open a long list in CarPlay', up: 'Swiping up by itself', down: 'Swiping down by itself', live: 'Your turn: swipe on the knob',
        own: 'This page', bmwRow: 'BMW screens', carplay: 'CarPlay', scroll: 'CarPlay, way 2', scrollRow: 'Scrolling', zoomRow: 'Map zoom', bmwN: 'BMW', cpN: 'CarPlay', shown: 'shown', of: 'of', which: 'which number zoomed?', none: 'not checked', no: 'no finger seen', strokes: 'strokes', lost: 'BMW switched it off', sent: 'touches sent', answer: 'answer', park: 'Only in P', left: 's',
        tap: 'tap', up1: 'up', down1: 'down', left1: 'left', right1: 'right', drawn: 'drawing', two: 'two fingers', lastOne: 'Last', err: 'error' },
    ru: { idle: 'Рисуйте пальцем на шайбе', scrolling: 'Откройте меню BMW, списки CarPlay, карту: ведите по шайбе', zoomWait: 'Откройте карту в CarPlay и смотрите на неё', zooming: 'Смотрите на карту, шаг', wait: 'Откройте длинный список в CarPlay', up: 'Сам листает вверх', down: 'Сам листает вниз', live: 'Теперь вы: ведите пальцем по шайбе',
        own: 'Эта страница', bmwRow: 'Экраны BMW', carplay: 'CarPlay', scroll: 'CarPlay, способ 2', scrollRow: 'Листание', zoomRow: 'Масштаб карты', bmwN: 'BMW', cpN: 'CarPlay', shown: 'показано', of: 'из', which: 'какой номер сработал?', none: 'не проверено', no: 'палец не виден', strokes: 'касаний', lost: 'BMW выключала', sent: 'отправлено', answer: 'ответ', park: 'Только в P', left: 'с',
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
 * o: { now(), setMode(on) -> Promise, touch(x, y, action) -> Promise(answer), parked() -> bool, place() -> own | bmw | carplay,
 *      hand: hand.js, label: the number over the screen { show(text, now), hide() }, screen() -> the number in front, log(line), changed(), flag(on), wasOn, setTimeout }
 */
function createPad(o) {
    const seen = {};
    let trace = [], second = [], finger = null, last = null, lastKind = '', mode = -1;
    let visible = false, on = false, asks = 0, askedAt = 0, modeError = '';
    let test = null, why = '', cp = null, scrolled = null, zoomed = null, ticket = 0;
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
        const w = visible || !!test;
        if (w === on) return Promise.resolve();
        on = w; asks = 0;
        if (!w) lift();
        return ask(w);
    };
    const boot = o.wasOn ? ask(false) : Promise.resolve();

    /* ---------- the finger on CarPlay: one call at a time, the newest place wins, the lift is never lost ---------- */
    const pump = () => {
        const c = cp;
        if (!c || c.busy || !c.q.length) return;
        const p = c.q.shift(); c.busy = true; c.at = p; c.sent++;
        const done = (r) => {
            const k = p.a + ' ' + r;
            if (!c.answers[k]) o.log('PAD CarPlay answers ' + k);
            c.answers[k] = (c.answers[k] || 0) + 1; c.last = r;
            o.setTimeout(() => { c.busy = false; pump(); }, GAP_MS);
        };
        Promise.resolve().then(() => o.touch(p.x, p.y, p.a)).then((r) => done(JSON.stringify(r === undefined ? 'ok' : r).slice(0, 80)), (e) => done('error ' + String(e && e.message || e).slice(0, 60)));
    };
    const put = (x, y) => { cp.down = true; if (cp.q.length && cp.q[cp.q.length - 1].a === 'TOUCH') cp.q.pop(); cp.q.push({ x: Math.round(Math.max(BOX.x0, Math.min(BOX.x1, x))), y: Math.round(Math.max(BOX.y0, Math.min(BOX.y1, y))), a: 'TOUCH' }); pump(); };
    const release = () => { if (!cp || !cp.down) return; cp.down = false; const p = cp.q[cp.q.length - 1] || cp.at; cp.q.push({ x: p.x, y: p.y, a: 'UNTOUCH' }); pump(); };

    /* ---------- strokes ---------- */
    function lift() {
        const f = finger;
        finger = null; last = null;
        if (test && test.kind === 'carplay') release();
        if (test && test.kind === 'scroll') o.hand.lift();
        if (!f) return;
        const s = seen[f.place], ms = f.at - f.t, k = f.two ? 'two' : kind(f.pts, ms);
        s.n++; if (f.two) s.two++;
        lastKind = k;
        o.log('PAD ' + f.place + ' ' + o.screen() + ' ' + k.replace('1', '') + ' ' + ms + ' ms ' + f.pts.length + ' pts: ' + thin(f.pts, 24).map((p) => p.join(',')).join(' '));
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
        if (!finger) { finger = { t: now, at: now, pts: [], two: false, place, moved: false }; trace = finger.pts; second = []; }
        finger.at = now;
        if (x2 || y2) { finger.two = true; second.push([x2, y2]); if (second.length > 600) second.shift(); }
        // not over this page: a finger there would press our own buttons
        if (test && test.kind === 'scroll' && finger.place !== 'own' && o.hand.finger(x1, y1)) { scrolled[finger.place]++; changed(); }
        if (last && last[0] === x1 && last[1] === y1) return;                       // each sample comes twice
        last = [x1, y1];
        finger.pts.push(last); if (finger.pts.length > 600) finger.pts.shift();
        if (test && test.kind === 'carplay' && test.stage === 'live') {
            const a = finger.from || (finger.from = last);
            // a hand resting on the knob is no touch: only a finger that moves goes down
            if (finger.moved || Math.hypot(x1 - a[0], y1 - a[1]) >= TAP_MOVE) { finger.moved = true; put(PLACE.x + (x1 - a[0]), PLACE.y - (y1 - a[1])); }
        }
        changed();
    }

    /* ---------- the tests ---------- */
    const begin = (t) => { why = ''; test = Object.assign({ t0: o.now(), stage: '' }, t); o.log('PAD test ' + test.kind + ' starts'); asks = 0; const p = want(); changed(); return p; };
    function stop(reason) {
        if (!test) return Promise.resolve();
        lift(); release();
        if (cp && cp.sent) o.log('PAD CarPlay: ' + cp.sent + ' touches, ' + JSON.stringify(cp.answers));
        o.log('PAD test ' + test.kind + ' over' + (reason ? ': ' + reason : '') + '; ' + JSON.stringify(seen));
        if (test.kind === 'scroll') o.log('PAD scrolled ' + JSON.stringify(scrolled));
        o.hand.stop(); o.label.hide();
        test = null; why = reason === 'park' ? 'park' : '';
        const p = want(); changed(); return p;
    }
    /** a second press stops a test; none starts out of P */
    const starter = (fn) => () => {
        if (test) return stop('by hand');
        if (!o.parked()) { why = 'park'; changed(); return Promise.resolve(); }
        return begin(fn());
    };
    const newCp = () => ({ q: [], at: null, busy: false, down: false, sent: 0, answers: {}, last: '' });
    const startScroll = starter(() => { o.hand.start(); scrolled = { bmw: 0, carplay: 0 }; return { kind: 'scroll', end: SCROLL_MS }; });
    const startZoom = starter(() => { zoomed = 0; return { kind: 'zoom', end: ZOOM_WAIT + ZOOM.length * ZOOM_STEP, step: 0, played: 0 }; });
    const startCarPlay = starter(() => { cp = newCp(); return { kind: 'carplay', end: CP_END, stage: 'wait' }; });
    /** a gesture of ZOOM through CarPlay's own call */
    const playCp = (at) => {
        const mine = test, t0 = o.now(); let was = false;
        if (!cp) cp = newCp();
        const step = () => {
            if (test !== mine) return;
            const pts = at(o.now() - t0);
            if (pts && pts.length) { put(PLACE.x + pts[0][0], PLACE.y + pts[0][1] * 0.7); was = true; } else if (was) { release(); was = false; }
            if (pts) o.setTimeout(step, 20);
        };
        step();
    };
    /** 20 times a second while tick is needed: the stages, the made-up swipes, a pad gone quiet. */
    function tick() {
        const now = o.now();
        if (finger && now - finger.at > QUIET_MS) lift();
        if (!test) return;
        const t = now - test.t0;
        if (!o.parked()) { stop('park'); return; }
        if (test.kind === 'scroll') o.hand.tick();
        if (test.kind === 'zoom' && t >= ZOOM_WAIT && t < test.end) {
            const i = Math.floor((t - ZOOM_WAIT) / ZOOM_STEP), z = ZOOM[i];
            test.step = i + 1; o.label.show(String(i + 1), now);              // the number first, the gesture 1.5 s later
            if (test.played <= i && t - ZOOM_WAIT - i * ZOOM_STEP >= ZOOM_PLAY) {
                test.played = i + 1;
                // only on CarPlay: elsewhere a double tap would press something
                if (o.place() !== 'carplay') o.log('PAD zoom ' + (i + 1) + ' skipped: not CarPlay but ' + o.screen());
                else {
                    zoomed++;
                    o.log('PAD zoom ' + (i + 1) + ' ' + z.name + (z.cp ? ' by CarPlay\'s call' : '') + ' on ' + o.place() + ' ' + o.screen());
                    if (z.cp) playCp(z.at); else o.hand.play(z.at);
                }
            }
        }
        if (test.kind === 'carplay') {
            const st = t < CP_WAIT ? 'wait' : t < CP_DOWN ? 'up' : t < CP_LIVE ? 'down' : 'live';
            if (st !== test.stage) { release(); test.stage = st; o.log('PAD CarPlay stage ' + st); }
            if (st === 'up' || st === 'down') {        // 230 px in half a second, then up
                const u = (t - (st === 'up' ? CP_WAIT : CP_DOWN)) / 500, d = st === 'up' ? -1 : 1;
                if (u <= 1) put(PLACE.x, PLACE.y + d * (u * 230 - 115)); else if (u > 1.1) release();
            }
        }
        if (t >= test.end) { stop(''); return; }
        const s = Math.ceil((test.end - t) / 1000);
        if (s !== test.shown) { test.shown = s; changed(); }
    }

    return {
        feed, tick, startScroll, startZoom, startCarPlay, stop, boot,
        show(v) { visible = !!v; return want(); },
        busy: () => !!(test || finger),
        testing: () => (test ? test.kind : null),
        clear() { trace = []; second = []; lastKind = ''; PLACES.forEach((p) => { seen[p] = { n: 0, two: 0, lost: 0, tried: false }; }); cp = test ? cp : null; if (!test) scrolled = zoomed = null; why = ''; changed(); },
        trace: () => ({ one: trace, two: second }),
        page(lang) {
            const w = T[lang === 'ru' ? 'ru' : 'en'];
            const head = why === 'park' ? w.park : !test ? w.idle : (test.kind === 'scroll' ? w.scrolling : test.kind === 'zoom' ? (test.step ? w.zooming + ' ' + test.step + ' ' + w.of + ' ' + ZOOM.length : w.zoomWait) : w[test.stage]) + ', ' + (test.shown || Math.ceil(test.end / 1000)) + ' ' + w.left;
            const row = (name, s) => ({ name, good: s.n > 0, text: (s.n ? w.strokes + ': ' + s.n + (s.two ? ', ' + w.two : '') : s.tried ? w.no : w.none) + (s.lost ? '  (' + w.lost + ': ' + s.lost + ')' : '') });
            const rows = [row(w.own, seen.own), row(w.bmwRow, seen.bmw), row(w.carplay, seen.carplay)];
            rows.push({ name: w.scrollRow, good: !!(scrolled && scrolled.bmw + scrolled.carplay), text: scrolled ? w.bmwN + ': ' + scrolled.bmw + ', ' + w.cpN + ': ' + scrolled.carplay : w.none });
            rows.push({ name: w.zoomRow, good: !!zoomed, text: zoomed ? w.shown + ' ' + zoomed + ' ' + w.of + ' ' + ZOOM.length + (test ? '' : ', ' + w.which) : w.none });
            rows.push({ name: w.scroll, good: false, text: cp && cp.sent ? w.sent + ': ' + cp.sent + (cp.last ? ', ' + w.answer + ': ' + String(cp.last).replace(/["{}]/g, '').slice(0, 26) : '') : w.none });
            return { head, rows, last: modeError ? w.err + ': ' + modeError : lastKind ? w.lastOne + ': ' + w[lastKind] : '', active: !!test };
        },
    };
}

module.exports = { createPad, kind, thin, SCROLL_MS, CP_WAIT, CP_DOWN, CP_LIVE, CP_END, ZOOM_WAIT, ZOOM_STEP, ZOOM_PLAY };
