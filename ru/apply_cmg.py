#!/usr/bin/env python3
"""Готовит набор third_party/cauliflowermossgrape-apps к двуязычной сборке без oap-sdk.

    python3 ru/apply_cmg.py            # наложить (повторный запуск безопасен)
    python3 ru/apply_cmg.py --check    # только проверить, что всё уже наложено

Набор — копия нужных частей cauliflowermossgrape/idrive7-apps (MIT): Ambient config, Live Data,
Redline, Engine Config. Русский словарь и база кодов ошибок в нём уже есть
(перевод Ивана, GitHub Fieldistor); здесь скрипт (идемпотентно):
  1. kit/runtime/locales/ru.json: к словарю оригинала добавляет слова из ru/cmg_translations.py;
  2. kit/tools/localize.py: версия пакета ru без суффикса (Магазин принимает только x.y.z);
  3. kit/tools/build.py: флаг --no-sdk (пакет без oap-sdk BMW, его нельзя распространять).
Версии русских сборок совпадают с версиями оригинала.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import cmg_translations as T  # noqa: E402

SRC = ROOT / 'third_party' / 'cauliflowermossgrape-apps'
KIT = SRC / 'kit'
CHECK = '--check' in sys.argv
problems, changed = [], []


def read(p):
    return Path(p).read_text(encoding='utf-8')


def write(p, text):
    if not CHECK:
        Path(p).parent.mkdir(parents=True, exist_ok=True)
        Path(p).write_text(text, encoding='utf-8', newline='\n')


def patch(path, old, new, what):
    text = read(path)
    if new in text:
        return
    if text.count(old) != 1:
        problems.append('%s: не найден фрагмент «%s» (оригинал изменился?)' % (Path(path).name, what))
        return
    changed.append('%s: %s' % (Path(path).name, what))
    write(path, text.replace(old, new))


def option_strings():
    found = set()

    def walk(o):
        if isinstance(o, str):
            found.add(o)
        elif isinstance(o, list):
            for v in o:
                walk(v)
        elif isinstance(o, dict):
            if o.get('steps') and o.get('unit'):  # подписи числовых вариантов собирает build.py: «%g unit»
                for v in o['steps']:
                    if isinstance(v, (int, float)):
                        found.add(('%g' % v) + ' ' + o['unit'])
            for v in o.values():
                walk(v)
    for spec in sorted((SRC / 'apps').glob('*/app.json')):
        walk(json.loads(read(spec)))
    return found


def wanted_words():
    words = T.all_words()
    words.update(T.numeric_words(option_strings()))
    return words


def apply_words():
    path = KIT / 'runtime' / 'locales' / 'ru.json'
    base = json.loads(read(path))
    merged = dict(base)
    for key, value in wanted_words().items():
        merged.setdefault(key, value) if key in T.KEEP_UPSTREAM else merged.__setitem__(key, value)
    if merged != base:
        changed.append('ru.json: добавлено %d слов' % (len(merged) - len(base)))
        write(path, json.dumps(merged, ensure_ascii=False, indent=2) + '\n')
    return merged


NOTICE_HEAD = ('# Notice\n\nAmbient config, Live Data, Redline, Engine Config: '
               'cauliflowermossgrape/idrive7-apps (MIT, `LICENSE`). The Store is by Robert Nisipeanu.\n')


def check_font():
    atlas = json.loads(read(KIT / 'localization' / 'fonts' / 'cyrillic-ru.json'))
    glyphs = set()
    for size in atlas['sizes']:
        glyphs.update(int(k) for k in size['glyphs'])
    used = {ord(c) for v in wanted_words().values() for c in v}
    missing = sorted(c for c in used if c > 127 and c not in glyphs)
    if missing:
        problems.append('в атласе шрифта нет символов: ' + ' '.join(repr(chr(c)) for c in missing))


def main():
    apply_words()
    check_font()
    patch(KIT / 'tools' / 'localize.py',
          "    return version if language == 'en' else version + '-' + language.lower().replace('-', '.') + '.' + str(revisions.get(language, 1))",
          "    if language == 'ru':  # Магазин принимает только x.y.z; ревизия перевода уже внутри версии\n"
          "        return version\n"
          "    return version if language == 'en' else version + '-' + language.lower().replace('-', '.') + '.' + str(revisions.get(language, 1))",
          'версия пакета без суффикса для ru')
    bp = KIT / 'tools' / 'build.py'
    patch(bp, "def build(app_id, language='en', preview_only=False):",
          "def build(app_id, language='en', preview_only=False, no_sdk=False):", 'build(): параметр no_sdk')
    patch(bp, "    if not preview_only and not all(os.path.isfile(os.path.join(SDK, name)) for name in ('index.js', 'package.json')):",
          "    if not preview_only and not no_sdk and not all(os.path.isfile(os.path.join(SDK, name)) for name in ('index.js', 'package.json')):",
          'проверка SDK пропускается с no_sdk')
    patch(bp, "    shutil.copy(os.path.join(SDK, 'index.js'), os.path.join(src, 'node_modules', 'oap-sdk', 'index.js'))\n"
              "    shutil.copy(os.path.join(SDK, 'package.json'), os.path.join(src, 'node_modules', 'oap-sdk', 'package.json'))\n",
          "    if no_sdk:  # пакет без oap-sdk BMW (его нельзя распространять; блок головного устройства делает модуль сам)\n"
          "        shutil.rmtree(os.path.join(src, 'node_modules'), ignore_errors=True)\n"
          "    else:\n"
          "        shutil.copy(os.path.join(SDK, 'index.js'), os.path.join(src, 'node_modules', 'oap-sdk', 'index.js'))\n"
          "        shutil.copy(os.path.join(SDK, 'package.json'), os.path.join(src, 'node_modules', 'oap-sdk', 'package.json'))\n",
          'без копирования oap-sdk')
    patch(bp, "        # the project's own credit, last row\n",
          "        # idrive7-ru: an app of this repository names it (app.json repoTitle / repoLink), before the kit's credit\n"
          "        if spec.get('repoLink'):\n"
          "            own_title, own_link = sid(app, 'REPO_OWN_TITLE'), sid(app, 'REPO_OWN_LINK')\n"
          "            strings[own_title], strings[own_link] = spec.get('repoTitle', 'GitHub Repository'), spec['repoLink']\n"
          "            items.append(comp('tworow', 'REPO_OWN', rows=[{\n"
          "                'Text1stRow': {'value': own_title, 'type': 'StringId'},\n"
          "                'Text2ndRow': {'value': own_link, 'type': 'StringId'},\n"
          "            }]))\n"
          "        # the project's own credit, last row\n",
          'строка репозитория приложения (repoTitle / repoLink)')
    patch(bp, "    parser.add_argument('apps', nargs='*')\n    args = parser.parse_args()",
          "    parser.add_argument('--no-sdk', action='store_true', help='archives without BMW oap-sdk, to publish')\n"
          "    parser.add_argument('apps', nargs='*')\n    args = parser.parse_args()", 'флаг --no-sdk')
    patch(bp, "        build(i, args.language, preview_only=args.preview_only)\n",
          "        build(i, args.language, preview_only=args.preview_only, no_sdk=args.no_sdk)\n", 'вызов build с no_sdk')
    # Ambient config: Sport Individual (PHEV) делит цвет и анимацию с Adaptive (добавил shakhid)
    amb = SRC / 'apps' / 'ambient_config'
    patch(amb / 'ambient.js', "15: 'sport', 16: 'sport', 23: 'sport'", "15: 'sport', 16: 'adaptive', 23: 'sport'",
          'PHEV Sport Individual входит в группу Adaptive')
    patch(amb / 'ambient.js', "const mode = /ADAPTIV/.test(w) ? 'adaptive'", "const mode = /ADAPTIV|PHEV.*SPORT.*INDIVIDUAL/.test(w) ? 'adaptive'",
          'неизвестное имя PHEV Sport Individual — тоже Adaptive')
    mp = amb / 'main.js'
    # modeTitle живёт там же, где интерфейс (ambient из ctx.background), а не в background()
    old_line = "\n    const modeTitle = (m) => (m === 'adaptive' && ambient.modes().indexOf('hybrid') >= 0 ? 'Adaptive / Sport Ind.' : MODE_NAMES[m]);"
    if old_line in read(mp):
        changed.append('main.js: modeTitle перенесён в область интерфейса')
        write(mp, read(mp).replace(old_line, ''))
    patch(mp, "        const { ambient, lights, control, active, others, strobe, checks, lookAgain } = ctx.background || await background(ctx);\n",
          "        const { ambient, lights, control, active, others, strobe, checks, lookAgain } = ctx.background || await background(ctx);\n"
          "        const modeTitle = (m) => (m === 'adaptive' && ambient.modes().indexOf('hybrid') >= 0 ? 'Adaptive / Sport Ind.' : MODE_NAMES[m]);\n",
          'modeTitle: Adaptive / Sport Ind. в заголовках')
    if read(mp).count('MODE_NAMES[editing]'):
        changed.append('main.js: заголовки панелей через modeTitle')
        write(mp, read(mp).replace('MODE_NAMES[editing]', 'modeTitle(editing)'))
    # Ambient config: фразы с числом в середине (рычаг: моргания, удержание) — шаблоном, иначе переводчик набора
    # их не находит (кусок фразы рядом с цифрой не совпадает) и строка выходит наполовину английской
    patch(mp, "G.button(cv, t, 520, 356, 106, 42, pulls + ' flashes',",
          "G.button(cv, t, 520, 356, 106, 42, translate('{n} flashes').replace('{n}', pulls),", 'рычаг: «N flashes» шаблоном')
    patch(mp, "G.button(cv, t, 634, 356, 106, 42, 'Hold ' + holdS,",
          "G.button(cv, t, 634, 356, 106, 42, translate('Hold {s} s').replace('{s}', holdNum),", 'рычаг: «Hold N s» шаблоном')
    patch(mp, "cv.text('Lever start: flash the high beam ' + pulls + ' times quickly while parked to start it. Hold the stalk on ' + holdS + ' to stop it.',",
          "cv.text(translate('Lever start: flash the high beam {n} times quickly while parked to start it. Hold the stalk on {s} s to stop it.')"
          ".replace('{n}', pulls).replace('{s}', holdNum),", 'рычаг: подсказка шаблоном')
    patch(mp, "holdS = holdMs / 1000 + ' s';\n",
          "holdS = holdMs / 1000 + ' s';\n"
          "            const holdNum = String(holdMs / 1000).replace('.', require('./kit/i18n').getLanguage() === 'ru' ? ',' : '.');\n",
          'рычаг: число секунд (в русском с запятой)')
    # Redline: зазор между стрелками «Close» в словаре набора — «Закрыть»; здесь это «Узко» (в оригинале слово «Close» только тут)
    rl = SRC / 'apps' / 'redline'
    patch(rl / 'main.js', "[['close', 'Close'], ['normal', 'Normal'], ['wide', 'Wide']]", "[['close', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide']]",
          'индикаторы: зазор «Narrow» вместо «Close»')
    # Redline: пример на вкладке «Индикаторы» склеивается из частей — переводим шаблоном и каждую часть отдельно
    patch(rl / 'main.js', "'A sample: the left turn signal and ' + mid", "translate('A sample: the left turn signal and {x}').replace('{x}', translate(mid))",
          'индикаторы: образец шаблоном')
    rspec = json.loads(read(rl / 'app.json'))
    for item in rspec.get('settings', []):
        if item.get('key') == 'hudIndGap' and ['close', 'Close'] in item.get('options', []):
            item['options'] = [['close', 'Narrow'] if o == ['close', 'Close'] else o for o in item['options']]
            changed.append('app.json: индикаторы: зазор «Narrow» вместо «Close»')
            write(rl / 'app.json', json.dumps(rspec, ensure_ascii=False, indent=2) + '\n')
    for app, description in T.DESCRIPTIONS.items():
        path = SRC / 'apps' / app / 'app.json'
        spec = json.loads(read(path))
        texts = {'ru': {'title': T.TITLES[app], 'description': description}}
        if spec.get('description') != description or spec.get('texts') != texts:
            changed.append('%s/app.json: описание и русское название' % app)
            spec['description'] = description
            spec['texts'] = texts
            write(path, json.dumps(spec, ensure_ascii=False, indent=2) + '\n')
    notice = SRC / 'NOTICE.md'
    text = read(notice) if notice.exists() else NOTICE_HEAD
    if T.NOTICE_LINE not in text:
        changed.append('NOTICE.md: строка о переводе')
        write(notice, text.rstrip('\n') + '\n\n' + T.NOTICE_LINE + '\n')
    for c in changed:
        print(('нужно: ' if CHECK else 'сделано: ') + c)
    for p in problems:
        print('ОШИБКА: ' + p)
    if problems or (CHECK and changed):
        sys.exit(1)
    print('ok')


main()
