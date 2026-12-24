# Для разработчика: сборка, перевод, выпуск

## Выпуск версии

Тег `cluster_metrics@<x.y.z>` (например `cluster_metrics@0.9.20`) запускает GitHub Actions «Publish MGU Store Release»:
собирает пакет без `oap-sdk`, публикует его в релиз с тем же именем и обновляет общий релиз `catalog`.
Версия в теге должна совпадать с версией в `app.json`. Локально: `node release/build_catalog.js` (результат в `out/`).

## Структура репозитория

```
apps/cluster_metrics/   исходники Cluster+ (оригинал chyiz без правок)
vendor/mgu-kit/         ядро Cluster+ (копия chyiz/mgu-kit)
third_party/            копии оригиналов авторов (с их kit и лицензиями), из них собираются остальные приложения
  cauliflowermossgrape-idrive7-apps/   общий kit (до 0.9.20 — и для Cluster+; сейчас для Auto Drive Mode и др.)
  snorkmitzumi-idrive-apps/            Cockpit
  hexlay-idrive7-system-monitor/       System Monitor
  justanotherpu-mgu-apps/              iDrive Monitor
  m850i-amn-idrive7-apps/              Side View и amn-sideview-cam
  cauliflowermossgrape-apps/           Ambient config, Live Data, Redline, Engine Config
  asloocod-mgu-apps/                   Поворотники на HUD (vr_hud_turn и сервис vr-hud-turn)
  bimmer-lab-apps/                     Cluster Themes и HUD Widgets
  eroobeeroo-idrive7-cluster-info/     Cluster Centre, Cluster Info и Cluster Layouts
ru/                     скрипты перевода (apply_*.py) и сборка с автоматическим языком
release/                сборка каталога MGU Store
docs/                   скриншоты
test/ shared/ scripts/ bench/   тесты и вспомогательное
```

## Cluster+ (с 0.10.9 — оригинал без правок)

Русский перевод принят автором (chyiz/idrive7-cluster-plus, PR 13) и входит в оригинал, поэтому здесь лежит его копия
без изменений: коммит `9738cefa18ad0e04a308b2c6628743607f562994`, ядро `vendor/mgu-kit` (у автора подмодуль chyiz/mgu-kit, здесь копия)
`65b97d7092d05bcf1df89eb02593696826238197`. Прежние `ru/apply_ru.py`, `ru/cluster_plus_ru.py`, `ru/translations.py` удалены.
Наше только описание в Store (`release/extra_components.json`). Версия как у оригинала (**0.10.9**).

Обновление: заменить из оригинала `apps/cluster_metrics`, `scripts/`, `bench/`, `vendor/mgu-kit`, `test/run_tests.js`,
`test/hu_mock.js`, `package.json`, `mgu-repo.json`, `upstream.json`; обновить коммиты и версию здесь и в README.
Проверка: `python3 scripts/upstream.py verify && python3 scripts/mgu_build.py --stub-sdk cluster_metrics && node test/run_tests.js`;
пакет `--omit-sdk` должен по содержимому совпасть с выпуском автора `cluster_metrics@<версия>` в chyiz/mgu-apps.

## Ambient config

С 2.8.24 (20.12.2026) приложение как у оригинала, только перевод: прежняя правка «Sport Individual (PHEV) = Adaptive» убрана по желанию владельца. В `ru/apply_cmg.py` для него остались только шаблоны фраз с числом (рычаг).

# Сборка, перевод и тесты по приложениям

## Cockpit

* Исходники — `third_party/snorkmitzumi-idrive-apps/` (копия `snorkmitzumi/idrive-apps` 3.3.3, лицензия PolyForm Noncommercial: только некоммерческое использование).
* Перевод — `ru/cockpit_translations.py`, наложение — `python3 ru/apply_cockpit.py` (`--check` проверяет).
  Добавляет слова в `kit/runtime/locales/ru.json`, убирает суффикс `-ru.1` у версии, версия как у оригинала (**3.3.3**), при новой версии оригинала меняется `UPSTREAM_VERSION`.
* Сборка: `cd third_party/snorkmitzumi-idrive-apps && python3 kit/tools/build.py cockpit_combo --language ru --no-sdk`; тесты — `kit/tools/test_*.js`.
* Cockpit Plus 1.6.0 (20.12.2026) сделан заново на основе Cockpit 3.3.1: мои правки 1.5.1 (против Cockpit 3.1.7) перенесены трёхсторонним слиянием (`draw.js`, `main.js`, `reads.js`, `signals.js`; в `app.json` — свой id и loggingId OAX1, ВВ-батарея в `config.battery`, `scaling.hvTemp`, `statusBatteryTemperature`, без настройки xDrive, «Поездки» выключены по умолчанию). Его правки в `shared/ambient_config` (`setGroup`, `cockpit_plus` в PEER_NAMES) и `kit/tools/test_ambient_modes.js` переносить при обновлении. `test_cockpit_plus.js` — тест Cockpit с теми же изменениями, при обновлении сливать с новым `test_combo.js`.
* Cockpit Plus 1.6.1 (22.12.2026) = Cockpit 3.3.3 (`37f6dc4`): дифф оригинала 3.3.1 → 3.3.3 наложен и на `cockpit_plus` (`signals.js`, `values.js`, `test_cockpit_plus.js`), мои правки не тронуты.
* Релиз: тег `cockpit_combo@3.3.3`. Строки только для журнала и технические идентификаторы остаются английскими.

## Поворотники на HUD

Сборка: `python3 ru/build_auto.py third_party/asloocod-mgu-apps vr_hud_turn --no-sdk`. Релиз: теги `vr-hud-turn@0.3.2`, затем `vr_hud_turn@0.2.2` (настройка «Стрелки на уровне»: времени или середины двух строк). 0.3.1 / 0.2.1: Auto Hold на месте температуры, время остаётся. 0.3.0 / 0.2.0: время, температура, снежинка и Auto Hold между стрелками (`middle.js`, `cardata.js`, `glyphs.json`): отдельный слой-картинка, время с приборки (`KombiIF.statusShowTimeDate`, часы головного устройства идут по UTC). В настройках расстояние «Авто» = −1, размер «Авто» = 0; старые сохранённые 0 и 100 значат то же, что раньше. 0.1.10: название всегда английское. С 0.1.9 / 0.2.7 Sport убран: одно место стрелок во всех режимах, сервис режим езды (FES) не читает, mode.js удалён. Тест: `node test/hud_turn_test.js`.

