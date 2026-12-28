'use strict';
/*
 * pagemodes.js - the "Modes" page: a scale of 0-120 km/h with the car's speed on it, the two speeds the mode changes at (each a
 * flag: pressed, the knob or its two arrows move it), and under it the two modes, the delay and two switches.
 */
const D = require('./draw');
const { tr, nameOf, statusLines } = require('./view');

const C = D.C, X0 = 66, X1 = 1524, TOP_KMH = 120, Y = 196, H = 84, SK = 22, FY = Y + H + 42, FH = 50;
const px = (v) => X0 + (X1 - X0) * Math.max(0, Math.min(TOP_KMH, v)) / TOP_KMH;

/* where the two flags stand: beside their speed, moved in from the edges and out of each other's way */
function flags(down, up, edit) {
    const w = (k) => (edit === k ? 270 : 172), wd = w('down'), wu = w('up'), L = 42, R = 1558, gap = 10;
    let dx = Math.max(L, px(down) - 13 - wd), ux = Math.min(R - wu, px(up) - 13);
    if (ux < dx + wd + gap) { ux = Math.min(R - wu, dx + wd + gap); dx = Math.min(dx, ux - gap - wd); }
    return { down: { x: dx, w: wd }, up: { x: ux, w: wu } };
}

/* p: the pages' helpers (pages.js); edit: { key, v } while a flag is moved */
function draw(cv, p, edit) {
    const st = p.status(), low = p.get('low'), high = p.get('high');
    const up = edit && edit.key === 'up' ? edit.v : p.get('up'), down = Math.min(edit && edit.key === 'down' ? edit.v : p.get('down'), up);
    D.panel(cv, 24, 44, 1552, 356, tr('Mode by speed', 'Режим по скорости'));
    // what the car is in now, or what is waited for
    if (st.on && st.state >= 10 && st.mode !== undefined && !st.missing) {
        const c = st.mode === low ? C.light : st.mode === high ? C.redText : C.text;
        const s = nameOf(st.mode), w = D.text(cv, s, 1558, 86, 27, c, { a: 'right', bold: true });
        D.text(cv, st.manual ? tr('Your choice, left alone:', 'Ваш выбор, не трогает:') : tr('Now:', 'Сейчас:'), 1558 - w - 12, 86, 25, C.dim, { a: 'right' });
    } else D.text(cv, statusLines(st)[0], 1558, 86, 25, C.dim, { a: 'right', max: 1000 });
    const speed = st.speed === null || st.speed === undefined ? null : st.speed;
    for (let v = 0; v < TOP_KMH; v += 2.5) {
        const a = px(v) + 1.5, b = px(v + 2.5) - 2.5, c = v < down ? [129, 196, 255] : v < up ? [38, 115, 181] : [231, 34, 46];
        cv.quad([[a + SK / 2, Y], [b + SK / 2, Y], [b - SK / 2, Y + H], [a - SK / 2, Y + H]], c.concat(speed !== null && v < speed ? 255 : 62));
    }
    const m = px(speed || 0), nx = Math.max(150, Math.min(1430, m + 14));
    if (speed !== null) cv.quad([[m + 13, Y - 14], [m + 21, Y - 14], [m - 13, Y + H + 14], [m - 21, Y + H + 14]], '#ffffff');
    const big = speed === null ? '--' : String(speed), nw = cv.textWidth(big, 88, { font: 'num', literal: true });
    D.text(cv, big, nx - nw / 2 - 20, Y - 26, 88, C.text, { font: 'num' });
    D.text(cv, tr('km/h', 'км/ч'), nx + nw / 2 - 10, Y - 26, 27, C.dim);
    for (let v = 0; v <= TOP_KMH; v += 20) if (Math.abs(v - up) > 6 && Math.abs(v - down) > 6) D.text(cv, v, px(v) - 9, Y + H + 34, 22, C.dim, { a: 'center' });
    const F = flags(down, up, edit && edit.key), marks = [];
    [['down', down, tr('Down', 'Вниз')], ['up', up, tr('Up', 'Вверх')]].forEach((q) => {
        const f = F[q[0]], x = px(q[1]) - 13, on = edit ? edit.key === q[0] : p.on(q[0]), arrows = !!edit && on;
        // the stick, straight down or, where the flag had to give way, on to its nearest corner
        const to = Math.max(f.x + 8, Math.min(f.x + f.w - 8, x));
        cv.line(x, Y + H + 4, x, Y + H + 22, 3, '#ffffff');
        cv.line(x, Y + H + 22, to, FY, 3, '#ffffff');
        cv.roundRect(f.x, FY, f.w, FH, 6, on ? C.sel : '#20262f');
        cv.strokeRoundRect(f.x, FY, f.w, FH, 6, on ? 3 : 1.5, on ? '#ffffff' : [255, 255, 255, 96]);
        const lw = cv.textWidth(q[2], 25, { literal: true }) + 9, vw = cv.textWidth(String(q[1]), 28, { font: 'bold', literal: true }), tx = f.x + (f.w - lw - vw) / 2;
        D.text(cv, q[2], tx, FY + 34, 25);
        D.text(cv, q[1], tx + lw, FY + 35, 28, C.text, { bold: true });
        if (arrows) { D.chevron(cv, f.x + 26, FY + FH / 2, -1, '#ffffff', 9); D.chevron(cv, f.x + f.w - 26, FY + FH / 2, 1, '#ffffff', 9); }
        marks.push({ key: q[0], x: f.x, y: FY, w: f.w, h: FH });
    });
    // the two modes at the ends of the scale, where there is room beside the flags
    const name = (m2, room, x, c, a) => {
        const w = cv.textWidth(nameOf(m2), 40, { font: 'bold', literal: true });
        if (room >= Math.min(w, w * 0.72)) D.text(cv, nameOf(m2), x, FY + 38, 40, c, { a, bold: true, max: room });
    };
    name(low, Math.min(F.down.x, F.up.x) - 16 - 42, 42, C.light, 'left');
    name(high, 1558 - Math.max(F.down.x + F.down.w, F.up.x + F.up.w) - 16, 1558, C.redText, 'right');
    const mid = (px(down) + px(up)) / 2;
    if (edit && Math.abs(mid - nx) > 330) D.text(cv, tr('the mode does not change here', 'здесь режим не меняется'), Math.max(200, mid), Y - 18, 22, C.dim, { a: 'center' });
    // the strip below
    const BY = 412, BH = 100;
    [['low', 24, C.light, tr('At low speed', 'На низкой скорости')], ['high', 376, C.red, tr('At high speed', 'На высокой скорости')]].forEach((q) => {
        const on = !edit && p.on(q[0]);
        D.frame(cv, q[1], BY, 340, BH, on);
        cv.fillRect(q[1] + 3, BY + 8, 5, BH - 16, q[2]);
        D.text(cv, q[3], q[1] + 22, BY + 35, 20, on ? '#ffffff' : C.dim);
        D.text(cv, nameOf(p.get(q[0])), q[1] + 22, BY + 76, 31, C.text, { bold: true, max: 270 });
        D.chevron(cv, q[1] + 314, BY + 64, 1, on ? '#ffffff' : C.dim, 9);
        if (!edit) cv.target(q[1], BY, 340, BH, () => p.choose(q[0]), q[0], 6);
    });
    D.box(cv, 728, BY, 300, BH);
    D.text(cv, tr('Delay', 'Задержка'), 746, BY + 35, 20, C.dim);
    const dw = D.text(cv, p.number('delay'), 746, BY + 78, 36, C.text, { bold: true });
    D.text(cv, tr('s', 'с'), 746 + dw + 7, BY + 78, 22, C.dim);
    [-1, 1].forEach((d) => {
        const x = d < 0 ? 870 : 948, on = !edit && p.on('delay' + d);
        cv.roundRect(x, BY + 26, 66, 48, 24, on ? C.sel : [255, 255, 255, 20]);
        cv.strokeRoundRect(x, BY + 26, 66, 48, 24, on ? 2.5 : 1.5, on ? '#ffffff' : [255, 255, 255, 80]);
        D.sign(cv, x + 33, BY + 50, d > 0, C.text);
        if (!edit) cv.target(x - 4, BY + 14, 74, 72, () => p.step('delay', d), 'delay' + d, 24);
    });
    [['manual', 1040, tr('Manual choice', 'Ручной выбор'), tr('wins', 'главнее')], ['atStart', 1314, tr('Set mode', 'Ставить режим'), tr('at start', 'при старте')]].forEach((q) => {
        D.box(cv, q[1], BY, 262, BH);
        D.text(cv, q[2], q[1] + 18, BY + 44, 23, C.text, { max: 160 });
        D.text(cv, q[3], q[1] + 18, BY + 72, 23, C.text, { max: 160 });
        D.toggle(cv, q[1] + 182, BY + 33, !!p.get(q[0]));
        if (!edit) cv.target(q[1], BY, 262, BH, () => p.flip(q[0]), q[0], 6);
    });
    if (!edit) marks.forEach((k) => cv.target(k.x, k.y - 8, k.w, k.h + 14, () => p.sheet(moveSheet(p, k.key)), k.key, 8));
    return marks;
}

/* a flag being moved: the knob or a tap on its arrows; pressed (or a tap elsewhere) it is left there and saved */
function moveSheet(p, key) {
    const edit = { key, v: p.get(key) }, was = edit.v;
    const go = (d) => {
        // the lower speed stays under the upper one
        const all = p.values(key).map((v) => v[0]).filter((v) => (key === 'up' ? v > p.get('down') : v < p.get('up')) || v === was);
        const i = all.indexOf(edit.v);
        edit.v = all[Math.max(0, Math.min(all.length - 1, i + d))];
        return null;
    };
    return {
        draw(cv, th) {
            cv.clear(th.bg);
            const m = draw(cv, p, edit).find((q) => q.key === key), half = m.w / 2;
            return [{ x: m.x - 30, y: m.y - 24, w: half + 30, h: 90, act: () => go(-1) }, { x: m.x + half, y: m.y - 24, w: half + 30, h: 90, act: () => go(1) },
                { x: 0, y: 38, w: 1600, h: 540, act: () => 'close' }];
        },
        move: go, press: () => 'close', back: () => 'close',
        onClose() { if (edit.v !== was) p.set(key, edit.v); },
    };
}

module.exports = { draw, moveSheet, flags, px };
