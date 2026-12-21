#!/usr/bin/env python3
"""Сборка Cluster Themes, HUD Widgets, Cluster Centre/Info/Layouts с автоматическим языком (en / ru).

    python3 ru/build_source.py <app_id> [--no-sdk]

Оригиналы лежат в third_party/bimmer-lab-apps и third_party/eroobeeroo-idrive7-cluster-info вместе с ядром (kit) авторов,
оно не меняется. Русские слова и кириллические ресурсы — в ru/source_apps (по идее и сборке DarkMuse1/idrive7-apps-ru,
лицензия MIT; см. NOTICE там же), дополнения к словарям — ru/source_words.py. Версия пакета без суффиксов (x.y.z).
"""
import argparse
import json
import shutil
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
LOCAL = HERE / 'source_apps'
sys.path.insert(0, str(HERE / 'auto_language'))
sys.path.insert(0, str(HERE))
import auto_language  # noqa: E402
from source_words import EXTRA_WORDS, PAGE_SHORT  # noqa: E402

PROVIDERS = {
    'cluster_info': ('eroobeeroo-cluster', 'third_party/eroobeeroo-idrive7-cluster-info'),
    'cluster_layouts': ('eroobeeroo-cluster', 'third_party/eroobeeroo-idrive7-cluster-info'),
    'cluster_centre': ('eroobeeroo-cluster', 'third_party/eroobeeroo-idrive7-cluster-info'),
    'cluster_themes': ('bimmer-lab', 'third_party/bimmer-lab-apps'),
    'idrive_hud_widgets': ('bimmer-lab', 'third_party/bimmer-lab-apps'),
}


# HUD Widgets: семь карточек компоновок в ряд, название с подписью и три режима по-русски в ширину не помещаются.
# Только при русском языке: подпись — своей строкой под названием (картинка ниже на эту строку), кнопки режимов уже.
CARD_PATCHES = [
    ("const looks = this.looks(), cols = Math.max(5, Math.ceil(looks.length / 2)), gap = 12, y0 = 84;",
     "const ru = require('./kit/i18n').getLanguage() === 'ru';\n        "
     "const looks = this.looks(), cols = Math.max(5, Math.ceil(looks.length / 2)), gap = 12, y0 = 84;"),
    ("const ih = Math.min(ch - 82, (cw - 20) * 0.624)", "const ih = Math.min(ch - (ru ? 98 : 82), (cw - 20) * 0.624)"),
    ("const ty = y + 10 + ih + 22;", "let ty = y + 10 + ih + 22;"),
    ("cv.text(this.tag(v), x + cw - 12, ty, 12, C.dim, { align: 'right', literal: true });",
     "if (ru) cv.text(this.tag(v), x + 12, ty += 16, 12, C.dim, { literal: true });\n            "
     "else cv.text(this.tag(v), x + cw - 12, ty, 12, C.dim, { align: 'right', literal: true });"),
    ("'mode:' + v + ':' + m[0]) + 6;", "'mode:' + v + ':' + m[0], ru) + (ru ? 4 : 6);"),
    ("function miniChip(cv, x, y, text, on, run, key) {\n"
     "    const w = cv.textWidth(text, 13, { font: 'bold', literal: true }) + 18, h = 28;",
     "function miniChip(cv, x, y, text, on, run, key, tight) {\n    const size = tight ? 12 : 13;\n"
     "    const w = cv.textWidth(text, size, { font: 'bold', literal: true, asIs: true }) + (tight ? 10 : 18), h = 28;"),
    ("cv.text(text, x + w / 2, y + 19, 13, on", "cv.text(text, x + w / 2, y + 19, size, on"),
    # названия режимов (Comfort, Sport, Eco Pro) остаются английскими: решение владельца
    ("on ? '#ffffff' : C.off, { align: 'center', font: 'bold', literal: true });\n    cv.target(x, y, w, h, run, key, h / 2);\n    return w;\n}\nfunction stepBtn",
     "on ? '#ffffff' : C.off, { align: 'center', font: 'bold', literal: true, asIs: true });\n    cv.target(x, y, w, h, run, key, h / 2);\n    return w;\n}\nfunction stepBtn"),
]