Мои изменения (серая / белая не мигающая стрелка) уже в `tools/vr-hud-turn` и `apps/vr_hud_turn`: при обновлении оригинала переносить их заново (диф с `UPSTREAM_COMMIT`). Тесты: `node test/hud_turn_test.js`.

## Авто режим (auto_drive_mode)

Моё приложение для подзаряжаемого гибрида: режим движения по скорости (например Hybrid ниже порога, Sport Individual выше). Один пакет без сервиса, `autostart`: работает в фоне с запуска машины, экран нужен только для настроек.

* Исходники — `apps/auto_drive_mode/`: `logic.js` (решения: пороги, задержка, ручной выбор, повторы; без кода машины, гоняется на поддельных часах), `vehiclestate.js` (состояние машины, только чтение), `view.js` (строки экрана и запрос режима), `main.js` (подписки на скорость, режим и состояние, запись режима).
* В машину пишется только `fesVehicleDynamicSwitchHMI` (штатный переключатель режимов, так же как Battery Control в eDrive); запрос и номера режимов — по `batterycontrol.js` из idrive7-apps (MIT). Ничего не делается, пока машина не «готова ехать» (состояние 10); таймеров-опросов нет.
* Сборка: `python3 ru/build_auto.py third_party/cauliflowermossgrape-idrive7-apps auto_drive_mode --app-root . --no-sdk`. Релиз: тег `auto_drive_mode@0.2.2` (0.2.2: CarPlay как в iDrive Buttons 0.1.3 — по отпусканию, долгое нажатие — BMW, повтор; своя настройка «CarPlay: задержка после отпускания», по умолчанию 0; 0.2.0: название и в машине на русском — Auto Drive Mode; 0.2.1: настройки «NAV открывает CarPlay» и «MAP открывает CarPlay», по умолчанию выключены. Контроллер — `carplay.js`, копия `apps/idrive_buttons/logic.js`, тест следит, чтобы они совпадали; задержка 300 мс). Тесты: `node test/auto_drive_mode_test.js`.
* Быстрый старт (0.3.7; в 0.3.9 после стоянки кнопки сработали с первого нажатия, лог владельца 2026-12-24): CarPlay подключается последним, кнопки и экраны BMW его не ждут; в первую минуту поездки (`EARLY_MS`) запрос режима повторяется каждые 2 с без паузы 10 с.
* Лог (с 0.3.7, раньше по просьбе владельца его не было): `applog.js` пишет в лог набора `data/auto_drive_mode.log` (больше 128 КБ обрезается до последних 64 КБ, старая копия `.1` удаляется; сам набор держал бы 256 КБ и копию), по-английски. Экран «Лог» (последняя строка меню) показывает последние строки на языке машины; переводы в `RU` в `applog.js`, новую строку лога вписать и туда (проверяет тест для `logic.js`). Шаги запуска пишутся со временем от старта процесса: `connected`, `first value`, `all connected`; `head unit is up` показывает, когда iDrive вообще запустил программу. Одинаковые предупреждения не чаще раза в минуту. Скорость в лог не пишется. «На телефон (QR-коды)»: `qrpage.js`, коды набора (`qrlog.js`), фото расшифровывает `kit/tools/qrlog_decode.py`; рисуется картинкой в HMI (`MGU_RENDERER=software`), без связи с GPU-рендерером. Экран QR — рисованный и не первый: набор отправляет строки (заголовок, кнопки, строку картинки) только первому экрану, поэтому перед `ui.open('QR')` нужен `updateResources()`; без него в машине он открывался пустым (0.3.7, исправлено в 0.3.8). Строки состояния пишутся в HMI только при открытом меню (с 0.3.9): раньше каждая смена скорости шла в HMI и при закрытом, и в начале поездки он переставал отвечать («no answer from HMI after 4 s»). `wake.js` (с 0.3.9): две минуты после запуска и после пробуждения машины пишет в лог каждое нажатие (`key … down/up`), появление и пропажу интерфейсов и остановки самой программы. Нет строки о нажатии — машина его программе не передала.
* Подписи экрана и описание Магазина — на английском в `app.json`, русские — в `ru/app_words.py` (`AUTO_DRIVE_MODE`); строки состояния собирает `view.js` по языку машины.
* README: разделы «Auto Drive Mode» (английский) и «Авто режим» (русский), строка в таблицах и в «Авторах».

## Навигатор CarPlay (carplay_turn)

**Убран из Store 14.12.2026** (по желанию shakhid): нет в `release/extra_components.json`, id в `removed`, раздела в README нет. Код и тест остались; вернуть — снова добавить запись в `components` и убрать id из `removed`.

Моё приложение: следующий поворот маршрута CarPlay / Android Auto (или навигации BMW) в виджете главного экрана и на странице приложения.

* Исходники — `apps/carplay_turn/`: `main.js` (страница, виджет, подключение), `turnview.js` (что рисуется: картинка и строки маленького виджета). `nav.js`, `navlog.js`, `hud-nav.js` — копии из Redline (`third_party/cauliflowermossgrape-apps/apps/redline`, MIT) без изменений, кроме: `hud-nav.js` берёт палитру из `palettes.js` вместо `hud-draw.js` и экспортирует ещё `drawLanes`, `fit`, `LANE_*`. При обновлении Redline — сравнить и перенести.
* Данные: GuidanceEventList.queryContent раз в секунду, пока идёт маршрут и виден виджет или страница; остальное — пассивные подписки. Лог Redline (`redline-nav.log`) не пишется (`onGlass` всегда false). Waze поворотов не передаёт — тогда «Нет данных о повороте».
* Набор — `third_party/cauliflowermossgrape-apps` (у него нет `--app-root`: `ru/build_auto.py` подставляет `build.APPS`; строку репозитория с версией добавляет патч `ru/apply_cmg.py` в `kit/tools/build.py`). Сборка: `python3 ru/build_auto.py third_party/cauliflowermossgrape-apps carplay_turn --app-root . --no-sdk`. Релиз: тег `carplay_turn@0.1.1`.
* Тесты: `node test/carplay_turn_test.js` (настоящая поездка с CarPlay из фикстуры Redline `test/fixtures/redline-nav-carplay-2026-11-09.txt`, MIT; `PREVIEW=1` — картинки в `/tmp/carplay_turn_preview`).
* Русские слова — `ru/app_words.py` (`CARPLAY_TURN`); тест проверяет, что есть все и что шрифт их рисует.

