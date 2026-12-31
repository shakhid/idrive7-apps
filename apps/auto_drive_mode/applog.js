'use strict';
/*
 * applog.js - the app's log and its "Log" screen. No car code here, so tests can load it.
 *
 * The file is the kit's own (data/auto_drive_mode.log), kept small here: over 128 KB it is cut to its newest 64 KB (the kit
 * itself would let it grow to 256 KB and keep one older copy, .1). It also has the kit's lines: the
 * start, its steps, errors and a crash's reason. Written in English; the screen shows it in the car's language, newest
 * first; "Last start" shows the last start from its first line. It is read only when the screen opens or a button is pressed.
 */
const fs = require('fs');
const { tr, nameOf } = require('./view');

// the lines of the touchpad on the knob, in an app that has it
let PAD = { RU: [], BAD: /^$/ };
try { PAD = require('./padlog'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }

const ROWS = 40, WIDTH = 72, TAIL_BYTES = 48 * 1024, MAX_BYTES = 128 * 1024, KEEP_BYTES = 64 * 1024, LOOK_EVERY = 50, SAME_MS = 60000, LINE_MAX = 200;
const secs = (s) => (Math.round(s * 10) / 10).toFixed(1);

/* log: the kit's. The same warning or error is written at most once a minute (a fault in a signal's handler could come many
 * times a second). mark(text): a line with the time since the app started. file: the kit's log file, its size looked at
 * on the start and every LOOK_EVERY lines. now() and up() (seconds) are for the tests. */
function createLog(log, o) {
    const now = o && o.now || Date.now, up = o && o.up || (() => process.uptime());
    let seen = {}, n = 0;
    const write = (lvl, line) => { if (o && o.file && n++ % LOOK_EVERY === 0) trim(o.file); log[lvl](line); };
    const limited = (lvl) => (line) => {
        const t = now(), at = seen[line];
        if (at !== undefined && t - at < SAME_MS && t >= at) return;
        if (Object.keys(seen).length > 100) seen = {};
        seen[line] = t;
        write(lvl, line);
    };
    return { info: (l) => write('info', l), debug() {}, warn: limited('warn'), error: limited('error'), mark: (l) => write('info', l + ' (+' + secs(up()) + ' s)') };
}

/* the end of the file, whole lines; '' when there is none */
function tail(file, bytes) {
    let fd;
    try { fd = fs.openSync(file, 'r'); } catch (e) { return ''; }
    try {
        const size = fs.fstatSync(fd).size, n = Math.min(size, bytes), buf = Buffer.alloc(n);
        const got = fs.readSync(fd, buf, 0, n, size - n), s = buf.toString('utf8', 0, got);
        return n < size ? s.slice(s.indexOf('\n') + 1) : s;
    } catch (e) { return ''; } finally { fs.closeSync(fd); }
}

/* a file over MAX_BYTES keeps its newest KEEP_BYTES (written whole, then renamed over it); the kit's older copy goes */
function trim(file) {
    try { fs.unlinkSync(file + '.1'); } catch (e) { /* there is none */ }
    try {
        if (fs.statSync(file).size <= MAX_BYTES) return;
        fs.writeFileSync(file + '.tmp', tail(file, KEEP_BYTES));
        fs.renameSync(file + '.tmp', file);
    } catch (e) { /* no file yet, or read-only */ }
}

/* the kit's lines that say nothing about the app's work */
const NOISE = /^(click |mapped entry |entry point |state |loop |screen resources done|settings screen done|app start done|widget )/;

/* warnings that are none: BMW's analytics is off ("works as designed"); the kit looks for a settings screen this app has not */
const CHATTER = /AnalyticsService|^no RHMI component named SETTINGS$/;

/* a line of the log -> Russian; what is not here stays as written */
const RU = [
    [/^starting \S+ (\S+)$/, 'ЗАПУСК программы, версия $1'],
    [/^start: reason (.*), the head unit is up (\S+) s \(\+(\S+) s\)$/, 'Запущена: $1, iDrive работает $2 с'],
    [/^registered active$/, 'iDrive принял программу'],
    [/^initialized \(start reason (.*)\)$/, 'Экран программы готов'],
    [/^no screens for this start.*$/, 'Работает в фоне, без экрана'],
    [/^shutdown requested by MainApp$/, 'iDrive просит программу закрыться'],
    [/^exit code (\d+).*$/, 'Программа закрыта, код $1'],
    [/^uncaught: (.*)$/, 'СБОЙ программы: $1'],
    [/^connected: (.+?)(, no answer yet)? \(\+(\S+) s\)$/, (m, a, b, c) => 'Подключено: ' + word(a) + (b ? ', ответа ещё нет' : '') + ' (+' + c + ' с)'],
    [/^not connected: (.+?): (.*) \(\+(\S+) s\)$/, (m, a, b, c) => 'НЕ подключено: ' + word(a) + ': ' + b + ' (+' + c + ' с)'],
    [/^first value: (.+) \(\+(\S+) s\)$/, (m, a, b) => 'Первые данные: ' + word(a) + ' (+' + b + ' с)'],
    [/^all connected \(\+(\S+) s\)$/, 'Все подключения готовы (+$1 с)'],
    [/^car state (\d+)$/, (m, n) => 'Машина: ' + (STATES[n] || 'состояние ' + n)],
    [/^drive cycle: (start|already under way), mode (.*), speed (.*) km\/h$/, (m, a, b, c) => (a === 'start' ? 'Начало поездки' : 'Поездка уже идёт') + ': ' + (b === 'undefined' ? 'режим неизвестен' : b) + ', ' + c + ' км/ч'],
    [/^a plug-in hybrid \(driving mode (.*)\)$/, 'Подзаряжаемый гибрид, режим $1'],
    [/^not a plug-in hybrid \(driving mode (.*)\)$/, 'Обычная BMW, режим $1'],
    [/^this car has no (.*): nothing to do$/, 'У этой машины нет режима $1: ничего не делает'],
    [/^mode (.*)$/, 'Режим машины: $1'],
    [/^switching to (.*) \((.*), request (\d+), mode now (.*), speed (.*) km\/h\)$/, (m, a, why, n, b, v) => 'Прошу ' + a + ', попытка ' + n + ' (' + reason(why) + ', сейчас ' + b + ', ' + v + ' км/ч)'],
    [/^the car reports (.*) after (\d+) requests?$/, 'Машина включила $1, попыток: $2'],
    [/^the car did not take (.*) after (\d+) requests \(mode (.*)\), pause (\d+) s$/, 'Машина НЕ приняла $1, попыток: $2, сейчас $3. Пауза $4 с'],
    [/^request for (.*) dropped \(no longer wanted\)$/, 'Запрос $1 отменён: уже не нужен'],
    [/^request: (.*)$/, 'Ответ машины на запрос режима: $1'],
    [/^start: already in (.*)$/, 'Старт: уже $1'],
    [/^start: left as it is \((.*) is not the start default\)$/, 'Старт: оставлен $1, выбран не программой'],
    [/^start: the car settles in (.*), the start step looks again$/, 'Старт: машина перешла в $1, проверяю ещё раз'],
    [/^moving already \((.*) km\/h\): no start step$/, 'Машина уже едет ($1 км/ч): режим при старте не ставится'],
    [/^manual choice (.*?) while a request waited: left alone$/, 'Режим выбран вручную: $1, не трогаю'],
    [/^manual choice (.*?): left alone until .*$/, 'Режим выбран вручную: $1, не трогаю'],
    [/^back in (.*?)( while a request waited)?: the speed rule works again$/, 'Снова $1: переключение по скорости работает'],
    [/^key (\w+) (down|up)$/, (m, a, b) => (b === 'down' ? 'Нажато: ' : 'Отпущено: ') + key(a)],
    [/^(not )?available: (.+)$/, (m, no, a) => (no ? 'НЕ на связи: ' : 'На связи: ') + word(a)],
    [/^the app stood still for (\S+) s$/, 'Программа стояла $1 с'],
    [/^(nav|map): CarPlay asked again$/i, 'Кнопка $1: CarPlay запрошен ещё раз'],
    [/^(nav|map): CarPlay asked$/i, 'Кнопка $1: CarPlay запрошен'],
    [/^(nav|map): CarPlay refused (.*)$/i, 'Кнопка $1: CarPlay отказал: $2'],
    [/^(nav|map): (.*)$/i, 'Кнопка $1: ошибка: $2'],
    [/^iPhone signal 0$/, 'Машина сообщает: iPhone не подключён'],
    [/^iPhone signal (\S+)$/, 'Машина сообщает: iPhone подключён ($1)'],
    [/^no iPhone \((.*)\): COM asked$/, (m, a) => 'Без iPhone: открываю меню связи' + ({ again: ' ещё раз', 'CarPlay did not come': ', CarPlay не открылся' }[a] || '')],
    [/^COM failed: (.*)$/, 'Меню связи не открылось: $1'],
    [/^hold: (\w+) asked$/, (m, a) => 'Удержание: открываю ' + word(a)],
    [/^hold: (\w+) answered after (\S+) s$/, (m, a, b) => 'Удержание: iDrive ответил, ' + word(a) + ' (' + b + ' с)'],
    [/^.*: no answer from HMI after (\d+) s$/, 'iDrive не ответил экрану программы за $1 с'],
    [/^hold: (\w+) failed: (.*)$/, (m, a, b) => 'Удержание: не открылось ' + word(a) + ': ' + b],
];
const WORDS = { speed: 'скорость', 'driving mode': 'режим движения', 'car state': 'состояние машины', buttons: 'кнопки iDrive', joystick: 'джойстик',
    'screen control': 'управление экраном', 'current screen': 'текущий экран', apps: 'Apps', carplay: 'CarPlay', sport: 'Sport Displays', tyres: 'шины', trip: 'данные о поездке' };
const word = (w) => WORDS[w] || w;
const KEY_NAMES = { menu: 'MENU', com: 'COM', media: 'MEDIA', nav: 'NAV', map: 'MAP', up: 'джойстик вверх', down: 'джойстик вниз', left: 'джойстик влево', right: 'джойстик вправо' };
const key = (k) => KEY_NAMES[k] || k.replace('frontOperationButton', 'кнопка ');
const STATES = { 1: 'стоит, выключена', 2: 'стоит, выключена', 3: 'стоит, выключена', 5: 'в машине кто-то есть', 7: 'зажигание включено', 8: 'запускается', 10: 'готова ехать', 12: 'выключается' };
const reason = (w) => (w === 'start' ? 'при старте' : w.replace(/^speed over (.*)$/, 'скорость от $1').replace(/^speed under (.*)$/, 'скорость до $1'));

const modes = (msg) => msg.replace(/\b(PHEV|SPORT|COMFORT|ECO_PRO|ADAPTIVE)(_[A-Z_]+)?\b/g, (m) => nameOf(m));
function russian(msg) {
    for (const [re, to] of RU.concat(PAD.RU)) if (re.test(msg)) return msg.replace(re, to);
    return msg;
}

/* the file's text -> [{ day, time, bad, msg }], oldest first */
function parse(text) {
    const out = [];
    String(text).split('\n').forEach((l) => {
        const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d:\d\d:\d\d)\.\d+Z (\w+) (.*)$/.exec(l);
        if (!m || m[5] === 'SDK_INFO' || m[5] === 'SDK_WARN') return;             // stack lines, and BMW's own chatter
        const bad = m[5] !== 'INFO' || /^(the car did not take |not connected: )/.test(m[6]) || PAD.BAD.test(m[6]);
        const msg = m[6].replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, LINE_MAX);
        if (!bad && NOISE.test(msg) || CHATTER.test(msg)) return;
        out.push({ day: m[3] + '.' + m[2], time: m[4], bad, msg });
    });
    return out;
}

