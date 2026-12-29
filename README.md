# «Поруч» (Poruch) — декілька Muse в одному додатку

[Українська](#українська) · [English](#english)

![Poruch](assets/icon.png)

---

## Українська

**«Поруч»** — це Linux-додаток, у якому **декілька Muse живуть в одному вікні**.
Кожен Muse — окрема вкладка зі своїм аватаром, а праворуч завжди поруч живий
компаньйон: його анімація, рівень, XP і задачі.

![Жива панель компаньйона: Zero Two, рівень, XP і задачі](docs/screenshots/panel-zero-two.png)

*Права панель: жива Zero Two, LVL, XP, прогрес і клікабельні задачі.*

![Вкладки-аватари команди Muse](docs/screenshots/team-tabs.png)

*Вкладки-аватари: декілька Muse в одному додатку.*

### Головна фішка

- **Декілька Muse в одному додатку.** До 7 профілів Muse вкладками-аватарами,
  кожен із власною сесією офіційної muse.ai. Перемикання одним кліком
  (Ctrl+1…7), бейджі схвалень на вкладках, головна вкладка позначається золотом.
- **Жива анімація компаньйонів.** Аватар праворуч не картинка, а живий персонаж:
  анімація відповідає стану — `idle` (спокій), `working` (працює),
  `making` (щось створює), `waiting` (чекає підпомічників),
  `waking` (прокидається при відкритті вкладки), `levelup` (новий рівень).
  У кожного Muse свої анімації; панель перемикається разом із вкладкою.
- **Левел компаньйонів.** У кожного Muse свій рівень, XP, прогрес-бар і список
  задач. Клік по задачі — виконано і +XP. Рівні ростуть за універсальною
  шкалою: 100/200/400/800/1600 XP до 5 рівня, далі +5% за рівень, максимум 80.

### Як нараховується XP

| Дія | XP |
|---|---|
| Виконана задача | за цінністю задачі |
| Голосова розмова | +10 XP / хвилину (стеля 300/день) |
| Набраний текст | +1 XP / 100 символів |
| Відповідь Muse | +1 XP / 500 символів (текстова стеля 150/день) |
| Клік по персонажу | +5 XP |
| Перемикання вкладки | +0,1 XP (мікродії зі спадною віддачею, стеля 110/день) |

XP ніколи не віднімається. Рахуються тільки довжини тексту й службові підписи
інтерфейсу — текст розмов додаток не читає.

### Ще можливості

- **Мова як у Muse.** Інтерфейс «Поруч» автоматично бере мову, встановлену
  в Muse (7 мов), ручний вибір лишається як override.
- **Автоаватар нових профілів.** Додав новий профіль Muse — аватар сам
  підтягнеться з інтерфейсу, рівень і задачі заведуться автоматично.
- **Панель не перекриває чат.** Права панель виповзає і стискає вікно чату,
  текст, який пишеш чи диктуєш, видно повністю. Ширина тягнеться слайсером.
- **Інше середовище — інша поверхня.** Для Rabbit OS3 є окрема вкладка на весь
  екран: панель Muse там повністю схована й неактивна, XP не нараховується.
  Адаптер керування Rabbit описано в [RABBIT.md](RABBIT.md).
- Трей, автозапуск, відновлення сесій, нативні сповіщення Ubuntu про схвалення,
  Ctrl+Tab / Ctrl+K, локальні додатки панелі.

### Чесна межа

«Поруч» — **неофіційна спільнотна обгортка** навколо офіційної muse.ai.
Офіційного API/SDK Muse не існує, мозок Muse лишається в хмарі Meta.
Логін відбувається тільки в офіційному інтерфейсі, паролі додаток не бачить
і не зберігає. Схвалення додаток сам не натискає — це завжди дія людини.
Не пов'язано з Meta і не схвалено Meta.

### Встановлення

Готові пакети — у [релізах](https://github.com/randizoler/poruch/releases):
AppImage (запуск без встановлення) і .deb для Ubuntu/Debian.

```sh
chmod +x Poruch-*.AppImage && ./Poruch-*.AppImage
# або
sudo apt install ./poruch_*.deb
```

Із джерел:

```sh
npm install
npm start          # запуск
npm run dist       # зібрати .deb і AppImage у dist/
```

Дані й сесії зберігаються локально в `~/.config/poruch/`.

### Ліцензія

MIT. Анімації компаньйонів у `assets/` — приклад команди; заміни своїми
варіантами аватара свого Muse.

---

## English

**Poruch** (Ukrainian for "beside you") is a Linux app where **several Muse
companions live in one window**. Each Muse is its own avatar tab, and on the
right your companion is always beside you: live animation, level, XP and tasks.

![Live companion panel: Zero Two, level, XP and tasks](docs/screenshots/panel-zero-two.png)

*Right panel: live Zero Two, level, XP, progress and clickable tasks.*

![Muse team avatar tabs](docs/screenshots/team-tabs.png)

*Avatar tabs: several Muses in one app.*

### The main idea

- **Several Muses in one app.** Up to 7 Muse profiles as avatar tabs, each with
  its own official muse.ai session. One-click switching (Ctrl+1…7), approval
  badges on tabs, the main tab marked in gold.
- **Live companion animation.** The avatar on the right is alive: its animation
  follows the state — `idle`, `working`, `making`, `waiting`, `waking`,
  `levelup`. Every Muse has its own animation set; the panel follows the
  active tab.
- **Companion levels.** Each Muse has its own level, XP, progress bar and task
  list. Click a task — done, +XP. Levels follow a universal scale:
  100/200/400/800/1600 XP up to level 5, then +5% per level, cap 80.

### How XP is earned

| Action | XP |
|---|---|
| Completed task | task value |
| Voice conversation | +10 XP / minute (cap 300/day) |
| Typed text | +1 XP / 100 characters |
| Muse's reply | +1 XP / 500 characters (text cap 150/day) |
| Clicking the character | +5 XP |
| Switching tabs | +0.1 XP (diminishing micro-actions, cap 110/day) |

XP is never subtracted. Only text lengths and interface labels are counted —
the app never reads conversation text.

### More

- **Language follows Muse.** The Poruch interface automatically uses the
  language set in Muse (7 languages), with a manual override.
- **Auto-avatar for new profiles.** Add a new Muse profile and its avatar is
  picked up automatically; level and tasks are created for it.
- **The panel never covers the chat.** It slides in and compresses the chat
  window, so what you type or dictate stays fully visible. Drag to resize.
- **Another environment, another surface.** Rabbit OS3 gets its own full-screen
  tab: the Muse panel is fully hidden and inactive there, no XP is earned.
  See [RABBIT.md](RABBIT.md) for the Rabbit control adapter.
- Tray, autostart, session restore, native Ubuntu approval notifications,
  Ctrl+Tab / Ctrl+K, local panel apps.

### Honest limits

Poruch is an **unofficial community wrapper** around the official muse.ai.
There is no official Muse API/SDK; Muse's brain stays in Meta's cloud.
Sign-in happens only in the official interface; the app never sees or stores
passwords. It never clicks approvals for you — that is always a human action.
Not affiliated with or endorsed by Meta.

### Install

Prebuilt packages are in [Releases](https://github.com/randizoler/poruch/releases):
an AppImage (run without installing) and a .deb for Ubuntu/Debian.

```sh
chmod +x Poruch-*.AppImage && ./Poruch-*.AppImage
# or
sudo apt install ./poruch_*.deb
```

From source:

```sh
npm install
npm start          # run
npm run dist       # build .deb and AppImage into dist/
```

Data and sessions live locally in `~/.config/poruch/`.

### License

MIT. Companion animations in `assets/` are a bundled example team — replace
them with your own Muse's avatar variants.
