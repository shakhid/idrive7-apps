# -*- coding: utf-8 -*-
"""Русский перевод Cockpit (snorkmitzumi/idrive-apps, apps/cockpit_combo).

Ключ — английская строка ровно как в app.json / коде, значение — русский текст.
Нельзя использовать заглавную «Ъ» (нет в кириллическом атласе шрифта).
Строки только для журнала (lights: …, seat: …) не переводятся.
"""

UPSTREAM_VERSION = '3.3.3'            # версия оригинала snorkmitzumi (Cockpit); Cockpit Plus 1.6.1 сделан на его основе
REPO_LINK = 'github.com/shakhid/idrive7-apps'
ORIG_NOTICE = 'Русский перевод: shakhid, github.com/shakhid/idrive7-apps'
ORIG_DESCRIPTION = ('Вкладки одного приложения: Движение (двигатель, наддув, мощность, xDrive, батареи в стиле M Vitals), '
               'Динамика (виртуальный динамометр и таймер разгона), Сиденья, M View (шины, температуры масла, '
               'ОЖ и КПП, пропуски зажигания по цилиндрам, топливные коррекции и угол зажигания) '
               'и цвета, анимации и режимы движения из Ambient config. Собрано из программ M Vitals, Virtual Dyno, '
               'Drag Timer и Ambient config (cauliflowermossgrape), сиденья и M View — свой код автора '
               '(snorkmitzumi). Русский перевод shakhid.')

# приложения: id -> версия русской сборки (x.y.z), название, строка NOTICE, описание.
PLUS_VERSION = '1.6.1'               # Cockpit Plus — своя версия (старый Cockpit + дошёл до 1.4.4); 1.6.1 — на основе Cockpit 3.3.3
PLUS_NOTICE = 'Cockpit Plus: русский перевод и доработка shakhid (github.com/shakhid/idrive7-apps) на основе Cockpit snorkmitzumi'
PLUS_DESCRIPTION = ('Вкладки одного приложения: Движение (обороты, наддув, скорость, мощность, момент, температуры масла '
               'и ОЖ, высоковольтная батарея гибрида или батарея 48 В и батарея 12 В в стиле M Vitals), Динамика (виртуальный '
               'динамометр и таймер разгона), Сиденья, M View (шины, температуры масла, ОЖ и КПП, пропуски зажигания '
               'по цилиндрам, топливные коррекции и угол зажигания), Поездки и цвета, анимации и режимы движения '
               'из Ambient config. Cockpit Plus доработан shakhid на основе Cockpit snorkmitzumi.')
PLUS_DESCRIPTION_EN = "Tabs of one app: Driving (engine speed, boost, speed, power, torque, engine oil and coolant temperatures, the high-voltage battery of a plug-in hybrid or the 48 V battery, and the 12 V battery, in M Vitals' look), Performance (Virtual Dyno beside Drag Timer), Seats, M View (tyres, oil, coolant and gearbox temperatures, misfires per cylinder, fuel trims and timing), Trips and Ambient config's colours, animations and driving modes. Cockpit Plus: reworked by shakhid from Cockpit by snorkmitzumi."

# cockpit_combo — оригинал snorkmitzumi с русским переводом; cockpit_plus — доработка (масло и ОЖ вместо xDrive,
# высоковольтная (ВВ) батарея гибрида на «Движении», без настройки xDrive).
APPS = {
    'cockpit_combo': {'version': UPSTREAM_VERSION, 'title': 'Cockpit', 'notice': ORIG_NOTICE, 'description': ORIG_DESCRIPTION},
    'cockpit_plus': {'version': PLUS_VERSION, 'title': 'Cockpit Plus', 'notice': PLUS_NOTICE, 'description': PLUS_DESCRIPTION},
}


def ru_version(app='cockpit_combo'):
    return APPS[app]['version']


