# Rabbit OS3 у «Поруч» — інструкція для Zero Two

Rabbit (os3.rabbit.tech) — окреме середовище у вкладці «Rabbit» додатка «Поруч».
Права панель персонажа там повністю схована й неактивна: аватар, анімація й XP
у Rabbit не працюють. При поверненні на вкладку Muse панель повертається як була.

## Як дістатись

- «Поруч» запущено з CDP: `http://127.0.0.1:9223/json/list`.
- Ціль `webview` з title `OS3` / url `https://os3.rabbit.tech/` — сам Rabbit.
- Ціль `page` «Poruch — поруч» — оболонка; у ній API `window.__poruchRabbit`
  (адаптер `src/rabbit-adapter.js`, єдине місце зі знанням DOM Rabbit).

## API (викликати через Runtime.evaluate у page-цілі, awaitPromise)

- `await window.__poruchRabbit.state()` — залогінено чи ні, є поле вводу,
  canSend/canAttach/hasSettings/hasSearch, мова. Текст розмов не читається.
- `await window.__poruchRabbit.actions()` — видимі кнопки/дії за підписами
  (send message, attach files, settings, search this chat, companion, r1,
  new rabbit, react, share as image, download тощо).
- `await window.__poruchRabbit.type('текст')` — ввести текст у поле
  повідомлення БЕЗ надсилання; повертає довжину введеного.
- `await window.__poruchRabbit.click('settings')` — клік по видимій кнопці
  за точним підписом (aria-label/title/текст, без регістру).
- `await window.__poruchRabbit.send('текст')` — ввести й натиснути
  «send message». Тільки за прямим словом власника.

## Що реально є в Rabbit (карта 2026-12-28)

- Чат companion: поле вводу (textarea «message input»), send message,
  attach files, search this chat, light or dark.
- Розмови/агенти збоку: companion, r1, new rabbit, add, pin/unpin.
- Settings: model id, «what should i call you?», Close settings.
- Стрічка activity/r1 media: react, share as image, download файлів.
- Мова інтерфейсу була uk, акаунт залогінений.

## Межі

- Нічого не надсилати, не купувати, не схвалювати, не видаляти і не міняти
  налаштування без прямого слова власника на конкретну дію.
- `type` без `send` — безпечна підготовка; показуй власнику текст перед відправкою.
- Не читати текст розмов Rabbit без потреби задачі; стан і підписи кнопок — ок.
- Після дії перевіряй результат: `state()` + геометрія/DOM, а не припущення.
- DOM Rabbit змінився — ламається тільки `src/rabbit-adapter.js`, тихо:
  невідомий стан = null/порожньо, чесно сказати власнику.
