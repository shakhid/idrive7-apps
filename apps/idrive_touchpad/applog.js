'use strict';
/*
 * applog.js - the app's log and its "Log" screen. No car code here, so tests can load it.
 *
 * The file is the kit's own (data/idrive_touchpad.log), kept small here: over 128 KB it is cut to its newest 64 KB (the kit
 * itself would let it grow to 256 KB and keep one older copy, .1). It also has the kit's lines: the
 * start, its steps, errors and a crash's reason. Written in English; the screen shows it in the car's language, newest
 * first; "Last start" shows the last start from its first line. It is read only when the screen opens or a button is pressed.
 */
const fs = require('fs');
const { tr } = require('./view');

const act = (id) => require('./actions').name(id, (en, ru) => ru);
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
    [/^touch mode on$/, 'Сенсор включён'],
    [/^touch mode off$/, 'Сенсор выключен'],
    [/^touch mode (on|off) failed: (.*)$/, (m, a, b) => 'Сенсор не ' + (a === 'on' ? 'включился' : 'выключился') + ': ' + b],
    [/^BMW keeps touch mode off$/, 'BMW не даёт включить сенсор'],
    [/^the HMI listens for touches: (yes|no)$/, (m, a) => 'Экран принимает касания: ' + (a === 'yes' ? 'да' : 'НЕТ')],
    [/^gear (\S+)$/, 'Передача: $1'],
    [/^finger: (scroll|map moved|zoom)( \d+ > \d+)?(, stopped: [^,]+)?, (\w+) (\d+), (\d+) ms$/, (m, a, z, why, p, n, ms) =>
        ({ scroll: 'Листание', 'map moved': 'Сдвиг карты', zoom: 'Масштаб' }[a]) + (z || '') + (why ? /knob/.test(why) ? ', прервано: шайбу повернули' : ', прервано: другой экран' : '') + ', ' + ({ carplay: 'CarPlay', map: 'карта BMW', bmw: 'BMW' }[p]) + ' ' + n + ', ' + ms + ' мс'],
    [/^tap: two fingers$/, () => 'Касание двумя пальцами'],
    [/^tap: two fingers, nothing to do$/, () => 'Касание двумя пальцами: карту или список не двигали'],
    [/^knob: pressed for the app$/, 'Шайба нажата'],
    [/^knob: not pressed, (.*)$/, (m, a) => 'Шайба НЕ нажата: ' + (/^no service/.test(a) ? 'нет iDrive Buttons Service' : { 'it is in use': 'её держат', 'too few messages': 'мало сигналов от машины', 'the HMI is busy': 'iDrive занят' }[a] || a)],
    [/^knob: no answer.*$/, 'Шайба НЕ нажата: перезапустите iDrive после обновления'],
    [/^map in CarPlay: (.*)$/, 'Карта в CarPlay: $1'],
    [/^press: (\S+) of (.*)$/, (m, a, b) => 'Нажатие в ' + b + ': ' + ({ arrows: 'стрелки', bar: 'показать верхний ряд', knob: 'шайба', Done: 'Готово', centre: 'к машине', Reset: 'Сбросить' }[a] || a)],
    [/^sign: recording, touchpad (on|off)$/, (m, a) => 'Запись знака, сенсор ' + (a === 'on' ? 'включён' : 'ВЫКЛЮЧЕН')],
    [/^sign: drawing (\d) taken$/, 'Рисунок $1 принят'],
    [/^sign: drawing not taken: (\w+)$/, (m, a) => 'Рисунок не принят: ' + ({ small: 'мелкий', other: 'не похож на предыдущие', known: 'похож на другой знак' }[a] || a)],
    [/^sign: drawing broken off, (\d+) places$/, 'Рисунок прерван, точек: $1'],
    [/^sign: apple way (\d) (.*)$/, 'Apple Maps, способ $1: $2'],
    [/^sign: (\w+) opened$/, (m, a) => 'Знак: ' + act(a) + ', открыто'],
    [/^sign: (\w+) saved$/, (m, a) => 'Новый знак: ' + act(a)],
    [/^sign: (\w+) not opened: (.*)$/, (m, a, b) => 'Знак: ' + act(a) + ', НЕ открыто: ' + (b === 'no iPhone' ? 'нет iPhone' : b)],
    [/^sign: not known(?:, too small|, nearest (\w+) (\S+))$/, (m, a, n) => 'Знак не узнан' + (a ? ', ближе всего ' + act(a) + ' (' + n + ')' : ', слишком мелкий')],
    [/^all settings reset$/, 'Все настройки сброшены'],
    [/^.*: no answer from HMI after (\d+) s$/, 'iDrive не ответил экрану программы за $1 с'],
];

function russian(msg) {
    for (const [re, to] of RU) if (re.test(msg)) return msg.replace(re, to);
    return msg;
}

/* the file's text -> [{ day, time, bad, msg }], oldest first */
function parse(text) {
    const out = [];
    String(text).split('\n').forEach((l) => {
        const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d:\d\d:\d\d)\.\d+Z (\w+) (.*)$/.exec(l);
        if (!m || m[5] === 'SDK_INFO' || m[5] === 'SDK_WARN') return;             // stack lines, and BMW's own chatter
        const bad = m[5] !== 'INFO' || /^(touch mode \w+ failed|BMW keeps touch mode off|sign: \w+ not opened|the HMI listens for touches: no)/.test(m[6]);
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
        const msg = l.msg;
        wrap(l.time + ' ' + (l.bad ? '! ' : '') + tr(msg, russian(msg)), WIDTH).forEach((p, i) => out.push(i ? '      ' + p : p));
        if (out.length >= ROWS) break;
    }
    return out.length ? out.slice(0, ROWS) : [tr('The log is empty', 'Журнал пока пуст')];
}

module.exports = { createLog, rows, parse, russian, wrap, ROWS, WIDTH, SAME_MS, MAX_BYTES, KEEP_BYTES };
