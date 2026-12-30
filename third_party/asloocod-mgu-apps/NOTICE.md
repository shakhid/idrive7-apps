# Notice

«Поворотники на HUD» (`vr_hud_turn` 0.2.2 и сервис `vr-hud-turn` 0.3.2; версии оригинала 0.1.2 и 0.2.3).

Автор оригинала: **asloocod** ([asloocod/bmw-mgu-apps-public](https://github.com/asloocod/bmw-mgu-apps-public),
коммит из `UPSTREAM_COMMIT`). Исходный код под MIT (`tools/vr-hud-turn/LICENSE.idrive7-apps`, `kit/LICENSE.idrive7-apps`:
MGU App Kit от cauliflowermossgrape и переводчика).

Изменения shakhid относительно оригинала (функцию «Влево / вправо» добавил shakhid):
- «Влево / вправо, px»: обе стрелки сдвигаются вместе (шейдер: параметр `u_cx`, правая стрелка зеркалит левую
  относительно центра пары);
- «Шире / уже, px» теперь задаёт расстояние между стрелками (10–340, больше значит шире) (старые сохранённые значения работают);
- «Выше / ниже» до +150.

Автору эти изменения не отправлены.

Серая / белая не мигающая стрелка (приложение 0.1.7, сервис 0.2.6; машину по-прежнему только читает):
- пока горит поворотник или аварийка, на HUD видны обе стрелки: мигающая зелёная поверх другой, серой или белой (настройки «Неактивная стрелка»: серая, белая, выключена, и «Яркость неактивной стрелки»); шейдер получил параметры `u_ghost`, `u_gr`, `u_gg`, `u_gb`. Cluster renderer и Store — Robert Nisipeanu, как установлены.

Изменение kit: `kit/tools/build.py` получил режим `--no-sdk` (пакет без BMW oap-sdk), как в kit cauliflowermossgrape.

Английский интерфейс добавил shakhid: исходник `app.json` и сообщения приложения теперь английские, русский текст остаётся в словаре сборки (`ru/app_words.py`, `vr_hud_turn`) и выбирается по языку машины.

Без Sport (приложение 0.1.9, сервис 0.2.7): одно место стрелок во всех режимах, режим езды не читается; машину по-прежнему только читает.

Середина (приложение 0.2.0, сервис 0.3.0): между стрелками время, температура снаружи, снежинка и знак Auto Hold отдельным слоем; чтение температуры и Auto Hold по образцу Redline (cauliflowermossgrape, `hud-signals.js`). Глифы `glyphs.json` взяты из шрифтов kit (Ubuntu).

Русский текст программы (с 0.3.1) целиком из `ru/app_words.py`, перевёл shakhid. Русский словарь kit (`kit/runtime/locales/ru.*`, перевод: Иван, GitHub Fieldistor) в пакет больше не входит, поэтому строки о его переводе на экране нет.

Тахометр (приложение 0.3.8, сервис 0.4.9): `tachodraw.js`, `tachocanvas.js`, части `tachorun.js`, `tyres.js` и `tyrerun.js` взяты из Redline (`apps/redline/hud-m.js`, `hud-draw.js`, `hud.js`, `electrical.js`, `hud-tyres.js`, `tyres.js`)
и kit (`canvas.js`), автор cauliflowermossgrape, MIT, `tools/vr-hud-turn/LICENSE.idrive7-apps`. `gearfont.json`: шрифт Barlow, SIL OFL 1.1, `tools/vr-hud-turn/OFL-Barlow.txt`.
`kit/tools/build.py` кладёт в программу и `gearfont.json`.
