'use strict';
/* pagemaps.js - the page "Maps": how the fingers zoom and move the maps */
const P = require('./pageparts');
const { tr } = require('./view');

const KEYS = ['bmwMap', 'map', 'pan', 'tap2', 'signMap'];
const SUBS = {
    bmwMap: () => tr('two fingers zoom, one moves it', 'масштаб двумя пальцами, сдвиг одним'),
    map: () => tr('choose the one you use', 'выберите ту, что открыта'),
    pan: () => tr('in every map', 'во всех картах'),
    tap2: () => tr('opens the CarPlay icon in the frame, brings a moved map back', 'открывает иконку в рамке, возвращает сдвинутую карту'),
    signMap: () => tr('it opened Waze, Google or Apple Maps: that map is chosen above', 'открыл Waze, Google или Apple Maps: выше выбрана эта карта'),
};

function draw(cv, p) {
    const L = P.LEFT, a = L.x + 148, b = L.x + L.w - 148, cy = 262;
    P.left(cv, tr('Zoom and move', 'Масштаб и сдвиг'));
    P.knob(cv, a, cy, 96);
    P.knob(cv, b, cy, 96);
    [-1, 1].forEach((s) => {
        P.finger(cv, a + 22 * s, cy - 22 * s);
        P.arrow(cv, a + 36 * s, cy - 36 * s, a + 60 * s, cy - 60 * s);
    });
    const m = p.get('cpPages'), one = m === 'two';
    (one ? [0] : [-1, 1]).forEach((s) => { P.finger(cv, b + 22 * s, cy + 26); P.arrow(cv, b + 22 * s, cy + 4, b + 22 * s, cy - 56); });
    P.caption(cv, a, 424, tr('Apart, together', 'Развести, свести'), tr('zoom', 'масштаб'), 250);
    P.caption(cv, b, 424, one ? tr('With one finger', 'Одним пальцем') : tr('Side by side', 'Вести вместе'), m === 'any' ? tr('the BMW map', 'сдвиг карты BMW') : tr('move the map', 'сдвиг карты'), 250);
    P.right(cv, tr('Maps', 'Карты'));
    P.rows(cv, p, KEYS.map((key) => ({ key, sub: SUBS[key]() })), 104, 78);
}

module.exports = { draw, KEYS };
