# idrive7: iDrive 7 apps

*Русская версия ниже (Russian version below).*

An [MGU Store](https://github.com/robertnisipeanu/mgu-store) source with apps for the BMW iDrive 7 head unit (MGU). The apps switch language by themselves: **Russian when the head unit is set to Russian, English otherwise** (live, no restart).

> Unofficial hobby project, not affiliated with BMW AG. The apps are provided "as is", without warranty. You install them at your own risk. Change settings only when parked, and don't get distracted while driving.

## Install

1. In MGU Store: **Settings → Add source**, enter `shakhid/idrive7-apps`, channel **Releases**.
2. Open the **Store** tab (or **Settings → Check now**), pick **Auto Drive Mode** or **Auto Drive Mode X**, **iDrive Buttons**, **HUD Signals** or **Cockpit Plus**, **Install**.

<img src="docs/screenshots/which_app_en.png" alt="Which app to install: Auto Drive Mode, Auto Drive Mode X or iDrive Buttons" width="640">

## Auto Drive Mode (app 0.5.6)

**Switches the drive mode by speed**, for example Comfort or Hybrid when slow and Sport when faster. Tested on a BMW 530e.

<img src="docs/screenshots/auto_drive_mode_screen_en.png" alt="Auto Drive Mode: the first screen, which mode is on at which speed" width="640">

*First screen*

* **Two modes**: one for low speed, one for high speed: Comfort, Comfort Plus, Comfort Individual, Adaptive, Eco Pro, Sport, Sport Individual, Sport Plus, Hybrid, Electric. Pick the ones your car has.
* **Your own speeds** for switching up and down, up to 40 km/h, and a delay of up to 5 s.
* **Sets your mode when the car starts.**
* **Manual choice wins**: if you pick another mode yourself, the app leaves it alone.
* **Settings**: the language (as in the car, Russian or English) and a log that can be sent to a phone as QR codes.

> **Auto Drive Mode X** (app 0.6.7 + service 0.2.7) is Auto Drive Mode and [iDrive Buttons](#idrive-buttons) in one app; the buttons are turned on with a tick. **Want 2 in 1? Install X.** If not, you can install the two separately. X and a separate app at the same time get in each other's way.
>
> Auto Drive Mode 0.5.1 and older becomes X with the update and keeps its settings. Don't need the buttons? Remove X and install Auto Drive Mode.
>
> <img src="docs/screenshots/auto_drive_mode_x_screen_en.png" alt="Auto Drive Mode X: the first screen, with the Buttons tab beside Modes" width="640">
>
> <img src="docs/screenshots/auto_drive_mode_x_buttons_en.png" alt="Auto Drive Mode X: the Buttons tab, what each button and the joystick open" width="640">
>
> <img src="docs/screenshots/auto_drive_mode_x_touchpad_maps_en.png" alt="Auto Drive Mode X: the Touchpad tab, Maps" width="640">
>
> <img src="docs/screenshots/auto_drive_mode_x_touchpad_signs_en.png" alt="Auto Drive Mode X: the Touchpad tab, your own signs" width="640">

<a id="idrive-buttons"></a>

## iDrive Buttons (app 0.4.0 + service 0.2.7)

<img src="docs/screenshots/idrive_buttons_screen_en.png" alt="iDrive Buttons: the first screen, what each button and the joystick open" width="640">

<img src="docs/screenshots/idrive_buttons_touchpad_maps_en.png" alt="iDrive Buttons: the Touchpad tab, Maps" width="640">

<img src="docs/screenshots/idrive_buttons_touchpad_signs_en.png" alt="iDrive Buttons: the Touchpad tab, your own signs" width="640">

**Reassigns the iDrive controller's buttons**: they open CarPlay, Waze, Google Maps, Apple Maps, Apps or a BMW screen, or change the track.

* **Press** NAV, MAP, COM or MEDIA: opens CarPlay or an app of it (Waze, Google Maps, Apple Maps, audio, calls), Apps or a BMW screen, or changes the track. Each button has its own setting.
* **Hold** the same buttons, MENU or the joystick in any direction: the same choices, and you set the hold time.
* **Fast-forward / rewind on hold** (off by default): keep holding a track button to wind the song (not always in CarPlay).
* **Voice key on the wheel** (off by default): with CarPlay, press for Siri, hold for BMW's assistant.
* **Touchpad on the knob** (off by default, switched on in Settings; only in P unless you choose "Always"): one finger or two move the map, a pinch zooms it, a tap with two fingers brings it back. Your own signs open an app or press a button. Not beside Auto Drive Mode X, which has all of this too.
* **No iPhone connected**: the COM menu or Mobile devices can open instead of CarPlay.
* **Reset buttons**: everything goes back to BMW's own. If the screen can't be used, hold MENU for 25 s.
* **Settings**: the language (as in the car, Russian or English) and a log that can be sent to a phone as QR codes.

After installation NAV and MAP open CarPlay, and holding them opens the BMW map; the rest is up to you. iDrive Buttons Service installs with the app and starts working the next time the car starts. Tested on one BMW G30; on other iDrive versions some screens may not open.

## HUD Signals (app 0.4.8 + service 0.5.9)

<img src="docs/screenshots/hud_signals_en.jpg" alt="HUD Signals: the first screen, the Arrows tab with a picture of the projection" width="640">

<img src="docs/screenshots/hud_signals_tacho_en.jpg" alt="HUD Signals: the Tachometer tab, four scales" width="640">

<img src="docs/screenshots/hud_signals_doors_en.jpg" alt="HUD Signals: the Warnings tab, the open doors and the belts" width="640">

<img src="docs/screenshots/hud_signals_extra_en.jpg" alt="HUD Signals: the Extra tab, four items with words under them" width="640">

**Needs [Cluster renderer](https://github.com/robertnisipeanu/idrive-apps/tree/main/native/cluster-render) 0.4.1 or newer: it does the drawing on the projection. The Store installs it together with the app.** The app was called Turn signals on HUD before; the settings stay.

**HUD Signals** by [shakhid](https://github.com/shakhid), based on the turn signal arrows by [asloocod](https://github.com/asloocod/bmw-mgu-apps-public) (MIT). Turn signal arrows on the head-up display, flashing with the car, and also:

* **Placement**: move the pair anywhere on the projection and set the distance between the arrows; with two rows the arrows stand at one of six heights, from just above the top row to just below the bottom one, and the distance of the rows from the fuel level is set in pixels, 0 to 20;
* **a gray or white arrow** that does not flash while a signal is on;
* **two rows between the arrows**: time, date with the weekday, outside temperature, range (total, petrol / diesel or electric), average consumption in each, every row with its own size and brightness, a pump or plug icon before the range that can be switched off, with a snowflake at +3 °C and colder and a green A for Auto Hold;
* **the fuel level** between the rows, off by default: twelve looks on two pages, with and without numbers, length, thickness and brightness, the tank size in litres (the car only tells the litres left); red at 12 % and less;
* **any colour**: five ready ones for the arrows, and for the text also gray and "as the arrows", or your own from two strips, hue and saturation; chosen separately for the arrows, the rows between them and the extra items;
* **blind spot marks** beside the arrows or apart from them, on a car with BMW's lane change warning: a triangle as in BMW mirrors, a bar or a car from above, amber while a car is there; when you signal towards it they flash like the lamps in BMW mirrors, 2.5, 3 or 4 times a second, or turn red if you choose that, with their own size; they move with the arrows or stand on their own anywhere on the projection. The signal comes from the car itself: it is the one of the blind spot lamps in the side mirrors, so the car must have that system. The marks light up a little later than the lamps and do not replace them;
* **the green lane sign** of the cluster, off by default: as in the cluster (lit, and flashing) or only while it flashes, with its own place, size and brightness. It repeats what the car sends and keeps no lane; go by the cluster. Not yet checked in a car;
* **open doors**, off by default: a car from above, filled, "Metal" or an outline (the outline is chosen in "Settings"), with every open door in red for as long as it is open. The front doors are checked in a car; the rear doors, the bonnet and the boot not yet;
* **belts** of the driver and the passenger, off by default, parked and driving: two people side by side for as long as one of them has no belt on, that one in red, the other gray. An empty passenger seat is never red. Go by the cluster;
* **a tachometer**, off by default: four scales from Redline by [cauliflowermossgrape](https://github.com/cauliflowermossgrape/idrive7-apps) (MIT): M3 / M4 G80, M3 / M4 F80, M5 E60 and wings, with shift lights of the height you like (the E60 dial flashes as a whole), a peak mark, the gear and, on a hybrid, a bar of the battery's power and recuperation: always, only while driving on electricity (with the scale hidden it stays there by itself) or off; the scale and its lights can be made higher or lower, the gear larger or smaller, the numbers of the G80 scale moved up or down; the scale follows the revs smoothly, like a needle, or at once; petrol or diesel, the end of the scale and the red zone set by themselves or by hand; always there or only in Sport. Beside it the oil and coolant temperatures, as words or icons, which go away once normal and come back red when too hot. Size, place and brightness are yours. Not yet checked in a car;
* **extra items** at a place of their own, nothing after installation: up to four of the cabin (by half a degree), outside, engine oil or coolant temperature, time, date, range, consumption, fuel, the charge of the high-voltage and the 12 V battery, the snowflake and Auto Hold; in a row or a column, always or only with a turn signal, with icons, words or nothing, the values and their icons or words each with their own size and brightness; a map under them can be cut away so that they read well. An item the car sends no value for is not shown;
* **the map taken away behind**, by shape: a switch each for the arrows with the rows between them, for the blind spot marks (both off by default) and for the extra items;
* **the language**: as in the car, Russian or English.

The app installs the service with it. Its screen has the tabs Arrows (with Rows and Fuel), Tachometer, Warnings (Blind spot, Lane, Doors and belts), Extra and Settings (the log is there too); a picture of the projection beside the settings, the same on every tab, follows every change: everything in its place, with the arrows and rows close up in a frame; a dashed line shows about how much of it is seen on the glass, and what reaches out of it is named. The screen is drawn by the GPU renderer (idrive7-renderd), which the Store installs too; without it the settings are in the car's own menu. Every place moves by 1 px a press; hold – or + with a finger and it runs, or tap the number for a list. "Show on HUD" lights the arrows and marks when parked, and shows the tachometer as an example with its shift lights on, until you use a turn signal, press it again or drive off.

## Cockpit Plus 1.6.1

Cockpit Plus is my modification of [Cockpit 3.3.3 by snorkmitzumi](https://github.com/snorkmitzumi/idrive-apps) for plug-in hybrids such as the 530e. It installs beside the original Cockpit; everything not listed here is the same.

| | Cockpit | Cockpit Plus |
|---|---|---|
| Driving tab, 3rd column | xDrive | Engine oil and coolant temperatures |
| Driving tab, 4th column | 48 V and 12 V batteries | High-voltage battery (on a hybrid) and 12 V battery |
| xDrive settings | yes | removed |
| Trips tab | on | off by default (Settings → Tabs) |
| Ambient light: Sport Individual | in the Sport group | in the Adaptive group |

Screenshots from the app's demo mode (not photos from the car):

| | |
|---|---|
| ![Cockpit Plus: Driving](docs/screenshots/cockpit_plus_driving_en.jpg) | ![Cockpit Plus: M View](docs/screenshots/cockpit_plus_mview_en.jpg) |

## Apps

| App | Version | Based on |
|---|---|---|
| **Auto Drive Mode**: switches the drive mode by speed | 0.5.6 | my own app |
| **Auto Drive Mode X**: Auto Drive Mode and iDrive Buttons in one app | 0.6.7, service 0.2.7 | my own app |
| **iDrive Buttons**: reassigns the controller buttons and the joystick: they open CarPlay, Waze, Google Maps, Apple Maps, Apps or a BMW screen, or change the track; the touchpad on the knob moves maps and knows your own signs | 0.4.0, service 0.2.7 | my own app |
| **HUD Signals**: turn signal arrows, time, temperature, range, consumption, fuel level and a tachometer on the projection | 0.4.8, service 0.5.9 | my own app, based on [asloocod/bmw-mgu-apps-public](https://github.com/asloocod/bmw-mgu-apps-public) 0.1.2, service 0.2.3; the tachometer from Redline, [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) (MIT) |
| **Cluster+**: Stock+ style cluster and HUD | 0.10.9 | [chyiz/idrive7-cluster-plus](https://github.com/chyiz/idrive7-cluster-plus) 0.10.9 |
| **Cluster Themes**: cluster themes (GT3, M, Track, Rally and more) | 0.19.11 | [bimmer-lab/apps](https://github.com/bimmer-lab/apps) 0.19.11 |
| **HUD Widgets**: gear, shift lights, boost, temperatures, g-forces and song on the head-up display | 0.15.10 | [bimmer-lab/apps](https://github.com/bimmer-lab/apps) 0.15.10 |
| **Cluster Centre**: engine, gearbox and eDrive data in the centre of the stock cluster | 0.12.2 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 0.12.2 |
| **Cluster Info**: up to four readouts on the cluster or HUD, distance to the car ahead | 1.9.1 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 1.9.1 |
| **Cluster Layouts**: your own layout of the whole cluster | 0.31.2 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 0.31.2 |
| **Cockpit**: gauges, dyno, seats, M View, trips, ambient light | 3.3.3 | [snorkmitzumi/idrive-apps](https://github.com/snorkmitzumi/idrive-apps) 3.3.3 |
| **Cockpit Plus**: Cockpit modified by me for plug-in hybrids | 1.6.1 | [snorkmitzumi/idrive-apps](https://github.com/snorkmitzumi/idrive-apps) 3.3.3 |
| **System Monitor**: what uses the head unit's memory and CPU | 1.0.9 | [hexlay/idrive7-system-monitor](https://github.com/hexlay/idrive7-system-monitor) 1.0.9 |
| **iDrive Monitor**: CPU and memory load, with a notice when they run short | 1.0.6 | [JustAnotherPU/mgu-apps](https://github.com/JustAnotherPU/mgu-apps) 1.0.6 |
| **Side View**: camera on the turn signal side in the cluster | 0.5.4 | [M850i-amn/idrive7-apps](https://github.com/M850i-amn/idrive7-apps) 0.5.4 |
| **Ambient config**: any ambient light colour, animations, own look for each drive mode | 2.8.36 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 2.8.36 |
| **Live Data**: live ECU data, trip computer, custom screens, widget | 1.2.28 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 1.2.28 |
| **Redline**: tachometer, shift lights, HUD | 2.2.12 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 2.2.12 |
| **Engine Config**: exhaust flap, BM3 / MHD engine maps | 0.9.35 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 0.9.35 |

Apps by other authors come with a Russian translation. Authors and licences are in the notices of each folder in `third_party/`. The Cockpit and Cluster Centre / Cluster Info / Cluster Layouts code is PolyForm Noncommercial 1.0.0 (noncommercial use only).

---

# idrive7: приложения iDrive 7 на русском

*English version above.*

Источник [MGU Store](https://github.com/robertnisipeanu/mgu-store) с приложениями для головного устройства BMW iDrive 7 (MGU). Язык приложения переключается сам: **русский, когда головное устройство на русском, иначе английский** (на лету, без перезапуска).

> Неофициальный любительский проект, не связан с BMW AG. Программы предоставляются «как есть», без гарантий. Вы устанавливаете их на свой риск. Настраивайте только на стоянке и не отвлекайтесь за рулём.

## Установка

1. В MGU Store: **Settings → Add source**, ввести `shakhid/idrive7-apps`, канал **Releases**.
2. Вкладка **Store** (или **Settings → Check now**), выбрать **Auto Drive Mode** или **Auto Drive Mode X**, **iDrive Buttons**, **HUD Signals** или **Cockpit Plus**, **Install**.

<img src="docs/screenshots/which_app_ru.png" alt="Какую программу ставить: Auto Drive Mode, Auto Drive Mode X или iDrive Buttons" width="640">

## Auto Drive Mode (приложение 0.5.6)

**Переключает режим движения по скорости**, например Comfort или Hybrid на малой скорости и Sport на большой. Проверено на BMW 530e.

<img src="docs/screenshots/auto_drive_mode_screen_ru.png" alt="Auto Drive Mode: первый экран, какой режим на какой скорости" width="640">

*Первый экран*

* **Два режима**: для малой и для большой скорости: Comfort, Comfort Plus, Comfort Individual, Adaptive, Eco Pro, Sport, Sport Individual, Sport Plus, Hybrid, Electric. Выбирайте те, что есть в вашей машине.
* **Свои скорости** переключения вверх и вниз, до 40 км/ч, и задержка до 5 с.
* **Ставит нужный режим при запуске машины.**
* **Ручной выбор главнее**: если выбрать другой режим самому, программа его не трогает.
* **Настройки**: язык (как в машине, русский или английский) и лог, который можно передать на телефон QR-кодами.

> **Auto Drive Mode X** (приложение 0.6.7 + сервис 0.2.7): Auto Drive Mode и [iDrive Buttons](#idrive-buttons-ru) в одной программе, кнопки включаются галочкой. **Хотите 2 в 1? Ставьте X.** Если нет, можно поставить обе отдельно. X и отдельная программа одновременно мешают друг другу.
>
> Auto Drive Mode 0.5.1 и старше после обновления станет X, настройки сохранятся. Кнопки не нужны? Удалите X и поставьте Auto Drive Mode.
>
> <img src="docs/screenshots/auto_drive_mode_x_screen_ru.png" alt="Auto Drive Mode X: первый экран, рядом с «Режимы» вкладка «Кнопки»" width="640">
>
> <img src="docs/screenshots/auto_drive_mode_x_buttons_ru.png" alt="Auto Drive Mode X: вкладка «Кнопки», что открывают кнопки и джойстик" width="640">
>
> <img src="docs/screenshots/auto_drive_mode_x_touchpad_maps_ru.png" alt="Auto Drive Mode X: вкладка «Сенсор», карты" width="640">
>
> <img src="docs/screenshots/auto_drive_mode_x_touchpad_signs_ru.png" alt="Auto Drive Mode X: вкладка «Сенсор», свои знаки" width="640">

<a id="idrive-buttons-ru"></a>

## iDrive Buttons (приложение 0.4.0 + сервис 0.2.7)

<img src="docs/screenshots/idrive_buttons_screen_ru.png" alt="iDrive Buttons: первый экран, что открывают кнопки и джойстик" width="640">

<img src="docs/screenshots/idrive_buttons_touchpad_maps_ru.png" alt="iDrive Buttons: вкладка «Сенсор», карты" width="640">

<img src="docs/screenshots/idrive_buttons_touchpad_signs_ru.png" alt="iDrive Buttons: вкладка «Сенсор», свои знаки" width="640">

**Переназначает кнопки контроллера iDrive**: они открывают CarPlay, Waze, Google Maps, Apple Maps, Apps или экран BMW либо переключают трек.

* **Нажатие** NAV, MAP, COM или MEDIA: открывает CarPlay или программу в нём (Waze, Google Maps, Apple Maps, аудио, вызовы), Apps или экран BMW либо переключает трек. Каждая кнопка настраивается отдельно.
* **Удержание** этих же кнопок, MENU или джойстика в любую сторону: тот же выбор, время удержания настраивается.
* **Перемотка при удержании** (сначала выключена): держите кнопку трека дальше, и песня перематывается (в CarPlay не всегда).
* **Сенсор на шайбе** (сначала выключен, включается в «Настройках»; работает только в P, если не выбрать «Всегда»): один или два пальца двигают карту, щипок меняет масштаб, касание двумя пальцами возвращает карту к машине. Свои знаки открывают программу или нажимают кнопку. Не ставьте вместе с Auto Drive Mode X: в нём всё это уже есть.
* **Микрофон на руле** (сначала выключено): с CarPlay нажатие включает Siri, удержание помощника BMW.
* **Без iPhone**: вместо CarPlay может открываться меню связи (COM) или «Моб. устройства».
* **Сбросить кнопки**: всё станет как у BMW. Если экраном не воспользоваться, удерживайте MENU 25 с.
* **Настройки**: язык (как в машине, русский или английский) и лог, который можно передать на телефон QR-кодами.

После установки NAV и MAP открывают CarPlay, а их удержание карту BMW, остальное настраиваете сами. iDrive Buttons Service ставится вместе с программой и начинает работать со следующего запуска машины. Проверено на одной BMW G30; в других версиях iDrive некоторые экраны могут не открыться.

## HUD Signals (приложение 0.4.8 + сервис 0.5.9)

<img src="docs/screenshots/hud_signals_ru.jpg" alt="HUD Signals: первый экран, вкладка «Стрелки» с видом на HUD" width="640">

<img src="docs/screenshots/hud_signals_tacho_ru.jpg" alt="HUD Signals: вкладка «Тахометр», четыре шкалы" width="640">

<img src="docs/screenshots/hud_signals_doors_ru.jpg" alt="HUD Signals: вкладка «Предупреждения», открытые двери и ремни" width="640">

<img src="docs/screenshots/hud_signals_extra_ru.jpg" alt="HUD Signals: вкладка «Дополнительно», четыре показания с подписями" width="640">

**Нужен [Cluster renderer](https://github.com/robertnisipeanu/idrive-apps/tree/main/native/cluster-render) 0.4.1 или новее: через него программа рисует на проекции. Store ставит его вместе с ней.** Раньше программа называлась Turn signals on HUD, настройки сохраняются.

**HUD Signals** от [shakhid](https://github.com/shakhid), на основе стрелок поворотников [asloocod](https://github.com/asloocod/bmw-mgu-apps-public) (MIT). Стрелки поворотников на проекции, мигают в такт машине, а ещё:

* **Положение**: пару стрелок можно поставить в любое место проекции и выбрать расстояние между ними; при двух строках стрелки стоят на одной из шести высот, от чуть выше верхней строки до чуть ниже нижней, а отступ строк от шкалы топлива задаётся в пикселях, от 0 до 20;
* **серую или белую не мигающую стрелку**, пока горит поворотник;
* **две строки между стрелками**: в каждой время, дата с днём недели, температура снаружи, запас хода (общий, бензин / дизель или электричество), средний расход, размер и яркость у каждой свои, перед запасом хода значок колонки или вилки, его можно выключить, со снежинкой при +3 °C и ниже и зелёной A для Auto Hold;
* **уровень топлива** между строками, по умолчанию выключен: двенадцать видов на двух страницах, с цифрами и без, длина, толщина и яркость, объём бака в литрах (машина передаёт только остаток в литрах); красный при 12 % и меньше;
* **любой цвет**: пять готовых для стрелок, для текста ещё серый и «как у стрелок», или свой на двух полосах, оттенок и насыщенность; выбирается отдельно для стрелок, строк между ними и дополнительных показаний;
* **метки слепой зоны** рядом со стрелками или отдельно от них, если в машине есть предупреждение о смене полосы: треугольник, как в зеркалах BMW, полоска или машинка сверху, жёлтые, пока рядом машина; при поворотнике в её сторону мигают, как лампы в зеркалах BMW, 2,5, 3 или 4 раза в секунду, или краснеют, если выбрать это, размер у них свой; двигаются вместе со стрелками или стоят отдельно в любом месте проекции. Сигнал берётся у самой машины: это тот же сигнал, по которому горят лампы слепой зоны в боковых зеркалах, поэтому такая система в машине должна быть. Метки загораются чуть позже ламп и не заменяют их;
* **зелёный знак полосы** с приборки, по умолчанию выключен: как на приборах (горит и мигает) или только когда мигает, своё место, размер и яркость. Он повторяет то, что передаёт машина, и сам полосу не держит; ориентируйтесь на приборку. В машине ещё не проверено;
* **открытые двери**, по умолчанию выключены: машина сверху, закрашенная, «Металл» или контур (контур выбирается в «Настройках»), каждая открытая дверь красная, пока её не закроют. Передние двери проверены в машине, задние, капот и багажник ещё нет;
* **ремни** водителя и пассажира, по умолчанию выключены, на стоянке и в движении: два человека рядом, пока кто-то из них не пристёгнут: он красный, другой серый. Пустое сиденье пассажира красным не бывает. Главной остаётся приборка;
* **тахометр**, по умолчанию выключен: четыре шкалы из Redline, автор [cauliflowermossgrape](https://github.com/cauliflowermossgrape/idrive7-apps) (MIT): M3 / M4 G80, M3 / M4 F80, M5 E60 и «Крылья», с лампочками переключения, их высота меняется (круглая шкала E60 мигает целиком), меткой пика, передачей и, на гибриде, полосой мощности батареи и рекуперации: всегда, только на электричестве (шкала скрыта, полоса остаётся одна) или выключена; высоту шкалы и лампочек и размер передачи можно менять, цифры шкалы G80 двигать выше и ниже; шкала идёт за оборотами плавно, как стрелка, или сразу; бензин или дизель, конец шкалы и красная зона сами или вручную; всегда или только в Sport. Рядом температура масла и охлаждающей жидкости, надписями или значками: в норме исчезает, при перегреве появляется красной. Размер, место и яркость настраиваются. В машине ещё не проверено;
* **дополнительные показания** на своём месте, после установки пусто: до четырёх на выбор из температуры в салоне (по 0,5°), снаружи, масла и охлаждающей жидкости, времени, даты, запаса хода, расхода, топлива, заряда тяговой батареи и аккумулятора 12 В, снежинки и Auto Hold; в ряд или столбиком, всегда или только с поворотником, со значками, подписями или без ничего, размер и яркость значений и значков или подписей свои; карту за ними можно убрать, чтобы они хорошо читались. Если машина не передаёт значение, его место не показывается;
* **карту сзади можно убрать**, по форме: отдельный выключатель у стрелок со строками между ними, у меток слепой зоны (оба по умолчанию выключены) и у дополнительных показаний;
* **выбор языка**: как в машине, русский или английский.

Приложение ставит вместе с собой сервис. На экране вкладки «Стрелки» (в ней ещё «Строки» и «Топливо»), «Тахометр», «Предупреждения» («Слепая зона», «Полоса», «Двери, ремни»), «Дополнительно» и «Настройки» (там же лог); рядом с настройками рисунок проекции, одинаковый на всех вкладках: всё на своих местах, а стрелки и строки ещё и крупно в рамке; пунктир показывает, сколько примерно видно на стекле, и что выходит за край, названо; он сразу повторяет каждую правку. Любое место двигается по 1 px за нажатие; если держать «–» или «+» пальцем, число бежит, а нажатие на само число открывает список. Экран рисует GPU-рендер (idrive7-renderd), Store ставит его тоже; без него настройки доступны в обычном меню машины. «Показать на HUD» зажигает на стоянке стрелки и метки, а тахометр показывает примером с горящими лампочками, пока вы не включите поворотник, не нажмёте ещё раз или не поедете.

## Cockpit Plus 1.6.1

Cockpit Plus: моя доработка [Cockpit 3.3.3 от snorkmitzumi](https://github.com/snorkmitzumi/idrive-apps) для подзаряжаемых гибридов вроде 530e. Ставится рядом с обычным Cockpit; всё, чего нет в таблице, такое же.

| | Cockpit | Cockpit Plus |
|---|---|---|
| Вкладка «Движение», 3-я колонка | xDrive | Температура масла двигателя и ОЖ |
| Вкладка «Движение», 4-я колонка | Батареи 48 В и 12 В | Высоковольтная батарея (на гибриде) и батарея 12 В |
| Настройки xDrive | есть | убраны |
| Вкладка «Поездки» | включена | по умолчанию выключена (Настройки → Вкладки) |
| Подсветка: Sport Individual | в группе Sport | в группе Adaptive |

Скриншоты из демо-режима приложения (не снимки из машины):

| | |
|---|---|
| ![Cockpit Plus: Движение](docs/screenshots/cockpit_plus_driving_en.jpg) | ![Cockpit Plus: M View](docs/screenshots/cockpit_plus_mview_en.jpg) |

## Приложения

| Приложение | Версия | Основа |
|---|---|---|
| **Auto Drive Mode** — режим движения переключается по скорости | 0.5.6 | моё приложение |
| **Auto Drive Mode X** — Auto Drive Mode и iDrive Buttons в одной программе | 0.6.7, сервис 0.2.7 | моё приложение |
| **iDrive Buttons** — переназначает кнопки контроллера и джойстик: открывают CarPlay, Waze, Google Maps, Apple Maps, Apps или экран BMW либо переключают трек; сенсор на шайбе двигает карты и знает свои знаки | 0.4.0, сервис 0.2.7 | моё приложение |
| **HUD Signals** — стрелки поворотников, время, температура, запас хода, расход, уровень топлива и тахометр на проекции | 0.4.8, сервис 0.5.9 | моё приложение, на основе [asloocod/bmw-mgu-apps-public](https://github.com/asloocod/bmw-mgu-apps-public) (автор asloocod) 0.1.2, сервис 0.2.3; тахометр из Redline, [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) (MIT) |
| **Cluster+** — приборка и HUD в стиле Stock+ | 0.10.9 | [chyiz/idrive7-cluster-plus](https://github.com/chyiz/idrive7-cluster-plus) 0.10.9 |
| **Cluster Themes** — темы приборной панели (GT3, M, Трек, Ралли и другие) | 0.19.11 | [bimmer-lab/apps](https://github.com/bimmer-lab/apps) 0.19.11 |
| **HUD Widgets** — передача, индикаторы переключения, наддув, температуры, перегрузки и песня на проекционном дисплее | 0.15.10 | [bimmer-lab/apps](https://github.com/bimmer-lab/apps) 0.15.10 |
| **Cluster Centre** — данные двигателя, коробки и eDrive в центре штатной приборной панели | 0.12.2 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 0.12.2 |
| **Cluster Info** — до четырёх показателей на приборке или проекции, дистанция до машины впереди | 1.9.1 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 1.9.1 |
| **Cluster Layouts** — собственное оформление всей приборной панели | 0.31.2 | [eroobeeroo/idrive7-cluster-info](https://github.com/eroobeeroo/idrive7-cluster-info) 0.31.2 |
| **Cockpit** — приборы, динамометр, сиденья, M View, поездки, подсветка (оригинал, русский перевод) | 3.3.3 | [snorkmitzumi/idrive-apps](https://github.com/snorkmitzumi/idrive-apps) 3.3.3 |
| **Cockpit Plus** — Cockpit, доработанный мной для подзаряжаемых гибридов | 1.6.1 | [snorkmitzumi/idrive-apps](https://github.com/snorkmitzumi/idrive-apps) 3.3.3 |
| **System Monitor** — что занимает память и процессор головного устройства | 1.0.9 | [hexlay/idrive7-system-monitor](https://github.com/hexlay/idrive7-system-monitor) 1.0.9 |
| **iDrive Monitor** — нагрузка процессора и памяти, уведомление, когда ресурсов не хватает | 1.0.6 | [JustAnotherPU/mgu-apps](https://github.com/JustAnotherPU/mgu-apps) 1.0.6 |
| **Side View** — камера со стороны поворотника на приборке | 0.5.4 | [M850i-amn/idrive7-apps](https://github.com/M850i-amn/idrive7-apps) 0.5.4 |
| **Ambient config** — любой цвет подсветки салона, анимации, свой вид для каждого режима движения | 2.8.36 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 2.8.36 |
| **Live Data** — живые данные блоков, бортовой компьютер, свои экраны, виджет | 1.2.28 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 1.2.28 |
| **Redline** — тахометр, индикаторы переключения, HUD | 2.2.12 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 2.2.12 |
| **Engine Config** — заслонка выхлопа, карты двигателя BM3 / MHD | 0.9.35 | [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) 0.9.35 |

Приложения других авторов идут с русским переводом. Авторы и лицензии в уведомлениях каждой папки в `third_party/`. Код Cockpit и Cluster Centre / Cluster Info / Cluster Layouts под PolyForm Noncommercial 1.0.0 (только некоммерческое использование).
