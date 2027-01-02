'use strict';
/*
 * pagetabs.js - the pages with the picture of the HUD on the left: "Arrows", "Rows", "Fuel", "Blind spot", "Lane", "Doors, belts", "Tachometer" (pagetacho.js) and "Extra"; over the picture the buttons for the pages of the same tab. All the settings of a
 * page are on it at once; one that does nothing now (a gauge's length with the fuel level off) is pale.
 */
const D = require('./draw');
const hud = require('./hudview');
const { t } = require('./kit/i18n');
const color = require('./pagecolor');
const { tr } = require('./request');

const C = D.C, PX = 676, PW = 900, CW = 410, FW = 200, C1 = PX + 18, C2 = PX + PW - 18 - CW;

/* the same on every tab: the whole HUD with everything in its place, a turn to the left, a car in both blind spots */
function picture(cv, p, o) {
    const list = p.siblings();
    D.panel(cv, 24, 44, 640, 468, list.length > 1 ? '' : tr('On the HUD', 'Вид на HUD'));
    if (list.length > 1) list.forEach((q, i) => {
        const x = 36 + i * 207, on = q[0] === p.state.tab, k = 'page:' + q[0];
        cv.roundRect(x, 52, 202, 42, 6, on ? '#c9252b' : p.on(k) ? C.sel : '#171b22');
        cv.strokeRoundRect(x, 52, 202, 42, 6, p.on(k) ? 2.5 : 1.2, p.on(k) ? '#ffffff' : on ? '#c9252b' : [255, 255, 255, 90]);
        D.text(cv, q[1](), x + 101, 81, 23, '#ffffff', { a: 'center', max: 186 });
        cv.target(x, 52, 202, 42, () => p.page(q[0]), k, 6);
    });
    hud.draw(cv, { x: 36, y: 100, w: 616, h: 338 }, p.app(), Object.assign({ left: true, right: false, marks: true }, o));
    D.pill(cv, 36, 448, 616, 54, p.menu.showText(), p.menu.isShown() || p.on('show'));
    cv.target(36, 448, 616, 54, () => p.menu.toggle(), 'show', 27);
}
/* pale where the setting does nothing now */
function pale(cv, p, key, fn) {
    const on = p.shown(key);
    if (!on) cv.alpha(0.35);
    fn(on);
    if (!on) cv.alpha(1);
}
function step(cv, p, key, x, y, w, on) {
    const n = p.number(key), mid = p.listed(key), foc = p.on(key + '-1') ? -1 : p.on(key + '1') ? 1 : p.on(key) ? 'mid' : 0;
    const bw = D.stepper(cv, x, y, w, 44, n.value, n.unit, foc);
    if (!on) return;
    cv.target(x, y, bw, 44, () => p.step(key, -1), key + '-1', 6);
    // the number itself opens the list; the controller goes there only where "Auto" is in it
    if (mid) cv.target(x + bw, y, w - 2 * bw, 44, () => p.choose(key), key, 6); else p.tap(x + bw, y, w - 2 * bw, 44, () => p.choose(key));
    cv.target(x + w - bw, y, bw, 44, () => p.step(key, 1), key + '1', 6);
}
function pick(cv, p, key, x, y, w, on) {
    D.field(cv, { x, y, w, h: 44, value: w > 300 ? p.name(key) : p.short(key), on: p.on(key) });
    if (on) cv.target(x, y, w, 44, () => p.choose(key), key, 6);
}
/* a column: a label and its setting in each row; labels: other words than the setting's own */
function column(cv, p, x, y, dy, keys, labels) {
    keys.forEach((key, i) => pale(cv, p, key, (on) => {
        const yy = y + i * dy, s = p.item(key), w = s.type === 'bool' ? CW - 80 : CW - FW - 12;
        if (i) cv.fillRect(x, yy - (dy - 44) / 2, CW, 1, C.line);
        D.text(cv, (labels && labels[key]) || p.label(key), x, yy + 31, 24, C.text, { max: w });
        if (s.type === 'bool') {
            D.toggle(cv, x + CW - 64, yy + 5, !!p.get(key));
            if (on) cv.target(x - 8, yy - 2, CW + 16, 48, () => p.flip(key), key, 6);
        } else if (s.type === 'number') step(cv, p, key, x + CW - FW, yy, FW, on);
        else pick(cv, p, key, x + CW - FW, yy, FW, on);
    }));
}
/* the ready colours, all in sight, and one's own behind them; body(x, y, name, colour) puts what is coloured into a field */
function swatches(cv, p, key, x, y, w, dx, body, off) {
    const names = color.READY[key], app = p.app(), v = p.get(key);
    const field = (k, xx, ww, on) => {
        cv.roundRect(xx, y, ww, 44, 6, p.on(k) ? C.sel : on ? '#3a4250' : C.box);
        cv.strokeRoundRect(xx, y, ww, 44, 6, on ? 2.5 : 1, on ? '#ffffff' : [255, 255, 255, 48]);
    };
    names.forEach((name, i) => {
        const xx = x + i * dx, k = key + ':' + name;
        field(k, xx, w, v === name);
        body(xx + w / 2, y + 22, name, hud.colorOf(name, app));
        if (!off) cv.target(xx, y, w, 44, () => color.choose(p, key, name), k, 6);
    });
    const k = key + ':own', bx = x + names.length * dx + 8, bw = C1 + PW - 36 - bx;
    field(k, bx, bw, color.isOwn(key, v));
    cv.roundRect(bx + 12, y + 9, 54, 26, 5, hud.colorOf(color.ownOf(p, key), app));
    D.text(cv, color.label(), bx + 80, y + 31, 24, C.text, { max: bw - 116 });
    D.chevron(cv, bx + bw - 18, y + 22, 1, p.on(k) ? '#ffffff' : C.dim, 7);
    if (!off) cv.target(bx, y, bw, 44, () => p.own(key, k), k, 6);
}
const arrowAt = (cv, x, y, s, d, c) => { const len = Math.round(s * 0.55) + Math.round(s * 0.5); hud.arrow(cv, { x: 0, y: 0, k: 1 }, x + d * len / 2, y, s, d, c); };
/* a page's own switch in the corner of its panel */
function corner(cv, p, key, label) {
    D.text(cv, label, 1480, 86, 24, C.dim, { a: 'right' });
    D.toggle(cv, 1494, 62, !!p.get(key));
    cv.target(1300, 54, 266, 50, () => p.flip(key), key, 6);
}
/* a look to choose, drawn in a dark window: body(window) */
function tile(cv, p, key, value, x, y, w, h, name, on, body) {
    const sel = p.get(key) === value, k = key + ':' + value, win = { x: x + 8, y: y + 8, w: w - 16, h: h - 46 };
    cv.roundRect(x, y, w, h, 6, p.on(k) ? C.sel : sel ? '#3a4250' : C.box);
    cv.strokeRoundRect(x, y, w, h, 6, sel ? 2.5 : 1.2, sel ? '#ffffff' : C.edge);
    cv.roundRect(win.x, win.y, win.w, win.h, 4, '#05070a');
    body(win);
    D.text(cv, name, x + w / 2, y + h - 12, 22, sel ? '#ffffff' : '#c3cad4', { a: 'center', max: w - 20 });
    if (on) cv.target(x, y, w, h, () => p.set(key, value), k, 6);
}
const textColors = (cv, p, key, y0, on) => swatches(cv, p, key, C1 + 140, y0, 52, 56, (x, y, name, c) => {
    if (name === 'arrows') { arrowAt(cv, x - 11, y, 17, -1, c); arrowAt(cv, x + 11, y, 17, 1, c); } else D.text(cv, '12', x, y + 9, 26, c, { a: 'center', bold: true });
}, on === false);
const rule = (cv, y) => cv.fillRect(C1, y, PW - 36, 1, C.line);

