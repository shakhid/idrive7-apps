'use strict';
/*
 * qrpage.js - the log as QR codes to photograph with a phone, as Redline's "QR log" (the kit's qrlog.js makes the codes;
 * kit/tools/qrlog_decode.py turns the photos back into the log). Drawn once per press, no timers.
 */
const qr = require('./kit/qr');
const qrlog = require('./kit/qrlog');
const { tr } = require('./view');

const W = 1600, H = 520, SIZES = ['large', 'medium', 'small'];

function createQrPage(o) {          // o: { file, version, name, extra() -> lines after the log's (page 1) }
    let list = [], page = 0, size = 1;
    const load = () => { list = qrlog.pages([qrlog.logText(o.file)].concat(o.extra ? o.extra() : []).join('\n'), SIZES[size], (o.name || 'auto_drive_mode') + ' ' + o.version); page = Math.min(page, list.length - 1); };
    return {
        W, H,
        open() { page = 0; load(); },
        turn(d) { page = (page + d + list.length) % list.length; },
        nextSize() { size = (size + 1) % SIZES.length; page = 0; load(); },
        codes: () => list.slice(),
        draw(cv, th) {
            cv.clear(th.bg);
            const q = qr.encode(list[page], { version: qrlog.SIZES[SIZES[size]].version, ecl: 'L' });
            // black on white with its quiet zone (4 modules), each module a whole number of pixels
            const m = Math.floor(H / (q.size + 8)), side = m * (q.size + 8), x0 = 40, y0 = Math.floor((H - side) / 2);
            cv.fillRect(x0, y0, side, side, '#ffffff');
            for (let y = 0; y < q.size; y++) {
                for (let x = 0; x < q.size;) {
                    let e = x;
                    while (e < q.size && q.get(e, y)) e++;
                    if (e > x) cv.fillRect(x0 + (x + 4) * m, y0 + (y + 4) * m, (e - x) * m, m, '#000000');
                    x = e + 1;
                }
            }
            const tx = x0 + H + 60, line = (s, y, px, c, opt) => cv.text(s, tx, y, px, c, Object.assign({ literal: true }, opt));
            line(tr('Log to your phone', 'Журнал на телефон'), 90, 38, th.text, { font: 'bold' });
            line(tr('Page ', 'Страница ') + (page + 1) + tr(' of ', ' из ') + list.length, 150, 32, th.accent, { font: 'bold' });
            [tr('Take a photo of every page and send', 'Сфотографируй каждую страницу'), tr('the photos to the developer.', 'и отправь фото разработчику.'),
                tr('The newest lines are on page 1.', 'Самые новые записи на странице 1.')].forEach((s, i) => line(s, 215 + i * 38, 27, th.text));
            line(tr('Size: ', 'Размер: ') + [tr('large', 'большой'), tr('medium', 'средний'), tr('small', 'маленький')][size], 370, 27, th.dim);
            line(tr('Hard to scan? Choose the large size.', 'Плохо читается? Выбери большой размер.'), 408, 24, th.dim);
        },
    };
}

module.exports = { createQrPage, W, H };
