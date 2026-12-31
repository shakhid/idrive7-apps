'use strict';
/* pagescroll.js - the page "Scrolling": one finger on the knob */
const D = require('./draw');
const P = require('./pageparts');
const { tr } = require('./view');

const KEYS = ['bmw', 'carplay', 'bmwSide', 'lists', 'pages', 'speed', 'glide'];

function draw(cv, p) {
    const L = P.LEFT, cx = L.x + L.w / 2, cy = 278;
    D.panel(cv, L.x, P.Y, L.w, P.H, tr('One finger', 'Один палец'));
    P.knob(cv, cx, cy, 128);
    P.finger(cv, cx, cy);
    [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach((d) => P.arrow(cv, cx + 28 * d[0], cy + 28 * d[1], cx + 96 * d[0], cy + 96 * d[1]));
    P.caption(cv, cx, 456, tr('Move a finger on the knob', 'Ведите пальцем по шайбе'), tr('BMW menus and lists, CarPlay lists and pages', 'меню и списки BMW, списки и страницы CarPlay'), L.w - 36);
    D.panel(cv, P.RIGHT.x, P.Y, P.RIGHT.w, P.H, tr('Scrolling', 'Листание'));
    P.rows(cv, p, KEYS.map((key) => ({ key })), 102, 58);
}

module.exports = { draw, KEYS };