# --- app.json: заголовки, настройки, подписи -------------------------------------------------
SETTINGS = {
    # Cockpit 3.2.0–3.3.1
    "Ambient: footwell lights always the car's (keeps the white reading light)": 'Подсветка: зона ног всегда штатная (белая лампа для чтения сохраняется)',
    "Ambient: footwell lights white with a door open (the car's own entry light)": 'Подсветка: зона ног белая при открытой двери (штатная подсветка входа)',
    "Ambient: turn signal glow in the driving mode's colour": 'Подсветка: свечение поворотников цветом режима движения',
    "Trips: the fuel in the tank and the odometer; the cluster's clock for the local time": 'Поездки: топливо в баке и пробег; местное время по часам приборки',
    'Tabs': 'Вкладки', 'Dyno & drag': 'Динамометр и разгон', 'Ambient light': 'Подсветка',
    'Screen': 'Экран', 'Units': 'Единицы',
    'Cockpit': 'Cockpit', 'Cockpit +': 'Cockpit +',
    'Cockpit Plus': 'Cockpit Plus', PLUS_DESCRIPTION_EN: PLUS_DESCRIPTION,
    # Cockpit Plus: источник значения на плитках масла и ОЖ, состояние батареи
    'car': 'автомобиль', 'HV battery': 'ВВ-батарея', 'demo': 'ДЕМО', 'reading…': 'чтение…', 'no 48 V battery': 'нет батареи 48 В',
    'MAIN': 'ГЛАВНАЯ',
    "Tabs of one app: Driving (engine, boost, power, xDrive, batteries in M Vitals' look), Performance (Virtual Dyno beside Drag Timer), Seats, M View (tyres, oil, coolant and gearbox temperatures, misfires per cylinder, fuel trims and timing) and Ambient config's colours, animations and driving modes": ORIG_DESCRIPTION,
    'Performance: Virtual Dyno and the drag timer': 'Динамика: виртуальный динамометр и таймер разгона',
    'Seats: off, Cockpit reads nothing from the seats and no door moves one (no easy entry)': 'Сиденья: выкл. — Cockpit ничего не читает с сидений, и двери их не двигают (без облегчённого входа)',
    'M View: temperatures, misfires, fuel trims': 'M View: температуры, пропуски зажигания, топливные коррекции',
    'Ambient: off, Cockpit gives the ambient light back and leaves it to the car or another ambient app': 'Подсветка: выкл. — Cockpit возвращает подсветку салона автомобилю или другому приложению',
    'Auto (from the car)': 'Авто (из автомобиля)',
    'Diesel': 'Дизель',
    'Petrol': 'Бензин',
    'Auto (first that works)': 'Авто (первый рабочий)',
    'Sport display': 'Спорт-дисплей',
    'Engine unit (OBD)': 'Блок двигателя (OBD)',
    'Torque x rpm': 'Момент × об/мин',
    'Dyno: weight with driver + fuel': 'Динамометр: масса с водителем и топливом',
    'Dyno: body shape (air drag)': 'Динамометр: форма кузова (сопротивление воздуха)',
    'Dyno: drivetrain loss': 'Динамометр: потери в трансмиссии',
    'Dyno: overlay ECU torque': 'Динамометр: наложить момент от ЭБУ',
    'Drag: distance split': 'Разгон: промежуточные отсечки',
    'Drag: one-foot rollout': 'Разгон: выкат на 1 фут (rollout)',
    'Look by driving mode': 'Вид по режиму движения',
    'Welcome sweep at start': 'Приветственная волна при запуске',
    'Sport pulse': 'Пульс в режиме Sport',
    'Decor lights (dash, under the door trim) with': 'Декоративная подсветка (панель, под обшивкой дверей) вместе с',
    'Upper lights': 'Верхняя подсветка',
    'Lower lights (like BMW)': 'Нижняя подсветка (как у BMW)',
    'Ambient: dimmer at night': 'Подсветка: тусклее ночью',
    'Ambient: my colour back at each start': 'Подсветка: мой цвет при каждом запуске',
    'Redline shift flash': 'Вспышка у отсечки оборотов',
    'Turn signal glow': 'Свечение при повороте',
    'Open door red': 'Красная при открытой двери',
    "Ambient: open door shows the car's own warning (G20 / G26)": 'Подсветка: открытая дверь показывает штатное предупреждение авто (G20 / G26)',
    'Hazard red': 'Красная при аварийке',
    'Ambient: steering wheel': 'Подсветка: расположение руля',
    'Left': 'Слева',
    'Right': 'Справа',
    'Easy entry: a front door opened moves its seat to its easy entry position, closed again moves it back': 'Облегчённый вход: при открытии передней двери её сиденье отъезжает в положение для входа, при закрытии — возвращается',
    'Map style (side bars)': 'Стиль карты (боковые панели)',
    'Bottom bar (Standard layout)': 'Нижняя панель (стандартная раскладка)',
    'Hide after 5 s, a touch shows it': 'Скрывать через 5 с, касание показывает',
    'Always shown': 'Всегда показывать',
    'Gauges frame rate (Driving, Performance)': 'Частота кадров приборов (Движение, Динамика)',
    '15 fps (lightest)': '15 к/с (самая лёгкая)',
    '30 fps': '30 к/с',
    '60 fps (smoothest, most load)': '60 к/с (плавнее всего, нагрузка выше)',
    'Reset peaks': 'Сброс пиков',
}

