'use strict';
/*
 * pagelog.js - the section "Log" of the Settings page: the newest lines of the app's log or its last start (applog.js, read when the page or one of them
 * is opened), and the log as QR codes for a phone's camera (the kit's qrlog.js, as qrpage.js).
 */
const D = require('./draw');
const applog = require('./applog');
const view = require('./view');
const { tr } = view, nameOf = view.nameOf || String;                 // iDrive Buttons has no modes

const C = D.C, ROWS = 8, RH = 42, Y0 = 102, X = 428, W = 1148;
const SIZES = [['large', () => tr('large', 'большой')], ['medium', () => tr('medium', 'средний')], ['small', () => tr('small', 'маленький')]];

/* a row of applog.rows() -> { day } | { time, msg, bad, more } */
function parseRow(s) {
    const m = /^(\d\d:\d\d:\d\d) (! )?(.*)$/.exec(s);
    if (m) return { time: m[1], bad: !!m[2], msg: m[3] };
    if (/^ {6}/.test(s)) return { more: true, msg: s.trim() };
    return /^\d\d\.\d\d/.test(s) ? { day: s } : { msg: s };
}
/* the lines fit here longer than in the car's menu: what applog.js cut in two is one again, if it is not too long; a day at the
 * very top stands in the title */
function join(rows) {
    const out = [];
    rows.forEach((r) => {
        const l = out[out.length - 1];
        if (r.more && l && l.time && l.msg.length + r.msg.length < 112) l.msg += ' ' + r.msg; else out.push(r);
    });
    return out;
}
/* the dot before a line: what the car took, a choice by hand, the start of a drive, a fault */
function dot(r, low, high) {
    if (r.bad) return C.red;
    const took = /^(?:the car reports (.*) after|Машина включила (.*), попыток)/.exec(r.msg);
    if (took) return (took[1] || took[2]) === nameOf(high) ? C.red : (took[1] || took[2]) === nameOf(low) ? C.light : C.text;
    if (/^(manual choice|Режим выбран вручную)/.test(r.msg)) return C.warn;
    if (/^(drive cycle|Начало поездки|Поездка уже идёт|starting |ЗАПУСК)/.test(r.msg)) return C.ok;
    return null;
}

/* the lines of the service's log (svclog.js, "dd.mm hh:mm:ss text", oldest first), newest first */
function serviceRows(lines) {
    const out = [];
    lines.slice().reverse().forEach((l) => {
        const m = /^(\d\d\.\d\d) (\d\d:\d\d:\d\d) (.*)$/.exec(l), day = m && m[1] + ' (UTC)';
        if (!m) { out.push({ msg: l }); return; }
        if (!out.some((r) => r.day === day)) out.push({ day });
        out.push({ time: m[2], msg: m[3] });
    });
    return out.length ? out : [{ msg: tr('No service log: install the service and restart the car', 'Лога сервиса нет: поставьте сервис и перезапустите машину') }];
}