## NAV Probe (nav_probe)

Тестовая диагностика (2026-12). Цель: выяснить, как сделать, чтобы кнопка NAV на контроллере всегда открывала навигацию CarPlay (штатно NAV уходит в CarPlay, только пока в CarPlay идёт маршрут).
* Исходники — `apps/nav_probe/`: `finder.js` (разбор каталога SOME/IP `/etc/oap/someip/someip-interfaces.json`, по образцу `finder.js` Regen Probe из истории git), `main.js` (фон с подписками и экран). Запускается с машиной (`autostart`), события пишет в `data/nav_probe-events.txt` (последние 600 строк).
* Подписки (только чтение): `FrontCCU.statusPushButtonsState` (какая кнопка нажата, номер NAV), `CarPlayManager` и `AndroidAutoProjectedManager` `projectedGuidanceActive` / `projectedGuidanceMetadataAvailable`, `Guidance.guidanceState` / `guidingProvider`.
* Экраны: Events, Interfaces, Details (интерфейсы про CarPlay, контроллер и HMI целиком: поля с доступом, методы, события), Types, Services, QR events, QR catalog. Кнопка Mark ставит в события нумерованную отметку. Фото/видео QR расшифровываются `python3 third_party/cauliflowermossgrape-idrive7-apps/kit/tools/qrlog_decode.py фото1.jpg ...`.
* 0.1.0 (2026-12-21, BMW G30): маршрут CarPlay меняет только `CarPlayManager.projectedGuidanceActive` (по нему HMI отправляет NAV и MAP в CarPlay); кнопки — `frontOperationButton1..8`: 1 = MENU, 6 = NAV, 7 = MAP (`TASTE_KURZ_GEDRUECKT`). В каталоге у `CarPlayManager` есть методы `requestProjectedScreen`, `requestNativeScreen`, `configureScreen`, `setLimitedUi`, событие `onScreenChange`; у `HMIContext` (`HMI_CID`) — `currentActiveApplication`.
* 0.2.0: экран Methods (что каталог и установленный интерфейс говорят о `requestProjectedScreen` и соседях), подписки на `onScreenChange`, `projectedSpeechActive`, `projectedTelephonyActive`, `HMIContext.currentActiveApplication` / `currentGraphicalContext`; кнопка Open CarPlay — единственный запрос приложения: один вызов `requestProjectedScreen` по нажатию, аргументы из каталога по умолчанию (первое значение перечисления, 0, true). Название раздела теперь слева: правый край страницы в машине не виден.
* 0.2.0 в машине: `requestProjectedScreen(url: Utf8D) -> RequestProjectedScreenError (NO_ERROR / INVALID_ARGUMENT)`, method id 6; с `url: null` ошибка «url: Not a string». `onScreenChange(screenOwner: NATIVE / PROJECTED)`, `requestNativeScreen(screenType: NativeScreenType MAIN, ...)`. `HMIContext.currentActiveApplication`: `ApplicationType` (HOME, NAVIGATION, MEDIA, ...).
* 0.2.1: строковые аргументы по умолчанию — пустая строка (`url: ""`).
* Сборка: `python3 ru/build_auto.py third_party/cauliflowermossgrape-idrive7-apps nav_probe --app-root . --no-sdk`. Релиз: тег `nav_probe@0.5.0`. Тест: `node test/nav_probe_test.js`. Была убрана из Store 2026-12-21 (`removed` в `release/extra_components.json`, выпуском iDrive Buttons 0.1.4); возвращалась с 0.3.0 по 0.3.2 на время проверки удержания MENU, 2026-12-22 снова убрана (выпуском iDrive Buttons 0.1.6); код и тест оставлены для будущих проверок. Как возвращать: компонент как у `idrive_buttons` (те же `build`), описание `English: … Русский: …`, убрать id из `removed`, выпустить `nav_probe@<версия>`.
* 0.3.0 (2026-12-22): снова в Store, новая задача владельца — удержанием MENU открывать штатное меню Apps. Экран Apps search (`finder.js` `openers`): все интерфейсы каталога, которые могли бы открыть экран HMI (`usecasemanagement`, `entrypoint`, `oapcontroller`, закладки, `DiagHMI`), с аргументами методов, и `UseCaseRegistry.useCaseIds` (только чтение). В событиях — сколько держали MENU (`frontOperationButton1`). Кнопка Hold MENU test (при запуске выключена): удержание от 0,7 с по отпусканию открывает экран самого приложения (`openState`), чтобы узнать, может ли приложение само выйти вперёд. QR apps — всё это и последние события одним кругом; Auto сразу открывает его.
* 0.3.0 в машине (2026-12-22): приложение само выходит на экран по удержанию MENU (`openState` из фона работает). При удержании кнопка через 2 с меняется с `TASTE_KURZ_GEDRUECKT` на `TASTE_LANG_GEDRUECKT`. Панель показывает только 4 первые кнопки. В каталоге есть `hmi.hmicontrol.HMIControl` [HMI_CID] `requestGraphicalContext(initiator: RequestInitiator, context: GraphicalContext {focusIndex, listIndex, visibleContext}) -> errorCode` — показать экран HMI по номеру; use case — около 40 UUID без названий. Подписка `HMIContext.currentGraphicalContext` значений не прислала.
* 0.3.1: `context.js`. Find Apps читает номер экрана два раза в секунду (`HMIContext`, иначе `HMIContext2`, иначе задание диагностики `DiagHMI.StatusGraphicalContext`), пока владелец вручную открывает Apps и ждёт; номер хранится в `data/nav_probe-apps.json`. Удержание MENU 0,7 с (кнопка ещё нажата) просит этот экран: `requestGraphicalContext` от `SPEECH`, затем `A4A`, `HMI_HU`, до первого `E_OK`. `executeFunction` и задания `Steuern…` не вызываются. QR apps убран, Auto показывает QR events.
* 0.3.1 в машине: «Unknown method name 'get:currentGraphicalContext'» — `ru/auto_language` при сборке заменял весь доступ к `HMIContext` одним полем языка (поэтому и раньше не было `currentActiveApplication`). 0.3.2: поле языка добавляется к полям приложения. `HMIContext2` и `DiagHMI` в машине недоступны («Service unavailable»).
* 0.3.2 в машине (2026-12-22): удержание MENU открывает Apps. Экран Apps — `visibleContext` 20588 (`focusIndex` 23259, `listIndex` 1), главное меню — 20000; `requestGraphicalContext` от `SPEECH` отвечает `OK` (не `E_OK`), экран открывается меньше чем за 0,1 с. Постоянство номера после перезапуска и обновления iDrive не проверено.
* 0.4.0 (2026-12-22): снова в Store, чтобы найти номера кнопок COM и MEDIA. Первая страница «Кнопки» (`buttons.js`): номер любой нажатой кнопки, сколько держали, какие экраны BMW открылись за это время (`HMIContext`). «Тест удержания» (при запуске выключен): удержание 0,4 с любой кнопки, кроме MENU, NAV и MAP, просит экран Apps (20588 или выученный). После проверки снова убрать из Store (`removed`).
* 0.4.1: на той же странице наклоны джойстика (`FrontCCU.statusRotaryEncoderState`, поле `frontRotaryEncoderDeflection`: `NORD/OST/SUED/WEST_KURZ/LANG_GEDRUECKT`, в покое `MITTELSTELLUNG`); сообщение приходит и при каждом повороте ручки, поэтому в журнал событий не пишется. В тесте удержания наклон ждёт 1 с. Найдено в 0.4.0: COM = `frontOperationButton4`, MEDIA = `frontOperationButton5`; удержание 0,4 с обеих открывает Apps, у BMW на удержание своего действия нет. После проверки 2026-12-22 снова убрана из Store (выпуском Auto Drive Mode 0.3.3); код оставлен для будущих проверок.
* 0.5.0 (2026-12-22): снова в Store на время проверки, можно ли удержанием открывать выбранную программу из Apps (Redline) или экран BMW. Первая страница «Экраны» (`screens.js`): «Запись» читает `HMIContext.currentGraphicalContext` два раза в секунду, экран, который стоит 3 с, становится строкой (номер, приложение HMI; каждое посещение отдельно, потому что у программ может оказаться один общий номер); «Открыть экран» просит выбранный номер и через 1,5 с проверяет, что открылось. Строки хранятся в `data/nav_probe-screens.json` вместе с `boot_id`, поэтому видно, работает ли номер после перезапуска. «Тест удержания» открывает выбранную строку (без строк, как раньше, Apps). Второй раздел сразу крутит QR события, в QR каталог добавлен «Поиск Apps». Убрана из Store 2026-12-23 (выпуском Auto Drive Mode 0.3.5, просьба владельца; код нужен на будущее). После выпуска в код добавлено без смены версии: экран узнаётся по номеру, а не по `isVisible`, одна строка на номер; при возвращении в Store поднять версию.
* Новый план: обычное приложение по NAV/MAP вызывает `requestProjectedScreen`. Запасной план: библиотека LD_PRELOAD в `HmiMain3D` по образцу `mgu-inputgate.so` (`third_party/cauliflowermossgrape-idrive7-apps/kit/renderd/inputgate/`), которая при нажатии NAV с подключённым CarPlay на мгновение подменяет для HMI «маршрут CarPlay активен».
* 0.2.1 в машине: `url: ""` открывает CarPlay (проверено владельцем 2026-12-21). Итог — приложение iDrive Buttons.

