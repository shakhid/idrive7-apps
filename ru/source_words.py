"""Дополнения к русским словарям Cluster Themes / HUD Widgets / Cluster Centre / Info / Layouts.

Ключ — id приложения или набор ('bimmer-lab', 'eroobeeroo-cluster'). Здесь строки, которых нет в словаре DarkMuse1
(новые в версиях оригинала) и мои правки.
"""
EXTRA_WORDS = {
    'bimmer-lab': {
        'hp': 'л.с.',
        'Redraws the instrument cluster: GT3 race dash, M-style, M view, Vector (with a music panel), Sport, Minimal, Track, Drag, Rally, Retro 80s, Cruise, Dyno (BMW-coloured readout tiles) or Ribbon (with holiday editions), with shift lights, boost, temps, tyres, a G-meter and a 0-60 timer':
            'Темы приборной панели: GT3, M, Вид M, Вектор (с музыкальной панелью), Спорт, Минимализм, Трек, Дрэг, Ралли, Ретро 80-х, Круиз, Динамометр и Лента (с праздничными вариантами); индикаторы переключения, наддув, температуры, шины, перегрузки и таймер разгона',
        'Gear, shift lights, boost, oil, coolant and intake temperatures, a G-meter, trip figures and the song playing on the windshield HUD, in Classic, M or Night themes':
            'Передача, индикаторы переключения, наддув, температуры масла, охлаждающей жидкости и впуска, перегрузки, данные поездки и текущая песня на проекционном дисплее; темы Классическая, M и Ночная',
    },
    'eroobeeroo-cluster': {
        "A small panel of up to four live values (battery power from eDrive Live, battery charge, battery, oil and coolant temperature, following distance to the car ahead) over the Waze map in the cluster or on the HUD, a following distance widget (time, distance and closing speed to the car ahead), a heated steering wheel telltale, and turn signal arrows on the HUD": "Небольшая панель до четырёх живых значений (мощность батареи из eDrive Live, заряд батареи, температура батареи, масла и охлаждающей жидкости, дистанция до машины впереди) поверх карты Waze на приборке или на HUD, виджет дистанции (время, расстояние и скорость сближения с машиной впереди), индикатор подогрева руля и стрелки поворотников на HUD",
        "Following distance (car ahead)": "Дистанция до машины впереди",
        "Heated steering wheel telltale (beside the panel)": "Индикатор подогрева руля (рядом с панелью)",
        "Following distance widget: closing speed": "Виджет дистанции: скорость сближения",
        "Following distance: its own widget": "Дистанция: отдельный виджет",
        "On the HUD and where the map is": "На HUD и там, где карта",
        "Panel: fourth item": "Панель: четвёртый пункт",
    },
}

