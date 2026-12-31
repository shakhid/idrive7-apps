'use strict';
/* pagemaps.js - the page "Maps": two fingers on the knob */
const D = require('./draw');
const P = require('./pageparts');
const { tr } = require('./view');

const KEYS = ['bmwMap', 'map', 'two', 'pan'];
const SUBS = {
    bmwMap: () => tr('two fingers zoom, one or two move it', 'масштаб двумя пальцами, сдвиг одним или двумя'),
    map: () => tr('the app cannot see which map is open', 'программа не видит, какая карта открыта'),
    two: () => tr('one finger scrolls the lists', 'одним пальцем листаются списки'),
    pan: () => tr('in every map', 'во всех картах'),
};

function draw(cv, p) {
    const L = P.LEFT, a = L.x + 148, b = L.x + L.w - 148, cy = 262;
    D.panel(cv, L.x, P.Y, L.w, P.H, tr('Two fingers', 'Два пальца'));
    P.knob(cv, a, cy, 96);
    P.knob(cv, b, cy, 96);
    [-1, 1].forEach((s) => {
        P.finger(cv, a + 22 * s, cy - 22 * s);
        P.arrow(cv, a + 36 * s, cy - 36 * s, a + 60 * s, cy - 60 * s);
        P.finger(cv, b + 22 * s, cy + 26);
        P.arrow(cv, b + 22 * s, cy + 4, b + 22 * s, cy - 56);
    });
    P.caption(cv, a, 424, tr('Apart, together', 'Развести, свести'), tr('zoom', 'масштаб'), 250);
    P.caption(cv, b, 424, tr('Side by side', 'Вести вместе'), tr('move the map', 'сдвиг карты'), 250);
    D.panel(cv, P.RIGHT.x, P.Y, P.RIGHT.w, P.H, tr('Maps', 'Карты'));
    P.rows(cv, p, KEYS.map((key) => ({ key, sub: SUBS[key]() })), 116, 84);
}

module.exports = { draw, KEYS };