## iDrive Buttons (idrive_buttons)

* 0.1.8 (2026-12-22): новое название и новый id (по просьбе владельца). Прежний id стоит в `removed` в `release/extra_components.json`; у кого было установлено старое, тот ставит новое заново. Не возвращать старый id. «NAV/MAP: задержка, мс» (ключ `delay`; в Auto Drive Mode `carplayDelay`) стоит рядом с NAV и MAP.

Собственное приложение (версия растёт). Короткое нажатие NAV или MAP на контроллере открывает экран CarPlay, даже без маршрута в CarPlay.
* Исходники — `apps/idrive_buttons/`: `logic.js` (нажатия, задержка, пауза 1,5 с от серии нажатий, итог последнего переключения), `view.js` (строка экрана, en/ru; с 0.1.5 строки «Последнее переключение» нет, по просьбе владельца), `main.js` (фон и экран). Запускается с машиной (`autostart`).
* Сигналы: читает `FrontCCU.statusPushButtonsState` (`frontOperationButton6` = NAV, `7` = MAP) и событие `CarPlayManager.onScreenChange`; единственный вызов — `CarPlayManager.requestProjectedScreen({url: ""})`. Кнопка, пока нажата, — `TASTE_KURZ_GEDRUECKT`, отпущена — `KEINE_BETAETIGUNG` (короткое нажатие ~0,2 с). С 0.1.3 запрос идёт по отпусканию (плюс «Задержка после отпускания», по умолчанию 0); кнопка, которую держали 0,7 с и дольше (или `TASTE_LANG_GEDRUECKT`), оставлена машине — остаётся навигация BMW. Если машина в течение 1,5 с после запроса вернула свой экран (`onScreenChange` NATIVE), запрос повторяется один раз. Что машина отвечает без подключённого CarPlay, ещё не проверено: приложение только показывает ответ и не повторяет запрос.
* Настройки: включено, NAV, MAP, задержка после отпускания (0–1000 мс).
* 0.1.0 (2026-12-21): `url: ""` открывает последний экран CarPlay (главный или приложение), а не обязательно карту.
* 0.1.1: настройка «Что открывать» (`url`: `maps:`, `waze://`, `comgooglemaps://`) для проверки. Владелец не стал проверять и решил оставить как есть; 0.1.2 её убирает и расширяет описание в Store. Машина не сообщает, какое приложение открыто в CarPlay (в каталоге только владелец экрана, маршрут, Siri и звонок).
* 0.1.6: настройка `menu` (по умолчанию выключена): удержание MENU 0,7 с открывает экран Apps (`menu.js`, `HMIControl.requestGraphicalContext`). Отдельно от `logic.js`, потому что тот должен совпадать с `carplay.js` Auto Drive Mode. Настройка `hold` (по умолчанию включена = как раньше): выключена — долгое нажатие NAV/MAP тоже открывает CarPlay по отпусканию. То же в Auto Drive Mode 0.2.4: `carplayHold`, `menu`; `menu.js` — копия.
* Auto Drive Mode 0.2.5 (2026-12-22, сначала только он, iDrive Buttons после проверки в машине): `carplayHold` выключена — запрос CarPlay по самому нажатию, до двух повторов, когда машина возвращает свою карту, пока кнопка нажата или 1,5 с после запроса; нажатие другой кнопки повторы отменяет. Настройка `menuHold` (300–1500 мс, по умолчанию 400). Владелец проверил в машине, то же перенесено в iDrive Buttons 0.1.7; `carplay.js` = `logic.js` и `menu.js` = `menu.js`, совпадение снова проверяет тест.
* Auto Drive Mode 0.2.6: меню в двух разделах («Режим движения», «Назначение кнопок»): список `settings` у экрана со строками `["header", имя, текст]` (`LT_Label_Header_1Row`; в машине до 0.2.6 не проверялся). Новую настройку нужно вписать и в этот список, иначе её не будет в меню (проверяет тест).
* Auto Drive Mode 0.2.8: `menuHold` 200–1000 мс (просьба владельца; iDrive Buttons так же с 0.1.9). Сохранённое время больше 1000 при запуске становится 1000 (`main.js`), потому что набор сам не проверяет сохранённые значения. Обычное нажатие длится 150–230 мс, поэтому при 200 Apps может открываться и от него.
* Auto Drive Mode 0.2.9: настройка `carplaySecond` (по умолчанию выключена): нажатие при CarPlay на экране остаётся BMW, следующее открывает CarPlay. Без неё любое нажатие оставляет CarPlay: карта BMW, пришедшая после отпускания, тоже перекрывается, а если машина не сообщила о смене экрана, запрос повторяется вслепую (`BLIND_MS`). То же в iDrive Buttons 0.1.9 (настройка `second`).
* Auto Drive Mode 0.3.0: 0.2.9 в машине при снятой `carplaySecond` чередовал CarPlay, карту BMW, CarPlay. Вероятная причина (не доказана): запрос, отправленный сразу после сообщения NATIVE, терялся, а повторы `BLIND_MS` отменялись, потому что карта уже была сообщена. Теперь повторы идут в любом случае (0,5 и 1,2 с; 2 с, если CarPlay не вернулся). Экран «Проверка NAV/MAP» (`trace.js`): три последних нажатия, запросы, ответы, сообщения машины и номер экрана HMI. Если и это не помогло, через 2,7 с у HMI запрашивается экран CarPlay по номеру («show»). Владелец проверил в машине 2026-12-22: работает (что именно помогло, повторы или «show», не выяснено). То же перенесено в iDrive Buttons 0.1.9; `carplay.js` = `logic.js`, `menu.js` и `trace.js` одинаковые, проверяет тест.
* Auto Drive Mode 0.3.1: `holds.js` вместо `menu.js` (в iDrive Buttons пока прежний `menu.js`). Удержание MENU (1), COM (4), MEDIA (5) и четырёх наклонов джойстика (`statusRotaryEncoderState`) открывает Apps или CarPlay, каждое по своей настройке (`menu`, `com`, `media`, `knobUp/Down/Left/Right`: `none`, `apps`, `carplay`); время `menuHold` для кнопок, `knobHold` для джойстика. Сохранённая галочка `menu` превращается в `apps` / `none`. BMW выполняет наклон при отпускании, если держали меньше 2 с, поэтому через 0,5 с после отпускания экран проверяется (`HMIContext` или владелец экрана CarPlay) и при необходимости запрашивается ещё раз.
* Auto Drive Mode 0.3.2: вместо общей галочки `carplayHold` у удержания NAV и MAP свой выбор (`navHold`, `mapHold`: `bmw`, `apps`, `carplay`; время `menuHold`, для `bmw` прежние 0,7 с). Снятая галочка превращается в `carplay` у клавиш, которые открывают CarPlay. Если клавиша и по нажатию открывает CarPlay, `carplay` означает запрос сразу по нажатию, как раньше при снятой галочке. В общих `logic.js`/`carplay.js` и `trace.js` появились `taken()` и `hold` по клавише; iDrive Buttons работает как раньше.
* Auto Drive Mode 0.3.3: `knobHold` от 300 до 1500 мс, по умолчанию 700 (просьба владельца); `reset: 1` один раз ставит новое значение вместо сохранённого, потому что набор сохраняет все настройки сразу, вместе с прежним 1000.
* Auto Drive Mode 0.3.4: экран «Проверка NAV/MAP» убран из меню (просьба владельца, всё работает); `trace.js` остался, его последняя попытка вернуть CarPlay нужна. В iDrive Buttons экран убрать с ближайшим обновлением.
* iDrive Buttons 0.2.0 (номер выбрал владелец): те же удержания, что в Auto Drive Mode 0.3.4 (`holds.js` общий, `menu.js` удалён), экран проверки убран, новая иконка (контроллер с кнопками). Галочки `menu` и `hold` из 0.1.9 переносятся в новые настройки при запуске.
* Auto Drive Mode 0.3.5: в действиях удержания ещё три экрана BMW: Sport Displays (21093), шины (20398), данные о поездке (20711), номера найдены NAV Probe 0.5.0 на G30 2026-12-23, все три открывались по номеру. Раздел назван «Назначение кнопок iDrive». `focusIndex` / `listIndex` этих экранов неизвестны: `screens.js` просит экран с 0 и 0, а пока выбранный экран не изучен, раз в 2 с читает `currentGraphicalContext` и, когда экран оказался впереди, запоминает числа в `data/auto_drive_mode-screens.json`. Проверено в машине 2026-12-23: все три открываются, после перезапуска iDrive тоже. Программы из Store на удержание не ставить: их номера (501xx) после перезапуска меняются (решение владельца).
* Auto Drive Mode 0.3.6: вместо заголовка второго раздела галочка `keys` («Назначение кнопок iDrive», по умолчанию снята), над ней пустая строка `["text", "GAP_KEYS", ""]` (её высота в машине не проверена). Снята: строки из `KEY_ROWS` (`main.js`) скрыты через `ui.visible`, кнопки и джойстик не обрабатываются. При первом запуске после обновления галочка включается сама, если хоть одна настройка кнопок отличается от значения по умолчанию (метка `_keysV` в `settings.json`), остальные значения не меняются. Новую настройку кнопок вписать и в `KEY_ROWS`. iDrive Buttons без изменений.
* iDrive Buttons 0.2.1: те же три экрана (`holds.js` и `screens.js` — копии из Auto Drive Mode, тест следит), числа в `data/idrive_buttons-screens.json`.
* iDrive Buttons 0.2.2: быстрый старт из Auto Drive Mode 0.3.7 и 0.3.9: сначала кнопки и экраны BMW, CarPlay последним (без телефона он может не ответить); строка состояния пишется в HMI только при открытом меню. Экрана «Лог» здесь нет. В машине не проверено.
* Auto Drive Mode 0.3.10: галочка `noPhone` («Без iPhone открывать меню связи», по умолчанию снята), `nophone.js`; в iDrive Buttons её пока нет (просьба владельца). Все запросы CarPlay идут через неё; без iPhone вместо CarPlay просится экран COM (20003). Признак iPhone: `CarPlayManager.entryButtonSetup`, 0 без телефона, 15 с телефоном (найдено в открытом коде adivro-hub/Cluster-threeads, в машине владельца не проверено), поэтому ему верят только после того, как машина сообщила оба значения (`_phoneSeen` в `settings.json`: 1 = был 0, 2 = было другое, 3 = оба). До этого CarPlay ждут 3 с (последняя попытка `trace.js` идёт на 2,7 с). Нажатие, джойстик или другой экран за это время всё отменяют. В логе: `iPhone signal …`, `no iPhone (…): COM asked`.
* 0.1.4: иконка `icon.png` (экран со стрелкой навигации, в стиле Auto Drive Mode; значок CarPlay не используем — он Apple) и описание в Store (по отпусканию, долгое нажатие — BMW, может мелькнуть карта BMW); этим выпуском убрана NAV Probe. `release/build_catalog.js` больше не собирает приложения из `removed`.
* 0.1.2 в машине: долгое нажатие тоже открывало CarPlay (запрос шёл через 300 мс после нажатия, кнопку ещё держали), карта BMW мигала ~1 с. 0.1.3: запрос по отпусканию, без задержки, повтор при возврате карты BMW. Мигание полностью не убрать: нажатие сначала обрабатывает сама машина. Auto Drive Mode 0.2.2 получил логику 0.1.3 (`carplay.js`, тест снова требует совпадения с `logic.js`).
* Сборка: `python3 ru/build_auto.py third_party/cauliflowermossgrape-idrive7-apps idrive_buttons --app-root . --no-sdk`. Релиз: тег `idrive_buttons@0.1.9`. Тест: `node test/idrive_buttons_test.js`. Русские слова — `ru/app_words.py` (`IDRIVE_BUTTONS`).

