'use strict';
/*
 * request.js - one line to the vr-hud-turn service's socket, its one-line answer back, and what to show for it.
 * The service draws the arrows and reads this app's settings; the app never touches the car or the HUD.
 */
const SOCK = '/run/vr-hud-turn/ctl.sock';

/* 'ok normal' | 'off' | 'shown' | 'turn' | 'moving' | 'rec on|off <s> <bytes>' | 'share <address>' | 'error <why>' from the service,
 * or 'nosocket' / 'denied' / 'timeout' */
function request(line, connect, timeoutMs) {
    return new Promise((resolve) => {
        let buf = '', done = false, conn;
        const finish = (reply) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            try { conn.destroy(); } catch (e) { /* closed */ }
            resolve(reply);
        };
        const timer = setTimeout(() => finish('timeout'), timeoutMs);
        try { conn = connect(SOCK); } catch (e) { finish('nosocket'); return; }
        conn.on('connect', () => conn.write(line + '\n'));
        conn.on('data', (d) => {
            buf += d;
            const nl = buf.indexOf('\n');
            if (nl >= 0) finish(buf.slice(0, nl));
        });
        conn.on('end', () => finish(buf.trim() || 'error no answer'));
        conn.on('error', (e) => {
            const code = e && e.code;
            finish(code === 'ENOENT' || code === 'ECONNREFUSED' ? 'nosocket' : code === 'EACCES' ? 'denied' : 'error ' + (code || e));
        });
    });
}

/* the car's language: Russian text when the head unit is in Russian, English otherwise (auto-language switches it at run time) */
function tr(en, ru) {
    let lang = 'en';
    try { lang = require('./kit/i18n').getLanguage(); } catch (e) { /* no kit (tests): English */ }
    return lang === 'ru' ? ru : en;
}

const TEXT = {
    nosocket: () => tr('The vr-hud-turn service is not installed or not running', 'Сервис vr-hud-turn не установлен или не запущен'),
    denied: () => tr('The service does not see the app yet, try again in a minute', 'Сервис ещё не видит приложение, попробуйте через минуту'),
    timeout: () => tr('The service did not answer', 'Сервис не ответил'),
};

/* the status line for an answer */
function statusText(reply) {
    if (Object.prototype.hasOwnProperty.call(TEXT, reply)) return TEXT[reply]();
    const on = /^rec on (\d+) \d+$/.exec(reply);
    if (on) {
        const min = Math.floor(Number(on[1]) / 60);
        return tr('Recording the log, ' + min + ' min. Drive with the turn signals on, then stop it',
            'Идёт запись лога, ' + min + ' мин. Покатайтесь с поворотниками, потом остановите');
    }
    const off = /^rec off \d+ (\d+)$/.exec(reply);
    if (off) {
        const kb = Math.max(1, Math.round(Number(off[1]) / 1024));
        return Number(off[1]) > 0
            ? tr('Log recorded, ' + kb + ' KB. Press "Send log to phone"', 'Лог записан, ' + kb + ' КБ. Нажмите «Отдать лог на телефон»')
            : tr('No recording is running', 'Запись лога не идёт');
    }
    if (/^share \S+$/.test(reply)) return tr('Connect your phone to the car\'s hotspot and open the address below. It works for 10 minutes', 'Подключите телефон к точке доступа машины и откройте адрес ниже. Он работает 10 минут');
    if (reply === 'error no hotspot') return tr('The car\'s hotspot is off. Turn it on and connect your phone', 'Точка доступа машины выключена. Включите её и подключите телефон');
    return tr('Error: ', 'Ошибка: ') + String(reply).replace(/^error /, '');
}

/* in place of the name of "Show on HUD" when nothing was lit: short, one row */
const NOTES = {
    moving: () => tr('Only when parked', 'Показ только на стоянке'),
    turn: () => tr('Switch the turn signal off first', 'Сначала выключите поворотник'),
    nosocket: () => tr('The service is not running', 'Сервис vr-hud-turn не запущен'),
    denied: () => tr('Try again in a minute', 'Попробуйте через минуту'),
};
function showNote(reply) {
    return Object.prototype.hasOwnProperty.call(NOTES, reply) ? NOTES[reply]() : tr('The service did not answer', 'Сервис не ответил');
}

/* the address line: the log page's address, or nothing */
function urlText(reply) {
    const m = /^share (\S+)$/.exec(reply);
    return m ? m[1] : '';
}

/* what a changed setting asks for: the arrows shown (one place in every driving mode since 0.1.9) */
function commandFor() {
    return 'show';
}

module.exports = { SOCK, request, statusText, urlText, showNote, commandFor, tr };