/* s cut at spaces into pieces of at most n characters */
function wrap(s, n) {
    const out = [];
    let rest = s;
    while (rest.length > n) {
        const sp = rest.lastIndexOf(' ', n), cut = sp > n / 2 ? sp : n;
        out.push(rest.slice(0, cut));
        rest = rest.slice(cut).trim();
    }
    return out.concat(rest);
}

/* the rows of the screen, at most ROWS: the newest line first, or with start the last start of the app from its first line
 * on; a long line goes on in the next row, a day before its lines */
function rows(file, start) {
    const out = [];
    let day = null;
    let lines = parse(tail(file, TAIL_BYTES));
    if (start) lines = lines.slice(Math.max(0, lines.map((l) => /^starting /.test(l.msg)).lastIndexOf(true)));
    else lines.reverse();
    for (const l of lines) {
        if (l.day !== day) { day = l.day; out.push(day + tr(' (time in UTC)', ' (время по UTC)')); }
        const msg = modes(l.msg);
        wrap(l.time + ' ' + (l.bad ? '! ' : '') + tr(msg, russian(msg)), WIDTH).forEach((p, i) => out.push(i ? '      ' + p : p));
        if (out.length >= ROWS) break;
    }
    return out.length ? out.slice(0, ROWS) : [tr('The log is empty', 'Лог пока пуст')];
}

module.exports = { createLog, rows, parse, russian, modes, wrap, ROWS, WIDTH, SAME_MS, MAX_BYTES, KEEP_BYTES };
