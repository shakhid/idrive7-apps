# -*- coding: utf-8 -*-
"""Русский перевод Side View (M850i-amn/idrive7-apps, apps/amn_sideview).

Ключ — английская строка ровно как в app.json / коде, значение — русский текст.
Нельзя использовать заглавную «Ъ» (нет в кириллическом атласе шрифта).
Журнал, «Проверка авто» (список камер и интерфейсов) и технические строки остаются английскими.
"""

UPSTREAM_VERSION = '0.5.4'
REPO_LINK = 'github.com/shakhid/idrive7-apps'
NOTICE_LINE = 'Русский перевод: shakhid, github.com/shakhid/idrive7-apps'
DESCRIPTION = ('Камера со стороны включённого поворотника на приборке: левый поворотник — левая камера, правый — '
               'правая, без поворотника — передняя (настройка), аварийка — ничего. Запускается вместе с машиной и '
               'работает в фоне. Читает поворотники из блока света, просит у блока камер камеру нужной стороны '
               '(как Drive Recorder), а утилита Side View camera рисует картинку в центре приборки. Нужна машина '
               'с камерами 360° (Surround View), а также утилиты Cluster renderer и Side View camera из магазина. '
               'Никогда не закрывает скорость, передачу и контрольные лампы. Без интернета. Русский перевод.')

WORDS = {
    # --- app.json ---
    'Side View': 'Side View',
    'Signals off': 'Поворотники выкл.',
    'Left is on': 'Левый включён',
    'Right is on': 'Правый включён',
    'Test camera': 'Проверка камеры',
    'Night look': 'Ночной вид',
    'Car check': 'Проверка авто',
    'Show on the cluster while signalling': 'Показывать на приборке при включённом поворотнике',
    'The side camera on the cluster (else the side panel only)':
        'Боковая камера на приборке (иначе только панель стороны)',
    'Without a signal: the front camera in the cluster': 'Без поворотника: передняя камера на приборке',
    'Night look: black and white, what the lights hit in bright white':
        'Ночной вид: чёрно-белый, освещённое — ярко-белым',
    'Keep showing after the signal stops': 'Держать показ после выключения поворотника',
    '1 second': '1 секунда',
    '1.5 seconds': '1,5 секунды',
    '2.5 seconds': '2,5 секунды',
    '4 seconds': '4 секунды',
    # --- панель на приборке ---
    'Camera feed not connected yet': 'Картинка камеры ещё не подключена',
    'LEFT': 'СЛЕВА',
    'RIGHT': 'СПРАВА',
    'LEFT SIDE': 'ЛЕВАЯ СТОРОНА',
    'RIGHT SIDE': 'ПРАВАЯ СТОРОНА',
    'Camera off in Settings': 'Камера выключена в настройках',
    'Camera starting...': 'Камера запускается...',
    # --- уведомления внизу экрана ---
    'No light status from the car yet - cannot learn': 'От машины ещё нет состояния света: обучение невозможно',
    'First tap Signals off, with both signals off':
        'Сначала нажмите «Поворотники выкл.» при выключенных поворотниках',
    'Recording: keep both signals off': 'Запись: оба поворотника выключены',
    'Recording: keep the LEFT signal on': 'Запись: держите включённым ЛЕВЫЙ поворотник',
    'Recording: keep the RIGHT signal on': 'Запись: держите включённым ПРАВЫЙ поворотник',
    'Recording: keep the left signal on': 'Запись: держите включённым левый поворотник',
    'Recording: keep the right signal on': 'Запись: держите включённым правый поворотник',
    'Test: the left camera on the cluster for 8 s': 'Проверка: левая камера на приборке 8 с',
    'Test: the right camera on the cluster for 8 s': 'Проверка: правая камера на приборке 8 с',
    'Night look: on (black and white, bright highlights)': 'Ночной вид: вкл. (чёрно-белый, яркие блики)',
    'Night look: off (normal colours)': 'Ночной вид: выкл. (обычные цвета)',
    'Cluster: on': 'Приборка: вкл.',
    'Cluster: off': 'Приборка: выкл.',
    'The car sent no light status - nothing to learn from': 'Машина не прислала состояние света: учиться не на чем',
    'Signals off recorded. Now signal left and tap Left is on':
        'Состояние «выкл.» записано. Включите левый поворотник и нажмите «Левый включён»',
    'Tap Signals off first, with both signals off':
        'Сначала нажмите «Поворотники выкл.» при выключенных поворотниках',
    # --- страница «Камеры» ---
    'Cameras': 'Камеры',
    'Camera': 'Камера',
    'Front camera': 'Передняя камера',
    'Left camera': 'Левая камера',
    'Right camera': 'Правая камера',
    'Front camera  ·  test': 'Передняя камера  ·  проверка',
    'Left camera  ·  test': 'Левая камера  ·  проверка',
    'Right camera  ·  test': 'Правая камера  ·  проверка',
    'On the cluster': 'На приборке',
    'Waiting for the turn signals': 'Ожидание поворотников',
    'Hazards: nothing shown': 'Аварийка: ничего не показывается',
    'Nothing on the cluster': 'На приборке ничего',
    'Now showing': 'Сейчас показано',
    'Off': 'Выкл.',
    'Front': 'Спереди',
    'Left': 'Слева',
    'Right': 'Справа',
    'Night look: black and white, lit things bright': 'Ночной вид: чёрно-белый, освещённое ярче',
    'Normal colours': 'Обычные цвета',
    'Test left': 'Проверка: слева',
    'Test right': 'Проверка: справа',
    'Left signal: left camera  ·  right: right  ·  none: front  ·  hazards: nothing':
        'Левый — левая камера  ·  правый — правая  ·  нет — передняя  ·  аварийка — ничего',
    'Signals': 'Поворотники',
    'From the car': 'От машины',
    'Learned': 'Обучен',
    'Waiting': 'Ожидание',
    'Cluster': 'Приборка',
    'Off in Settings': 'Выкл. в настройках',
    # --- страница «Проверка авто» ---
    'Version': 'Версия',
    'Turn signals': 'Поворотники',
    'Hazards': 'Аварийка',
    "From the car's light module: nothing to teach.": 'Из блока света машины: обучать нечего.',
    'Light module:': 'Блок света:',
    'Both signals off': 'Оба поворотника выкл.',
    'Left signal on': 'Левый поворотник вкл.',
    'Right signal on': 'Правый поворотник вкл.',
    'Recording': 'Запись',
    'Record': 'Записать',
    # --- строки состояния ---
    'Waiting for a signal': 'Ожидание поворотника',
    'Connecting to the Cluster renderer': 'Подключение к Cluster renderer',
    'Layer refused': 'Слой отклонён',
    'Showing left': 'Показана левая',
    'Showing right': 'Показана правая',
    'Showing front': 'Показана передняя',
    'Ready': 'Готово',
    'Camera tool not installed': 'Утилита камеры не установлена',
    'Camera tool not running': 'Утилита камеры не запущена',
    'Camera tool connecting': 'Утилита камеры подключается',
    'Camera unit:': 'Блок камер:',
    'Connecting to the camera unit': 'Подключение к блоку камер',
    'Camera unit not offered yet': 'Блок камер ещё не предложен',
    'Attaching to the camera unit': 'Присоединение к блоку камер',
    "BMW's camera screen has the cameras": 'Камеры заняты экраном камер BMW',
}


def words():
    return dict(WORDS)


def ru_version():
    return UPSTREAM_VERSION