/* the names too long for a narrow field; the list has them in full */
const SHORT = { cabin: ['Cabin', 'Салон'], temp: ['Outside', 'Снаружи'], range: ['Range: total', 'Запас: общий'], petrol: ['Range: fuel', 'Запас: топливо'], electric: ['Range: electric', 'Запас: электро'],
    average: ['Average', 'Расход'], litres: ['In the tank', 'В баке'], soc: ['Battery', 'Батарея'], aux: ['12 V', '12 В'], frost: ['Snowflake', 'Снежинка'] };

function arrows(cv, p) {
    picture(cv, p);
    D.panel(cv, PX, 44, PW, 468, tr('Arrows', 'Стрелки'));
    D.text(cv, p.label('color'), C1, 132, 24, C.text, { max: 72 });
    swatches(cv, p, 'color', C1 + 80, 102, 70, 79.3, (x, y, name, c) => arrowAt(cv, x, y, 27, -1, c));
    rule(cv, 164);
    column(cv, p, C1, 184, 78, ['up', 'shift', 'gap', 'scale'], { gap: tr('Distance', 'Расстояние') });
    column(cv, p, C2, 184, 78, ['brightness', 'ghost', 'ghost_brightness', 'clear'], { ghost_brightness: tr('Its brightness', 'Её яркость') });
}

