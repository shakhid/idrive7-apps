#!/usr/bin/env python3
"""Русский язык для Cluster+ (chyiz/idrive7-cluster-plus) 0.9.20+.

    python3 ru/apply_ru.py            # наложить (повторный запуск безопасен)
    python3 ru/apply_ru.py --check    # только проверить, что всё уже наложено

С 0.9.20 у Cluster+ своя система языков (apps/cluster_metrics/i18n.js и locales/<язык>.json; язык по iDrive или
выбранный в настройках). Русский добавляется в неё как ещё один язык, код автора не переводится построчно:
  1. locales/ru.json — собирается из ru/cluster_plus_ru.py и нашего словаря ru/translations.py
     (те же разделы и ключи, что у locales/es.json; диагностика остаётся на английском);
  2. i18n.js — код «ru»: в списке языков, iDrive «RUSSISCH» и ru / ru-RU -> русский;
  3. app.json — пункт «Russian» в настройке языка, версия как у оригинала, описание, ссылка на репозиторий,
     заметка об авторстве;
  4. package.json — версия и команда apply-ru; ожидание автотеста про ссылку в подвале настроек.
Шрифт: оригинал рисует текст шрифтами BMW из системы iDrive (в них есть кириллица); bmw_font.js правится, чтобы
кириллица не уходила в несуществующий атлас «cyrillic» (п. 2б).
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import translations as T  # noqa: E402
import cluster_plus_ru as R  # noqa: E402

APP = ROOT / 'apps' / 'cluster_metrics'
CHECK = '--check' in sys.argv
problems = []
changed = []


def read(p):
    return Path(p).read_text(encoding='utf-8')


def write(p, text):
    if CHECK:
        return
    Path(p).write_text(text, encoding='utf-8', newline='\n')


def patch(path, old, new, what):
    """Заменить old на new один раз. Уже наложено -> тихо пропустить. Нет ни old, ни new -> ошибка."""
    text = read(path)
    if new in text:
        return
    if old not in text:
        problems.append('%s: не найден фрагмент для «%s» (upstream изменился?)' % (Path(path).name, what))
        return
    if text.count(old) != 1:
        problems.append('%s: «%s» встречается %d раз, ожидался 1' % (Path(path).name, what, text.count(old)))
        return
    changed.append('%s: %s' % (Path(path).relative_to(ROOT), what))
    write(path, text.replace(old, new))


# --- 1. locales/ru.json --------------------------------------------------------------------------
def old_dictionary():
    d = {}
    for name in ('MENU', 'OVERLAY', 'ALERTS', 'STATUS', 'NEW_0914', 'UNITS_WHOLE', 'NUMBERS'):
        v = getattr(T, name, None)
        if isinstance(v, dict):
            d.update(v)
    return d


def english_of_runtime(keys):
    """Английский текст ключей runtime: вторым аргументом рядом с ключом в коде (tr(lang, 'key', 'English'))."""
    import glob
    import re
    src = ''.join(read(f) for f in sorted(glob.glob(str(APP / '*.js')) + glob.glob(str(APP / 'lib' / '*.js'))))
    eng = {}
    for m in re.finditer(r"""['"]([A-Za-z][\w.\-]*\.[\w .\-/]+)['"]\s*,\s*(['"])((?:\\.|(?!\2).)*)\2""", src):
        k = m.group(1)
        if k in keys and k not in eng:
            eng[k] = m.group(3).replace("\\'", "'")
    return eng


def build_ru():
    es = json.loads(read(APP / 'locales' / 'es.json'))
    old = old_dictionary()
    rhmi = {}
    for en in es['rhmi']:
        if en in R.DIAG_RHMI or en == T.REPO_LINK:
            continue
        ru = R.RHMI.get(en) or old.get(en)
        if ru:
            rhmi[en] = ru
        else:
            problems.append('ru.json: нет перевода строки меню «%s» (добавьте в ru/cluster_plus_ru.py RHMI)' % en)
    for en in ('Russian',):
        rhmi[en] = R.RHMI[en]
    rhmi[T.REPO_LINK] = T.REPO_LINK
    eng = english_of_runtime(es['runtime'])
    runtime = {}
    keys = list(es['runtime']) + ['langName.ru']
    for k in keys:
        if k.startswith(R.DIAG_RUNTIME_PREFIXES):
            continue
        ru = R.RUNTIME.get(k)
        if ru is None and k in eng:
            ru = old.get(eng[k])
        if ru is None:
            problems.append('ru.json: нет перевода ключа %s (%s) — добавьте в ru/cluster_plus_ru.py RUNTIME' % (k, eng.get(k, '?')))
            continue
        # плейсхолдеры {0}, {1}... те же, что у оригинала
        src = eng.get(k) or es['runtime'].get(k, '')
        for i in range(10):
            ph = '{%d}' % i
            if (ph in src) != (ph in ru):
                problems.append('ru.json: ключ %s — плейсхолдер %s не совпадает с оригиналом' % (k, ph))
        runtime[k] = ru
    return {'rhmi': rhmi, 'runtime': runtime}


# строки, которые добавляем мы (ссылка на репозиторий, пункт «Russian»), нужны и в других языках оригинала:
# его автотест требует перевод каждой строки меню во всех locales/*.json
OTHER_LOCALES = {
    'es': {'Russian': 'Ruso'},
    'zh-CN': {'Russian': '俄语'},
}


def patch_other_locales():
    """Вставить строки после «github.com/chyiz/mgu-apps» в rhmi, не переписывая файл оригинала целиком."""
    import re
    for code, extra in OTHER_LOCALES.items():
        path = APP / 'locales' / (code + '.json')
        text = read(path)
        cat = json.loads(text)
        want = dict(extra)
        want[T.REPO_LINK] = T.REPO_LINK
        add = [(k, v) for k, v in want.items() if cat['rhmi'].get(k) != v]
        if not add:
            continue
        m = re.search(r'\n([ \t]*)"github\.com/chyiz/mgu-apps": "[^"]*",\n', text)
        if not m:
            problems.append('locales/%s.json: не найдена строка github.com/chyiz/mgu-apps' % code)
            continue
        ins = ''.join('%s%s: %s,\n' % (m.group(1), json.dumps(k, ensure_ascii=False), json.dumps(v, ensure_ascii=False)) for k, v in add)
        text = text[:m.end()] + ins + text[m.end():]
        json.loads(text)
        changed.append('apps/cluster_metrics/locales/%s.json: Russian и ссылка на репозиторий' % code)
        write(path, text)


def apply_locale():
    path = APP / 'locales' / 'ru.json'
    want = json.dumps(build_ru(), ensure_ascii=False, indent=2) + '\n'
    have = read(path) if path.exists() else ''
    if have != want:
        changed.append('apps/cluster_metrics/locales/ru.json: собран заново')
        write(path, want)


# --- 2. i18n.js --------------------------------------------------------------------------------------
def patch_i18n():
    p = APP / 'i18n.js'
    patch(p, "const SUPPORTED_LANGS = ['en', 'es', 'zh-CN'];", "const SUPPORTED_LANGS = ['en', 'es', 'zh-CN', 'ru'];", 'язык ru в списке')
    patch(p, "    'zh-CN': 'Chinese (Simplified)',\n};", "    'zh-CN': 'Chinese (Simplified)',\n    ru: 'Russian',\n};", 'название языка ru')
    patch(p, "    RUSSISCH: { locale: 'ru-RU', sdkFile: 'ru_RU', appLang: 'en' },",
          "    RUSSISCH: { locale: 'ru-RU', sdkFile: 'ru_RU', appLang: 'ru' },", 'iDrive RUSSISCH -> ru')
    patch(p, "    en: { enumName: 'ENGLISCH__US', locale: 'en-US', sdkFile: 'en_US', appLang: 'en' },\n",
          "    ru: { enumName: 'RUSSISCH', locale: 'ru-RU', sdkFile: 'ru_RU', appLang: 'ru' },\n"
          "    'ru-ru': { enumName: 'RUSSISCH', locale: 'ru-RU', sdkFile: 'ru_RU', appLang: 'ru' },\n"
          "    en: { enumName: 'ENGLISCH__US', locale: 'en-US', sdkFile: 'en_US', appLang: 'en' },\n", 'ru / ru-RU')
    patch(p, "    if (prefix === 'es') {\n        return { raw: rawStr, enumName: 'SPANISCH',",
          "    if (prefix === 'ru') {\n        return { raw: rawStr, enumName: 'RUSSISCH', locale: rawStr, sdkFile: 'ru_RU', appLang: 'ru', valid: true };\n    }\n"
          "    if (prefix === 'es') {\n        return { raw: rawStr, enumName: 'SPANISCH',", 'строка языка ru-*')
    text = read(p)
    line = "    if (s === 'es' || s === 'es-es' || s === 'es-mx' || s === 'es-us') return 'es';\n"
    ru_line = "    if (s === 'ru' || s === 'ru-ru') return 'ru';\n"
    if text.count(line) == 2 and text.count(ru_line + line) != 2:
        changed.append('apps/cluster_metrics/i18n.js: ru в выборе языка')
        write(p, text.replace(ru_line + line, line).replace(line, ru_line + line))
    elif text.count(line) != 2:
        problems.append('i18n.js: выбор языка изменился в оригинале (ожидались 2 строки про es)')


# --- 2б. bmw_font.js: кириллица ---------------------------------------------------------------------
def patch_font():
    # оригинал отправляет кириллицу в шрифт «cyrillic» старого набора, которого в 0.9.20 нет (текст пропадал);
    # без этой ветки буквы берутся из шрифтов BMW iDrive, а без них — из встроенного векторного шрифта
    patch(APP / 'bmw_font.js',
          "        if (name !== 'cjk' && text && /[\\u0400-\\u04ff]/.test(text)) {\n"
          "            return origGetFn.call(fontsMod, 'cyrillic', size, text);\n"
          "        }\n        if (name === 'cyrillic' || name === 'gear') {",
          "        // idrive7-ru: кириллица шрифтами BMW / встроенным векторным, а не отсутствующим атласом «cyrillic»\n"
          "        if (name === 'cyrillic' || name === 'gear') {",
          'кириллица без отсутствующего атласа')


# --- 3. app.json -----------------------------------------------------------------------------------
def patch_app_json():
    path = APP / 'app.json'
    spec = json.loads(read(path))
    before = json.dumps(spec, sort_keys=True)
    spec['version'] = T.ru_version()
    spec['title'] = 'Cluster+'
    spec['description'] = T.DESCRIPTION
    spec['repoTitle'] = T.REPO_TITLE
    spec['repoLink'] = T.REPO_LINK
    notices = spec.get('bundleNotices', [])
    if T.NOTICE_LINE not in notices:
        notices.insert(2, T.NOTICE_LINE)
    spec['bundleNotices'] = notices
    lang = [s for s in spec.get('settings', []) if s.get('key') == 'language']
    if len(lang) != 1:
        problems.append('app.json: нет настройки language')
    elif ['ru', 'Russian'] not in lang[0]['options']:
        lang[0]['options'].append(['ru', 'Russian'])
    if json.dumps(spec, sort_keys=True) != before:
        changed.append('app.json: версия %s, язык ru, описание, ссылка на репозиторий' % T.ru_version())
        write(path, json.dumps(spec, ensure_ascii=False, indent=2) + '\n')


# --- 4. package.json, автотест ------------------------------------------------------------------------
def patch_configs():
    path = ROOT / 'package.json'
    pkg = json.loads(read(path))
    before = json.dumps(pkg, sort_keys=True)
    pkg['version'] = T.ru_version()
    pkg['scripts']['apply-ru'] = 'python3 ru/apply_ru.py'
    if json.dumps(pkg, sort_keys=True) != before:
        changed.append('package.json: версия и apply-ru')
        write(path, json.dumps(pkg, ensure_ascii=False, indent=2) + '\n')
    patch(ROOT / 'test' / 'run_tests.js',
          "assert(enStrings.indexOf('github.com/chyiz/mgu-apps') >= 0, 'Settings footer must link to github.com/chyiz/mgu-apps');",
          "assert(enStrings.indexOf('github.com/shakhid/idrive7-apps') >= 0, 'Settings footer must link to github.com/shakhid/idrive7-apps');",
          'ссылка в подвале настроек')


def main():
    patch_i18n()
    patch_font()
    patch_app_json()
    patch_other_locales()
    apply_locale()
    patch_configs()
    for line in changed:
        print('  +', line)
    if problems:
        print('ОШИБКИ:')
        for p in problems:
            print('  !', p)
        sys.exit(1)
    if CHECK and changed:
        print('Не всё наложено, запустите: python3 ru/apply_ru.py')
        sys.exit(2)
    print('Готово: Cluster+ %s (upstream %s)' % (T.ru_version(), T.UPSTREAM_VERSION))


if __name__ == '__main__':
    main()
