'use strict';
/* pagescroll.js - the page "Scrolling": how many fingers scroll, and which way */
const D = require('./draw');
const P = require('./pageparts');
const { tr } = require('./view');

const KEYS = ['bmwLists', 'bmwMenu', 'cpPages', 'lists', 'pages', 'speed', 'glide'];

function draw(cv, p) {
    const L = P.LEFT, cy = 262, list = p.get('bmwLists'), menu = p.get('bmwMenu') !== 'off', cp = p.get('cpPages');
    D.panel(cv, L.x, P.Y, L.w, P.H, tr('How to scroll', 'Как листать'));
    /* the fingers, and arrows where they lead */
    const pad = (cx, n, up, side) => {
        const dx = n > 1 ? 20 : 0;
        P.knob(cv, cx, cy, 96);
        if (!up && !side) return;
        P.finger(cv, cx - dx, cy); if (dx) P.finger(cv, cx + dx, cy);
        if (up) [-1, 1].forEach((s) => P.arrow(cv, cx, cy + 26 * s, cx, cy + 74 * s));
        if (side) [-1, 1].forEach((s) => P.arrow(cv, cx + (26 + dx) * s, cy, cx + 78 * s, cy));
    };
    const a = L.x + 148, b = L.x + L.w - 148, off = tr('off', 'выключено'), one = tr('one finger', 'одним пальцем'), two = tr('two fingers', 'двумя пальцами');
    pad(a, list === 'one' ? 1 : 2, list !== 'off', menu);
    pad(b, cp === 'two' ? 2 : 1, cp !== 'off', cp !== 'off');
    P.caption(cv, a, 424, menu ? tr('BMW menus and lists', 'Меню и списки BMW') : tr('BMW lists', 'Списки BMW'), list === 'off' && !menu ? off : list === 'one' ? one : two, 250);
    P.caption(cv, b, 424, 'CarPlay', cp === 'off' ? off : cp === 'any' ? tr('one or two fingers', 'одним или двумя') : cp === 'two' ? two : one, 250);
    D.panel(cv, P.RIGHT.x, P.Y, P.RIGHT.w, P.H, tr('Scrolling', 'Листание'));
    P.rows(cv, p, KEYS.map((key) => ({ key })), 102, 58);
}

module.exports = { draw, KEYS };