## Cockpit Plus

* Исходники — `third_party/snorkmitzumi-idrive-apps/apps/cockpit_plus/`, перевод — в `ru/cockpit_translations.py` (общий с Cockpit).
* Сборка: `python3 ru/build_auto.py third_party/snorkmitzumi-idrive-apps cockpit_plus --no-sdk`. Релиз: тег `cockpit_plus@1.6.1`. `sim_plus_3y.js` сейчас не запускается (не находит `./ambient`, так было и до 1.6.0).
* Тесты: `node third_party/snorkmitzumi-idrive-apps/kit/tools/test_cockpit_plus.js` (тесты Cockpit, изменённые под масло, ОЖ и тяговую батарею);
  3 года работы: `node --expose-gc third_party/snorkmitzumi-idrive-apps/kit/tools/sim_plus_3y.js`.

## System Monitor

* Исходники — `third_party/hexlay-idrive7-system-monitor/` (копия нужных частей `hexlay/idrive7-system-monitor` 1.0.9, лицензия GPL-3.0-or-later; набор kit cauliflowermossgrape — MIT, `LICENSE.MIT`).
* Нужны утилиты `idrive7-renderd` и `mgu-inputgate` (источник `cauliflowermossgrape/idrive7-apps`).
* Перевод — `ru/sysmonitor_translations.py`, наложение — `python3 ru/apply_sysmonitor.py` (`--check` проверяет). Скрипт добавляет словарь и кириллический шрифт, формы по числу («1 процесс, 2 процесса, 5 процессов»), единицы МБ, ГБ, ГГц, ч, мин. Имена процессов и команды не переводятся.
* Сборка: `python3 ru/build_auto.py third_party/hexlay-idrive7-system-monitor sys_monitor --no-sdk`. Релиз: тег `sys_monitor@1.0.9`. Проверка отрисовки: `node third_party/hexlay-idrive7-system-monitor/kit/tools/test_sys_monitor_layout.js <папка>` (сохраняет все страницы в PNG).

