'use strict';
/* pagemaps.js - the page "Maps": how the fingers zoom and move the maps */
const D = require('./draw');
const P = require('./pageparts');
const { tr } = require('./view');

const KEYS = ['bmwMap', 'map', 'pan', 'speed', 'glide', 'tap2', 'signMap'];

function draw(cv, p) {
    const L = P.LEFT, a = L.x + 148, b = L.x + L.w - 148, cy = 262;
    P.left(cv, tr('Zoom and move', 'Масштаб и сдвиг'));
    P.knob(cv, a, cy, 96);
    P.knob(cv, b, cy, 96);
    [-1, 1].forEach((s) => {
        P.finger(cv, a + 22 * s, cy - 22 * s);
        P.arrow(cv, a + 36 * s, cy - 36 * s, a + 60 * s, cy - 60 * s);
    });
    P.finger(cv, b, cy + 26); P.arrow(cv, b, cy + 4, b, cy - 56);
    P.caption(cv, a, 424, tr('Apart, together', 'Развести, свести'), tr('zoom', 'масштаб'), 250);
    P.caption(cv, b, 424, tr('With one finger', 'Одним пальцем'), tr('move the map', 'сдвиг карты'), 250);
    D.text(cv, tr('One finger can also move the menus of CarPlay', 'Одним пальцем можно двигать и меню CarPlay'), L.x + L.w / 2, 490, 21, D.C.text, { a: 'center', max: L.w - 36 });
    P.right(cv, tr('Maps', 'Карты'));
    P.rows(cv, p, KEYS.map((key) => ({ key })), 102, 58);
}

module.exports = { draw, KEYS };