def localize_page(js, app):
    """Cluster Themes и HUD Widgets: надписи своей страницы (shared/page.js) переводит ru-page-text.js целыми строками."""
    shutil.copyfile(LOCAL / 'ru-page-text.js', js / 'ru-page-text.js')
    # короткие надписи только для страницы этого приложения (в общих настройках остаются полные из словаря)
    (js / 'ru-page-words.json').write_text(json.dumps(PAGE_SHORT.get(app, {}), ensure_ascii=False, indent=1), encoding='utf8')
    entry = js / 'app.js'
    body = entry.read_text(encoding='utf8')
    marker = '    start(ctx) {'
    hook = "        require('./ru-display')(ctx, require('./ru-page-text'));"
    if hook not in body:
        if body.count(marker) != 1:
            raise ValueError('Не найдено место для перевода надписей страницы')
        entry.write_text(body.replace(marker, marker + '\n' + hook, 1), encoding='utf8')
    # «Range» на вкладке перегрузок — диапазон шкалы, а в списке датчиков — запас хода: одна строка, два смысла.
    page = js / 'page.js'
    body = page.read_text(encoding='utf8')
    needle = "this.chipRow(cv, CX, y, lw, 'Range', 'gRange')"
    if needle not in body:
        raise ValueError('Не найдена строка диапазона перегрузок в page.js')
    ru = "require('./kit/i18n').getLanguage() === 'ru' ? 'Диапазон' : 'Range'"
    body = body.replace(needle, "this.chipRow(cv, CX, y, lw, " + ru + ", 'gRange')", 1)
    if app == 'idrive_hud_widgets':
        for old, new in CARD_PATCHES:
            if body.count(old) != 1:
                raise ValueError('Не найдено место в карточках компоновок page.js: ' + old)
            body = body.replace(old, new)
    page.write_text(body, encoding='utf8')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('app', choices=sorted(PROVIDERS))
    ap.add_argument('--no-sdk', action='store_true')
    ap.add_argument('--sdk', default=str(ROOT / 'oap-sdk'))
    ap.add_argument('--dist', default=None)
    args = ap.parse_args()
    provider, rel = PROVIDERS[args.app]
    source = ROOT / rel
    dist = Path(args.dist) if args.dist else source / 'dist'
    sys.path.insert(0, str(source / 'kit' / 'tools'))
    import build as author
    import localize
    localize.LOCALES = LOCAL / 'localization' / provider
    localize.package_version = lambda version, language: version
    author.package_version = localize.package_version
    author.DIST = str(dist.resolve())
    author.SDK = str(Path(args.sdk).resolve())
    if args.no_sdk:  # пустая заглушка: SDK не распространяется, в пакет он не попадёт
        stub = Path(tempfile.mkdtemp(prefix='mgu-sdk-stub-'))
        (stub / 'index.js').write_text('', encoding='utf-8')
        (stub / 'package.json').write_text('{"name":"oap-sdk","version":"0.0.0"}', encoding='utf-8')
        author.SDK = str(stub)

    def only_russian(kit, overlay=None):
        words = json.loads((Path(overlay) / 'ru.json').read_text(encoding='utf-8'))
        words.update(EXTRA_WORDS.get(provider, {}))
        words.update(EXTRA_WORDS.get(args.app, {}))
        return {'en': {}, 'ru': words}
    auto_language.collect_languages = only_russian

    assets = LOCAL / 'localization/assets'
    if provider == 'bimmer-lab':
        # В дереве автора нет кириллического ресурса: кладём его во временную копию kit.
        with tempfile.TemporaryDirectory(prefix='mgu-ru-kit-') as temp:
            kit = Path(temp) / 'kit'
            shutil.copytree(str(source / 'kit'), str(kit))
            dest = kit / 'localization/fonts/cyrillic-ru.json'
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(assets / 'bimmer-kit/cyrillic-ru.json', dest)
            author.KIT = str(kit)
            author.build(args.app, 'en')
            author.KIT = str(source / 'kit')
    else:
        author.build(args.app, 'en')

    stage = Path(author.DIST) / args.app
    js = stage / 'source/javascript'
    if args.no_sdk:  # SDK не распространяется: машина подставляет свой
        shutil.rmtree(stage / 'source/node_modules/oap-sdk', ignore_errors=True)
    shutil.copyfile(LOCAL / 'ru-display.js', js / 'ru-display.js')
    shutil.copyfile(LOCAL / 'ru-text.js', js / 'ru-text.js')
    if provider == 'eroobeeroo-cluster':
        for p in (assets / 'cluster-kit').glob('*.json'):
            if p.name != 'index.json':
                shutil.copyfile(p, js / 'kit/fonts' / p.name)
        shutil.copyfile(assets / 'cluster-kit/index.json', js / 'ru-fonts.json')
        shutil.copyfile(LOCAL / 'ru-fonts.js', js / 'ru-fonts.js')
        entry = js / 'app.js'
        body = entry.read_bytes()
        assert body.startswith(b"'use strict';")
        entry.write_bytes(body.replace(b"'use strict';", b"'use strict';\nrequire('./ru-fonts');", 1))
        if args.app in ('cluster_layouts', 'cluster_centre'):
            body = entry.read_text(encoding='utf8')
            marker = '    async start(ctx) {'
            hook = "        require('./ru-display')(ctx);"
            if hook not in body:
                if body.count(marker) != 1:
                    raise ValueError('Не найдено место для перевода надписей: ' + args.app)
                entry.write_text(body.replace(marker, marker + '\n' + hook, 1), encoding='utf8')
            for p in (assets / 'cluster-sdf').iterdir():
                shutil.copyfile(p, js / p.name)
    else:
        # Страница приложения (shared/page.js) рисует свои надписи с literal: true, мимо словаря:
        # переводим их на границе рисования, как в Cluster Layouts.
        localize_page(js, args.app)
        import pack_data
        with tempfile.TemporaryDirectory(prefix='mgu-ru-hud-') as temp:
            hud = Path(temp) / 'hud'
            shutil.copytree(source / 'apps' / args.app / 'hud', hud)
            overlay = assets / 'bimmer-hud' / args.app
            for p in overlay.rglob('*'):
                if p.is_file():
                    dest = hud / p.relative_to(overlay)
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(p, dest)
            pack_data.pack(str(hud), str(js / 'hud.pack'))
    shutil.copyfile(LOCAL / 'localization/fonts/OFL-NotoSans.txt', js / 'OFL-NotoSans.txt')

    spec = json.loads((source / 'apps' / args.app / 'app.json').read_text(encoding='utf-8'))
    fonts = {}
    if provider == 'bimmer-lab':
        fonts['cyrillic'] = assets / 'bimmer-kit/cyrillic-ru.json'
    audit = auto_language.configure_author_stage(author, args.app, spec, LOCAL / 'localization' / provider, fonts)
    print('auto-language: %s %s, языки %s' % (args.app, spec['version'], audit['languages']))


if __name__ == '__main__':
    main()
