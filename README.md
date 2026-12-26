# idrive7: iDrive 7 apps

*Русская версия ниже (Russian version below).*

An [MGU Store](https://github.com/robertnisipeanu/mgu-store) source with apps for the BMW iDrive 7 head unit (MGU). The apps switch language by themselves: **Russian when the head unit is set to Russian, English otherwise** (live, no restart).

> Unofficial hobby project, not affiliated with BMW AG. The apps are provided "as is", without warranty. You install them at your own risk. Change settings only when parked, and don't get distracted while driving.

## Install

1. In MGU Store: **Settings → Add source**, enter `shakhid/idrive7-apps`, channel **Releases**.
2. Open the **Store** tab (or **Settings → Check now**), pick **Auto Drive Mode**, **iDrive Buttons**, **Turn signals on HUD** or **Cockpit Plus**, **Install**.

## Auto Drive Mode (app 0.5.1)

For plug-in hybrids (made for a BMW 530e): **switches the drive mode by speed**, for example Hybrid when slow and Sport Individual when faster.

<img src="docs/screenshots/auto_drive_mode_en.jpg" alt="Auto Drive Mode: the app menu, Drive mode section" width="640">

*App menu*

* **Your two modes**: pick the low and the high speed mode from the car's list (default Hybrid and Sport Individual).
* **Own speeds up and down**, in 1 km/h steps up to 40 (down can be 0 = only when stopped), and a **delay** of 0 to 5 s.
* **Sets your mode when the car starts.**
* **Manual choice wins**: a mode outside your two (for example XtraBoost) is left alone until you are back in one of them, or until the next drive.
* **Optional: iDrive button assignment**, one tick at the end of the menu, off by default. Tick it and you get everything the iDrive Buttons app does; after that every button starts as the car's own. See the [description of iDrive Buttons](#idrive-buttons). Turn the buttons on in only one of the two apps, otherwise they get in each other's way.
* **Fast-forward / rewind on hold** (off by default): for a hold set to "Next track" or "Previous track". Hold and let go: another track. Keep holding: the song winds until you let go, as with the keys on the steering wheel, for up to a minute. Works with USB; in CarPlay not always.
* **No iPhone: instead of CarPlay**: what opens when a button is set to CarPlay and no iPhone is connected. With **No iPhone: works on** set to hold only, the press itself stays BMW's own.
* **Log**, the last row of the menu: what the app did lately, errors, and how long each step of its start took. "To your phone" shows the whole log as QR codes to photograph, as in Redline. It stays in the car, at most about 128 KB.
* Runs in the background, doesn't keep the car awake. English and Russian.


<a id="idrive-buttons"></a>

## iDrive Buttons (app 0.2.6 + service 0.2.5)

The **iDrive controller's buttons open what you choose**: CarPlay, Apps or a BMW screen, on a short press or on a hold. The same settings are in Auto Drive Mode, behind a tick.

<img src="docs/screenshots/idrive_buttons_press_en.jpg" alt="iDrive Buttons: the app menu, what a press of each button opens" width="640">

<img src="docs/screenshots/idrive_buttons_hold_en.jpg" alt="iDrive Buttons: the app menu, what holding each button opens" width="640">

*App menu*

* **A short press of NAV, MAP, COM or MEDIA**, each separately, opens CarPlay (as it was left, or its maps, audio, now playing or calls), Apps, Sport Displays, Tyre pressure, Trip data, Mobile devices, the COM menu, or the car's own screen. For example, NAV opens CarPlay and MAP opens BMW navigation. After a fresh install NAV and MAP open CarPlay, COM and MEDIA stay the car's own. It opens at once when you let go. A second press of NAV or MAP with CarPlay on the screen can open BMW navigation (off by default).
* **A hold** of NAV, MAP, MENU, COM or MEDIA, or of the joystick up, down, left or right, opens one of the same screens, chosen for each one. By default NAV and MAP open the BMW map, the others do nothing. The hold time can be set: 200 to 1000 ms for the buttons (400 recommended), 300 to 1500 ms for the joystick (700 recommended). A short press of MENU and a short tilt of the joystick stay the car's own. If both the press and the hold open CarPlay, it opens at once on the press.
* **Next track and Previous track**: two more choices for a press of NAV, MAP, COM or MEDIA and for every hold. They work for the player that is on: CarPlay, Bluetooth or USB; the radio has no tracks. If only the hold is set to a track, the car still opens its own screen on the press.
* **Fast-forward / rewind on hold** (off by default): for a hold set to "Next track" or "Previous track". Hold and let go: another track. Keep holding: the song winds until you let go, as with the keys on the steering wheel, for up to a minute. Works with USB; in CarPlay not always.
* **Holding the joystick** no longer makes the car do its own step when you let go, for every direction with an action. A short tilt stays the car's.
* **Voice key on the wheel (with CarPlay)**: choose "Press: Siri, hold: BMW" and, while an iPhone is on CarPlay, a short press starts Siri and holding the key for half a second starts BMW's assistant. While Siri is on, the key works as in the original, so another press stops it. Without CarPlay, and with "Standard" (the default), the key works as in the original. Needs iDrive Buttons Service 0.2.5, installed with the app; it loads at the next start of the car.
* **No iPhone: instead of CarPlay**: the COM menu or Mobile devices (Nothing by default): when a button or a hold should open CarPlay and no iPhone is connected, that screen opens, where you can connect one. At first the app waits 3 s for CarPlay; once the car has reported both a connected and a disconnected iPhone, the menu opens at once. **No iPhone: works on** press and hold (default) or hold only: then the press itself stays BMW's own, and a short press of NAV or MAP set to CarPlay opens the BMW map when no iPhone is connected.
* **Reset buttons**, after the button settings: press it, then again within 5 s, and every button goes back to the car's own. **Holding MENU for 25 s** does the same without asking, for a screen that can't be used.
* **Log** (iDrive Buttons only), at the bottom of the menu: the app's log and the service's, on the screen or to a phone as QR codes. Each is kept to 128 KB.
* **Without the BMW map or menu flashing first**: the **iDrive Buttons Service** tool is installed together with the app. With it the car does not see a reassigned short press at all; holding the button for 2 s opens the car's own screen as usual (unless a hold is set for it). The tool loads into the car's screen program at the next start of the car and switches itself off after two starts in a row where that program did not come up properly with it.
* Turn the buttons on in only one of the two apps (this or Auto Drive Mode).
* Runs in the background and starts with the car. English and Russian. Tested on one BMW G30; the screens may have other numbers on other iDrive versions.

## Turn signals on HUD (app 0.2.3 + service 0.3.4)

Turn signal arrows on the head-up display, flashing with the car. Original by [asloocod](https://github.com/asloocod/bmw-mgu-apps-public) (MIT); I added:

* **Left / right, wider / narrower, higher / lower**: place the pair anywhere on the projection, even in the top corner;
* **Gray / white arrow that is not flashing** while a signal or hazard is on (its own brightness);
* **Time and outside temperature between the arrows**, always or only while flashing: two lines, one line, or one of them, each in its own size; a snowflake at +3 °C and colder, a green A in the temperature's place while Auto Hold holds the car (Auto Hold is not yet confirmed in a car);
* an **English interface** (the original is Russian only).

<img src="docs/screenshots/hud_turn_signals.jpg" alt="Turn signals on HUD: both arrows shifted to the top right of the projection" width="420">

The app installs the service with it (needs Cluster renderer 0.4.1). "Show arrows" lights them for 15 s when parked.

## Cockpit Plus 1.6.1

Cockpit Plus is my modification of [Cockpit 3.3.3 by snorkmitzumi](https://github.com/snorkmitzumi/idrive-apps) for plug-in hybrids such as the 530e (id `cockpit_plus`, installs beside the original Cockpit). Everything else is as in Cockpit.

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

## Apps

| App | Version | Based on |
|---|---|---|
| **Auto Drive Mode**: switches the drive mode by speed, optionally a short press of NAV, MAP, COM or MEDIA and holding a button or the joystick open CarPlay or one of the car's screens: Apps, Sport Displays, Tyre pressure, Trip data, Mobile devices, COM menu (my own app) | 0.5.1 | my own app |
| **iDrive Buttons**: a short press or a hold of the controller buttons and the joystick opens CarPlay, Apps or a BMW screen (my own app) | 0.2.6, service 0.2.5 | my own app |
| **Cluster+**: Stock+ style cluster and HUD | 0.10.9 | [chyiz/idrive7-cluster-plus](https://github.com/chyiz/idrive7-cluster-plus) 0.10.9 |
| **Cluster Themes**: cluster themes (GT3, M, Vector, Sport, Track, Drag, Rally, Cruise, Ribbon and more) | 0.19.11 | [bimmer-lab/apps](https://github.com/bimmer-lab/apps) 0.19.11 |
| **HUD Widgets**: gear, shift lights, boost, temperatures, g-forces and song on the head-up display | 0.15.10 | [bimmer-lab/apps](https://github.com/bimmer-lab/apps) 0.15.10 |
| **Cluster Centre**: engine, gearbox and eDrive data in the centre of the stock cluster | 0.12.2 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 0.12.2 |
| **Cluster Info**: up to four readouts over the map on the cluster or HUD, distance to the car ahead, steering wheel heating indicator | 1.9.1 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 1.9.1 |
| **Cluster Layouts**: your own layout of the whole cluster | 0.31.2 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 0.31.2 |
| **Cockpit**: gauges, dyno, seats, M View, trips, ambient light | 3.3.3 | [snorkmitzumi/idrive-apps](https://github.com/snorkmitzumi/idrive-apps) 3.3.3 |
| **Cockpit Plus**: Cockpit modified by me, oil and coolant temperatures instead of xDrive, hybrid high-voltage battery instead of 48 V | 1.6.1 | [snorkmitzumi/idrive-apps](https://github.com/snorkmitzumi/idrive-apps) 3.3.3 |
| **System Monitor**: what uses the head unit's memory and CPU | 1.0.9 | [hexlay/idrive7-system-monitor](https://github.com/hexlay/idrive7-system-monitor) 1.0.9 |
| **iDrive Monitor**: head unit CPU and memory load, with a notice when resources run short | 1.0.6 | [JustAnotherPU/mgu-apps](https://github.com/JustAnotherPU/mgu-apps) 1.0.6 |
| **Side View**: camera on the turn signal side in the cluster | 0.5.4 | [M850i-amn/idrive7-apps](https://github.com/M850i-amn/idrive7-apps) 0.5.4 |
| **Ambient config**: any ambient light colour, animations, own look for each drive mode | 2.8.34 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 2.8.34 |
| **Live Data**: live ECU data, trip computer, custom screens, widget | 1.2.28 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 1.2.28 |
| **Redline**: tachometer, shift lights, HUD | 2.2.9 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 2.2.9 |
| **Engine Config**: exhaust flap, BM3 / MHD engine maps | 0.9.32 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 0.9.32 |
| **Turn signals on HUD**: turn signal arrows on the projection, with my placement and non-flashing arrow options | 0.2.3, service 0.3.4 | [asloocod/bmw-mgu-apps-public](https://github.com/asloocod/bmw-mgu-apps-public) 0.1.2, service 0.2.3, then my changes |

Apps in this repository by other authors, with a Russian translation added (Cluster+, Cluster Themes, HUD Widgets, Cluster Centre, Cluster Info, Cluster Layouts, Cockpit, System Monitor, iDrive Monitor, Side View, Ambient config, Live Data, Redline, Engine Config): they are English when the head unit is not in Russian. Authors and licences are in the notices of each folder in `third_party/`. The Cockpit and Cluster Centre / Cluster Info / Cluster Layouts code is PolyForm Noncommercial 1.0.0 (noncommercial use only).

---

# idrive7: приложения iDrive 7 на русском

*English version above.*

Источник [MGU Store](https://github.com/robertnisipeanu/mgu-store) с приложениями для головного устройства BMW iDrive 7 (MGU). Язык приложения переключается сам: **русский, когда головное устройство на русском, иначе английский** (на лету, без перезапуска).

> Неофициальный любительский проект, не связан с BMW AG. Программы предоставляются «как есть», без гарантий. Вы устанавливаете их на свой риск. Настраивайте только на стоянке и не отвлекайтесь за рулём.

## Установка

1. В MGU Store: **Settings → Add source**, ввести `shakhid/idrive7-apps`, канал **Releases**.
2. Вкладка **Store** (или **Settings → Check now**), выбрать **Auto Drive Mode**, **iDrive Buttons**, **Turn signals on HUD** или **Cockpit Plus**, **Install**.

## Auto Drive Mode (приложение 0.5.1)

Для подзаряжаемого гибрида (сделано для BMW 530e): **переключает режим движения по скорости**, например Hybrid на малой скорости и Sport Individual на большой.

<img src="docs/screenshots/auto_drive_mode_ru.jpg" alt="Auto Drive Mode: меню программы, раздел «Режим движения»" width="640">

*Меню программы*

* **Два режима на выбор**: на низкой и на высокой скорости из списка машины (по умолчанию Hybrid и Sport Individual).
* **Свои скорости вверх и вниз** с шагом 1 км/ч до 40 (вниз можно 0 = только на остановке) и **задержка** от 0 до 5 с.
* **Ставит нужный режим при запуске машины.**
* **Ручной выбор главнее**: режим вне твоей пары (например XtraBoost) не трогает, пока не вернёшься в один из двух режимов, или до следующей поездки.
* **По желанию: назначение кнопок iDrive**, одна галочка в конце меню, по умолчанию снята. Включи её, и здесь будет всё, что есть в приложении iDrive Buttons; сначала все кнопки остаются как у BMW. Подробности в [описании iDrive Buttons](#idrive-buttons-ru). Включай кнопки только в одной из двух программ, иначе они будут мешать друг другу.
* **Перемотка при удержании** (по умолчанию выключена): для удержаний, где выбран «Следующий трек» или «Предыдущий трек». Отпустили: другой трек. Держите дальше: песня перематывается, пока не отпустите, как с кнопок на руле, но не дольше минуты. Работает с USB, в CarPlay не всегда.
* **Без iPhone вместо CarPlay**: что откроется, если кнопка ведёт в CarPlay, а iPhone не подключён. Если выбрать **Без iPhone срабатывает**: «Только удержание», само нажатие остаётся за BMW.
* **Лог**, последняя строка меню: что программа делала, ошибки и сколько занял каждый шаг запуска. «На телефон» показывает весь лог QR-кодами, которые нужно сфотографировать, как в Redline. Лог остаётся в машине, не больше примерно 128 КБ.
* Работает в фоне, машине спать не мешает. Английский и русский.

<a id="idrive-buttons-ru"></a>

## iDrive Buttons (приложение 0.2.6 + сервис 0.2.5)

**Кнопки контроллера iDrive открывают то, что выберешь**: CarPlay, Apps или экран BMW, по короткому нажатию или по удержанию. Те же настройки есть в Auto Drive Mode, если включить там галочку.

<img src="docs/screenshots/idrive_buttons_press_ru.jpg" alt="iDrive Buttons: меню программы, что открывает нажатие каждой кнопки" width="640">

<img src="docs/screenshots/idrive_buttons_hold_ru.jpg" alt="iDrive Buttons: меню программы, что открывает удержание каждой кнопки" width="640">

*Меню программы*

* **Короткое нажатие NAV, MAP, COM или MEDIA**, каждая отдельно, открывает CarPlay (как было, или его карты, аудио, «Сейчас играет» или вызовы), Apps, Sport Displays, давление в шинах, данные о поездке, «Моб. устройства», меню связи или обычный экран машины. Например, NAV открывает CarPlay, а MAP навигацию BMW. После новой установки NAV и MAP открывают CarPlay, COM и MEDIA остаются как у BMW. Открывается сразу, когда отпускаешь кнопку. Второе нажатие NAV или MAP при открытом CarPlay может открывать навигацию BMW (по умолчанию выключено).
* **Удержание** NAV, MAP, MENU, COM или MEDIA либо джойстика вверх, вниз, влево или вправо открывает один из тех же экранов, на выбор для каждого. По умолчанию NAV и MAP открывают карту BMW, остальные ничего. Время удержания настраивается: для кнопок от 200 до 1000 мс (рекомендуется 400), для джойстика от 300 до 1500 мс (рекомендуется 700). Короткое нажатие MENU и короткий наклон джойстика остаются за машиной. Если и нажатие, и удержание открывают CarPlay, он открывается сразу по нажатию.
* **Следующий трек и Предыдущий трек**: ещё два варианта для нажатия NAV, MAP, COM и MEDIA и для всех удержаний. Работают с тем, что сейчас играет: CarPlay, Bluetooth или USB; у радио треков нет. Если трек выбран только на удержание, при нажатии машина всё равно открывает свой экран.
* **Перемотка при удержании** (по умолчанию выключена): для удержаний, где выбран «Следующий трек» или «Предыдущий трек». Отпустили: другой трек. Держите дальше: песня перематывается, пока не отпустите, как с кнопок на руле, но не дольше минуты. Работает с USB, в CarPlay не всегда.
* **Удержание джойстика**: после отпускания машина больше не выполняет своё действие, для всех направлений, где что-то выбрано. Короткий наклон остаётся за машиной.
* **Микрофон на руле (с CarPlay)**: выбери «Нажатие Siri, удержание BMW», и при подключённом CarPlay короткое нажатие включает Siri, а удержание полсекунды помощника BMW. Пока Siri включена, кнопка работает как в оригинале, поэтому повторное нажатие её останавливает. Без CarPlay и при выборе «Стандартно» (так сначала) кнопка работает как в оригинале. Нужен iDrive Buttons Service 0.2.5, он ставится вместе с программой и начинает работать со следующего запуска машины.
* **Без iPhone вместо CarPlay**: меню связи (COM) или «Моб. устройства» (по умолчанию ничего): если кнопка или удержание должны открыть CarPlay, а iPhone не подключён, открывается этот экран, где его можно подключить. Сначала программа ждёт CarPlay 3 с; когда машина хотя бы раз сообщит и о подключённом, и об отключённом iPhone, меню открывается сразу. **Без iPhone срабатывает** при нажатии и удержании (по умолчанию) или только при удержании: само нажатие остаётся за BMW, и без iPhone короткое нажатие NAV или MAP, назначенное на CarPlay, открывает карту BMW.
* **Сбросить кнопки**, после настроек кнопок: нажми, потом ещё раз в течение 5 с, и все кнопки станут как у BMW. **Удержание MENU 25 с** делает то же без вопроса, на случай если экраном не воспользоваться.
* **Лог** (только в iDrive Buttons), внизу меню: журнал программы и сервиса, на экране или на телефон QR-кодами. Каждый не больше 128 КБ.
* **Без мелькания карты или меню BMW**: утилита **iDrive Buttons Service** ставится вместе с программой. С ней машина переназначенное короткое нажатие вообще не видит, а удержание кнопки 2 с, как обычно, открывает её обычный экран (если для удержания ничего не выбрано). Утилита загружается в программу экрана машины при следующем запуске машины и отключается сама, если эта программа два запуска подряд не поднялась с ней нормально.
* Включай кнопки только в одной из двух программ (в этой или в Auto Drive Mode).
* Работает в фоне и запускается вместе с машиной. Английский и русский. Проверено на одной BMW G30; в других версиях iDrive номера экранов могут отличаться.

## Turn signals on HUD (приложение 0.2.3 + сервис 0.3.4)

Стрелки поворотников на проекции, мигают в такт машине. Оригинал [asloocod](https://github.com/asloocod/bmw-mgu-apps-public) (MIT), я добавил:

* **Влево / вправо, шире / уже, выше / ниже**: пару стрелок можно поставить в любое место проекции, даже в верхний угол;
* **Серую или белую не мигающую стрелку**, пока горит поворотник или аварийка (своя яркость);
* **Время и температуру снаружи между стрелками**, всегда или только во время мигания: в две строки, в одну или что-то одно, размер у каждого свой; снежинка при +3 °C и ниже, зелёная A на месте температуры, пока Auto Hold держит машину (Auto Hold в машине ещё не проверен);
* **английский интерфейс** (у оригинала только русский).

<img src="docs/screenshots/hud_turn_signals.jpg" alt="Turn signals on HUD: обе стрелки сдвинуты в верхний правый угол проекции" width="420">

Приложение ставит вместе с собой сервис (нужен Cluster renderer 0.4.1). «Показать стрелки» зажигает их на 15 с на стоянке.

## Cockpit Plus 1.6.1

Cockpit Plus: моя доработка [Cockpit 3.3.3 от snorkmitzumi](https://github.com/snorkmitzumi/idrive-apps) для подзаряжаемых гибридов вроде 530e (id `cockpit_plus`, ставится рядом с обычным Cockpit). Остальное как в Cockpit.

| | Cockpit | Cockpit Plus |
|---|---|---|
| Вкладка «Движение», 3-я колонка | xDrive (распределение момента, шины) | Температура масла двигателя и ОЖ |
| Вкладка «Движение», 4-я колонка | Батареи 48 В и 12 В | На гибриде: высоковольтная батарея (заряд, напряжение, мощность, состояние, температура) и батарея 12 В |
| xDrive | карточка в настройках, раздаточная коробка опрашивается | убрано, раздаточная коробка не опрашивается |
| Вкладка «Поездки» | включена | по умолчанию выключена (Настройки → Вкладки), пока выключена, ничего не пишется |
| Подсветка по режимам | Sport Individual в группе Sport | Sport Individual в группе Adaptive (Sport: Sport, Sport+, XtraBoost; Hybrid: Hybrid, Hybrid Eco Pro, Hybrid Comfort; Electric: Electric, Electric Individual; Adaptive: Adaptive, Sport Individual); у каждого режима по-прежнему своя кнопка «Цвет» |

Скриншоты из демо-режима приложения (не снимки из машины):

| | |
|---|---|
| ![Cockpit Plus: Движение](docs/screenshots/cockpit_plus_driving_en.jpg) | ![Cockpit Plus: M View](docs/screenshots/cockpit_plus_mview_en.jpg) |

## Приложения

| Приложение | Версия | Основа |
|---|---|---|
| **Auto Drive Mode** — режим движения переключается по скорости, по желанию короткое нажатие NAV, MAP, COM или MEDIA и удержание кнопки или джойстика открывают CarPlay или экран машины: Apps, Sport Displays, давление в шинах, данные о поездке, «Моб. устройства», меню связи (моё приложение) | 0.5.1 | моё приложение |
| **iDrive Buttons** — нажатие или удержание кнопок контроллера и джойстика открывает CarPlay, Apps или экран BMW (моё приложение) | 0.2.6, сервис 0.2.5 | моё приложение |
| **Cluster+** — приборка и HUD в стиле Stock+ | 0.10.9 | [chyiz/idrive7-cluster-plus](https://github.com/chyiz/idrive7-cluster-plus) 0.10.9 |
| **Cluster Themes** — темы приборной панели: GT3, M, Вектор, Спорт, Трек, Дрэг, Ралли, Круиз, Лента и другие | 0.19.11 | [bimmer-lab/apps](https://github.com/bimmer-lab/apps) 0.19.11 |
| **HUD Widgets** — передача, индикаторы переключения, наддув, температуры, перегрузки и песня на проекционном дисплее | 0.15.10 | [bimmer-lab/apps](https://github.com/bimmer-lab/apps) 0.15.10 |
| **Cluster Centre** — данные двигателя, коробки и eDrive в центре штатной приборной панели | 0.12.2 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 0.12.2 |
| **Cluster Info** — панель до четырёх показателей поверх карты на приборной панели или проекционном дисплее, виджет дистанции до машины впереди, индикатор подогрева руля | 1.9.1 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 1.9.1 |
| **Cluster Layouts** — собственное оформление всей приборной панели | 0.31.2 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 0.31.2 |
| **Cockpit** — приборы, динамометр, сиденья, M View, поездки, подсветка (оригинал, русский перевод) | 3.3.3 | [snorkmitzumi/idrive-apps](https://github.com/snorkmitzumi/idrive-apps) 3.3.3 |
| **Cockpit Plus** — Cockpit, доработанный мной: на «Движении» температуры масла и ОЖ вместо xDrive, ВВ-батарея (высоковольтная) гибрида вместо 48 В | 1.6.1 | [snorkmitzumi/idrive-apps](https://github.com/snorkmitzumi/idrive-apps) 3.3.3 |
| **System Monitor** — что занимает память и процессор головного устройства | 1.0.9 | [hexlay/idrive7-system-monitor](https://github.com/hexlay/idrive7-system-monitor) 1.0.9 |
| **iDrive Monitor** — нагрузка процессора и памяти головного устройства и уведомление, когда ресурсов не хватает | 1.0.6 | [JustAnotherPU/mgu-apps](https://github.com/JustAnotherPU/mgu-apps) 1.0.6 |
| **Side View** — камера со стороны поворотника на приборке | 0.5.4 | [M850i-amn/idrive7-apps](https://github.com/M850i-amn/idrive7-apps) 0.5.4 |
| **Ambient config** — любой цвет подсветки салона, анимации, свой вид для каждого режима движения | 2.8.34 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 2.8.34 |
| **Live Data** — живые данные блоков, бортовой компьютер, свои экраны, виджет | 1.2.28 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 1.2.28 |
| **Redline** — тахометр, индикаторы переключения, HUD | 2.2.9 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 2.2.9 |
| **Engine Config** — заслонка выхлопа, карты двигателя BM3 / MHD | 0.9.32 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 0.9.32 |
| **Turn signals on HUD** — стрелки поворотников на проекции; я добавил сдвиг пары влево и вправо, расстояние между стрелками и серую или белую не мигающую стрелку | 0.2.3, сервис 0.3.4 | [asloocod/bmw-mgu-apps-public](https://github.com/asloocod/bmw-mgu-apps-public) (автор asloocod) 0.1.2, сервис 0.2.3, дальше мои изменения |

Приложения других авторов в этом репозитории, с добавленным русским переводом (Cluster+, Cluster Themes, HUD Widgets, Cluster Centre, Cluster Info, Cluster Layouts, Cockpit, System Monitor, iDrive Monitor, Side View, Ambient config, Live Data, Redline, Engine Config): на английском, когда головное устройство не на русском. Авторы и лицензии в уведомлениях каждой папки в `third_party/`. Код Cockpit и Cluster Centre / Cluster Info / Cluster Layouts под PolyForm Noncommercial 1.0.0 (только некоммерческое использование).
