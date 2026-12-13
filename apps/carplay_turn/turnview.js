'use strict';
/*
 * carplay_turn - what is drawn: the next turn (nav.js's object) as a picture for the home-screen widget and the app's
 * page, and as text lines for the small widget. Arrows and lanes are Redline's (hud-nav.js, MIT), the layout is this
 * app's own. No car code here: the tests draw every case on a plain canvas.
 *
 *   [arrow]  450 m                 Words in English, translated by the kit (ru: app_words.py CARPLAY_TURN);
 *            Example Street        street names and numbers drawn as they are (literal).
 *            then [arrow] 120 m    or the lanes, when there are some and "Show lanes" is on
 */
const HN = require('./hud-nav');
const { withAlpha, mix } = require('./kit/canvas');

const WHITE = '#ffffff', DIM = mix('#000000', '#ffffff', 0.42), GREY = '#9aa0a8';
const LIT = { literal: true };

/** The words for a turn, for the small widget and the page's line under the picture. */
function turnWords(m) {
    if (!m) return '';
    const d = String(m.dir || '');
    const side = /LEFT/.test(d) ? 'left' : /RIGHT/.test(d) ? 'right' : '';
    switch (m.kind) {
        case 'turn':
            if (/UTURN/.test(d)) return 'U-turn';
            if (/STRAIGHT/.test(d) || !side) return 'Straight on';
            if (/SLIGHT/.test(d)) return side === 'left' ? 'Bear left' : 'Bear right';
            if (/HARD|SHARP/.test(d)) return side === 'left' ? 'Sharp left' : 'Sharp right';
            return side === 'left' ? 'Turn left' : 'Turn right';
        case 'branch':
            if (/HIGHWAY_OUT|EXIT/.test(d)) return side === 'left' ? 'Exit left' : 'Exit right';
            return side === 'left' ? 'Keep left' : side === 'right' ? 'Keep right' : 'Straight on';
        case 'keep': return side === 'left' ? 'Keep left' : 'Keep right';
        case 'lanechange': return side === 'left' ? 'Change lane left' : 'Change lane right';
        case 'roundabout': return 'Roundabout';
        case 'destination': return m.flag === false ? 'Stopover' : 'Destination';
        case 'transport': return /TRAIN/.test(d) ? 'Car train' : 'Ferry';
        default: return 'Follow the route';
    }
}

/** "450 m" with the unit in the shown language (t: the kit's translate). */
function distText(m, t) {
    if (!m || !m.dist) return '';
    return String(m.dist) + (m.unit ? ' ' + t(m.unit) : '');
}

/**
 * The state shown: { m (nav.js's turn, or null), routing (a route runs) }. What the picture says without a turn.
 */
function emptyWords(st) {
    if (st && st.routing) return ['No turn data', 'Waze sends no turns'];
    return ['No route', 'Start a route in CarPlay'];
}

/**
 * The picture, into box { x, y, w, h } of cv (a kit canvas: Canvas or ScaledCanvas). opts: { lanes, then } (settings),
 * t (translate, for the lines under the picture's arrow). Returns what it drew (tests): 'turn' | 'empty'.
 */
