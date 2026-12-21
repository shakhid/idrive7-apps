# -*- coding: utf-8 -*-
"""Русский перевод System Monitor (hexlay/idrive7-system-monitor, apps/sys_monitor).

Ключ — английская строка ровно как в коде / app.json, значение — русский текст.
Заглавные варианты ключей (для заголовков, которые код сам переводит в верхний регистр) добавляются автоматически.
Нельзя использовать заглавную «Ъ» (нет в кириллическом атласе шрифта).
Имена процессов, команды и журнал остаются как есть.
"""

UPSTREAM_VERSION = '1.0.9'
REPO_LINK = 'github.com/shakhid/idrive7-apps'
NOTICE_LINE = 'Русский перевод: shakhid, github.com/shakhid/idrive7-apps'
DESCRIPTION = ('Что занимает память и процессор головного устройства: свободная память, история за последние минуты, '
               'каждое приложение и программа с её памятью. Только чтение. Русский перевод.')

WORDS = {
    # --- app.json ---
    'System Monitor': 'Системный монитор',
    'Group processes by app': 'Группировать процессы по приложениям',
    'Update every': 'Обновлять каждые',
    # --- страницы ---
    'Overview': 'Обзор', 'Processor': 'Процессор', 'Processes': 'Процессы',
    # --- плитки и подписи ---
    'Memory in use': 'Память занята', 'iDrive apps': 'Приложения iDrive', 'and MainApp': 'и MainApp',
    'Other programs': 'Другие программы', 'Available': 'Доступно', 'Memory': 'Память',
    'not reported': 'нет данных', 'no swap': 'без свопа', 'swap': 'своп',
    'Load': 'Нагрузка', 'load': 'нагрузка', 'Clock': 'Частота', 'Threads': 'Потоки', 'Cores': 'Ядра', 'Core': 'Ядро',
    'board': 'плата', 'running': 'выполняется', 'up': 'аптайм', 'now': 'сейч.', 'of': 'из',
    'B': 'Б', 'KB': 'КБ', 'MB': 'МБ', 'GB': 'ГБ', 'GHz': 'ГГц',
    'Programs': 'Программы', 'System': 'Система', 'Waiting on storage': 'Ожидание накопителя',
    'Using the most memory': 'Больше всего памяти', 'Using the most processor': 'Больше всего процессора',
    'Apps and programs': 'Приложения и программы',
    'Last 3 minutes': 'Последние 3 минуты', 'Last 3 min': 'За 3 мин',
    'OWN MEMORY, LAST 3 MIN': 'СВОЯ ПАМЯТЬ, ПОСЛЕДНИЕ 3 МИН',
    '15 min': '15 мин',
    # --- сообщения ---
    'Collecting...': 'Сбор данных…', 'Measuring...': 'Измерение…', 'Reading memory...': 'Чтение памяти…',
    'Nothing is busy right now.': 'Сейчас ничего не нагружает процессор.',
    'No processes could be read.': 'Процессы прочитать не удалось.',
    'This head unit lets an app see only its own processes.':
        'Видны только процессы самого приложения.',
    "The memory and processor figures on Overview are the whole head unit's.":
        'Память и процессор на странице «Обзор» относятся ко всему головному устройству.',
    "The figures above are the whole head unit's.": 'Цифры выше относятся ко всему головному устройству.',
    "This head unit doesn't say how busy each core is.": 'Это головное устройство не сообщает загрузку каждого ядра.',
    "Memory: each one's own, without shared files": 'Память: у каждого своя, без общих файлов',
    # --- список и сведения ---
    'Name': 'Имя', '% of RAM': '% ОЗУ', 'Own memory': 'Своя память', 'Share of RAM': 'Доля ОЗУ',
    'What it is': 'Что это', 'With shared files': 'С общими файлами', 'Process': 'Процесс',
    'Files, shared': 'Файлы, общие', 'Command': 'Команда',
    'This process has ended.': 'Этот процесс завершён.', 'This program has ended.': 'Эта программа завершена.',
    'this app': 'это приложение',
    'a program of the MGU Store': 'программа из MGU Store',
    'a program of the head unit': 'программа головного устройства',
    'the app manager, which runs the iDrive apps': 'менеджер приложений, запускающий приложения iDrive',
    'an iDrive app installed by the MGU Store': 'приложение iDrive из MGU Store',
    "an iDrive app (BMW's own, or installed without the MGU Store): its name can't be read from another app":
        'приложение iDrive (штатное BMW или установленное не из MGU Store): его имя из другого приложения не прочитать',
    'an iDrive app': 'приложение iDrive',
    'user': 'польз.', 'parent': 'родитель', 'running for': 'работает уже',
    'swapped out': 'в свопе', 'shared memory': 'общая память',
    'sleeping': 'спит', 'waiting on a device': 'ждёт устройство', 'stopped': 'остановлен',
    'ended (zombie)': 'завершён (зомби)', 'idle': 'простаивает',
    # --- формы по числу (main.js: plural) ---
    'process|processes': 'процесс|процесса|процессов',
    'core|cores': 'ядро|ядра|ядер',
}


def words():
    out = dict(WORDS)
    for k, v in WORDS.items():          # заголовки, которые код переводит в верхний регистр до вывода
        if '|' in k:
            continue
        if k.upper() != k and k.upper() not in out:
            out[k.upper()] = v.upper()
    return out


def ru_version():
    return UPSTREAM_VERSION
