# -*- coding: utf-8 -*-
"""Русский перевод iDrive Monitor (JustAnotherPU/mgu-apps, apps/jap_sysmon).

Ключ — английская строка ровно как в коде / app.json, значение — русский текст.
Заглавные варианты ключей (для заголовков, которые код выводит как есть) добавляются автоматически.
Нельзя использовать заглавную «Ъ» (нет в кириллическом атласе шрифта).
"""

UPSTREAM_VERSION = '1.0.6'
REPO_LINK = 'github.com/shakhid/idrive7-apps'
NOTICE_LINE = 'Русский перевод: shakhid, github.com/shakhid/idrive7-apps'
DESCRIPTION = ('Нагрузка процессора, память и графика головного устройства и короткое уведомление, когда iDrive не хватает '
               'ресурсов (процессор занят 30 с, мало свободной памяти, приложения у предела памяти). Запускается вместе '
               'с головным устройством; на задней передаче уведомлений нет. Русский перевод.')

WORDS = {
    # --- app.json ---
    'iDrive Monitor': 'Монитор iDrive',
    'Test pop-up': 'Проверить уведомление',
    'Pop-up when the iDrive is short of resources': 'Уведомлять, когда iDrive не хватает ресурсов',
    # --- страница ---
    'CPU': 'ЦП', 'FREE MEMORY': 'СВОБОДНО ПАМЯТИ', 'APPS MEMORY': 'ПАМЯТЬ ПРИЛОЖЕНИЙ',
    'GRAPHICS CLOCK': 'ЧАСТОТА ГРАФИКИ', 'SWAP USED': 'СВОП ЗАНЯТ', 'LAST ALERT': 'ПОСЛЕДНЕЕ УВЕДОМЛЕНИЕ',
    'none since start': 'с запуска не было', 'MB': 'МБ', 'MHz': 'МГц',
    # --- текст уведомления (собирается из кусков) ---
    'iDrive short of resources': 'iDrive не хватает ресурсов',
    'free memory': 'свободно', 'free': 'свободно', 'apps': 'прил.',
    'apps at their memory cap': 'приложения упёрлись в лимит памяти', 'Test': 'Проверка',
}


def words():
    out = dict(WORDS)
    for k, v in WORDS.items():
        if '|' in k:
            continue
        if k.upper() != k and k.upper() not in out:
            out[k.upper()] = v.upper()
    return out


def ru_version():
    return UPSTREAM_VERSION