function draw(cv, box, st, opts, t) {
    const o = opts || {}, tr = t || ((s) => s);
    const m = st && st.m ? Object.assign({}, st.m) : null;
    if (m && o.lanes === false) m.lanes = null;
    if (m && o.then === false) m.then = null;
    const k = box.h / 172;                     // sizes for the widget's box; the page's is larger
    if (!m) {
        const w = emptyWords(st), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
        cv.text(HN.fit(cv, tr(w[0]), 26 * k, box.w, LIT), cx, cy - 4 * k, 26 * k, WHITE, { literal: true, font: 'bold', align: 'center' });
        cv.text(HN.fit(cv, tr(w[1]), 15 * k, box.w, LIT), cx, cy + 24 * k, 15 * k, GREY, { literal: true, align: 'center' });
        return 'empty';
    }
    // the arrow: left, in a square as high as the box
    const aw = Math.min(box.h, box.w * 0.38), s = aw / 92;
    HN.drawArrow(cv, m, box.x + aw / 2, box.y + box.h / 2, s, WHITE, DIM);
    const x = box.x + aw + 14 * k, tw = box.x + box.w - x;
    const dist = m.dist ? String(m.dist) : '', unit = m.unit ? tr(m.unit) : '';
    const DS = 44 * k, US = 24 * k, RS = 19 * k;
    const nL = m.lanes && m.lanes.lanes ? HN.laneWindow(m.lanes).lanes.length : 0;
    const road = m.road ? HN.foldText(m.road) : '';
    // under the distance, two lines at most: the lanes first, then the turn after it, then the street; shown in the
    // order street, "then", lanes
    const want = [nL && 'lanes', m.then && 'then', road && 'road'].filter(Boolean).slice(0, 2);
    const under = ['road', 'then', 'lanes'].filter((x) => want.indexOf(x) >= 0);
    const step = (what) => (what === 'lanes' ? 44 * k : 34 * k);
    // the block (the distance and its lines) in the middle of the box, beside the arrow
    const blockH = DS * 0.72 + under.reduce((a, w) => a + step(w), 0) + (under[under.length - 1] === 'lanes' ? 4 * k : 0);
    let y = box.y + (box.h - blockH) / 2 + DS * 0.72;
    if (dist) {
        const dw = cv.text(HN.fit(cv, dist, DS, tw - 60 * k, { font: 'bold', literal: true }), x, y, DS, WHITE, { font: 'bold', literal: true });
        if (unit) cv.text(unit, x + dw + 6 * k, y, US, WHITE, { font: 'bold', literal: true });
    } else {
        cv.text(HN.fit(cv, tr(turnWords(m)), 26 * k, tw, LIT), x, y, 26 * k, WHITE, { font: 'bold', literal: true });
    }
    under.forEach((what) => {
        y += step(what);
        if (what === 'road') cv.text(HN.fit(cv, road, RS, tw, LIT), x, y, RS, withAlpha(WHITE, 0.85), LIT);
        else if (what === 'then') {
            const th = m.then, gap = HN.gapText(th.gap, m.unit, m.uk);
            const tx = x + cv.text(tr('then'), x, y, RS, withAlpha(WHITE, 0.85), LIT) + 8 * k;
            HN.drawArrow(cv, th, tx + 14 * k, y - 7 * k, 0.32 * k, WHITE, DIM);
            if (gap) cv.text(gap.replace(/ (m|yd|ft)$/, (a, u) => ' ' + tr(u)), tx + 32 * k, y, RS, withAlpha(WHITE, 0.85), LIT);
        } else {
            const cell = Math.min(HN.LANE_W * 1.6 * k, tw / Math.max(1, nL));
            HN.drawLanes(cv, m.lanes, x, y - 12 * k, cell, WHITE, DIM);
        }
    });
    return 'turn';
}

/** The small widget's text lines: [title, line1, line2, line3, line4] (it shows no picture). */
function textLines(st, opts, t) {
    const tr = t || ((s) => s), m = st && st.m;
    if (!m) { const w = emptyWords(st); return [tr('CarPlay Turn Widget'), tr(w[0]), '', '', '']; }
    const d = distText(m, tr);
    const then = opts && opts.then === false || !m.then ? '' : tr('then') + ' ' + tr(turnWords(m.then)) + (HN.gapText(m.then.gap, m.unit, m.uk) ? ' ' + HN.gapText(m.then.gap, m.unit, m.uk).replace(/ (m|yd|ft)$/, (a, u) => ' ' + tr(u)) : '');
    const what = tr(turnWords(m)) + (m.kind === 'roundabout' && m.exit ? ' ' + tr('exit') + ' ' + m.exit : '');
    return [tr('CarPlay Turn Widget'), (d ? d + '  ' : '') + what, m.road ? HN.foldText(m.road) : '', then, ''];
}

/** Everything the picture depends on: the same key, the same picture (not drawn again). */
function keyOf(st, opts) {
    return JSON.stringify([st && st.routing, st && st.m ? HN.navKey(st.m) : '', opts && opts.lanes, opts && opts.then]);
}

module.exports = { draw, textLines, turnWords, distText, emptyWords, keyOf };