## iDrive Monitor

* Исходники — `third_party/justanotherpu-mgu-apps/` (копия нужных частей `JustAnotherPU/mgu-apps` 1.0.6, лицензия MIT; набор kit cauliflowermossgrape — MIT, `kit/LICENSE`). Утилиты `wireproxy` и Node.js 22 из того репозитория не входят.
* Нужны утилиты `mgu-render` и `mgu-inputgate` (из источников Магазина).
* Перевод — `ru/japsysmon_translations.py`, наложение — `python3 ru/apply_japsysmon.py` (`--check` проверяет). Скрипт добавляет словарь и кириллический шрифт, единицы МБ и МГц, переводит тексты уведомления, собираемые в коде из кусков.
* Сборка: `python3 ru/build_auto.py third_party/justanotherpu-mgu-apps jap_sysmon --no-sdk`. Релиз: тег `jap_sysmon@1.0.6`. Тест оригинала: `node third_party/justanotherpu-mgu-apps/kit/tools/test_sysmon.js`.

## Side View

* Исходники — `third_party/m850i-amn-idrive7-apps/` (копия нужных частей `M850i-amn/idrive7-apps` 0.5.4; приложение и набор kit — MIT).
* **Утилита.** Оригинал ставит вместе с собой утилиту **Side View camera** (`amn-sideview-cam` 0.2.0): она принимает видео камер, декодирует его на GPU и рисует в центре приборки. Здесь она тоже выпускается и ставится вместе с приложением (`requires` в `app.json`), отдельно ничего добавлять не нужно. Лицензия утилиты — GPL-3.0-or-later (это `waze-on-cluster` Роберта Нисипяну с ночным видом от M850i-amn), её исходники лежат рядом: `third_party/m850i-amn-idrive7-apps/native/amn-sideview-cam/vendor`; бинарник тот же, что у автора (sha256 в `amn-sideview-cam.sha256`).
* Перевод — `ru/sideview_translations.py`, наложение — `python3 ru/apply_sideview.py` (`--check` проверяет). У Side View свой старый набор kit без русского: скрипт добавляет словарь, кириллический шрифт и выбор языка. Служебные строки («Проверка авто», журнал) остаются английскими.
* Сборка: `python3 ru/build_auto.py third_party/m850i-amn-idrive7-apps amn_sideview --no-sdk`. Релиз: теги `amn_sideview@0.5.4` и `amn-sideview-cam@0.2.0` (оба нужны каталогу). Утилита пакуется `release/pack_tool.py` так же, как `deploy/hu artifact` из `robertnisipeanu/mgu-store`.

