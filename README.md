# idrive7-ru: iDrive 7 apps in English and Russian

*Русская версия ниже (Russian version below).*

An [MGU Store](https://github.com/robertnisipeanu/mgu-store) source with apps for the BMW iDrive 7 head unit (MGU). The apps switch language by themselves: **Russian when the head unit is set to Russian, English otherwise** (live, no restart).

## Auto Drive Mode (app 0.1.10)

My own app for plug-in hybrids (made for my BMW 530e): it **switches the drive mode by speed**, for example Hybrid when slow and Sport Individual when faster.

* **Your two modes**: pick the low and the high speed mode from the car's list (default Hybrid and Sport Individual).
* **Own speeds up and down**, in 1 km/h steps up to 40 (down can be 0 = only when stopped), and a **delay** of 0 to 5 s.
* **Sets your mode when the car starts.**
* **Manual choice wins**: a mode outside your two (for example XtraBoost) is left alone until you are back in one of them, or until the next drive.
* Runs in the background, writes no log, doesn't keep the car awake. English and Russian.

## CarPlay Turn Widget (app 0.1.1)

My own app: **the next turn of your CarPlay route on a home-screen widget**, as Live Data's widget.

* **Arrow, distance, street**, the turn after it and the lanes (both can be turned off).
* **Apple Maps and Google Maps** through CarPlay (and BMW's own navigation). **Waze sends CarPlay no turns**: the widget then says so.
* The big widget is a picture, the small one text lines; the app's page shows the same, larger.
* Read only: nothing is written to the car. Reading and drawing the turns are Redline's (cauliflowermossgrape, MIT).

## Turn signals on HUD (app 0.1.7 + service 0.2.6)

Turn signal arrows on the head-up display, flashing with the car. Original by [asloocod](https://github.com/asloocod/bmw-mgu-apps-public) (MIT); I added:

* **Left / right, wider / narrower, higher / lower**: place the pair anywhere on the projection, even in the top corner;
* **Gray / white arrow that is not flashing** while a signal or hazard is on (its own brightness);
* an **English interface** (the original is Russian only).

<img src="docs/screenshots/hud_turn_signals.jpg" alt="Turn signals on HUD: both arrows shifted to the top right of the projection" width="420">

The app installs the service with it (needs Cluster renderer 0.4.1). "Show arrows" lights them for 15 s when parked.

## Cockpit Plus 1.5.1

Cockpit Plus is my modification of [Cockpit 3.1.7 by snorkmitzumi](https://github.com/snorkmitzumi/idrive-apps) for plug-in hybrids such as the 530e (id `cockpit_plus`, installs beside the original Cockpit). Everything else is as in Cockpit.

| | Cockpit | Cockpit Plus |
|---|---|---|
| Driving tab, 3rd column | xDrive (torque split, tyres) | Engine oil temperature and coolant temperature |
| Driving tab, 4th column | 48 V and 12 V batteries | On a hybrid: the high-voltage battery (charge, voltage, power, health, temperature) and the 12 V battery |
| xDrive | settings card, transfer case polled | removed, the transfer case is not polled |
| Trips tab | on | off by default (Settings → Tabs), nothing is written while it is off |
| Ambient light, driving modes | Sport Individual is in Sport | Sport Individual is in Adaptive (Sport: Sport, Sport+, XtraBoost; Hybrid: Hybrid, Hybrid Eco Pro, Hybrid Comfort; Electric: Electric, Electric Individual; Adaptive: Adaptive, Sport Individual); every mode still has its own Colour button |

Screenshots from the app's demo mode (not photos from the car):

| | |
|---|---|
| ![Cockpit Plus: Driving](docs/screenshots/cockpit_plus_driving_en.jpg) | ![Cockpit Plus: M View](docs/screenshots/cockpit_plus_mview_en.jpg) |

## Install

1. In MGU Store: **Settings → Add source**, enter `shakhid/idrive7-ru`, channel **Releases**.
2. Open the **Store** tab (or **Settings → Check now**), pick **Auto Drive Mode**, **Turn signals on HUD** or **Cockpit Plus**, **Install**.

Apps in this repository by other authors, with a Russian translation added (Cluster+, Cluster Themes, HUD Widgets, Cluster Centre, Cluster Info, Cluster Layouts, Cockpit, System Monitor, iDrive Monitor, Side View, Ambient config, Live Data, Redline, Engine Config): they are English when the head unit is not in Russian. Authors and licences are in the notices of each folder in `third_party/`. The Cockpit and Cluster Centre / Cluster Info / Cluster Layouts code is PolyForm Noncommercial 1.0.0 (noncommercial use only).

---

# idrive7-ru: русские версии

*English version above.*

Русские версии приложений для BMW iDrive 7 (MGU Store). Источник в Магазине: `shakhid/idrive7-ru`.

Два переделанных приложения (Cockpit Plus и «Поворотники на HUD») я переделал для себя, под свою BMW 530e, и выкладываю на английском и русском для всех, кому они пригодятся.

## Авто режим

Моё приложение для подзаряжаемого гибрида (сделал под свою BMW 530e): **переключает режим движения по скорости**, например Hybrid на малой скорости и Sport Individual на большой.

* **Два режима на выбор**: на низкой и на высокой скорости из списка машины (по умолчанию Hybrid и Sport Individual).
* **Свои скорости вверх и вниз** с шагом 1 км/ч до 40 (вниз можно 0 = только на остановке) и **задержка** от 0 до 5 с.
* **Ставит нужный режим при запуске машины.**
* **Ручной выбор главнее**: режим вне твоей пары (например XtraBoost) не трогает, пока не вернёшься в один из двух режимов, или до следующей поездки.
* Работает в фоне, лог не пишет, машине спать не мешает. Английский и русский.

## Навигатор CarPlay

Моё приложение: **следующий поворот маршрута CarPlay в виджете главного экрана**, как виджет Live Data.

* **Стрелка, расстояние, улица**, следующий за ним поворот и полосы (их можно выключить).
* **Apple Maps и Google Maps** через CarPlay (и навигация BMW). **Waze поворотов в CarPlay не передаёт**: тогда виджет так и пишет.
* Большой виджет — картинка, маленький — строки текста; страница приложения показывает то же крупнее.
* Только чтение: в машину ничего не записывается. Чтение и рисование поворотов — из Redline (cauliflowermossgrape, MIT).

## Поворотники на HUD

Стрелки поворотников на проекции мигают в такт машине. Автор оригинала — **asloocod** ([asloocod/bmw-mgu-apps-public](https://github.com/asloocod/bmw-mgu-apps-public), MIT). Это моя доработка, автору изменения не отправлялись. Добавил я:

* **Влево / вправо, шире / уже, выше / ниже**: пару стрелок можно поставить в любое место проекции, даже в верхний угол;
* **Серую или белую не мигающую стрелку**, пока горит поворотник или аварийка (своя яркость);
* **английский интерфейс** (у автора только русский).

<img src="docs/screenshots/hud_turn_signals.jpg" alt="Поворотники на HUD: обе стрелки сдвинуты в верхний правый угол проекции" width="420">

Приложение тянет за собой сервис (нужен Cluster renderer 0.4.1). «Показать стрелки» зажигает их на 15 с на стоянке. Версии мои: приложение 0.1.7, сервис 0.2.6 (у оригинала 0.1.2 и 0.2.3).

## Cockpit Plus

Моя доработка Cockpit snorkmitzumi (версия оригинала 3.1.7) для гибрида вроде 530e. Отдельное приложение, ставится рядом с обычным Cockpit. Остальное как в Cockpit.

| Вкладка «Движение» | Cockpit | Cockpit Plus |
|---|---|---|
| 3-я колонка | xDrive (распределение момента, шины) | Масло двигателя и температура ОЖ: значение, пик, шкала с зонами |
| 4-я колонка | батареи 48 В и 12 В | на гибриде: высоковольтная батарея (заряд, напряжение, мощность, состояние, температура) и 12 В |
| Настройки | есть xDrive card | xDrive не опрашивается |

* Подсветка по режимам: Sport Individual входит в группу Adaptive (в оригинале он в Sport): Sport, Sport Plus, XtraBoost; Hybrid, Hybrid Eco Pro, Hybrid Comfort; Electric, Electric Individual; Adaptive, Sport Individual.
* Вкладка «Поездки» по умолчанию выключена (Настройки → Вкладки): пока она выключена, файлы поездок не пишутся.

## Cluster+

Приборка и HUD в стиле Stock+ (оригинал — chyiz). Русский перевод: приборка, HUD, предупреждения, меню и настройки. Названия треков и дорог не переводятся, диагностика остаётся на английском. Нужна утилита `cluster-render` не ниже 0.4.0: Магазин ставит её вместе с приложением.

Скриншоты chyiz с русским текстом (правка картинок, не снимки из машины):

| | |
|---|---|
| ![Движение](docs/screenshots/cluster_plus_driving.jpg) | ![Предупреждения](docs/screenshots/cluster_plus_alerts.jpg) |
| ![Зарядка](docs/screenshots/cluster_plus_charging.jpg) | ![HUD: подсказки](docs/screenshots/cluster_plus_hud_guide.jpg) |
| ![HUD: навигация](docs/screenshots/cluster_plus_hud_navigation.jpg) | |

## Cockpit

Оригинал snorkmitzumi, русский перевод. Несколько программ в одной, по вкладкам: Движение (обороты, наддув, скорость, мощность, момент, xDrive, батареи), Динамика (динамометр, таймер разгона), Сиденья, M View (температуры, топливные коррекции, пропуски), Поездки, Батареи, Подсветка/Анимации/Режимы (из Ambient config). Подсветка работает с запуска машины, даже когда приложение закрыто. Если стоит и Ambient config, подсветкой управляет та программа, что запустилась первой. Лицензия Cockpit PolyForm Noncommercial: только некоммерческое использование.

| | |
|---|---|
| ![Движение](docs/screenshots/cockpit_ru_driving.jpg) | ![Подсветка](docs/screenshots/cockpit_ru_ambient.jpg) |

## System Monitor

Что занимает память и процессор головного устройства: обзор, нагрузка по ядрам, температура, все приложения с их памятью и приростом за 3 минуты (видна утечка). Автор оригинала — hexlay. Читает только `/proc` и `/sys`, ничего не меняет, работает пока открыто на экране.

| Обзор | Процессор |
|:---:|:---:|
| ![Обзор](docs/screenshots/sys_monitor_overview.jpg) | ![Процессор](docs/screenshots/sys_monitor_processor.jpg) |

## iDrive Monitor

Короткий монитор нагрузки: процессор, память, своп, частота графики. Если ресурсов не хватает, показывает уведомление (не чаще раза в 10 минут). Автор оригинала — JustAnotherPU. Пороги подобраны автором на X5 xDrive45e: на 530e могут быть неудачными.

| Ресурсов хватает | Не хватает ресурсов |
|:---:|:---:|
| ![Ресурсов хватает](docs/screenshots/jap_sysmon_quiet.jpg) | ![Не хватает ресурсов](docs/screenshots/jap_sysmon_short.jpg) |

## Side View

Камера со стороны включённого поворотника в центре приборки (без поворотника — передняя). Автор оригинала — M850i-amn. Нужны камеры 360° (Surround View), `cluster-render` не ниже 0.5.3 и `mgu-deploy`; утилита Side View camera (GPL-3.0-or-later) ставится вместе с приложением.

## Для разработчика

Структура репозитория, сборка, перевод, тесты и выпуск версий — в [docs/MAINTAINING.md](docs/MAINTAINING.md).

## Лицензия

GPL-3.0 (как у Cluster+). Автор Cluster+ — chyiz; набор и приложения cauliflowermossgrape — Ambient config, Live Data, Redline, Engine Config, а также чтение и рисование поворотов в «Навигаторе CarPlay» (MIT); Cockpit — snorkmitzumi (PolyForm Noncommercial); Cluster Themes и HUD Widgets — bimmer-lab (MIT); Cluster Centre, Cluster Info и Cluster Layouts — eroobeeroo (PolyForm Noncommercial); русские словари и кириллические шрифты этих пяти приложений — из DarkMuse1/idrive7-apps-ru (MIT) с моими дополнениями; System Monitor — hexlay (GPL-3.0-or-later); iDrive Monitor — JustAnotherPU (MIT); Side View — M850i-amn (MIT); русский перевод — shakhid. Авторы и лицензии каждого приложения — в уведомлениях папок `third_party/` и в колонке «Основа» таблицы приложений.

## Приложения

| Приложение | Версия | Основа |
|---|---|---|
| **Авто режим** — режим движения переключается по скорости (например Hybrid медленно, Sport Individual быстрее), мой собственный; выбор режимов и скоростей, задержка, режим при запуске машины; один и тот же режим для низкой и высокой скорости держится всегда; версия в строке репозитория; быстрее при старте | 0.1.10 | моё приложение |
| **Навигатор CarPlay** — следующий поворот маршрута CarPlay (Apple Maps, Google Maps) в виджете главного экрана: стрелка, расстояние, улица, следующий поворот, полосы; мой собственный | 0.1.1 | моё приложение; чтение поворотов — Redline ([cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps), MIT) |
| **Cluster+** — приборка и HUD в стиле Stock+ | 0.9.14 | [chyiz/idrive7-cluster-plus](https://github.com/chyiz/idrive7-cluster-plus) 0.9.14 |
| **Cluster Themes** — темы приборной панели: GT3, M, Вектор, Спорт, Трек, Дрэг, Ралли, Круиз, Лента и другие | 0.19.11 | [bimmer-lab/apps](https://github.com/bimmer-lab/apps) 0.19.11 |
| **HUD Widgets** — передача, индикаторы переключения, наддув, температуры, перегрузки и песня на проекционном дисплее | 0.15.10 | [bimmer-lab/apps](https://github.com/bimmer-lab/apps) 0.15.10 |
| **Cluster Centre** — данные двигателя, коробки и eDrive в центре штатной приборной панели | 0.12.1 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 0.12.1 |
| **Cluster Info** — панель до четырёх показателей поверх карты на приборной панели или проекционном дисплее, виджет дистанции до машины впереди | 1.8.0 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 1.8.0 |
| **Cluster Layouts** — собственное оформление всей приборной панели | 0.31.1 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 0.31.1 |
| **Cockpit** — приборы, динамометр, сиденья, M View, поездки, подсветка (оригинал, русский перевод) | 3.1.7 | [snorkmitzumi/idrive-apps](https://github.com/snorkmitzumi/idrive-apps) 3.1.7 |
| **Cockpit Plus** — Cockpit, доработанный мной: на «Движении» температуры масла и ОЖ вместо xDrive, ВВ-батарея (высоковольтная) гибрида вместо 48 В | 1.5.1 | [snorkmitzumi/idrive-apps](https://github.com/snorkmitzumi/idrive-apps) 3.1.7 |
| **System Monitor** — что занимает память и процессор головного устройства | 1.0.9 | [hexlay/idrive7-system-monitor](https://github.com/hexlay/idrive7-system-monitor) 1.0.9 |
| **iDrive Monitor** — нагрузка процессора и памяти головного устройства и уведомление, когда ресурсов не хватает | 1.0.6 | [JustAnotherPU/mgu-apps](https://github.com/JustAnotherPU/mgu-apps) 1.0.6 |
| **Side View** — камера со стороны поворотника на приборке | 0.5.4 | [M850i-amn/idrive7-apps](https://github.com/M850i-amn/idrive7-apps) 0.5.4 |
| **Настройка подсветки** (Ambient config) — любой цвет подсветки салона, анимации, свой вид для каждого режима движения | 2.8.14 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 2.8.13 |
| **Живые данные** (Live Data) — живые данные блоков, бортовой компьютер, свои экраны, виджет | 1.2.19 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 1.2.16 |
| **Redline** — тахометр, индикаторы переключения, HUD | 2.1.18 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 2.1.16 |
| **Настройка двигателя** (Engine Config) — заслонка выхлопа, карты двигателя BM3 / MHD | 0.9.26 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 0.9.25 |
| **Поворотники на HUD** — стрелки поворотников на проекции; я добавил сдвиг пары влево и вправо, расстояние между стрелками и серую или белую не мигающую стрелку | 0.1.7, сервис 0.2.6 | [asloocod/bmw-mgu-apps-public](https://github.com/asloocod/bmw-mgu-apps-public) (автор asloocod) 0.1.2, сервис 0.2.3, дальше мои изменения |

## Установка через MGU Store

1. В MGU Store: **Settings → Add source**, ввести `shakhid/idrive7-ru`, канал **Releases**.
2. Вкладка **Store** (или **Settings → Check now**), выбрать приложение, **Install**.
3. Нужные утилиты ставятся вместе с приложением: для Cluster+, Side View, Cluster Themes, HUD Widgets, Cluster Centre, Cluster Info и Cluster Layouts это `cluster-render` (источник `robertnisipeanu/idrive-apps`), для Ambient config, Live Data, Redline, Engine Config, System Monitor и iDrive Monitor — `idrive7-renderd` и `mgu-inputgate` (источник `cauliflowermossgrape/idrive7-apps`, он должен быть добавлен в MGU Store). Не ставьте одно приложение из двух источников сразу.

Без интернета: `catalog.json` и `cluster_metrics.png` (релиз `catalog`) и нужный `<id>@<версия>.tgz` положить на USB в папку `mgu-repo/idrive7-ru/` и ставить из **MGU Store → USB**.

**Язык.** Пакеты двуязычные: русский интерфейс включается, когда язык головного устройства русский, иначе английский (на лету, без перезапуска). Механизм взят у [DarkMuse1/idrive7-apps-ru](https://github.com/DarkMuse1/idrive7-apps-ru) (MIT).
