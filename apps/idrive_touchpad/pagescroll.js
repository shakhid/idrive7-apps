'use strict';
/* pagescroll.js - the page "Scrolling": how many fingers turn CarPlay's pages, and which way */
const P = require('./pageparts');
const { tr } = require('./view');

const KEYS = ['cpPages', 'cpIcons', 'pages', 'speed', 'glide'];

function draw(cv, p) {
    const L = P.LEFT, cx = L.x + L.w / 2, cy = 262, cp = p.get('cpPages'), dx = cp === 'two' ? 20 : 0;
    P.left(cv, tr('How to scroll', 'Как листать'));
    /* the fingers, and arrows where they lead */
    P.knob(cv, cx, cy, 96);
    if (cp !== 'off') {
        P.finger(cv, cx - dx, cy); if (dx) P.finger(cv, cx + dx, cy);
        [-1, 1].forEach((s) => P.arrow(cv, cx + (26 + dx) * s, cy, cx + 78 * s, cy));
    }
    P.caption(cv, cx, 424, tr('CarPlay pages', 'Страницы CarPlay'), cp === 'off' ? tr('off', 'выключено') : cp === 'any' ? tr('one or two fingers', 'одним или двумя') : cp === 'two' ? tr('two fingers', 'двумя пальцами') : tr('one finger', 'одним пальцем'), 500);
    P.right(cv, tr('Scrolling', 'Листание'));
    P.rows(cv, p, KEYS.map((key) => ({ key })), 110, 72);
}

module.exports = { draw, KEYS };