function middle(cv, p) {
    picture(cv, p);
    D.panel(cv, PX, 44, PW, 468, tr('Between the arrows', 'Между стрелками'));
    D.text(cv, tr('Size', 'Размер'), C1 + 539, 88, 21, C.dim, { a: 'center' });
    D.text(cv, tr('Brightness', 'Яркость'), C1 + 761, 88, 21, C.dim, { a: 'center' });
    [['top', 'top_scale', 'top_brightness'], ['bottom', 'bottom_scale', 'bottom_brightness']].forEach((k, i) => {
        const y = 100 + i * 54;
        D.text(cv, p.label(k[0]), C1, y + 31, 24, C.text, { max: 172 });
        const name = SHORT[p.get(k[0])];
        D.field(cv, { x: C1 + 180, y, w: 240, h: 44, value: name ? tr(name[0], name[1]) : p.name(k[0]), on: p.on(k[0]) });
        cv.target(C1 + 180, y, 240, 44, () => p.choose(k[0]), k[0], 6);
        step(cv, p, k[1], C1 + 436, y, 206, true);
        step(cv, p, k[2], C1 + 658, y, 206, true);
    });
    rule(cv, 206);
    D.text(cv, p.label('text_color'), C1, 248, 24, C.text, { max: 132 });
    textColors(cv, p, 'text_color', 217);
    rule(cv, 272);
    column(cv, p, C1, 284, 56, ['layout', 'text_level', 'middle_when']);
    column(cv, p, C2, 284, 56, ['range_icon', 'frost', 'hold', 'fuel_room']);
}

const LOOK_PAGES = [['marks', 'ticks', 'tank', 'marks_bare', 'ticks_bare', 'bare'], ['needle', 'dot', 'scale', 'frame', 'blocks', 'pointer']];
/* < name 1 / 2 >: one field, a press turns the page */
function pager(cv, p, key, x, y, w, name, page, pages, run) {
    const on = p.on(key), c = (more) => (more || on ? '#ffffff' : C.dim);
    cv.roundRect(x, y, w, 42, 6, on ? C.sel : C.box);
    cv.strokeRoundRect(x, y, w, 42, 6, on ? 2.5 : 1, on ? '#ffffff' : [255, 255, 255, 48]);
    D.chevron(cv, x + 24, y + 21, -1, c(page > 0), 8);
    D.chevron(cv, x + w - 24, y + 21, 1, c(page < pages - 1), 8);
    D.text(cv, name + ' ' + (page + 1) + ' / ' + pages, x + w / 2, y + 29, 23, '#ffffff', { a: 'center' });
    cv.target(x, y, w, 42, run, key, 6);
}
function fuel(cv, p) {
    picture(cv, p);
    D.panel(cv, PX, 44, PW, 468, tr('Fuel level', 'Уровень топлива'));
    corner(cv, p, 'fuel', tr('Show it', 'Показывать'));
    const app = p.app();
    // two pages of looks, under each with numbers the same without them; at first the one with the chosen look
    const at = LOOK_PAGES.findIndex((l) => l.indexOf(p.get('fuel_look')) >= 0), page = LOOK_PAGES[p.state.looks] ? p.state.looks : Math.max(0, at), all = p.values('fuel_look');
    pager(cv, p, 'looks', C1 + 292, 54, 280, tr('Looks', 'Виды'), page, LOOK_PAGES.length, () => p.look((page + 1) % LOOK_PAGES.length));
    pale(cv, p, 'fuel_look', (on) => LOOK_PAGES[page].map((id) => all.find((v) => v[0] === id)).forEach((v, i) => tile(cv, p, 'fuel_look', v[0], C1 + (i % 3) * 292, 104 + (i > 2 ? 134 : 0), 280, 124, t(v[1]), on,
        (b) => hud.gauge(cv, { x: b.x + 32, y: b.y + 7, w: b.w - 64, h: b.h - 14 }, app, v[0]))));
    ['fuel_long', 'fuel_thick', 'fuel_brightness', 'tank'].forEach((key, i) => pale(cv, p, key, (on) => {
        const x = C1 + i * 219;
        cv.roundRect(x, 378, 207, 118, 6, [255, 255, 255, 8]);
        D.text(cv, p.label(key), x + 16, 412, 24, C.text, { max: 180 });
        step(cv, p, key, x + 10, 434, 187, on);
    }));
}