# Страница Cluster Themes и HUD Widgets (shared/page.js): надписи рисуются мимо словаря (literal),
# переводит их ru/source_apps/ru-page-text.js — только целой строкой: отсюда, из словаря или по шаблону.
PAGE_WORDS = {
    # исправления словаря
    'Units': 'Единицы',
    'Readouts': 'Показания',
    'Match speed': 'Как у скорости',
    'Redline (shift light)': 'Красная зона',
    # подписи тем в галерее: коротко, иначе налезают на название
    'stock cluster': 'BMW', 'M3 / M5 look': 'M3 / M5', 'music panel': 'музыка', 'SHIFT LIGHTS': 'Переключение',
    # шапка, вкладки, демо
    'ON THE HUD': 'На проекции', 'HUD OFF': 'Проекция выкл.', 'DEMO': 'Демо',
    'none': 'нет', 'none here': 'здесь нет', 'warnings off': 'предупреждения выкл.',
    'Waze map · on': 'Карта Waze · вкл.', 'Waze map · off': 'Карта Waze · выкл.',
    'The cluster is not drawing yet': 'Приборы пока не рисуются', 'The HUD is not drawing yet': 'Проекция пока не рисуется',
    'Pick a theme to play the demo': 'Выберите тему для демо', 'Pick a layout to play the demo': 'Выберите компоновку для демо',
    # Темы / Компоновки
    'Otherwise': 'Иначе', 'HUD is off': 'Проекция выключена', 'Tap to turn the HUD off': 'Нажмите, чтобы выключить проекцию',
    'stock HUD': 'штатная', "BMW's own HUD": 'Штатная проекция BMW', 'no picture': 'нет картинки',
    'A cluster theme and the HUD can\'t show at the same time.': 'Тема приборов и проекция не могут работать одновременно.',
    'The HUD and a cluster theme can\'t show at the same time.': 'Проекция и тема приборов не могут работать одновременно.',
    'Turn HUD off': 'Выключить проекцию', 'Turn theme off': 'Выключить тему', 'Cancel': 'Отмена',
    # Показания
    'Reset slots': 'Сбросить поля', 'Temps': 'Температуры',
    'None of these themes has readout slots.': 'Ни в одной теме нет полей показаний.',
    'None of these layouts has readout slots.': 'Ни в одной компоновке нет полей показаний.',
    # Положение
    'Move': 'Сдвиг',
    'The dashed frame is the part of the HUD you can see.': 'Пунктирная рамка: видимая часть проекции.',
    'Every tap moves the real HUD right away.': 'Каждое нажатие сразу сдвигает проекцию в машине.',
    # Карта
    'Navigation map on the cluster': 'Навигационная карта на приборах',
    'Not available in this app': 'В этом приложении недоступно',
    "Maps on cluster isn't running": 'Maps on cluster не запущено',
    "Maps on cluster: this car isn't supported": 'Maps on cluster: эта машина не поддерживается',
    'Waze map is turned off in the Waze app': 'Карта выключена в приложении Waze',
    "Off. Waze shows the map in BMW's own map view": 'Выкл. Waze показывает карту в штатном окне карты BMW',
    'Waiting for the cluster': 'Ожидание приборов',
    'Update Maps on cluster and cluster-render to show the map in the theme': 'Обновите Maps on cluster и cluster-render, чтобы карта была в теме',
    'Waze app is open, retrying': 'Приложение Waze открыто, повтор',
    'Moving the map into the theme': 'Карта переносится в тему',
    'Map showing in the theme': 'Карта показана в теме',
    'Update Maps on cluster to show its map in the theme': 'Обновите Maps on cluster, чтобы карта была в теме',
    'Another app is showing the Waze map': 'Карту Waze показывает другое приложение',
    'Waiting for the theme to show on the cluster': 'Ожидание показа темы на приборах',
    'Waiting for the theme to draw': 'Ожидание отрисовки темы',
    'Waiting to show the map': 'Ожидание показа карты',
    'Map frozen, waiting for the phone': 'Карта зависла, ожидание телефона',
    'Maps on cluster reports an error': 'Maps on cluster сообщает об ошибке',
    'Waiting for the map': 'Ожидание карты',
    "Needs robertnisipeanu's Maps on cluster (its waze-on-cluster part 0.14.5 or newer)": 'Нужно Maps on cluster от robertnisipeanu (waze-on-cluster 0.14.5 или новее)',
    'with cluster-render 0.8.2 or newer.': 'и cluster-render 0.8.2 или новее.',
    # Эмблема
    'Series': 'Серия', 'Model': 'Модель', 'No badge': 'Без эмблемы', 'BMW lettering': 'Надпись BMW',
    "Drawn as text in the theme's own font.": 'Рисуется текстом, шрифтом темы.',
    'GT3: top left. Sport and M: bottom centre.': 'GT3: вверху слева. Sport и M: внизу по центру.',
    # Оповещения
    'Warnings · the readout flashes red over its limit': 'Предупреждения · показание мигает красным выше порога',
    'Test the shift lights': 'Проверка индикаторов переключения', 'Running': 'Идёт',
    'Stop the car first': 'Сначала остановитесь', 'Run test': 'Проверить',
    'Runs the rpm up to the shift point for about 4 seconds: the lights fill, go red and flash.':
        'Около 4 секунд обороты растут до момента переключения: индикаторы заполняются, краснеют и мигают.',
    'Only while the car stands. Set a limit to 0 (Off) to turn that warning off.':
        'Только на стоянке. Порог 0 (Выкл.) отключает это предупреждение.',
    'Rpm band': 'По оборотам', 'Count-in': 'Отсчёт',
    'From a fixed rpm up to the shift point.': 'От заданных оборотов до момента переключения.',
    'Fill over the last second, flash early': 'Заполняются за последнюю секунду и мигают',
    'by your reaction time.': 'раньше на время вашей реакции.',
    'Temperatures': 'Температуры', 'Only when they matter': 'Только когда важно',
    'Oil and coolant show only while cold,': 'Масло и ОЖ видны, только пока холодные,',
    'Directions': 'Подсказки навигации',
    'The next turn, its distance and the lanes.': 'Следующий поворот, расстояние до него и полосы.',
    # Перегрузки
    'Trail': 'След', 'Brake on top': 'Торможение сверху', 'BEST THIS DRIVE, IN G': 'Лучшее за поездку, g',
    'Left': 'Слева', 'Right': 'Справа', 'Accel': 'Разгон', 'Brake': 'Торможение', 'Peak': 'Пик', 'Live': 'Сейчас',
    'no g reading': 'нет данных g',
    "From the car's own acceleration sensor. Parked on level ground it reads 0.00; hills add a little.":
        'По датчику ускорения машины. На ровном месте 0.00, на уклоне чуть больше.',
    'The outline is the most g this drive in every direction; Reset clears it with the bests.':
        'Контур: наибольшие g за поездку во все стороны; Сбросить очищает его вместе с лучшими.',
    # Цвета
    'Colours on the glass': 'Цвета на стекле', 'In daylight': 'Днём',
    'Auto switches to Night after sunset. The HUD is a projector: bright, solid colours read best.':
        'Авто включает Ночную после заката. Проекция светит сама: лучше читаются яркие сплошные цвета.',
}
EXTRA_WORDS['bimmer-lab'].update(PAGE_WORDS)

