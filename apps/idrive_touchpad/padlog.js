'use strict';
/* padlog.js - the lines that the touchpad on the knob writes to the app's log, in Russian for its page (applog.js). BAD: the ones that say something failed */
const act = (id) => require('./actions').name(id, (en, ru) => ru);
const BAD = /^(touch mode \w+ failed|BMW keeps touch mode off|sign: \w+ not opened|the HMI listens for touches: no|knob: no|button: \w+ not)/;
const RU = [
    [/^touch mode on$/, 'Сенсор включён'],
    [/^touch mode off$/, 'Сенсор выключен'],
    [/^touch mode (on|off) failed: (.*)$/, (m, a, b) => 'Сенсор не ' + (a === 'on' ? 'включился' : 'выключился') + ': ' + b],
    [/^touchpad off: MENU held (\d+) s$/, 'Сенсор шайбы выключен: MENU держали $1 с'],
    [/^touchpad switched (on|off)$/, (m, a) => 'Сенсор шайбы ' + (a === 'on' ? 'включён' : 'выключен') + ' в настройках'],
    [/^touch mode lost: (\d+), screen (\d+)$/, 'BMW взяла сенсор себе (режим $1, экран $2)'],
    [/^touch mode is back$/, 'Режим касаний вернулся'],
    [/^BMW keeps touch mode off$/, 'BMW не даёт включить сенсор'],
    [/^the HMI listens for touches: (yes|no)$/, (m, a) => 'Экран принимает касания: ' + (a === 'yes' ? 'да' : 'НЕТ')],
    [/^gear (\S+)$/, 'Передача: $1'],
    [/^finger: (scroll|map moved|zoom|icons)( \d+ > \d+)?(, stopped: [^,]+)?, (\w+) (\d+), (\d+) ms$/, (m, a, z, why, p, n, ms) =>
        ({ scroll: 'Листание', 'map moved': 'Сдвиг карты', zoom: 'Масштаб', icons: 'Рамка по иконкам' }[a]) + (z || '') + (why ? /knob/.test(why) ? ', прервано: шайбу повернули' : ', прервано: другой экран' : '') + ', ' + ({ carplay: 'CarPlay', map: 'карта BMW', bmw: 'BMW' }[p]) + ' ' + n + ', ' + ms + ' мс'],
    [/^tap: two fingers$/, () => 'Касание двумя пальцами'],
    [/^tap: two fingers, under way already$/, () => 'Касание двумя пальцами: карта уже возвращается'],
    [/^tap: two fingers, too long, (\d+) ms$/, 'Два пальца лежали слишком долго для касания, $1 мс'],
    [/^tap: two fingers, nothing to do$/, () => 'Касание двумя пальцами: карту или список не двигали'],
    [/^knob: pressed for the app$/, 'Шайба нажата'],
    [/^knob: turned for the app$/, 'Шайба повёрнута'],
    [/^knob: not (pressed|turned), (.*)$/, (m, w, a) => 'Шайба НЕ ' + (w === 'turned' ? 'повёрнута' : 'нажата') + ': ' + (/^no service/.test(a) ? 'нет iDrive Buttons Service' : { 'it is in use': 'её держат', 'too few messages': 'мало сигналов от машины', 'the HMI is busy': 'iDrive занят' }[a] || a)],
    [/^button: (\w+) pressed for the app$/, (m, a) => 'Кнопка ' + a.toUpperCase() + ' нажата'],
    [/^button: (\w+) not pressed, (.*)$/, (m, a, b) => 'Кнопка ' + a.toUpperCase() + ' НЕ нажата: ' + (/^no service/.test(b) ? 'нет iDrive Buttons Service' : { 'no answer': 'сервис не ответил', 'a button is held': 'другая кнопка нажата', 'too few messages': 'мало сообщений от кнопок', 'the HMI is busy': 'iDrive занят' }[b] || b)],
    [/^knob: no answer.*$/, 'Шайба НЕ сработала: перезапустите iDrive после обновления'],
    [/^map in CarPlay: (.*)$/, 'Карта в CarPlay: $1'],
    [/^press: (\S+) of (.*)$/, (m, a, b) => 'Нажатие в ' + b + ': ' + ({ arrows: 'стрелки', bar: 'показать верхний ряд', knob: 'шайба', Done: 'Готово', centre: 'к машине', Centre: 'Центрировать', Reset: 'Сбросить' }[a] || a)],
    [/^sign: recording, touchpad (on|off)$/, (m, a) => 'Запись знака, сенсор ' + (a === 'on' ? 'включён' : 'ВЫКЛЮЧЕН')],
    [/^sign: drawing (\d) taken$/, 'Рисунок $1 принят'],
    [/^sign: drawing not taken: (\w+)$/, (m, a) => 'Рисунок не принят: ' + ({ small: 'мелкий', other: 'не похож на предыдущие', known: 'похож на другой знак' }[a] || a)],
    [/^sign: drawing broken off, (\d+) places$/, 'Рисунок прерван, точек: $1'],
    [/^sign: button (\w+) does (\w+)$/, (m, a, b) => 'Кнопка ' + a.toUpperCase() + ' назначена: ' + act(b)],
    [/^sign: (\w+) opened$/, (m, a) => 'Знак: ' + act(a) + ', открыто'],
    [/^sign: (\w+) saved$/, (m, a) => 'Новый знак: ' + act(a)],
    [/^sign: (\w+) not opened: (.*)$/, (m, a, b) => 'Знак: ' + act(a) + ', НЕ открыто: ' + (b === 'no iPhone' ? 'нет iPhone' : b)],
    [/^sign: not known(?:, too small|, nearest (\w+) (\S+))$/, (m, a, n) => 'Знак не узнан' + (a ? ', ближе всего ' + act(a) + ' (' + n + ')' : ', слишком мелкий')],
];

module.exports = { RU, BAD };