## Ambient config, Live Data, Redline, Engine Config

* Исходники — `third_party/cauliflowermossgrape-apps/` (нужные части оригинала), доработка — `ru/apply_cmg.py` и `ru/cmg_translations.py`. Сборка: `python3 ru/build_auto.py third_party/cauliflowermossgrape-apps <id> --no-sdk`. Релиз: теги вида `<id>@<версия оригинала>` (например `ambient_config@2.8.13`, `live_data@1.2.17`, `redline@2.1.17`, `live_adjustments@0.9.25`); идентификаторы такие же, как у автора.
* 20.12.2026 набор и приложения обновлены целиком до оригинала 4f0954b (Redline 2.1.36, Ambient config 2.8.24, Live Data 1.2.20, Engine Config 0.9.27), включая изменение набора d54fb2c (язык по iDrive). В нашей сборке оно не включается: пакет собирается английским, `locale.json` без `hmiStrings`, язык переключает `ru/auto_language` (его `patch_i18n` понимает и новый `let dict`).
* 21.12.2026 Redline и Engine Config обновлены до оригинала add1c9c (Redline 2.2.1 с режимом M в HUD: новые `m-layout.js`, `m-mode.js`, `m-studio.js`, `m-tach.js`; Engine Config 0.9.28: заслонка выхлопа по удержанию кнопки отмены круиза), `kit/runtime/locales/*.json` тоже из add1c9c; остальные приложения и набор остаются на 4f0954b. В `ui.js` Engine Config строка «Steering wheel: » + состояние склеивается, `apply_cmg.py` переводит её шаблоном `Steering wheel: {x}`. Тесты оригинала `test_redline_m_mode`, `test_redline_hud`, `test_live_adjustments`, `test_live_adjustments_exhaust` на наших файлах проходят; в последнем, как и раньше, падают только ko (нет корейского шрифта в нашей копии) и ru «Sport Individual» (у нас название режима намеренно не переводится).
* 21.12.2026 Redline, Ambient config и Live Data обновлены до оригинала 1b5fce3 (Redline 2.2.3: размер подсказок поворота на HUD, мигание стрелки; Ambient config 2.8.27: «Look again» на вкладке Colour, стробоскоп через блок 0x10, учёт штатного выключения подсветки BMW; Live Data 1.2.21: пропуски зажигания по собственному счётчику блока двигателя). Вместе с ними взяты `kit/runtime/sgbd.js` и `readonly-diag.js` (без них Live Data 1.2.21 неверно читает счётчик пропусков), `diag.js` и `condition.js` (сон головного устройства) и `kit/runtime/locales`; Engine Config без изменений (0.9.28). Остальной набор (`kit/tools` и др.) остаётся на 4f0954b.
* 22.12.2026 все четыре обновлены до оригинала 7490ccf (Ambient config 2.8.31: дальний свет через блок BCP_SP21, запуск рычагом по сигналу дальнего света; Live Data 1.2.24: датчики детонации и супердетонация; Redline 2.2.4; Engine Config 0.9.30: удержание кнопки отмены 2, 3 или 4 с). Из набора взят `kit/runtime/i18n.js` (исправление «undefined», #353; у автора теперь своя `index()`, `ru/auto_language` понимает оба вида), остальной `kit/runtime` совпадает с оригиналом. Новые строки — `NEW_2212`. Тесты оригинала на наших файлах проходят, кроме двух ожидаемых: `test_ambient_lever` (наш шаблон подсказки) и `test_live_adjustments_exhaust` (ru «Sport Individual»).
* Недостающие русские строки из PR 324 (ветка `ru-missing-rows` форка) лежат в `ru/cmg_rows.tsv`; новые — в `NEW_2012`, `NEW_2112`, `NEW_2112B` и `NEW_2212` в `ru/cmg_translations.py`. Тест `test_ambient_lever.js` оригинала ищет в `main.js` исходную подсказку рычага и с нашим шаблоном не проходит (это ожидаемо, в CI его нет).

## Signal Finder Test (signal_finder) — убран из Store

Диагностика окон (0.4.0–0.11.0) закончена, программа убрана из Store (`removed` в `release/extra_components.json`) и из репо. Итоги на BMW 530e G30 2021 (iDrive 7), 2026-12-09:
* положение окон читается (закрыто / промежуточное / открыто) и движение тоже (`WindowLifter`, `LSCDataSink`);
* `WindowLifter.moveWindow` принимается, окно не едет; ответ не расшифровывается («Enum value 25 not found»);
* `WindowLifterMaster.moveWindow(priorityGroup, consumerId, windowControl{windowId, windowPosition}, windowKeySearch)` — «Service Unavailable»: сервис Master недоступен при выключенном и включённом зажигании, при работающем двигателе и открытой двери;
* `CentralLockingSystemGW.requestCentralLockingSystem` — структура (команда, откуда, номер запроса); команды: открыть / закрыть / запереть, закрытия окон нет;
* интерфейсы `ComfortFunction*` — только сиденья, массаж, подсветка, подогрев руля.
Вывод: из головного устройства закрыть окна на этой машине, похоже, нельзя; сторонний модуль M1/M2 делает это по шине кузова. Исходники последней версии — в истории git (тег `signal_finder@0.11.0`).

## Regen Probe (regen_probe) — убран из Store

Диагностика наката и рекуперации закончена 2026-12-09, программа убрана из Store (`removed` в `release/extra_components.json`) и из репо (версии 0.1.0–0.5.2). Итоги на BMW 530e G30 2021 (iDrive 7):
* накат (`statusPowerTrainSailing`: `SEGELN_AKTIV` / `SEGELN_MOEGLICH_PASSIV` / переходы) в Hybrid включается и выключается каждые 1–5 секунд; `statusPowerRelativRecuperation` почти не меняется;
* записываемые поля, найденные в каталоге: `FES.fesDriveStrategy` (накат вкл/выкл Eco Pro, «накат разрешён» — `AdjustSailingVehicle`), `Efficiencytainment2.socHoldConfiguration` (уровни рекуперации `REKUNIVEAU_1–3`, но тип `UInt8` не описан в каталоге: Store не может сгенерировать интерфейс), `MDrive.operationMHybrid`;
* `fesDriveStrategy` с флагом `w` принимается без ошибки, но «накат разрешён / запрещён» на накат в Hybrid не повлиял; флаг `rw` Store не принимает (`generateSomeipInterfaces`), читать поле нельзя;
* QR-журнал (`kit/runtime/qrlog.js`) работает: фото/видео экрана расшифровываются `kit/tools/qrlog_decode.py`.
Вывод: управлять рекуперацией при отпускании газа из головного устройства на этой машине найденными полями не получилось. Идея на потом: поле `socHoldConfiguration` (нужен другой способ его читать) и `MDrive.operationMHybrid`.

## Cluster Themes, HUD Widgets, Cluster Centre, Cluster Info, Cluster Layouts

* Исходники — копии оригиналов с ядром (kit) авторов, оно не меняется: `third_party/bimmer-lab-apps` (bimmer-lab/apps, MIT; Cluster Themes 0.19.11, HUD Widgets 0.15.10) и `third_party/eroobeeroo-idrive7-cluster-info` (eroobeeroo/idrive7-cluster-info, PolyForm Noncommercial: только некоммерческое использование; Centre 0.12.1, Info 1.6.11, Layouts 0.31.1). Коммит оригинала — в `UPSTREAM_COMMIT`.
* Сборка: `python3 ru/build_source.py <id> --no-sdk` (результат в `dist/` набора). Скрипт собирает английский пакет штатным build.py автора, добавляет русские слова, кириллические шрифты (в `ru/source_apps`, по сборке DarkMuse1/idrive7-apps-ru, MIT) и делает пакет двуязычным (`ru/auto_language`).
* Слова: `ru/source_apps/localization/<набор>/ru.json` плюс мои дополнения в `ru/source_words.py`. При новой версии оригинала: заменить `apps`, `kit`, `shared`, обновить `UPSTREAM_COMMIT`, запустить `python3 ru/check_source_words.py` (он перечислит строки настроек без перевода), добавить перевод в `ru/source_words.py`.
* Своя страница Cluster Themes и HUD Widgets (`shared/page.js`, вкладки Темы, Показания, Карта и др.) рисует надписи с `literal: true`, мимо словаря. Сборка подключает `ru/source_apps/ru-page-text.js`: строка переводится только целиком (слова из `PAGE_WORDS` в `ru/source_words.py`, словарь или шаблон в самом файле), иначе остаётся английской. Новые строки страницы при обновлении оригинала: `node test/cluster_themes_ru_test.js`, `node test/hud_widgets_ru_test.js` и проверка на скриншотах. Короткие надписи только для страницы HUD Widgets — `PAGE_SHORT` там же (в общих настройках остаются полные). Узкие карточки компоновок HUD Widgets при русском языке правит `CARD_PATCHES` в `ru/build_source.py`: подпись отдельной строкой, кнопки режимов уже (названия режимов остаются английскими); английский вид как у оригинала.
* Релиз: теги `cluster_themes@0.19.11`, `idrive_hud_widgets@0.15.10`, `cluster_centre@0.12.2`, `cluster_info@1.9.1`, `cluster_layouts@0.31.2`. Требуется `cluster-render` (источник `robertnisipeanu/idrive-apps`).
* Тесты авторов: `node kit/tools/test_runtime.js`, `test_cluster_info.js`, `test_cluster_info_overlay.js` в `third_party/eroobeeroo-idrive7-cluster-info`.