# Короткие надписи только для своей страницы приложения (ru-page-words.json): в узких местах полный перевод
# из словаря не помещается, а в общих настройках он остаётся полным. Регистр ключа не важен.
PAGE_SHORT = {
    'idrive_hud_widgets': {
        # карточки компоновок
        'Shift only': 'Переключение', 'Eco Pro': 'Эко', "BMW's own HUD": 'Штатная',
        'stock HUD': 'штатная проекция', 'Tap to turn the HUD off': 'Выключить показ',
        'Layout': 'Компоновка',
        'gear · clock · oil': 'передача · часы · масло', 'rev bar · temps · boost': 'обороты · темп. · наддув',
        'shift lights · shift score': 'индикаторы · оценка', 'round BMW speed': 'вокруг скорости BMW',
        'lights · gear': 'индикаторы · передача', 'boost · peak': 'наддув · максимум',
        'oil · coolant · intake': 'масло · ОЖ · впуск', 'lights · G-meter': 'индикаторы · перегрузки',
        'range · trip': 'запас хода · поездка', 'amber digital': 'янтарные цифры',
        'rev band · km/h': 'обороты · км/ч', 'lights · now playing': 'индикаторы · музыка',
        # правый верхний угол: рядом стоит заголовок правой колонки
        'Play demo': 'Демо', 'Stop demo': 'Стоп',
        'The HUD is not drawing yet': 'Проекция не рисуется', 'Stop the car to play the demo': 'Для демо остановитесь',
        'Pick a layout to play the demo': 'Выберите компоновку', 'Live': 'Сейчас',
        # показания, положение, оповещения, настройки
        'Engine': 'Мотор', 'Temps': 'Темп.', 'Drive': 'Езда', 'Centre': 'Центр',
        'Runs the rpm up to the shift point for about 4 seconds: the lights fill, go red and flash.':
            'Около 4 секунд обороты растут до момента переключения: индикаторы загораются и мигают.',
        'Directions on the HUD': 'Навигация', 'Shift point before redline': 'До красной зоны',
        'Cold-engine rev guard (Redline)': 'Меньше оборотов до прогрева',
    },
}
