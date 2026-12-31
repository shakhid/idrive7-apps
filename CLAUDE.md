# idrive7-ru: правила работы (для Claude)

Репозиторий `shakhid/idrive7-apps`: русские версии приложений iDrive 7 (MGU) для MGU Store и собственные приложения владельца (HUD Signals, Auto Drive Mode и Auto Drive Mode X, Навигатор CarPlay в коде, Best IPTV живёт в другом репозитории `shakhid/BestIPTV`). Подробности про каждое приложение, сборку и перенос оригиналов: `docs/MAINTAINING.md`. Здесь только правила и команды, которые нужно знать с первой минуты.

## Общение

* Отвечать по-русски, коротко (владелец чаще читает с телефона). Сначала ответ, без вступлений.
* Для визуальных и поведенческих изменений сначала показать макет или план и ждать «делай».
* Не обходить запреты: если действие запрещено (прокси, права, классификатор), так и сказать, а не искать обходной путь.

## Порядок работы

* «Всегда мержи и выпускай»: когда тесты и CI зелёные, PR сливается (squash) и релиз выпускается без вопросов. Релизы по одному.
* Коммит, пуш и PR — отдельные шаги. Коммиты оканчиваются строками:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` и `Claude-Session: <ссылка на сессию>`.
  В PR в конце: `🤖 Generated with [Claude Code](https://claude.com/claude-code)` и ссылка на сессию.
  В чужих репозиториях ссылку на сессию в коммит и PR не ставить.
* Сообщения коммитов и заголовки PR — на английском (GitHub показывает их в списке файлов). Старую историю не переписывать.
* В README «моё приложение» / «my own app» писать только в таблице приложений, не в тексте разделов.
* iDrive Touchpad — программа для проверки: в README не описывать (владелец, 2026-12-31). С 2026-12-31 убрана из Store: сенсор переносится в Auto Drive Mode X (его слово), код остаётся. В iDrive Buttons и обычный Auto Drive Mode только по его слову.
* Ветки вида `claude/<тема>`, в `main` напрямую не пушить.

## Версии

* **Переводы оригиналов:** номер версии всегда как у оригинала. Мы только переводим, версию не меняем. Если что-то переиздаём без изменения версии оригинала (например, поменяли название в Store), версия остаётся той же.
* **Собственные приложения** (HUD Signals (`vr_hud_turn`) и его сервис, Auto Drive Mode, Auto Drive Mode X, iDrive Buttons, iDrive Touchpad, Best IPTV): версия растёт. Следующая версия Auto Drive Mode (`auto_drive_mode_basic`) 0.5.7, Auto Drive Mode X (`auto_drive_mode`, id прежний, чтобы обновлялась) 0.6.0 (собрана с сенсором, ждёт слова владельца); правку `logic.js` и других общих файлов выпускать сразу в обеих, а общих файлов экрана (`screen.js`, `pages.js`, `page*.js`, `draw.js`) ещё и в iDrive Buttons. Следующая iDrive Buttons 0.3.1, iDrive Buttons Service (`nav-buttongate`) 0.2.7, iDrive Touchpad (`idrive_touchpad`) 0.1.9. После 9 повышается средний номер, а не последний: после 0.3.9 идёт 0.4.0 (правило владельца).
* Версия в теге и в `app.json` должна совпадать.

## MGU Store

* Названия приложений всегда и везде английские, как у оригинала: в Store (`title` в `release/extra_components.json`) и в машине на любом языке (`ru/auto_language` переводит название само в себя). Без исключений, Auto Drive Mode тоже (с 0.2.0).
* Описание в Store: `English: … Русский: …`. Исключение (владелец, 2026-12-25, HUD Signals с 2026-12-28): у HUD Signals и его сервиса, Auto Drive Mode, Auto Drive Mode X, iDrive Buttons, iDrive Buttons Service и iDrive Touchpad короткое описание только на английском; у X и iDrive Buttons в нём же пояснения к настройкам (владелец, 2026-12-26), в меню их строками не ставить. Символ «•» в шрифте Store показывается как «?», использовать «-».
* Убрать приложение из Store: удалить компонент из `release/extra_components.json` и дописать его id в список `removed`, потом выпустить любой релиз (каталог пересоберётся). Код можно оставить.

## Релиз

Теги вида `<id>@<версия>`; компоненты описаны в `release/extra_components.json`.

```
# запустить релиз
gh api -X POST repos/shakhid/idrive7-apps/actions/workflows/release.yml/dispatches -f ref=main -f 'inputs[tag]=<id>@<версия>'
# смотреть ход
gh api 'repos/shakhid/idrive7-apps/actions/workflows/release.yml/runs?per_page=1' --jq '.workflow_runs[0]|"\(.status) \(.conclusion)"'
# PR и CI
gh api repos/shakhid/idrive7-apps/pulls -X POST -f title=… -f head=<ветка> -f base=main -f body=…
gh api repos/shakhid/idrive7-apps/commits/<sha>/check-runs --jq '[.check_runs[]|"\(.name):\(.status):\(.conclusion)"]'
gh api -X PUT repos/shakhid/idrive7-apps/pulls/<N>/merge -f merge_method=squash
```

После релиза проверить каталог: скачать `catalog.json` из релиза `catalog` (`gh api repos/shakhid/idrive7-apps/releases/tags/catalog`, затем `-H 'Accept: application/octet-stream' releases/assets/<id>`) и убедиться в версии, названии и отсутствии удалённых приложений. Любой запуск релиза пересобирает каталог.

## Сборка и проверки

* Наборы cauliflowermossgrape (Ambient config, Live Data, Redline, Engine Config): `python3 ru/apply_cmg.py` (идемпотентно, `--check` только проверяет), потом `python3 ru/build_auto.py third_party/cauliflowermossgrape-apps <id> --no-sdk`. Переводы: `ru/cmg_translations.py`. Фразы с числом внутри («{n} flashes») переводятся шаблоном, а не по частям.
* Остальные приложения: `ru/build_source.py`, `ru/apply_*.py`, словари `ru/app_words.py`, `ru/source_words.py` (см. `docs/MAINTAINING.md`).
* Тесты: `node test/run_tests.js` (нужна предварительная сборка Cluster+: `python3 scripts/mgu_build.py --stub-sdk cluster_metrics`), отдельные: `node test/hud_turn_test.js`, `hud_turn_pages_test.js`, `auto_drive_mode_test.js`, `auto_drive_mode_basic_test.js`, `auto_drive_mode_pages_test.js`, `carplay_turn_test.js`, `idrive_touchpad_test.js`. Без `dist/` `run_tests.js` падает на сборке `cluster_metrics`, это не ошибка кода; в CI он проходит.
* GitHub Actions: бесплатный тариф, лимит хранилища 0,5 ГБ, бюджеты $0, релизы в него не входят.

## Правки поверх оригиналов

Это наши правки, их нужно переносить при обновлении оригинала (сравнивать с `UPSTREAM_COMMIT`):
* Ambient config: только шаблоны чисел в рычаге (работа как у оригинала, правку Sport Individual = Adaptive не переносить).
* Redline: в зазоре индикаторов «Close» заменено на «Narrow» (в словаре набора «Close» = «Закрыть»).
* Cluster+: правок нет, с 0.10.9 это оригинал chyiz без изменений (русский уже в нём).

## Чужие репозитории

Вклад в репозитории авторов идёт через форк владельца (`shakhid`): форк создаёт владелец на сайте (из сессии это запрещено прокси), я готовлю и пушу ветку, PR создаёт владелец по ссылке сравнения. Открытые: `chyiz/idrive7-cluster-plus` PR 13 (русский для Cluster+), `cauliflowermossgrape/idrive7-apps` PR 324 (строки `ru.tsv`) и просьба в issue 323 (время и снежинка между стрелками Redline, выключатель середины, шаг размера 10).

## Что нельзя

* Не публиковать и не коммитить секреты, токены, ссылки на приватные чаты.
* Не менять версию переводов и не писать в чужие репозитории напрямую.
