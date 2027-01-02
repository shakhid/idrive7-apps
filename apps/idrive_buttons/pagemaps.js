'use strict';
/* pagemaps.js - the page "Maps": how the fingers zoom and move the maps */
const D = require('./draw');
const P = require('./pageparts');
const { tr } = require('./view');

const KEYS = ['bmwMap', 'map', 'panBy', 'pan', 'speed', 'glide', 'tap2', 'mapBack', 'signMap'];

function draw(cv, p) {
    const two = p.get('panBy') === 'two', L = P.LEFT, a = L.x + 148, b = L.x + L.w - 148, cy = 262;
    P.left(cv, tr('Zoom and move', 'Масштаб и сдвиг'));
    P.knob(cv, a, cy, 96);
    P.knob(cv, b, cy, 96);
    [-1, 1].forEach((s) => {
        P.finger(cv, a + 22 * s, cy - 22 * s);
        P.arrow(cv, a + 36 * s, cy - 36 * s, a + 60 * s, cy - 60 * s);
    });
    (two ? [-24, 24] : [0]).forEach((x) => { P.finger(cv, b + x, cy + 26); P.arrow(cv, b + x, cy + 4, b + x, cy - 56); });
    P.caption(cv, a, 424, tr('Apart, together', 'Развести, свести'), tr('zoom', 'масштаб'), 250);
    P.caption(cv, b, 424, two ? tr('With two fingers', 'Двумя пальцами') : tr('With one finger', 'Одним пальцем'), tr('move the map', 'сдвиг карты'), 250);
    D.text(cv, two ? tr('Two fingers can also move the menus of CarPlay', 'Двумя пальцами можно двигать и меню CarPlay')
        : tr('One finger can also move the menus of CarPlay', 'Одним пальцем можно двигать и меню CarPlay'), L.x + L.w / 2, 490, 21, D.C.text, { a: 'center', max: L.w - 36 });
    P.right(cv, tr('Maps', 'Карты'));
    P.rows(cv, p, KEYS.map((key) => (key === 'mapBack' ? { key, by: 'mapBackAfter' } : { key })), 97, 46, 40);
}

module.exports = { draw, KEYS };