/* the marks on their cards: shape, width, height */
const MARKS = { triangle: [1, 46, 41], bar: [0, 9, 50], car: [2, 28, 58] };
function blind(cv, p) {
    picture(cv, p);
    D.panel(cv, PX, 44, PW, 468, tr('Blind spot', 'Слепая зона'));
    corner(cv, p, 'blind', p.label('blind'));
    const app = p.app(), green = hud.colorOf('arrows', app);
    pale(cv, p, 'blind_look', (on) => p.values('blind_look').forEach((v, i) => tile(cv, p, 'blind_look', v[0], C1 + i * 292, 104, 280, 112, t(v[1]), on, (b) => {
        const cx = b.x + b.w / 2, cy = b.y + b.h / 2, m = MARKS[v[0]];
        arrowAt(cv, cx - 34, cy, 38, 1, green);
        hud.mark(cv, { x: 0, y: 0, k: 1 }, cx + 32, cy, m[1], m[2], m[0], hud.AMBER);
    })));
    const free = p.get('blind_place') === 'free';
    column(cv, p, C1, 230, 56, ['blind_place'].concat(free ? ['blind_high', 'blind_side'] : ['blind_up', 'blind_shift'], 'blind_alert', p.get('blind_alert') === 'flash' ? 'blind_flash' : []));
    column(cv, p, C2, 230, 56, [free ? 'blind_apart' : 'blind_wide', 'blind_scale', 'blind_brightness', 'blind_clear']);
}

/* the cluster's green lane sign: when it is there, in two windows, and where. BMW's speed limit in the picture only shows the place under it */
function lane(cv, p) {
    picture(cv, p);
    D.panel(cv, PX, 44, PW, 468, tr('Lane keeping', 'Удержание в полосе'));
    corner(cv, p, 'lane', tr('Show it', 'Показывать'));
    const bg = '#05070a', words = (b, x, s) => D.text(cv, s, x, b.y + b.h - 4, 16, C.dim, { a: 'center' });
    const flashing = (b, x, dx, y, s) => [0, 1, 2].forEach((n) => hud.laneSign(cv, x + (n - 1) * dx, y, s, n === 1 ? 0.25 : 1, bg));
    pale(cv, p, 'lane_when', (on) => p.values('lane_when').forEach((v, i) => tile(cv, p, 'lane_when', v[0], C1 + i * 438, 104, 426, 148, t(v[1]), on, (b) => {
        const y = b.y + b.h / 2 - 7;
        if (i) { flashing(b, b.x + b.w / 2, 88, y, 66); words(b, b.x + b.w / 2, tr('flashes', 'мигает')); return; }
        hud.laneSign(cv, b.x + 92, y, 66, 1, bg); words(b, b.x + 92, tr('lit', 'горит'));
        flashing(b, b.x + 278, 76, y, 60); words(b, b.x + 278, tr('and flashes', 'и мигает'));
    })));
    column(cv, p, C1, 270, 60, ['lane_up', 'lane_shift', 'lane_scale']);
    column(cv, p, C2, 270, 60, ['lane_brightness', 'lane_clear']);
}

