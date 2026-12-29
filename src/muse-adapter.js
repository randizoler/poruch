// Poruch 2.4: адаптер muse.ai — ЄДИНЕ місце, що знає внутрішню будову
// офіційного сайту (DOM, aria-label, тексти кнопок). Сайт змінився —
// ламається тільки цей файл, і ламається тихо: невідомий стан = чесно
// нема бейджа/назви, а не помилка. Текст розмов не читається ніколи:
// тільки грубі стани (ім'я Muse в шапці, кількість карток схвалення).
// Нічого не натискаємо за користувача; єдиний клік — кнопка «Надіслати»
// для ТЗ додатка, яку користувач сам запустив кнопкою «Створити за ТЗ».
window.PoruchMuseAdapter = {
  // Ім'я Muse залогіненого акаунта з шапки muse.ai (головний чат, /).
  nameScript: `(() => { try {
    if (location.hostname !== 'muse.ai' || location.pathname !== '/') return null;
    const labels = [...document.querySelectorAll('[aria-label]')];
    const loggedIn = labels.some(e => ['Чат','Chat','Стрічка','Feed','Бібліотека','Library'].includes(e.getAttribute('aria-label')));
    if (!loggedIn) return null;
    let statusName = null;
    for (const e of document.querySelectorAll('[role=status]')) {
      const m = (e.textContent || '').trim().match(/^(.+?)\s+(?:неактивний|активний|inactive|active|online|offline)$/i);
      if (m) { statusName = m[1].trim(); break; }
    }
    const skip = new Set(['Чат','Chat','Пошук','Search','Стрічка','Feed','Ідеї','Ideas','Цілі','Goals','Бібліотека','Library','Налаштування','Settings','Ще','More','Повідомлення','Message','Додати файл','Add file','Більше варіантів','More options','Ланцюжок чату','Повідомлення чату','Основна панель навігації','Notifications alt+T']);
    const cands = labels.filter(e => {
      const a = (e.getAttribute('aria-label') || '').trim();
      if (!a || a.length > 40 || skip.has(a) || e.getAttribute('role') !== 'button') return false;
      const r = e.getBoundingClientRect();
      return r.y >= 0 && r.y < 100 && r.width >= 36 && r.width <= 80 && r.height >= 36 && r.height <= 80;
    }).map(e => e.getAttribute('aria-label').trim());
    if (statusName && cands.includes(statusName)) return statusName;
    if (cands.length) return cands[0];
    if (statusName) return statusName;
    const m = document.title.match(/^(?:Чат|Chat)\s*[\u2014\u2013-]\s*(.+)$/);
    return m ? m[1].trim() : null;
  } catch { return null; } })()`,


  // Мова інтерфейсу muse.ai: спершу documentElement.lang / meta locale,
  // запасний шлях — точні службові підписи навігації (aria-label).
  // Текст розмов не читається: звіряємо тільки відомі слова інтерфейсу,
  // повертаємо тільки код мови з семи підтримуваних або null.
  languageScript: `(() => { try {
    if (location.hostname !== 'muse.ai') return null;
    const supported = ['uk','en','ru','fr','de','pl','es'];
    const norm = v => { const c = String(v || '').toLowerCase().replace('_','-').split('-')[0]; return supported.includes(c) ? c : null; };
    const fromHtml = norm(document.documentElement && document.documentElement.lang);
    if (fromHtml) return fromHtml;
    const meta = document.querySelector('meta[property="og:locale"],meta[http-equiv="content-language" i],meta[name="language" i]');
    const fromMeta = norm(meta && meta.getAttribute('content'));
    if (fromMeta) return fromMeta;
    const words = {
      uk: ['Стрічка','Бібліотека','Цілі','Ідеї','Пошук','Налаштування','Повідомлення'],
      en: ['Feed','Library','Goals','Ideas','Search','Settings','Message'],
      ru: ['Лента','Библиотека','Цели','Поиск','Настройки','Сообщение'],
      fr: ['Bibliothèque','Objectifs','Idées','Rechercher','Paramètres'],
      de: ['Bibliothek','Ziele','Ideen','Suche','Einstellungen','Nachricht'],
      pl: ['Czat','Biblioteka','Cele','Pomysły','Szukaj','Ustawienia','Wiadomość'],
      es: ['Biblioteca','Objetivos','Ideas','Buscar','Ajustes','Mensaje']
    };
    const labels = new Set([...document.querySelectorAll('[aria-label]')].map(e => (e.getAttribute('aria-label') || '').trim()));
    let best = null, bestScore = 0, tie = false;
    for (const [code, list] of Object.entries(words)) {
      const score = list.filter(w => labels.has(w)).length;
      if (score > bestScore) { best = code; bestScore = score; tie = false; }
      else if (score === bestScore && score > 0) tie = true;
    }
    return (!tie && bestScore >= 2) ? best : null;
  } catch { return null; } })()`,


  // Аватар Muse для нового профілю (2.4.4): відео-аватар у шапці
  // (квадрат 36–90px угорі) знімаємо кадром у PNG, запасний шлях —
  // квадратний img угорі або img з alt = ім'я Muse. Тільки головний
  // чат залогіненого акаунта; текст розмов не читається.
  avatarScript(name) {
    return `(() => { try {
      if (location.hostname !== 'muse.ai' || location.pathname !== '/') return null;
      const name = ${JSON.stringify(name || '')};
      const labels = [...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label'));
      const loggedIn = labels.some(a => ['Чат','Chat','Стрічка','Feed','Бібліотека','Library'].includes(a));
      if (!loggedIn) return null;
      const snap = el => {
        const c = document.createElement('canvas'); c.width = c.height = 256;
        c.getContext('2d').drawImage(el, 0, 0, 256, 256);
        return c.toDataURL('image/png');
      };
      const topSquare = el => { const r = el.getBoundingClientRect();
        return r.y >= 0 && r.y < 120 && r.width >= 36 && r.width <= 90 && r.height >= 36 && r.height <= 90 && Math.abs(r.width - r.height) < 8; };
      const vid = [...document.querySelectorAll('video')].find(v => topSquare(v) && v.videoWidth > 0);
      if (vid) { try { return { dataUrl: snap(vid) }; } catch {} }
      const imgs = [...document.images];
      const byAlt = name && imgs.find(i => (i.alt || '').trim() === name && i.naturalWidth > 0);
      const img = byAlt || imgs.find(i => topSquare(i) && i.naturalWidth > 0);
      if (img) {
        try { return { dataUrl: snap(img) }; } catch {}
        const src = img.currentSrc || img.src || '';
        if (src.startsWith('https://')) return { src };
      }
      return null;
    } catch { return null; } })()`;
  },

  // Кількість карток схвалення: тільки пари кнопок схвалити+відхилити поруч.
  // Звичайний текст чату без пари кнопок не рахується.
  approvalScript: `(() => { try {
    const okRe = /^(approve|allow|confirm|accept|yes,? approve|схвалити|дозволити|підтвердити|прийняти|одобрить|разрешить|подтвердить|approuver|autoriser|genehmigen|erlauben|zatwierdź|zezwól|aprobar|permitir)$/i;
    const noRe = /^(deny|reject|decline|cancel|відхилити|заборонити|скасувати|отклонить|запретить|отменить|refuser|rejeter|ablehnen|odrzuć|rechazar)$/i;
    const btns = [...document.querySelectorAll('button,[role=button]')].filter(b => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const oks = btns.filter(b => okRe.test((b.textContent || '').trim()));
    let count = 0;
    for (const ok of oks) {
      let node = ok;
      for (let depth = 0; depth < 6 && node; depth++) {
        node = node.parentElement;
        if (!node) break;
        const hasNo = [...node.querySelectorAll('button,[role=button]')].some(b => noRe.test((b.textContent || '').trim()));
        if (hasNo) { count++; ok.dataset.poruchApproval = '1'; break; }
      }
    }
    return count;
  } catch { return 0; } })()`,

  // Підсвітити першу картку схвалення (тільки скрол+обводка, без кліків).
  highlightApprovalScript: `(() => { try {
    const el = document.querySelector('[data-poruch-approval="1"]');
    if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.style.outline = '3px solid #ffd54d'; setTimeout(() => el.style.outline = '', 4000); }
    return !!el;
  } catch { return false; } })()`,


  // Активний голосовий режим/дзвінок (2.4.5): тільки службові підписи
  // кнопок дзвінка (завершити/мікрофон), текст розмов і аудіо не читаються.
  // У спокої таких кнопок нема -> false. Сигнал евристичний: якщо muse.ai
  // перейменує кнопки, XP просто не нараховуватиметься (тиха деградація).
  voiceScript: `(() => { try {
    if (location.hostname !== 'muse.ai') return false;
    const re = /(end|leave|hang up|finish).{0,20}(call|voice|conversation)|заверш.{0,20}(дзвінок|розмову|голос)|покласти слухавку|mute|unmute|вимкнути мікрофон|увімкнути мікрофон|вимкн.{0,12}мікрофон|увімкн.{0,12}мікрофон|microphone (on|off)|мікрофон (увімк|вимк)/i;
    for (const e of document.querySelectorAll('button,[role=button]')) {
      const a = (e.getAttribute('aria-label') || e.getAttribute('title') || '').trim();
      if (!a || a.length > 60) continue;
      const r = e.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && re.test(a)) return true;
    }
    return false;
  } catch { return false; } })()`,

  // XP за текст (2.4.7): ТІЛЬКИ довжини, текст не повертається ніколи.
  // composer — довжина поля вводу; replies — останні дві відповіді
  // асистента (службові data-message-role/id + довжина). Renderer рахує
  // прирости: набрані символи й ріст відповіді під час стріму.
  textScript: `(() => { try {
    if (location.hostname !== 'muse.ai') return null;
    const labels = ['Повідомлення','Message','Сообщение','Nachricht','Wiadomość','Mensaje'];
    let box = [...document.querySelectorAll('textarea')].find(e => labels.includes(e.getAttribute('aria-label') || e.getAttribute('placeholder') || ''));
    if (!box) box = [...document.querySelectorAll('textarea')].filter(e => e.getBoundingClientRect().width > 100).pop();
    const composer = box ? (box.value || '').length : null;
    const items = [...document.querySelectorAll('[data-message-role="assistant"]')];
    const replies = items.slice(-2).map(e => ({
      id: e.getAttribute('data-message-id') || '',
      len: (e.innerText || e.textContent || '').length
    }));
    return { composer, replies };
  } catch { return null; } })()`,

  // Вставка повідомлення в композер і відправка (ТЗ додатка за кнопкою
  // користувача). Чернетка в полі зберігається й повертається назад.
  sendMessageScript(msg) {
    return `(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const msg = ${JSON.stringify(msg)};
      const labels = ['Повідомлення','Message','Сообщение','Nachricht','Wiadomość','Mensaje'];
      let box = [...document.querySelectorAll('textarea')].find(e => labels.includes(e.getAttribute('aria-label') || e.getAttribute('placeholder') || ''));
      if (!box) box = [...document.querySelectorAll('textarea')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 100 && r.height > 0; }).pop();
      if (!box) return { ok: false, error: 'no-composer' };
      const draft = box.value || '';
      const setVal = v => {
        box.focus(); box.select();
        let done = false;
        try { done = document.execCommand('insertText', false, v); } catch {}
        if (!done || box.value !== v) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
          setter.call(box, v);
          box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: v }));
        }
      };
      setVal(msg);
      await sleep(350);
      if (box.value !== msg) { if (draft) setVal(draft); return { ok: false, error: 'insert-failed' }; }
      const sendLabels = ['Надіслати','Send','Отправить','Envoyer','Senden','Wyślij','Enviar'];
      const btn = [...document.querySelectorAll('button,[role=button]')].find(b =>
        sendLabels.includes((b.getAttribute('aria-label') || '').trim()) && !b.disabled && b.getAttribute('aria-disabled') !== 'true');
      if (!btn) { if (draft) setVal(draft); return { ok: false, error: 'no-send' }; }
      btn.click();
      await sleep(900);
      const sent = box.value !== msg;
      let restored = false;
      if (sent && draft && !box.value) { setVal(draft); restored = box.value === draft; }
      return { ok: sent, error: sent ? null : 'not-sent', draftRestored: restored, hadDraft: !!draft };
    })()`;
  }
};