# --- рантайм: названия и сообщения -----------------------------------------------------------
RUNTIME = {
    # вкладки / общие
    'Ambient': 'Подсветка', 'Performance': 'Динамика', 'Modes': 'Режимы', 'M View': 'M View', 'Seats': 'Сиденья',
    'Hide  >': 'Скрыть  >', '<  Hide': '<  Скрыть',
    'Reset misfires': 'Сброс пропусков',
    'Press again to reset peaks': 'Нажмите ещё раз для сброса пиков', 'Press again': 'Нажмите ещё раз',
    'Press again to confirm': 'Нажмите ещё раз для подтверждения',
    'RECORDING': 'ЗАПИСЬ', 'Dyno': 'Динамометр', 'Dyno - recording': 'Динамометр — запись',
    'Unpin': 'Открепить', 'peaks reset': 'пики сброшены',
    # draw.js
    'AXLE SLIP': 'ПРОБУКСОВКА ОСИ', 'FRONT AXLE': 'ПЕРЕДНЯЯ ОСЬ', 'FRONT PEAK': 'ПИК ПЕРЕДН.',
    'GEAR · SHIFT AT': 'ПЕРЕДАЧА · ПЕРЕКЛ. НА', 'HEALTH · TEMP': 'СОСТОЯНИЕ · ТЕМП.', 'HEALTH': 'СОСТОЯНИЕ',
    'Batteries': 'Батареи', 'High-voltage battery': 'Высоковольтная батарея', 'Traction battery': 'Тяговая батарея', 'kWh': 'кВт·ч',
    'Power (calc)': 'Мощность (расчёт)', 'RWD': 'Задний привод', 'xDrive card hidden in Settings': 'Карточка xDrive скрыта в настройках',
    'x1000 RPM': 'x1000 ОБ/МИН', ' RPM': ' ОБ/МИН', ' rpm': ' об/мин', ' rpm  ·  ': ' об/мин  ·  ', 'PEAK ': 'ПИК ',
    # perf.js
    '0-30 mph': '0–30 миль/ч', '0-60 mph': '0–60 миль/ч', '0-100 mph': '0–100 миль/ч', '60-130 mph': '60–130 миль/ч',
    'baseline cleared': 'базовая линия сброшена', 'baseline pinned': 'базовая линия закреплена',
    'best times cleared': 'лучшие времена сброшены', 'best ': 'лучшее ',
    '   ·   baseline ': '   ·   базовая ', ' % loss)  ·  wheels ': ' % потерь)  ·  на колёсах ', ' (rollout)': ' (выкат)',
    # M View
    'Fuel trims & timing': 'Топливные коррекции и угол зажигания', 'Long trim': 'Долгая', 'Short trim': 'Краткая',
    'Timing': 'Угол зажигания', 'Max ': 'Макс ', 'No reply': 'Нет ответа', 'Not given by this car': 'Автомобиль не отдаёт',
    'No tyre values from the car yet': 'Давление в шинах пока не получено', 'Reading…': 'Чтение…',
    'Asking the engine unit…': 'Опрос блока двигателя…', 'Diagnostic link down': 'Нет диагностического канала',
    'Paused: car locked': 'Пауза: автомобиль закрыт', 'The engine unit gives no misfire counts': 'Блок двигателя не отдаёт пропуски зажигания',
    '10-drive average ': 'Среднее за 10 поездок ', 'since Reset': 'с момента сброса', 'misfires: counted from now on': 'пропуски: счёт с этого момента',
    ' (from app.json)': ' (из app.json)', ' (the engine unit lists them': ' (блок двигателя перечисляет их',
    'Jan': 'янв', 'Feb': 'фев', 'Mar': 'мар', 'Apr': 'апр', 'May': 'май', 'Jun': 'июн',
    'Jul': 'июл', 'Aug': 'авг', 'Sep': 'сен', 'Oct': 'окт', 'Nov': 'ноя', 'Dec': 'дек',
    # сиденья
    'Driver seat': 'Сиденье водителя', 'Passenger seat': 'Сиденье пассажира',
    'Backrest': 'Спинка', 'Backrest angle': 'Наклон спинки', 'Backrest width': 'Ширина спинки',
    'Upper backrest': 'Верх спинки', 'Headrest': 'Подголовник', 'Headrest depth': 'Вылет подголовника',
    'Headrest height': 'Высота подголовника', 'Height': 'Высота', 'Seat tilt': 'Наклон подушки',
    'Tilt': 'Наклон', 'Fore / aft': 'Вперёд / назад', 'Forward / back': 'Вперёд / назад',
    'Footrest': 'Подставка для ног', 'Thigh support': 'Опора бёдер',
    'Save': 'Сохранить', 'Cancel': 'Отмена', 'Clear': 'Очистить',
    'Hold an arrow to move the seat': 'Удерживайте стрелку, чтобы двигать сиденье',
    'Moving while you hold': 'Движется, пока вы держите',
    'Not asked yet': 'Ещё не опрошено', 'No seat module answered': 'Ни один модуль сиденья не ответил',
    'Waiting for the diagnostic link...': 'Ожидание диагностического канала…',
    'Asking every unit which ones are seat modules...': 'Опрос блоков: какие из них — модули сидений…',
    'The car sent no seat motors': 'Автомобиль не прислал моторы сидений',
    'The other seat is moving': 'Движется другое сиденье',
    'BMW seat interface: not available to apps': 'Интерфейс сидений BMW недоступен приложениям',
    'The car does not offer its seat interface to apps (asked again every 30 s)': 'Автомобиль не отдаёт приложениям интерфейс сидений (повтор каждые 30 с)',
    "Only while the car stands still. The seat's own switches stop any move.": 'Только на стоянке. Штатные кнопки сиденья останавливают любое движение.',
    "Press 1, 2 or Easy entry to keep the seat's position there": 'Нажмите 1, 2 или «Лёгкий вход», чтобы сохранить положение сиденья',
    'Save, then Easy entry: the seat moves there when its door opens': 'Сохраните, затем «Лёгкий вход»: сиденье отъедет туда при открытии двери',
    "Reading only: each seat motor's position from the seat modules.": 'Только чтение: положение каждого мотора сиденья от модулей.',
    'Stopped: the Seats tab was switched off': 'Остановлено: вкладка «Сиденья» выключена',
    'Stopped: the door closed': 'Остановлено: дверь закрылась',
    'Easy entry': 'Лёгкий вход', 'Driving position': 'Положение за рулём', 'At the end of its travel': 'В крайнем положении',
    'A move is running': 'Идёт перемещение', 'A seat motor is running': 'Работает мотор сиденья',
    'Let go': 'Отпустите', 'Held ': 'Удержание ', 'Memory ': 'Память ', 'Stopped': 'Остановлено',
    'Stopped by the seat': 'Остановлено сиденьем', 'Stopped: a seat switch was pressed': 'Остановлено: нажата кнопка сиденья',
    'Stopped: the car is moving': 'Остановлено: автомобиль движется',
    'Stopped: the seat was moved by hand': 'Остановлено: сиденье сдвинули вручную',
    'Stopped: took too long': 'Остановлено: слишком долго', 'Stopped: ': 'Остановлено: ',
    'Only while the car stands still': 'Только на стоянке', 'No speed from the car yet': 'Скорость от автомобиля пока не получена',
    'No diagnostic link': 'Нет диагностического канала', 'Position not read': 'Положение не прочитано',
    'Saved positions cleared': 'Сохранённые положения очищены', 'Seat module not found': 'Модуль сиденья не найден',
    'The seat is not initialised': 'Сиденье не инициализировано', 'The seat module did not answer': 'Модуль сиденья не ответил',
    'No such control': 'Нет такого органа управления', 'already there': 'уже на месте', 'finger up': 'палец отпущен',
    'Not quite there: ': 'Почти на месте: ', 'the seat module stopped answering': 'модуль сиденья перестал отвечать',
    'No unit answered (asked again in a minute)': 'Ни один блок не ответил (повтор через минуту)',
    # подсветка: общие
    'Ambient animation paused while this tab is open.': 'Анимация подсветки приостановлена, пока открыта эта вкладка.',
    'Ambient light updates paused while this tab is open.': 'Обновление подсветки приостановлено, пока открыта эта вкладка.',
    'Animation': 'Анимация', 'Animations': 'Анимации', 'Brightness': 'Яркость', 'Colour': 'Цвет', 'Colouring': 'Окраска',
    'Pattern': 'Узор', 'Lights': 'Подсветка', 'All lights': 'Вся подсветка', 'Whole car': 'Весь салон',
    'Upper': 'Верх', 'Lower': 'Низ', 'Upper lights': 'Верхняя подсветка', 'Lower lights': 'Нижняя подсветка',
    'Favourites': 'Избранное', 'Save favourite': 'Сохранить в избранное', 'Delete': 'Удалить', 'Empty': 'Пусто',
    'Stop': 'Стоп', 'Max': 'Макс.', 'Original colour': 'Исходный цвет', 'Not available': 'Недоступно',
    'Light show': 'Светошоу', 'Start show': 'Старт шоу', 'Strobe': 'Строб', 'Start strobe': 'Старт строба',
    'Police': 'Полиция', 'In turn': 'По очереди', 'Look again': 'Искать снова', 'Learn high beam': 'Запомнить дальний свет',
    'High beam': 'Дальний свет', 'Driving modes': 'Режимы движения', 'Door red': 'Дверь красная',
    'Open door red': 'Красная при открытой двери', 'Hazard red': 'Красная при аварийке',
    'Redline shift flash': 'Вспышка у отсечки оборотов', 'Sport pulse': 'Пульс в режиме Sport',
    'Turn glow': 'Свечение поворота', 'Turn signal glow': 'Свечение при повороте',
    'Welcome sweep': 'Приветственная волна', 'Welcome sweep at start': 'Приветственная волна при запуске',
    'Lever start: On': 'Старт рычагом: вкл.', 'Lever start: Off': 'Старт рычагом: выкл.',
    'L Both R': 'Л Обе П', 'L R Both': 'Л П Обе',
    'driver front': 'водитель спереди', 'driver rear': 'водитель сзади',
    'passenger front': 'пассажир спереди', 'passenger rear': 'пассажир сзади',
    # цвета и сцены
    'Red': 'Красный', 'Orange': 'Оранжевый', 'Amber': 'Янтарный', 'Yellow': 'Жёлтый', 'Green': 'Зелёный',
    'Cyan': 'Голубой', 'Blue': 'Синий', 'Violet': 'Фиолетовый', 'Pink': 'Розовый', 'White': 'Белый',
    'Solid': 'Сплошной', 'Rainbow': 'Радуга', 'Breathing': 'Дыхание', 'Colour wave': 'Цветовая волна',
    'Smooth fade': 'Плавное затухание',
    'Every colour in turn': 'Все цвета по очереди', 'No animation, a steady colour': 'Без анимации, ровный цвет',
    'Colour rolling from side to side': 'Цвет перекатывается из стороны в сторону',
    'Slowly brighter and dimmer': 'Медленно ярче и тусклее',
    'Upper colour to lower colour and back': 'От верхнего цвета к нижнему и обратно',
    # текст подсветки / предупреждения
    'Another ambient app': 'Другое приложение подсветки', 'Another ambient app is running': 'Работает другое приложение подсветки',
    'The Ambient config app': 'Приложение Ambient config', 'The Cockpit app': 'Приложение Cockpit',
    'Uninstall one of the two in the Store.': 'Удалите одно из двух в Магазине.',
    'Only for use on private property.': 'Только для частной территории.',
    'Flashing headlights on public roads is illegal and dangerous': 'Мигание фарами на дорогах общего пользования незаконно и опасно',
    ' to other drivers.': ' для других водителей.',
    'Any colour needs the body module, which did not answer.': 'Для любого цвета нужен модуль кузова, а он не ответил.',
    "BMW's own colours meanwhile:": 'А пока — штатные цвета BMW:',
    "Original colour (as set in BMW's menu)": 'Исходный цвет (как в меню BMW)',
    'Tap to save the look on now': 'Нажмите, чтобы сохранить текущий вид',
    "Faded: uses its group's look. Nothing chosen: the Colour tab's colour. BMW: BMW's original colour (tap again to undo).": 'Приглушено: вид группы. Не выбрано: цвет вкладки «Цвет». BMW: исходный цвет BMW (нажмите ещё раз, чтобы отменить).',
    "The car's lights did not answer": 'Подсветка автомобиля не ответила',
    "Looking for the car's lights...": 'Поиск подсветки автомобиля…',
    "Looking for the headlights' lamp control...": 'Поиск управления лампами фар…',
    'Flash length (tap to change)': 'Длина вспышки (нажмите для смены)', 'Flashes a second': 'Вспышек в секунду',
    'Police: flashes a burst · flash · order (tap to change)': 'Полиция: серия · вспышка · порядок (нажмите для смены)',
    'They carry on when you leave the Strobe tab.': 'Они продолжатся, если выйти из вкладки «Строб».',
    'Every lamp output flashes for 15 s, run by the body controller': 'Каждый выход ламп мигает 15 с под управлением модуля кузова',
    'Every outside light flashes in turn for 15 s: high beam,': 'Каждый наружный свет мигает по очереди 15 с: дальний,',
    'cornering, fog, indicators, brake, reverse and more.': 'поворотный, противотуманный, указатели, стоп, задний ход и др.',
    'The headlights flash fully on and dark, left and right in': 'Фары вспыхивают и гаснут целиком, левая и правая',
    'turn, for 15 s.': 'по очереди, 15 с.',
    'Colours: on the Colour tab': 'Цвета: на вкладке «Цвет»',
    'On in the car: one colour on all lights': 'Включено в авто: один цвет на всей подсветке',
    'On in the car: ': 'Включено в авто: ', 'In the car': 'В автомобиле', 'It shows whenever ': 'Показывается, когда ',
    ' frames a second': ' кадров в секунду', ' flash': ' вспышка', ' flashes': ' вспышек', ' lights': ' ламп',
    ' times: the write is tried first from now': ' раз: запись пробуется первой с этого момента',
    ' writes a second, ': ' записей в секунду, ', ' will look': ' будет выглядеть',
    ' paused for the Strobe tab': ' приостановлено на время вкладки «Строб»',
    ' min: parked': ' мин: стоянка', ' · high beam channel ': ' · канал дальнего света ',
    ' · high beam not learned yet': ' · дальний свет ещё не определён',
    'Lamps: ': 'Лампы: ', 'Animation for ': 'Анимация для ', 'Colour for ': 'Цвет для ', 'Changing ': 'Изменение ',
    "IterioDev's Comfort tool is running": 'Утилита Comfort от IterioDev запущена',
    "IterioDev's Comfort tool is no longer running": 'Утилита Comfort от IterioDev больше не запущена',
    "IterioDev's Comfort tool no longer writes the ambient lights": 'Утилита Comfort от IterioDev больше не пишет в подсветку',
    "IterioDev's Comfort tool writes the ambient lights (its own colour or its drive-mode colours are on), so the colours jump between the two apps": 'Утилита Comfort от IterioDev пишет в подсветку (включён её цвет или цвета режимов), поэтому цвета скачут между двумя приложениями',
    "IterioDev's Comfort tool is running and its settings cannot be read: it may write the ambient lights too, so this app stands aside": 'Утилита Comfort от IterioDev запущена, её настройки не читаются: она может писать в подсветку, поэтому это приложение уступает',
    ' drives the ambient lights, so this app leaves them alone.': ' управляет подсветкой, поэтому это приложение её не трогает.',
    'drives the ambient lights, so this app leaves them alone.': 'управляет подсветкой, поэтому это приложение её не трогает.',
    ' drives the ambient lights: this app leaves them alone': ' управляет подсветкой: это приложение её не трогает',
    # lin.js — названия ламп
    'Driver': 'Водитель', 'Passenger': 'Пассажир',
    'Dash decor centre': 'Декор панели, центр', 'Dash decor driver': 'Декор панели, водитель', 'Dash decor passenger': 'Декор панели, пассажир',
    'Dash line centre': 'Линия панели, центр', 'Dash line driver': 'Линия панели, водитель', 'Dash line passenger': 'Линия панели, пассажир',
    'Centre stack tray': 'Лоток центральной консоли', 'Console tray': 'Лоток консоли',
    'Console backlit decor': 'Декор консоли с подсветкой', ' door backlit decor': ' дверь, декор с подсветкой',
    'Console decor driver front': 'Декор консоли, водитель спереди', 'Console decor driver rear': 'Декор консоли, водитель сзади',
    'Console decor passenger front': 'Декор консоли, пассажир спереди', 'Console decor passenger rear': 'Декор консоли, пассажир сзади',
    'Console line driver front': 'Линия консоли, водитель спереди', 'Console line driver rear': 'Линия консоли, водитель сзади',
    'Console line passenger front': 'Линия консоли, пассажир спереди', 'Console line passenger rear': 'Линия консоли, пассажир сзади',
    'Cupholder front': 'Подстаканник спереди', 'Cupholder rear': 'Подстаканник сзади',
    'Footwell driver front': 'Ниша для ног, водитель спереди', 'Footwell driver rear': 'Ниша для ног, водитель сзади',
    'Footwell passenger front': 'Ниша для ног, пассажир спереди', 'Footwell passenger rear': 'Ниша для ног, пассажир сзади',
    'Gear selector left': 'Селектор КПП слева', 'Gear selector right': 'Селектор КПП справа',
    'Light ': 'Свет ', 'Light blade left': 'Световой клинок слева', 'Light blade right': 'Световой клинок справа',
    'B-pillar driver': 'Стойка B, водитель', 'B-pillar passenger': 'Стойка B, пассажир',
    'Driver seat back': 'Спинка сиденья водителя', 'Driver seat back, 2nd row': 'Спинка водителя, 2-й ряд',
    'Passenger seat back': 'Спинка сиденья пассажира', 'Passenger seat back, 2nd row': 'Спинка пассажира, 2-й ряд',
    'Driver front door decor': 'Дверь водителя спереди, декор', 'Driver front door handle': 'Дверь водителя спереди, ручка',
    'Driver front door line': 'Дверь водителя спереди, линия', 'Driver front door line 2': 'Дверь водителя спереди, линия 2',
    'Driver front door pocket': 'Дверь водителя спереди, карман',
    'Driver rear door decor': 'Дверь водителя сзади, декор', 'Driver rear door handle': 'Дверь водителя сзади, ручка',
    'Driver rear door line': 'Дверь водителя сзади, линия', 'Driver rear door line 2': 'Дверь водителя сзади, линия 2',
    'Driver rear door pocket': 'Дверь водителя сзади, карман',
    'Passenger front door decor': 'Дверь пассажира спереди, декор', 'Passenger front door handle': 'Дверь пассажира спереди, ручка',
    'Passenger front door line': 'Дверь пассажира спереди, линия', 'Passenger front door line 2': 'Дверь пассажира спереди, линия 2',
    'Passenger front door pocket': 'Дверь пассажира спереди, карман',
    'Passenger rear door decor': 'Дверь пассажира сзади, декор', 'Passenger rear door handle': 'Дверь пассажира сзади, ручка',
    'Passenger rear door line': 'Дверь пассажира сзади, линия', 'Passenger rear door line 2': 'Дверь пассажира сзади, линия 2',
    'Passenger rear door pocket': 'Дверь пассажира сзади, карман',
    'Sunroof front left': 'Люк, перед слева', 'Sunroof front left rear': 'Люк, перед слева сзади',
    'Sunroof front right': 'Люк, перед справа', 'Sunroof front right rear': 'Люк, перед справа сзади',
    'Sunroof rear left': 'Люк, зад слева', 'Sunroof rear left rear': 'Люк, зад слева сзади',
    'Sunroof rear right': 'Люк, зад справа', 'Sunroof rear right rear': 'Люк, зад справа сзади',
    ' front': ' спереди', ' rear': ' сзади', ' motors': ' моторов',
    # прочее
    'Not OK': 'Ошибка', 'not OK': 'ошибка', 'not done': 'не выполнено',
    'someone is in the car: our colour again': 'в машине кто-то есть: снова наш цвет',
    'car stopped': 'автомобиль остановлен', 'the car is in use again': 'автомобиль снова используется',
    'none (software)': 'нет (программно)', 'Inst1': 'Приборка',
    'The Ambient tab switched off': 'Вкладка «Подсветка» выключена',
    ' (the Ambient tab switched off)': ' (вкладка «Подсветка» выключена)',
    ' (without the ambient light)': ' (без подсветки салона)',
    "IterioDev's Comfort tool has its ambient colour on and changes the same lights, so Ambient config ": 'Утилита Comfort от IterioDev включила свой цвет подсветки и меняет те же лампы, поэтому Ambient config ',
    "has stopped changing them. Turn its colour and its drive-mode colours off in IterioDev's Ambient Light app (the seats ": 'перестал их менять. Отключите её цвет и цвета режимов в приложении Ambient Light от IterioDev (сиденья ',
    'keep working), or uninstall Comfort in the Store (Installed, Head-unit tools, Comfort).': 'продолжат работать) или удалите Comfort в Магазине (Установленные, Инструменты головного устройства, Comfort).',
    'No unit answered with seat positions (22 D702)': 'Ни один блок не ответил положениями сидений (22 D702)',
    'Engine speed': 'Обороты', 'GEAR · SHIFT AT': 'ПЕРЕДАЧА · ПЕРЕКЛ.',
    'SOURCE': 'ИСТОЧНИК', 'Coolant temp': 'Температура ОЖ',
    # единицы
    'km': 'км', 'mi': 'миль', 'l': 'л', 'l/h': 'л/ч', 'l/100': 'л/100', 'l/100 km': 'л/100 км',
    'kW': 'кВт', 'hp': 'л.с.', 'Nm': 'Н·м', 'km/h': 'км/ч', 'mph': 'миль/ч', 'bar': 'бар', 'BAR': 'БАР', 'KPA': 'кПа',
    'kPa': 'кПа', 'kg': 'кг', 's': 'с', 'fps': 'к/с', '1000 m': '1000 м',
}


def words():
    """Всё одним словарём для kit/runtime/locales/ru.json."""
    out = {}
    out.update(RUNTIME)
    out.update(SETTINGS)
    # в коде апострофы экранированы как \' — добавляем и такие ключи
    for k, v in list(out.items()):
        if "'" in k:
            out[k.replace("'", "\\'")] = v
    return out


