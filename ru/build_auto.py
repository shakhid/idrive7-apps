#!/usr/bin/env python3
"""Сборка пакета с автоматическим языком (английский / русский по языку головного устройства).

    python3 ru/build_auto.py <корень набора> <app_id> [--no-sdk]

Корень набора — каталог с kit/tools/build.py (third_party/cauliflowermossgrape-idrive7-apps или
snorkmitzumi-idrive-apps). Английский пакет собирается штатным build.py, затем ru/auto_language
(по идее и коду DarkMuse1/idrive7-apps-ru, лицензия MIT) делает его двуязычным: словарь ru, шрифт,
подписка на язык HMI, многоязычные ресурсы Store и меню. Версия пакета без суффиксов (x.y.z).
"""
import argparse
import importlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / 'auto_language'))
import auto_language  # noqa: E402
sys.path.insert(0, str(HERE))
from app_words import APP_WORDS  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('root')
    ap.add_argument('app')
    ap.add_argument('--app-root', help='корень репозитория с apps/<id> (если приложение лежит вне набора)')
    ap.add_argument('--no-sdk', action='store_true')
    ap.add_argument('--preview-only', action='store_true')
    args = ap.parse_args()
    root = Path(args.root).resolve()
    if args.app_root:  # набор chyiz находит приложения по --app-root
        sys.argv = [sys.argv[0], '--app-root', args.app_root]
    sys.path.insert(0, str(root / 'kit' / 'tools'))
    build = importlib.import_module('build')
    localize = importlib.import_module('localize')
    localize.package_version = lambda version, language: version
    build.package_version = localize.package_version
    # набор cauliflowermossgrape-apps не знает --app-root: приложение из apps/ репозитория, сборка в его dist/
    if args.app_root and not hasattr(build, 'resolve_app_root') and hasattr(build, 'APPS'):
        build.APPS = str(Path(args.app_root).resolve() / 'apps')

    # "repoLink" с {version}: строка репозитория в меню показывает версию приложения (по-русски «версия»)
    app_dir = Path(args.app_root or root) / 'apps' / args.app
    raw = json.loads((app_dir / 'app.json').read_text(encoding='utf-8'))
    link_words = {}
    if raw.get('versionRow'):
        # строка «Version x.y.z» внизу меню (versionRow в app.json) -> «Версия x.y.z»
        link_words['Version ' + raw['version']] = 'Версия ' + raw['version']
    if '{version}' in raw.get('repoLink', ''):
        link = raw['repoLink'].format(version=raw['version'])
        link_words[link] = link.replace('version', 'версия')
        real_json = build.json

        class _Json:
            def __getattr__(self, name):
                return getattr(real_json, name)

            def load(self, f, *a, **k):
                d = real_json.load(f, *a, **k)
                if isinstance(d, dict) and d.get('id') == args.app and '{version}' in d.get('repoLink', ''):
                    d['repoLink'] = d['repoLink'].format(version=d['version'])
                return d
        build.json = _Json()

    def only_russian(kit, overlay=None):
        words = json.loads((Path(kit) / 'runtime' / 'locales' / 'ru.json').read_text(encoding='utf-8'))
        words.update(APP_WORDS.get(args.app, {}))
        words.update(link_words)
        return {'en': {}, 'ru': words}
    auto_language.collect_languages = only_russian

    import inspect
    params = inspect.signature(build.build).parameters
    if 'omit_sdk' in params:  # набор chyiz
        build.build(args.app, 'en', omit_sdk=args.no_sdk)
    elif 'preview_only' not in params:  # набор M850i-amn (Side View)
        build.build(args.app, 'en', no_sdk=args.no_sdk)
    else:
        build.build(args.app, 'en', preview_only=args.preview_only, no_sdk=args.no_sdk)
    if args.preview_only:
        return
    spec = json.loads((Path(args.app_root or root) / 'apps' / args.app / 'app.json').read_text(encoding='utf-8'))
    if '{version}' in spec.get('repoLink', ''):
        spec['repoLink'] = spec['repoLink'].format(version=spec['version'])
    audit = auto_language.configure_author_stage(build, args.app, spec)
    print('auto-language: %s %s, языки %s' % (args.app, spec['version'], audit['languages']))


if __name__ == '__main__':
    main()
