'use strict';
/*
 * pagecolor.js - a colour of one's own: which ready colours a row offers, and the sheet with two strips (hue, saturation) that the
 * "Own" button behind them opens. The colour is saved in the setting itself as "h<hue>s<saturation, tenths>" (config.js ownColor); a colour that
 * is no longer among the ready ones stays as it was saved and is shown as the own one. Each row keeps its last own colour (own_...).
 */
const D = require('./draw');
const hud = require('./hudview');
const config = require('./config');
const { tr } = require('./request');

const C = D.C;
const ARROWS = ['green', 'white', 'yellow', 'orange', 'blue'], TEXT = ['white', 'gray', 'arrows', 'yellow', 'orange', 'blue'];
const READY = { color: ARROWS, text_color: TEXT, extra_color: TEXT };
const HUES = 360 / config.HUE_STEP, SATS = 10;

const isOwn = (key, v) => READY[key].indexOf(v) < 0;
/* the colour on the "Own" button: the one in use, else the last one that was */
const ownOf = (p, key) => (isOwn(key, p.get(key)) ? p.get(key) : p.get('own_' + key));
const label = () => tr('Own', 'Свой');

/* the cells { h, s } nearest to a colour, 0-255 */
function cellsOf(rgb) {
    const max = Math.max.apply(null, rgb), d = max - Math.min.apply(null, rgb);
    if (!d) return { h: 0, s: 1 };
    const h = rgb[0] === max ? (rgb[1] - rgb[2]) / d : rgb[1] === max ? 2 + (rgb[2] - rgb[0]) / d : 4 + (rgb[0] - rgb[1]) / d;
    return { h: Math.round((h * 60 + 360) / config.HUE_STEP) % HUES, s: Math.max(1, Math.round(SATS * d / max)) };
}
const nameOf = (h, s) => 'h' + h * config.HUE_STEP + 's' + s;

/* a ready colour chosen: an own one before it stays on its button */
function choose(p, key, v) {
    const was = p.get(key);
    if (isOwn(key, v)) p.set('own_' + key, v); else if (isOwn(key, was)) p.set('own_' + key, was);
    p.set(key, v);
}

/* what the colour is for, in a dark window */
function sample(cv, key, app, x, y, w, h) {
    const arrows = hud.colorOf('arrows', app), cx = x + w / 2, my = y + h / 2;
    cv.roundRect(x, y, w, h, 8, '#05070a');
    cv.strokeRoundRect(x, y, w, h, 8, 1.2, C.edge);
    const put = (s, dy, size, c) => D.text(cv, s, cx, my + dy, size, c, { a: 'center', bold: true });
    if (key === 'extra_color') { put('+9 °C', -14, 56, hud.colorOf(app.extra_color, app)); put('92 °C', 62, 56, hud.colorOf(app.extra_color, app)); return; }
    const text = hud.colorOf(app.text_color, app), t = { x: 0, y: 0, k: 1 };
    hud.arrow(cv, t, x + 26, my, 84, -1, arrows);
    hud.arrow(cv, t, x + w - 26, my, 84, 1, [69, 73, 78]);
    put('14:46', -8, 48, text);
    put('430', 46, 40, text);
}

/* the sheet; done(value) once it is closed with a colour chosen. o: { by (opened with the controller), touchX() (where the finger came down, page px) } */
function sheet(p, key, o, done) {
    const first = ownOf(p, key), app = p.app(), at = cellsOf(hud.colorOf(first, app));
    let h = at.h, s = at.s, moved = false, row = 0, chosen = false;
    const X = 560, W = 1000, BW = 64, SX = X + BW + 14, SW = W - 2 * (BW + 14);
    const now = () => (moved ? nameOf(h, s) : first);
    const turn = (which, d) => { moved = true; if (which) s = Math.max(1, Math.min(SATS, s + d)); else h = (h + d + HUES) % HUES; };
    const css = (a, b) => hud.colorOf(nameOf(a, b), app);
    const sh = {
        controller: !!o.by,
        draw(cv, th) {
            const out = [], add = (x, y, w, hh, act) => out.push({ x, y, w, h: hh, act: () => { sh.controller = false; return act(); } });
            cv.clear(th.bg);
            D.text(cv, tr('Own colour', 'Свой цвет') + ': ' + (key === 'color' ? tr('arrows', 'стрелки') : key === 'text_color' ? tr('between the arrows', 'между стрелками') : tr('extra', 'дополнительно')), 44, 86, 32, C.text, { bold: true, max: 1300 });
            D.pill(cv, 1410, 54, 150, 46, tr('Back', 'Назад'), false);
            add(1400, 48, 170, 58, () => 'close');
            sample(cv, key, Object.assign({}, app, { [key]: now() }), 44, 116, 470, 380);
            const strip = (which, y, name, n, pos, col) => {
                const x0 = SX, w = SW / n, foc = sh.controller && row === which, cx = x0 + (pos + 0.5) * w, hw = Math.max(w, 22) / 2 + 5;
                D.text(cv, name, X, y - 14, 26, C.text);
                [-1, 1].forEach((d) => {
                    const bx = d < 0 ? X : X + W - BW;
                    D.frame(cv, bx, y, BW, 74, false);
                    D.sign(cv, bx + BW / 2, y + 37, d > 0, C.text, 11);
                    add(bx, y, BW, 74, () => { row = which; turn(which, d); });
                });
                for (let i = 0; i < n; i++) cv.fillRect(x0 + i * w, y + 6, w + (i < n - 1 ? 0.6 : 0), 62, col(i));
                if (foc) cv.strokeRoundRect(cx - hw - 4, y - 6, hw * 2 + 8, 86, 8, 4, C.red);
                cv.strokeRoundRect(cx - hw, y - 2, hw * 2, 78, 6, 4, '#ffffff');
                add(x0, y, SW, 74, () => { const i = Math.floor((o.touchX() - x0) / w); row = which; turn(which, Math.max(0, Math.min(n - 1, i)) - pos); });
            };
            strip(0, 152, tr('Hue', 'Оттенок'), HUES, h, (i) => css(i, SATS));
            strip(1, 288, tr('Saturation', 'Насыщенность'), SATS, s - 1, (i) => css(h, i + 1));
            D.pill(cv, X + W - 300, 432, 300, 58, tr('Choose', 'Выбрать'), false);
            add(X + W - 300, 432, 300, 58, () => { chosen = true; return 'close'; });
            return out;
        },
        /* the knob: along the hue; pressed, along the saturation; pressed again, chosen. Left: a step back */
        move(d) { sh.controller = true; turn(row, d); },
        press() { sh.controller = true; if (row === 0) { row = 1; return undefined; } chosen = true; return 'close'; },
        back() { if (sh.controller && row === 1) { row = 0; return undefined; } return 'close'; },
        onClose() { if (chosen) done(now()); },
    };
    return sh;
}

module.exports = { READY, isOwn, ownOf, label, choose, sheet, cellsOf, nameOf };