/* the open doors, bonnet and boot, and the belts: what they look like, and where. What the car does not tell yet is said so */
function doors(cv, p) {
    picture(cv, p);
    D.panel(cv, PX, 44, PW, 468, tr('Doors and belts', 'Двери и ремни'));
    D.text(cv, tr('Bonnet, boot, belts: the car\'s signal is still looked for', 'Капот, багажник, ремни: сигнал машины ещё ищем'), PX + PW - 18, 84, 20, C.dim, { a: 'right', max: 600 });
    [['doors', C1, tr('Doors, bonnet, boot', 'Двери, капот, багажник')], ['belts', C2, tr('Belts', 'Ремни')]].forEach((g) => {
        const x = g[1];
        D.text(cv, g[2], x, 126, 25, C.text, { bold: true, max: CW - 80 });
        D.toggle(cv, x + CW - 64, 100, !!p.get(g[0]));
        cv.target(x - 8, 96, CW + 16, 42, () => p.flip(g[0]), g[0], 6);
        column(cv, p, x, 268, 49, ['up', 'shift', 'scale', 'brightness', 'clear'].map((k) => g[0] + '_' + k));
    });
    // two looks of the car: a door, the bonnet and the boot in each. The third is chosen in "Settings" only (the owner, 2027-01-02)
    pale(cv, p, 'doors_look', (on) => p.values('doors_look').filter((v) => v[0] !== 'line').forEach((v, i) => tile(cv, p, 'doors_look', v[0], C1 + i * 208, 142, 202, 118, t(v[1]), on, (b) => {
        [['FL'], ['hood'], ['boot']].forEach((q, n) => hud.carSign(cv, b.x + b.w / 2 + (n - 1) * 58 + (n ? 4 : 0), b.y + b.h / 2, 66, q, 1, '#05070a', v[0]));
    })));
    pale(cv, p, 'belts_up', () => {
        cv.roundRect(C2, 142, CW, 118, 6, '#05070a');
        cv.strokeRoundRect(C2, 142, CW, 118, 6, 1.2, C.edge);
        [[[true, false], tr('driver', 'водитель')], [[false, true], tr('passenger', 'пассажир')], [[true, true], tr('both', 'оба')]].forEach((q, i) => {
            const mid = C2 + CW / 2 + (i - 1) * 134;
            hud.beltSign(cv, mid, 192, 76, q[0], 1, '#05070a');
            D.text(cv, q[1], mid, 254, 16, C.dim, { a: 'center' });
        });
    });
}

/* four places, how the group looks and where it is; what stands there is in the picture */
function extra(cv, p) {
    picture(cv, p);
    D.panel(cv, PX, 44, PW, 468, tr('Extra', 'Дополнительно'));
    D.text(cv, tr('Show it', 'Показывать'), 1262, 86, 24, C.dim, { a: 'right' });
    pale(cv, p, 'extra_when', (on) => pick(cv, p, 'extra_when', 1276, 56, FW, on));
    D.toggle(cv, 1494, 62, !!p.get('extra_on'));
    cv.target(1486, 54, 80, 50, () => p.flip('extra_on'), 'extra_on', 6);
    ['extra_1', 'extra_2', 'extra_3', 'extra_4'].forEach((key, i) => pale(cv, p, key, (on) => {
        const x = C1 + i * 219;
        const short = SHORT[p.get(key)];
        D.field(cv, { x, y: 106, w: 207, h: 48, value: short ? tr(short[0], short[1]) : p.name(key), on: p.on(key), none: p.get(key) === 'off', size: 23 });
        if (on) cv.target(x, 106, 207, 48, () => p.choose(key), key, 6);
    }));
    pale(cv, p, 'extra_color', (on) => {
        D.text(cv, p.label('extra_color'), C1, 200, 24, C.text, { max: 132 });
        textColors(cv, p, 'extra_color', 169, on);
    });
    rule(cv, 224);
    const marks = p.get('extra_marks'), words = marks === 'words', plain = marks === 'none';
    column(cv, p, C1, 234, 55, ['extra_layout', 'extra_marks', 'extra_scale', 'extra_up', 'extra_shift'], { extra_scale: tr('Size of values', 'Размер значений') });
    column(cv, p, C2, 234, 55, ['extra_room', 'extra_mark_scale'].concat(plain ? [] : words ? 'extra_word_brightness' : 'extra_icon_brightness', 'extra_brightness', 'extra_clear'),
        { extra_room: tr('Distance', 'Расстояние'), extra_brightness: plain ? p.label('extra_brightness') : tr('Value brightness', 'Яркость значений'), extra_mark_scale: words ? tr('Size of words', 'Размер подписей') : tr('Size of icons', 'Размер значков') });
}

const tacho = require('./pagetacho')({ picture, corner, pale, tile, column, PX, PW, C1, C2 });

module.exports = { extra, arrows, middle, fuel, blind, lane, doors, tacho };