/* o: { file, name, service (optional: { rows() -> its newest lines, qr() -> the lines that go into the codes }) } */
function createLogPage(o) {
    let svc = false, start = false, rows = [], off = 0, qr = null, first = null;
    const load = () => { rows = svc ? serviceRows(o.service.rows()) : join(applog.rows(o.file, start).map(parseRow)); off = 0; first = rows.length > 1 && rows[0].day ? rows.shift() : null; };
    const max = () => Math.max(0, rows.length - ROWS);
    const makeCodes = () => {
        const qrlog = require('./kit/qrlog');
        const size = SIZES[qr.size][0];
        qr.list = qrlog.pages([qrlog.logText(o.file)].concat(o.service ? o.service.qr() : []).join('\n'), size, o.name);
        qr.version = qrlog.SIZES[size].version;
        qr.page = Math.min(qr.page, qr.list.length - 1);
        qr.code = null;
    };
    const turn = (d) => { qr.page = (qr.page + d + qr.list.length) % qr.list.length; qr.code = null; };
    let carry = 0;
    const api = {
        open() { qr = null; start = false; svc = false; load(); },
        /* a finger or the knob: dy px down the list; false at its end */
        scroll(dy) {
            if (qr) return false;
            carry += dy / RH;
            const n = carry < 0 ? Math.ceil(carry) : Math.floor(carry), to = Math.max(0, Math.min(max(), off + n));
            carry -= n;
            const at = off;
            off = to;
            if (off === at && (dy > 0 ? off >= max() : off <= 0)) { carry = 0; return false; }
            return true;
        },
        draw(cv, p) { if (qr) drawCode(cv, p); else drawRows(cv, p); },
        state: () => ({ start, svc, off, rows: rows.length, qr: qr && { page: qr.page, pages: qr.list.length, size: SIZES[qr.size][0] } }),
    };
    const button = (cv, p, key, x, y, w, s, run, on) => { D.pill(cv, x, y, w, 46, s, on || p.on(key)); cv.target(x, y, w, 46, () => { run(); p.paint(); }, key, 23); };
    function drawRows(cv, p) {
        const right = X + W - 24;
        D.panel(cv, X, 44, W, 468, svc ? tr('Service log', 'Лог сервиса') : start ? tr('Last start', 'Последний запуск') : tr('Newest lines', 'Последние события'));
        const shown = rows.slice(off, off + ROWS), day = rows.slice(0, off + 1).reverse().find((r) => r.day) || first;
        if (day) D.text(cv, day.day, right, 86, 21, C.dim, { a: 'right' });
        shown.forEach((r, i) => {
            const y = Y0 + i * RH + 28;
            if (i && !r.more) cv.fillRect(X + 18, y - 29, W - 50, 1, C.line);
            if (r.day) { D.text(cv, r.day, X + 18, y, 21, C.dim); return; }
            const c = r.time ? dot(r, p.get('low'), p.get('high')) : null;
            if (c) cv.circle(X + 28, y - 8, 6, c); else if (r.time) cv.arc(X + 28, y - 8, 4, 6, 0, 360, C.dim);
            if (r.time) D.text(cv, r.time, X + 48, y, 22, C.dim);
            const mx = r.time || r.more ? 158 : 18;
            D.text(cv, r.msg, X + mx, y, 23, c ? C.text : '#b6bfcc', { max: right - X - mx - 8 });
        });
        const H = ROWS * RH, bx = X + W - 12;
        if (max()) {
            const bh = Math.max(40, H * ROWS / rows.length), by = Y0 + (H - bh) * off / max();
            cv.fillRect(bx, Y0, 4, H, [255, 255, 255, 24]);
            cv.roundRect(bx, by, 4, bh, 2, [255, 255, 255, 176]);
            cv.scroll = { y: Y0, bar: { x: bx, y: by, w: 4, h: bh } };
        }
        const list = [['log:new', tr('Newest lines', 'Последние события'), () => { start = false; svc = false; load(); }, !start && !svc],
            ['log:start', tr('Last start', 'Последний запуск'), () => { start = true; svc = false; load(); }, start]]
            .concat(o.service ? [['log:service', tr('Service log', 'Лог сервиса'), () => { start = false; svc = true; load(); }, svc]] : [],
                [['log:qr', tr('To your phone (QR)', 'На телефон (QR)'), () => { qr = { page: 0, size: 1 }; makeCodes(); }, false]]);
        const w = (W - 36 - 12 * (list.length - 1)) / list.length;
        list.forEach((b, i) => button(cv, p, b[0], X + 18 + i * (w + 12), 454, w, b[1], b[2], b[3]));
    }
    function drawCode(cv, p) {
        if (!qr.code) qr.code = require('./kit/qr').encode(qr.list[qr.page], { version: qr.version, ecl: 'L' });
        const q = qr.code, n = q.size + 8, k = cv.place ? cv.place.scale : 1;
        // black on white with its quiet zone, each module a whole number of the screen's pixels
        const m = Math.max(1, Math.floor(464 * k / n)) / k, side = m * n;
        const snap = (v, o2) => (cv.place ? (Math.round(v * k + o2) - o2) / k : Math.round(v));
        const x0 = snap(X, cv.place ? cv.place.ox : 0), y0 = snap(46 + (464 - side) / 2, cv.place ? cv.place.oy : 0);
        cv.fillRect(x0, y0, side, side, '#ffffff');
        for (let y = 0; y < q.size; y++) {
            for (let x = 0; x < q.size;) {
                let e = x;
                while (e < q.size && q.get(e, y)) e++;
                if (e > x) cv.fillRect(x0 + (x + 4) * m, y0 + (y + 4) * m, (e - x) * m, m, '#000000');
                x = e + 1;
            }
        }
        const tx = x0 + side + 24, room = X + W - tx, half = (room - 48) / 2;
        D.panel(cv, tx, 44, room, 468, tr('Log to your phone', 'Лог на телефон'));
        D.text(cv, tr('Page ', 'Страница ') + (qr.page + 1) + tr(' of ', ' из ') + qr.list.length, tx + 18, 142, 36, C.text, { bold: true });
        [tr('Take a photo of every page', 'Сфотографируйте каждую страницу'), tr('and send them to the developer.', 'и отправьте фото разработчику.'),
            tr('The newest lines are on page 1.', 'Самые новые записи на странице 1.')].forEach((s, i) => D.text(cv, s, tx + 18, 194 + i * 36, 25, C.text, { max: room - 36 }));
        D.text(cv, tr('Size: ', 'Размер: ') + SIZES[qr.size][1](), tx + 18, 316, 25, C.dim);
        D.text(cv, tr('Hard to scan? Choose the large size.', 'Плохо читается? Выберите большой размер.'), tx + 18, 350, 22, C.dim, { max: room - 36 });
        [['qr:next', tr('Next page', 'Следующая'), () => turn(1)], ['qr:prev', tr('Previous page', 'Предыдущая'), () => turn(-1)],
            ['qr:size', tr('Code size', 'Размер кода'), () => { qr.size = (qr.size + 1) % SIZES.length; qr.page = 0; makeCodes(); }],
            ['qr:back', tr('Back to the log', 'Назад к логу'), () => { qr = null; }]]
            .forEach((b, i) => button(cv, p, b[0], tx + 18 + (i % 2) * (half + 12), 392 + (i > 1 ? 58 : 0), half, b[1], b[2], false));
    }
    return api;
}

module.exports = { createLogPage, parseRow, dot, ROWS };
