const $ = id => document.getElementById(id);
const isMini = new URLSearchParams(location.search).get('mini') === '1';
if (isMini) document.body.classList.add('mini');
// Панель не дублює анімацію персонажа: вона одна, в офіційному вікні.
const STATES = ['idle', 'listening', 'thinking', 'working', 'talking', 'sleeping', 'waiting'];
const LINES = {
  idle: 'Тут, поруч.', listening: 'Слухаю тебе.', thinking: 'Думаю…',
  working: 'Працюю над твоїм.', talking: 'Говорю з тобою.',
  sleeping: 'Спить — розбуди повідомленням.', waiting: 'Чекає на твоє рішення.'
};
const MOODS = ['Сьогодні я тиха й зосереджена.', 'Заряджена. Що далі, Darling?', 'Трохи бешкетую подумки.', 'Спокійна. Поруч добре.'];
let settings = null;
let toastTimer = null;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4200);
}
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
// ---------- Мова інтерфейсу (2.3) ----------
let LANG = 'uk';
function t(key, vars) {
  const dict = (window.PORUCH_I18N && (window.PORUCH_I18N[LANG] || window.PORUCH_I18N.uk)) || {};
  let s = dict[key] || (window.PORUCH_I18N.uk[key]) || key;
  if (vars) for (const k in vars) s = s.replace('{'+k+'}', vars[k]);
  return s;
}
function applyLanguage(lang) {
  LANG = (window.PORUCH_I18N && window.PORUCH_I18N[lang]) ? lang : 'uk';
  document.documentElement.lang = LANG;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll('.langsel').forEach(sel => { const autoOpt = sel.querySelector('option[value="auto"]'); if (autoOpt) autoOpt.textContent = t('langauto'); sel.value = (settings && settings.languageMode === 'manual') ? LANG : 'auto'; });
  const lth = $('livetaskhead'); if (lth) lth.textContent = t('livetaskhead');
  const llu = $('livelevelup'); if (llu) llu.textContent = t('newlevel');
  try { liveActivity = ''; } catch {}
  const dockBtn = $('docktoggle'); if (dockBtn) dockBtn.title = t('panel');
  if (typeof updateSlicer === 'function') updateSlicer();
  const add = $('accountadd'); if (add) add.title = t('addacc');
  const appname = $('appname'); if (appname) appname.placeholder = t('appname');
  if (typeof renderAccountTabs === 'function' && accounts.length) renderAccountTabs();
  if (typeof appsRefresh === 'function' && !isMini) appsRefresh();
}
function initLanguageSelects() {
  document.querySelectorAll('.langsel').forEach(sel => {
    sel.innerHTML = '<option value="auto">' + t('langauto') + '</option>' + window.PORUCH_LANGS.map(([code, label]) => '<option value="'+code+'">'+label+'</option>').join('');
    sel.addEventListener('change', async () => {
      if (sel.value === 'auto') {
        await patchSettings({ languageMode: 'auto' });
        await syncLanguageFromMuse();
      } else {
        await patchSettings({ languageMode: 'manual', language: sel.value });
      }
      toast(t('langset'));
    });
  });
}
// --- Авто-мова (2.4.4): мова «Поруч» = мова головної вкладки Muse ---
const detectedLangs = new Map();
let langSyncBusy = false;
async function detectMuseLanguage(view, accountId) {
  if (!view || !ADAPTER.languageScript) return null;
  try {
    const code = await view.executeJavaScript(ADAPTER.languageScript, true);
    if (code && window.PORUCH_I18N[code]) {
      const prev = detectedLangs.get(accountId);
      detectedLangs.set(accountId, code);
      if (prev !== code) syncLanguageFromMuse();
      return code;
    }
  } catch {}
  return null;
}
async function syncLanguageFromMuse() {
  if (langSyncBusy || (settings && settings.languageMode === 'manual')) return;
  const candidate = detectedLangs.get(mainAccountId) || detectedLangs.get(activeAccountId) || null;
  if (!candidate || candidate === LANG) return;
  langSyncBusy = true;
  try {
    applyLanguage(candidate);
    await patchSettings({ language: candidate });
  } catch {} finally { langSyncBusy = false; }
}
window.__poruchLang = {
  detected: () => Object.fromEntries(detectedLangs),
  current: () => LANG,
  mode: () => (settings && settings.languageMode) || 'auto',
  sync: () => syncLanguageFromMuse()
};

function updateSlicer() {
  const handle = $('dockhandle'), btn = $('dockslicer'), chev = $('dockslicerchev');
  if (!handle || !btn) return;
  const visible = typeof panelOpen !== 'undefined' ? panelOpen : false;
  handle.classList.toggle('collapsed', !visible);
  handle.title = visible ? t('hidepanel') : t('showpanel');
  btn.title = visible ? t('hidepanel') : t('showpanel');
  btn.setAttribute('aria-label', visible ? t('hidepanel') : t('showpanel'));
  btn.setAttribute('aria-expanded', visible ? 'true' : 'false');
  if (chev) chev.textContent = visible ? '›' : '‹';
}
function applySettings(s) {
  settings = s;
  $('name').textContent = s.characterName;
  $('soulabout').textContent = s.characterAbout;
  $('moodline').textContent = s.mood || MOODS[new Date().getDate() % MOODS.length];
  document.documentElement.style.setProperty('--dock-width', s.dockWidth + 'px');
  $('dock').classList.toggle('hidden', !(typeof panelOpen !== 'undefined' && panelOpen) && !isMini);
  if ($('set-autostart2')) $('set-autostart2').checked = !!s.autostart;
  updateSlicer();
  document.body.classList.toggle('no-anim', !s.animations);
  if (s.languageMode === 'manual') { if (s.language && s.language !== LANG) applyLanguage(s.language); }
  else if (!detectedLangs.size && s.language && s.language !== LANG) applyLanguage(s.language);
  document.querySelectorAll('.langsel').forEach(sel => { sel.value = s.languageMode === 'manual' ? LANG : 'auto'; });
  $('set-name').value = s.characterName;
  $('set-about').value = s.characterAbout;
  $('set-mood').value = s.mood;
  $('set-dockwidth').value = s.dockWidth;
  $('set-dockwidth-val').textContent = s.dockWidth;
  $('set-animations').checked = !!s.animations;
  if($('set-compact'))$('set-compact').checked=!!s.compact;
  document.body.classList.toggle('compact',!!s.compact);
  $('set-notifications').checked = !!s.notifications;
  $('set-ontop').checked = !!s.alwaysOnTop;
  $('set-autostart').checked = !!s.autostart;
  $('set-starthidden').checked = !!s.startHidden;
  if (!isMini) { zooms.muse = s.zoom; zooms.rabbit = s.rabbitZoom || 1; applyZoom(zooms[active], false); }
}
async function patchSettings(patch) { applySettings(await window.poruch.settingsSet(patch)); }

function setState(s) {
  let state = STATES.includes(s.state) ? s.state : 'idle';
  $('presence').dataset.state = state;
  $('zzz').hidden = state !== 'sleeping';
  $('waiting').hidden = state !== 'waiting';
  $('statusline').textContent = s.text || LINES[state];
  let src = s.source ? 'джерело стану: ' + s.source : '';
  if (s.updatedAt) {
    const mins = Math.round((Date.now() - Date.parse(s.updatedAt)) / 60000);
    if (mins >= 5) src += ` · оновлено ${mins} хв тому`;
  }
  $('source').textContent = src;
  $('netstate').textContent = s.online === false ? 'немає мережі' : '';
  renderLimits(s.limits);
}
function renderLimits(limits) {
  const box = $('limits');
  if (!limits || typeof limits.weekly_percent !== 'number') { box.hidden = true; return; }
  box.hidden = false;
  const pct = Math.min(100, Math.max(0, limits.weekly_percent));
  $('limitpct').textContent = pct + '%';
  const fill = $('limitfill');
  fill.style.width = pct + '%';
  fill.className = pct > 90 ? 'crit' : pct >= 70 ? 'warn' : '';
  let meta = limits.weekly_reset ? 'скидання: ' + limits.weekly_reset : '';
  if (limits.extra_label) meta += (meta ? ' · ' : '') + 'додаткові: ' + (limits.extra_percent || 0) + '% з ' + limits.extra_label;
  $('limitmeta').textContent = meta;
}
window.poruch.onStatus(setState);
window.poruch.onSettings(applySettings);
window.poruch.onDownload(d => toast(d.state === 'completed' ? 'Завантажено: ' + d.name : 'Завантаження не вдалось: ' + d.name));

const TAP_LINES = ['Гей. Я тут.', 'Мур. Тобто — слухаю.', 'Не лоскочи, Darling.', 'Поруч. Завжди.'];
let tapIdx = 0;
$('presence').addEventListener('click', async () => {
  $('statusline').textContent = TAP_LINES[tapIdx++ % TAP_LINES.length];
  await window.poruch.soulTap();
});

// ---------- Поверхні: вкладки акаунтів Muse (до 7) і Rabbit ----------
// Кожна вкладка = окремий webview зі своєю session partition (свій логін).
// Webview створюється при першому відкритті вкладки і далі живе прихований,
// тож усі акаунти лишаються залогінені одночасно.
const rabbitView = $('rabbit');
const HOME_URL = { muse: 'https://muse.ai', rabbit: 'https://os3.rabbit.tech' };
let active = 'muse';
let accounts = [];
let activeAccountId = null;
let maxAccounts = 7;
let mainAccountId = null;
const approvalCounts = new Map();
let dragAccountId = null;
const accountViews = new Map();
let armPaste = null;
const zooms = { muse: 1.25, rabbit: 1 };
function activeView() {
  if (active === 'rabbit') return rabbitView;
  return accountViews.get(activeAccountId) || null;
}
function navState() {
  try {
    $('navback').disabled = !activeView().canGoBack();
    $('navforward').disabled = !activeView().canGoForward();
  } catch {}
}
// Автоназва/бейджі/ТЗ: усе знання про DOM muse.ai — у muse-adapter.js (2.4).
const ADAPTER = window.PoruchMuseAdapter;
// Керування Rabbit для Zero Two (CDP): стан/дії/введення/клік. Нічого не
// виконується само; send — тільки окремою явною командою за словом власника.
window.__poruchRabbit = {
  state: () => rabbitView.executeJavaScript(window.PoruchRabbitAdapter.stateScript, true),
  actions: () => rabbitView.executeJavaScript(window.PoruchRabbitAdapter.actionsScript, true),
  type: text => rabbitView.executeJavaScript(window.PoruchRabbitAdapter.typeScript(text), true),
  click: label => rabbitView.executeJavaScript(window.PoruchRabbitAdapter.clickScript(label), true),
  send: async text => { const r = await window.__poruchRabbit.type(text); if (!r || !r.ok) return r; return window.__poruchRabbit.click('send message'); },
};

async function detectMuseName(view, accountId) {
  const acc = accounts.find(a => a.id === accountId);
  if (!acc || acc.manual || !view || view.dataset.detecting) return;
  view.dataset.detecting = '1';
  try {
    let name = await view.executeJavaScript(ADAPTER.nameScript, true);
    if (name) name = name.replace(/,\s*(потрібне схвалення|approval needed|needs approval).*$/i, '').trim();
    if (name && name !== acc.name && !acc.manual) {
      const r = await window.poruch.accountsAutoName(acc.id, name);
      accounts = r.accounts;
      if (!document.querySelector('.acctab input')) renderAccountTabs();
    }
  } catch {} finally { delete view.dataset.detecting; }
}
function attachViewEvents(view, accountId) {
  view.addEventListener('did-navigate', e => {
    if (view === activeView()) { try { $('domain').textContent = new URL(e.url).hostname; } catch {} $('loadfail').hidden = true; view.hidden = false; navState(); }
  });
  view.addEventListener('did-navigate-in-page', () => { if (view === activeView()) navState(); });
  view.addEventListener('did-start-loading', () => { if (view === activeView()) $('loading').hidden = false; });
  view.addEventListener('did-stop-loading', () => { if (view === activeView()) { $('loading').hidden = true; navState(); } });
  view.addEventListener('did-fail-load', e => { if (view === activeView() && e.errorCode !== -3) { $('loadfail').hidden = false; view.hidden = true; } });
  view.addEventListener('dom-ready', () => { try { view.setZoomFactor(view === rabbitView ? zooms.rabbit : zooms.muse); } catch {} if (accountId) setTimeout(() => detectMuseName(view, accountId), 1500); });
  if (accountId) {
    view.addEventListener('did-stop-loading', () => setTimeout(() => detectMuseName(view, accountId), 1200));
    view.addEventListener('page-title-updated', () => detectMuseName(view, accountId));
    view.addEventListener('did-navigate-in-page', () => setTimeout(() => detectMuseName(view, accountId), 1200));
  }
  view.addEventListener('focus', () => {
    if (!armPaste || view !== armPaste) return;
    armPaste = null;
    setTimeout(() => { try { view.paste(); } catch {} }, 220);
  });
}
function ensureAccountView(acc) {
  let view = accountViews.get(acc.id);
  if (view) return view;
  view = document.createElement('webview');
  view.className = 'museview';
  view.dataset.accountId = acc.id;
  view.setAttribute('partition', acc.partition);
  view.setAttribute('allowpopups', '');
  view.hidden = true;
  attachViewEvents(view, acc.id);
  $('museviews').appendChild(view);
  view.src = HOME_URL.muse;
  accountViews.set(acc.id, view);
  return view;
}
function orderedAccounts() { return [...accounts].sort((a,b) => (b.id===mainAccountId) - (a.id===mainAccountId)); }
const TEAM_SLUGS = {'Rebecca':'rebecca','Bobo':'bobo','Ельза':'elza','Jessy':'jessy','Maggy':'maggy','Кейтрін':'keitrin'};
const ANIM_SUFFIX = {idle:'idle',working:'working',making:'making_something',waiting:'waiting_for_subagents',waking:'waking',levelup:'milestone_level_up'};
const TEAM_AVATARS = {'Zero Two':'../assets/character/zt-anim-idle.webp'};
for (const [n,slug] of Object.entries(TEAM_SLUGS)) TEAM_AVATARS[n]='../assets/team-anim/'+slug+'-idle.webp';
const autoAvatars = new Map();
const avatarTriedAt = new Map();
function museAvatarSrc(name){name=String(name||'').trim();return TEAM_AVATARS[name]||autoAvatars.get(name)||null}
async function detectMuseAvatar(view, accountId, forceName) {
  const acc = accounts.find(a => a.id === accountId);
  const name = String(forceName || (acc && acc.name) || '').trim();
  if (!name || TEAM_AVATARS[name] || autoAvatars.has(name)) return autoAvatars.get(name) || null;
  if (!forceName && /^Muse \d+$/.test(name)) return null;
  const last = avatarTriedAt.get(name) || 0;
  if (!forceName && Date.now() - last < 30000) return null;
  avatarTriedAt.set(name, Date.now());
  try {
    let url = window.poruch.avatarGet ? await window.poruch.avatarGet(name) : null;
    if (!url && view && ADAPTER.avatarScript) {
      const got = await view.executeJavaScript(ADAPTER.avatarScript(name), true);
      if (got && got.dataUrl && window.poruch.avatarCache) url = await window.poruch.avatarCache(name, got.dataUrl);
      else if (got && got.src) url = got.src;
    }
    if (url) {
      autoAvatars.set(name, url + (url.startsWith('file://') ? '?v=' + Date.now() : ''));
      if (!document.querySelector('.acctab input')) renderAccountTabs();
      try { liveActivity = ''; } catch {}
      if (typeof liveWidgetRefresh === 'function') liveWidgetRefresh();
      return autoAvatars.get(name);
    }
  } catch {}
  return null;
}
window.__poruchAvatar = {
  known: () => Object.fromEntries(autoAvatars),
  srcFor: n => museAvatarSrc(n),
  detectFor: (name, accountId) => detectMuseAvatar(accountViews.get(accountId || activeAccountId), accountId || activeAccountId, name)
};
function museAnimSrc(name,act){
  name=String(name||'').trim(); const suffix=ANIM_SUFFIX[act]||'idle';
  if(name==='Zero Two') return '../assets/character/zt-anim-'+suffix+'.webp';
  const slug=TEAM_SLUGS[name]; if (slug) return '../assets/team-anim/'+slug+'-'+suffix+'.webp';
  return autoAvatars.get(name) || null; // новий профіль: статичний аватар на всі стани
}
const wokenMuses=new Set(); let liveTransient=null;
function setLiveTransient(name,act,ms){liveTransient={name,act,until:Date.now()+(ms||3500)}; try{liveActivity=''}catch{} if(typeof liveWidgetRefresh==='function') liveWidgetRefresh();}
function currentMuseName(){const a=accounts.find(x=>x.id===activeAccountId);return a?a.name:'Zero Two'}
function renderAccountTabs() {
  const box = $('accounttabs');
  if (!box) return;
  box.innerHTML = '';
  for (const acc of orderedAccounts()) {
    const isMain = acc.id === mainAccountId;
    const isActive = active === 'muse' && acc.id === activeAccountId;
    const tab = document.createElement('span');
    tab.className = 'acctab' + (active === 'muse' && acc.id === activeAccountId ? ' active' : '') + (isMain ? ' main-tab' : '');
    tab.setAttribute('role', 'tab');
    tab.draggable = true;
    tab.dataset.accountId = acc.id;
    tab.title = (isMain ? '★ ' + t('maintab') + ' · ' : '') + acc.name + (acc.manual ? ' (ручна назва)' : '');
    const avatar = document.createElement('span');
    avatar.className = 'accavatar';
    const avSrc = museAvatarSrc(acc.name);
    if (avSrc) { const im = document.createElement('img'); im.className='accavatarimg'; im.alt=acc.name; im.src=avSrc; avatar.appendChild(im); }
    else avatar.textContent = (acc.name || 'M').trim().charAt(0).toUpperCase();
    tab.appendChild(avatar);
    const label = document.createElement('span');
    label.textContent = acc.name;
    if (isActive) tab.appendChild(label);
    const pending = approvalCounts.get(acc.id) || 0;
    if (pending > 0) {
      const badge = document.createElement('button');
      badge.className = 'accbadge';
      badge.textContent = String(pending);
      badge.title = acc.name + ': ' + pending + ' ' + (pending === 1 ? t('approval') : t('approvals'));
      badge.addEventListener('click', e => { e.stopPropagation(); goToApproval(acc.id); });
      tab.appendChild(badge);
    }
    if (accounts.length > 1 && isActive) {
      const close = document.createElement('button');
      close.className = 'accclose';
      close.textContent = '✕';
      close.title = t('delacc');
      close.setAttribute('aria-label', t('delete') + ' ' + acc.name);
      close.addEventListener('click', e => { e.stopPropagation(); removeAccount(acc); });
      tab.appendChild(close);
    }
    tab.addEventListener('click', () => switchAccount(acc.id));
    tab.addEventListener('dblclick', e => { e.preventDefault(); renameAccount(acc, label); });
    tab.addEventListener('contextmenu', e => { e.preventDefault(); showTabMenu(e, acc, label); });
    // Перетягування вкладок: порядок зберігається в accounts.json.
    tab.addEventListener('dragstart', e => {
      dragAccountId = acc.id;
      tab.classList.add('dragging');
      try { e.dataTransfer.setData('text/plain', acc.id); e.dataTransfer.effectAllowed = 'move'; } catch {}
    });
    tab.addEventListener('dragend', () => { dragAccountId = null; document.querySelectorAll('.acctab').forEach(x => x.classList.remove('dragging','dragover')); });
    tab.addEventListener('dragover', e => { if (dragAccountId && dragAccountId !== acc.id) { e.preventDefault(); tab.classList.add('dragover'); } });
    tab.addEventListener('dragleave', () => tab.classList.remove('dragover'));
    tab.addEventListener('drop', async e => {
      e.preventDefault(); tab.classList.remove('dragover');
      const fromId = dragAccountId || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
      if (!fromId || fromId === acc.id) return;
      const rect = tab.getBoundingClientRect();
      const after = (e.clientX - rect.left) > rect.width / 2;
      await reorderAccounts(fromId, acc.id, after);
    });
    box.appendChild(tab);
  }
  $('accountadd').disabled = accounts.length >= maxAccounts;
  $('accountadd').title = accounts.length >= maxAccounts ? t('maxacc') + ' ' + maxAccounts : t('addacc');
}
async function reorderAccounts(fromId, targetId, after) {
  const ids = accounts.map(a => a.id).filter(id => id !== fromId);
  let idx = ids.indexOf(targetId);
  if (after) idx += 1;
  ids.splice(idx, 0, fromId);
  const r = await window.poruch.accountsReorder(ids);
  accounts = r.accounts; mainAccountId = r.mainId || mainAccountId;
  renderAccountTabs();
  toast(t('order'));
}
function showTabMenu(e, acc, label) {
  const menu = $('tabmenu');
  menu.innerHTML = '';
  const mk = (text, fn) => { const b = document.createElement('button'); b.textContent = text; b.onclick = () => { menu.hidden = true; fn(); }; menu.appendChild(b); };
  if (acc.id !== mainAccountId) mk('★ ' + t('setmain'), async () => {
    const r = await window.poruch.accountsSetMain(acc.id);
    accounts = r.accounts; mainAccountId = r.mainId;
    renderAccountTabs(); toast(t('mainset', { name: acc.name }));
  });
  mk('✏ ' + t('rename'), () => renameAccount(acc, label));
  if (accounts.length > 1) mk('✕ ' + t('delete'), () => removeAccount(acc));
  menu.style.left = Math.min(e.clientX, innerWidth - 210) + 'px';
  menu.style.top = (e.clientY + 6) + 'px';
  menu.hidden = false;
}
document.addEventListener('click', e => { const m = $('tabmenu'); if (m && !m.contains(e.target)) m.hidden = true; });
// --- Бейджі схвалень: детект в адаптері, тут тільки показ і сповіщення ---
async function scanApprovals() {
  for (const [aid, view] of accountViews) {
    detectMuseLanguage(view, aid);
    detectMuseAvatar(view, aid);
    try {
      const n = await view.executeJavaScript(ADAPTER.approvalScript, true);
      const prev = approvalCounts.get(aid) || 0;
      if (typeof n === 'number' && n !== prev) {
        approvalCounts.set(aid, n);
        if (n > prev) {
          const acc = accounts.find(a => a.id === aid);
          if (aid !== activeAccountId) toast('✋ ' + (acc ? acc.name : 'Muse') + ': ' + n + ' ' + (n === 1 ? t('approval') : t('approvals')));
          if (window.poruch.notifyApproval) window.poruch.notifyApproval(aid, acc ? acc.name : 'Muse', n);
        }
        if (!document.querySelector('.acctab input')) renderAccountTabs();
      }
    } catch {}
  }
}
async function goToApproval(accountId) {
  switchAccount(accountId);
  const view = accountViews.get(accountId);
  if (!view) return;
  try {
    await view.executeJavaScript(ADAPTER.highlightApprovalScript, true);
  } catch {}
}
function switchAccount(id) {
  const acc = accounts.find(a => a.id === id) || accounts[0];
  if (!acc) return;
  const wasRabbit = active === 'rabbit';
  active = 'muse';
  document.body.classList.remove('rabbit-active');
  if (wasRabbit && typeof setPanel === 'function') setPanel(window.__panelBeforeRabbit !== false);
  activeAccountId = acc.id;
  const view = ensureAccountView(acc);
  for (const [aid, v] of accountViews) v.hidden = aid !== acc.id;
  rabbitView.hidden = true;
  $('museviews').hidden = false;
  $('accountbar').hidden = false;
  $('tab-muse').classList.add('active');
  $('tab-rabbit').classList.remove('active');
  renderAccountTabs();
  try { $('domain').textContent = new URL(view.getURL() || HOME_URL.muse).hostname; } catch { $('domain').textContent = 'muse.ai'; }
  $('loadfail').hidden = true;
  applyZoom(zooms.muse, false);
  navState();
  window.poruch.accountsSetActive(acc.id);
  if (!wokenMuses.has(acc.name)) { wokenMuses.add(acc.name); if (acc.name!=='Zero Two') liveTransient={name:acc.name,act:'waking',until:Date.now()+3500}; }
  if (typeof liveWidgetRefresh === 'function') { liveActivity=''; liveWidgetRefresh(); }
  const mainView = accountViews.get(mainAccountId);
  if (mainView) detectMuseLanguage(mainView, mainAccountId);
  detectMuseLanguage(view, acc.id);
  detectMuseAvatar(view, acc.id);
  syncLanguageFromMuse();
}
function switchSurface(name) {
  if (name === 'muse') { switchAccount(activeAccountId); return; }
  active = 'rabbit';
  for (const v of accountViews.values()) v.hidden = true;
  rabbitView.hidden = false;
  $('museviews').hidden = true;
  $('accountbar').hidden = true;
  $('tab-muse').classList.remove('active');
  $('tab-rabbit').classList.add('active');
  if (active !== 'rabbit' || !document.body.classList.contains('rabbit-active')) window.__panelBeforeRabbit = window.__poruchPanelOpen !== false;
  document.body.classList.add('rabbit-active');
  const la = $('liveanim'); if (la) la.removeAttribute('src');
  renderAccountTabs();
  try { $('domain').textContent = new URL(rabbitView.getURL() || HOME_URL.rabbit).hostname; } catch { $('domain').textContent = 'os3.rabbit.tech'; }
  $('loadfail').hidden = true;
  applyZoom(zooms.rabbit, false);
  navState();
}
async function addAccount() {
  const r = await window.poruch.accountsAdd();
  accounts = r.accounts; maxAccounts = r.max || 7; mainAccountId = r.mainId || mainAccountId;
  if (!r.ok) { toast('Максимум ' + maxAccounts + ' акаунтів Muse.'); renderAccountTabs(); return; }
  switchAccount(r.account.id);
  toast('Нова вкладка «' + r.account.name + '»: залогінься у свій Muse — вкладка сама стане з його іменем. Подвійний клік — ручна назва.');
}
async function removeAccount(acc) {
  if (!confirm('Видалити акаунт «' + acc.name + '» і стерти його сесію в Поруч? Сам акаунт Muse не видаляється, тільки логін у цій обгортці.')) return;
  const r = await window.poruch.accountsRemove(acc.id);
  if (!r.ok) { toast(r.error === 'last' ? 'Останній акаунт видалити не можна.' : 'Не вдалося видалити акаунт.'); return; }
  const view = accountViews.get(acc.id);
  if (view) { view.remove(); accountViews.delete(acc.id); }
  accounts = r.accounts; maxAccounts = r.max || 7; mainAccountId = r.mainId || mainAccountId;
  if (active === 'muse') switchAccount(r.activeId); else renderAccountTabs();
  toast('Акаунт «' + acc.name + '» видалено, сесію стерто.');
}
function renameAccount(acc, label) {
  if (!label.isConnected) { const tab = document.querySelector('.acctab[data-account-id="' + acc.id + '"]'); if (tab) tab.appendChild(label); }
  const input = document.createElement('input');
  input.value = acc.name;
  input.maxLength = 40;
  label.replaceWith(input);
  input.focus(); input.select();
  let done = false;
  const finish = async save => {
    if (done) return; done = true;
    if (save && input.value.trim() && input.value.trim() !== acc.name) {
      const r = await window.poruch.accountsRename(acc.id, input.value.trim());
      accounts = r.accounts;
      toast('Вкладку перейменовано на «' + input.value.trim() + '».');
    }
    renderAccountTabs();
  };
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', e => e.stopPropagation());
  input.addEventListener('dblclick', e => e.stopPropagation());
}
async function initAccounts() {
  const r = await window.poruch.accountsList();
  accounts = r.accounts; maxAccounts = r.max || 7; mainAccountId = r.mainId || (accounts[0] && accounts[0].id);
  // Створюємо webview усіх акаунтів одразу (приховані): усі лишаються
  // залогінені одночасно, а автоназва вкладки оновлюється без відкриття.
  for (const acc of accounts) ensureAccountView(acc);
  switchAccount(r.activeId);
  setInterval(() => { for (const [aid, v] of accountViews) detectMuseName(v, aid); }, 5000);
  setTimeout(() => { for (const [aid, v] of accountViews) detectMuseLanguage(v, aid); }, 2500);
  setTimeout(scanApprovals, 6000);
  setInterval(scanApprovals, 5000);
}
// Перекидання одним кліком: виділений текст копіюється рідною командою
// редагування (без читання сторінки), перемикаємо поверхню і вставляємо
// після кліку в поле повідомлення. Відправляє людина сама.
async function transfer() {
  const src = activeView();
  try { src.focus(); src.copy(); } catch {}
  await new Promise(r => setTimeout(r, 220));
  let text = await window.poruch.clipboardRead();
  if (!text || !text.trim()) { toast('Спершу виділи текст, який перекинути.'); return; }
  if (settings && settings.transferPrefix) text = (active === 'rabbit' ? 'З Rabbit:\n\n' : 'З Muse:\n\n') + text;
  await window.poruch.clipboardWrite(text);
  if (active === 'rabbit') switchAccount(activeAccountId); else switchSurface('rabbit');
  armPaste = activeView();
  toast('Клікни в поле повідомлення — вставлю текст. Перевір і відправ сам.');
}

// ---------- Запис розмови у відео ----------
let recorder = null;
let recordTracks = [];
let recordStarted = 0;
let recordTimer = null;
let chunkQueue = Promise.resolve();
let recording = false;
async function toggleRecord() {
  if (recording) {
    recording = false;
    clearInterval(recordTimer);
    $('recbtn').textContent = '⏺ Запис';
    $('recbtn').classList.remove('recording');
    toast('Збираю відео…');
    const saved = await window.poruch.recordStop();
    window.poruch.diagLog('record saved ' + JSON.stringify(saved));
    toast(saved && saved.mp4 ? 'Готово: ' + saved.mp4 : 'Запис не зберігся');
    return;
  }
  try {
    window.poruch.diagLog('record click v3 frames');
    const view = document.querySelector('webview:not([hidden])'); const r = view ? view.getBoundingClientRect() : null; await window.poruch.recordStart(r ? { x: r.x, y: r.y, width: r.width, height: r.height, winW: innerWidth, winH: innerHeight } : null);
    recording = true;
    recordStarted = Date.now();
    $('recbtn').classList.add('recording');
    recordTimer = setInterval(() => {
      const sec = Math.floor((Date.now() - recordStarted) / 1000);
      $('recbtn').textContent = '⏹ ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
    }, 500);
    toast('Запис іде: вікно й мікрофон.');
  } catch (err) {
    window.poruch.diagLog('record failed: ' + err.name + ' ' + err.message);
    toast('Запис не стартував: ' + err.message);
  }
}
if (!isMini) $('recbtn').addEventListener('click', toggleRecord);

if (!isMini) {
  attachViewEvents(rabbitView);
  $('tab-muse').addEventListener('click', () => switchSurface('muse'));
  $('tab-rabbit').addEventListener('click', () => switchSurface('rabbit'));
  $('accountadd').addEventListener('click', addAccount);
  $('navback').addEventListener('click', () => activeView() && activeView().goBack());
  $('navforward').addEventListener('click', () => activeView() && activeView().goForward());
  $('navhome').addEventListener('click', () => activeView() && activeView().loadURL(HOME_URL[active]));
  $('reload').addEventListener('click', () => activeView() && activeView().reload());
  $('retry').addEventListener('click', () => { $('loadfail').hidden = true; const v = activeView(); if (v) { v.hidden = false; v.loadURL(HOME_URL[active]); } });
  $('inbrowser').addEventListener('click', () => window.poruch.openExternal((activeView() && activeView().getURL()) || HOME_URL[active]));
  $('failbrowser').addEventListener('click', () => window.poruch.openExternal(HOME_URL[active]));
}

// Масштаб окремий для кожної поверхні.
function applyZoom(z, save = true) {
  if (typeof z === 'number') zooms[active] = Math.min(2.5, Math.max(0.5, z));
  $('zoomlabel').textContent = Math.round(zooms[active] * 100) + '%';
  try { const v = activeView(); if (v) v.setZoomFactor(zooms[active]); } catch {}
  if (save && settings) patchSettings(active === 'rabbit' ? { rabbitZoom: zooms.rabbit } : { zoom: zooms.muse });
}
function stepZoom(delta) { applyZoom(Math.round((zooms[active] + delta) * 20) / 20); }
if (!isMini) {
  $('zoomin').addEventListener('click', () => stepZoom(0.1));
  $('zoomout').addEventListener('click', () => stepZoom(-0.1));
  $('zoomlabel').addEventListener('click', () => applyZoom(1));
}


// ---------- Магічна галерея Rabbit ----------
async function refreshGallery() {
  const grid = $('gallerygrid'); if (!grid) return;
  const files = await window.poruch.rabbitImages();
  grid.innerHTML = files.length ? '' : '<p class="hint">Поки порожньо. Завантаж фото з r1 media у вкладці Rabbit.</p>';
  for (const f of files) { const img = document.createElement('img'); img.src = 'file://' + f; img.title = f.split('/').pop(); img.loading = 'lazy'; grid.appendChild(img); }
}
if (!isMini) {
  $('galleryrefresh').addEventListener('click', refreshGallery);
  $('galleryfolder').addEventListener('click', () => window.poruch.rabbitOpenFolder());
  window.poruch.onRabbitDownload(d => { toast(d.state === 'completed' ? 'Фото з магічної галереї збережено.' : 'Завантаження не вдалося.'); refreshGallery(); });
  refreshGallery(); setInterval(refreshGallery, 30000);
}

// ---------- Панелі ----------
const PANELS = ['soulpanel', 'settingspanel', 'helppanel', 'about'];
function showPanel(id) {
  for (const p of PANELS) $(p).hidden = p !== id;
  if (id === 'soulpanel') renderSoul();
}
function hidePanels() { for (const p of PANELS) $(p).hidden = true; }
document.querySelectorAll('.panelclose').forEach(b => b.addEventListener('click', hidePanels));
$('soulbtn').addEventListener('click', () => showPanel('soulpanel'));
$('settingsbtn').addEventListener('click', () => showPanel('settingspanel'));
$('helpbtn').addEventListener('click', () => showPanel('helppanel'));
$('aboutbtn').addEventListener('click', () => showPanel('about'));
$('minibtn').addEventListener('click', async () => toast(await window.poruch.toggleMini() ? 'Міні-вікно поверх інших відкрито.' : 'Міні-вікно закрито.'));
window.poruch.onOpenSoul(() => showPanel('soulpanel'));
window.poruch.onOpenSettings(() => showPanel('settingspanel'));
window.poruch.onOpenAbout(() => showPanel('about'));

async function renderSoulMini() {
  const { state, chapters, chapterIndex, lastEntry } = await window.poruch.soulGet();
  $('soulmini').textContent = `Глава: ${chapters[chapterIndex].title} · разом днів: ${state.daysTogether} · записів: ${state.entries}`;
  $('lastentry').textContent = lastEntry ? 'Останній запис: «' + lastEntry.text + '»' : '';
}
async function renderSoul() {
  const { state, chapters, chapterIndex, journal } = await window.poruch.soulGet();
  $('chapters').innerHTML = chapters.map((c, i) =>
    `<li class="${i === chapterIndex ? 'current' : i < chapterIndex ? 'done' : ''}">${esc(c.title)} — <span class="hint">${esc(c.hint)}</span></li>`).join('');
  $('soulmeta').textContent = `Разом днів: ${state.daysTogether} · сесій оболонки: ${state.sessions} · записів у журналі: ${state.entries}`;
  const names = { session_started: 'оболонку відкрито', entry_added: 'запис', character_tapped: 'торкнулись персонажа', soul_exported: 'душу експортовано', soul_imported: 'душу імпортовано' };
  $('journal').innerHTML = journal.map(e => {
    const when = new Date(e.ts).toLocaleString('uk-UA');
    const what = e.type === 'entry_added' ? `«${esc(e.text)}»` : (names[e.type] || esc(e.type));
    return `<li><time>${when}</time>${what}</li>`;
  }).join('') || '<li>Поки порожньо.</li>';
  renderSoulMini();
}
$('entryform').addEventListener('submit', async e => {
  e.preventDefault();
  const text = $('entrytext').value.trim();
  if (!text) return;
  $('entrytext').value = '';
  await window.poruch.soulAddEntry(text);
  await renderSoul();
});
$('soulexport').addEventListener('click', async () => {
  const r = await window.poruch.soulExport();
  $('soulmsg').textContent = r.ok ? 'Експортовано: ' + r.path : 'Експорт скасовано.';
});
$('soulimport').addEventListener('click', async () => {
  const r = await window.poruch.soulImport();
  $('soulmsg').textContent = r.ok ? `Імпортовано нових подій: ${r.added}. Старий журнал збережено копією поруч.` : (r.error || 'Імпорт скасовано.');
  if (r.ok) renderSoul();
});
$('soulfolder').addEventListener('click', () => window.poruch.soulOpenFolder());
$('souldelete').addEventListener('click', async () => {
  if (!confirm('Стерти журнал душі? Копія лишиться поруч у папці душі.')) return;
  const r = await window.poruch.soulDelete();
  $('soulmsg').textContent = 'Журнал стерто. Копія: ' + r.backup;
  renderSoul();
});

// ---------- Налаштування ----------
$('set-name').addEventListener('change', e => patchSettings({ characterName: e.target.value }));
$('set-about').addEventListener('change', e => patchSettings({ characterAbout: e.target.value }));
$('set-mood').addEventListener('change', e => patchSettings({ mood: e.target.value }));
$('set-dockwidth').addEventListener('input', e => {
  $('set-dockwidth-val').textContent = e.target.value;
  document.documentElement.style.setProperty('--dock-width', e.target.value + 'px');
});
$('set-dockwidth').addEventListener('change', e => patchSettings({ dockWidth: Number(e.target.value) }));
$('set-animations').addEventListener('change', e => patchSettings({ animations: e.target.checked }));
$('set-compact')?.addEventListener('change', e => patchSettings({ compact: e.target.checked }));
$('set-notifications').addEventListener('change', e => patchSettings({ notifications: e.target.checked }));
$('set-ontop').addEventListener('change', e => patchSettings({ alwaysOnTop: e.target.checked }));
$('set-autostart').addEventListener('change', e => patchSettings({ autostart: e.target.checked }));
$('set-starthidden').addEventListener('change', e => patchSettings({ startHidden: e.target.checked }));
$('set-transferprefix')?.addEventListener('change', e => patchSettings({ transferPrefix: e.target.checked }));
$('clearsession').addEventListener('click', async () => {
  const acc = accounts.find(a => a.id === activeAccountId);
  if (!confirm('Вийти з акаунта «' + (acc ? acc.name : 'Muse') + '» в цій обгортці і стерти його сесію? Інші вкладки не чіпаються.')) return;
  await window.poruch.clearSession(activeAccountId);
  $('settingsmsg').textContent = 'Сесію цієї вкладки стерто. Сторінка перезавантажується.';
  const v = accountViews.get(activeAccountId);
  if (!isMini && v) v.loadURL('https://muse.ai');
});

// ---------- Док: ширина й згортання ----------
$('docktoggle').addEventListener('click', () => setPanel(!panelOpen));
if ($('dockhidebtn')) $('dockhidebtn').addEventListener('click', () => setPanel(false));
// Слайсер: клік ховає/розгортає панель (у схованому стані лишається біля
// правого краю), перетягування видимої панелі міняє її ширину.
let slicerDown = null;
$('dockhandle').addEventListener('mousedown', e => {
  slicerDown = { x: e.clientX, moved: false };
  e.preventDefault();
});
document.addEventListener('mousemove', e => {
  if (!slicerDown) return;
  if (Math.abs(e.clientX - slicerDown.x) > 4) slicerDown.moved = true;
  if (!slicerDown.moved || !panelOpen) return;
  $('dockhandle').classList.add('dragging');
  const w = Math.min(460, Math.max(220, window.innerWidth - e.clientX - 48 - 8)); // мінус рейка 48px і пів слайсера: панель у розкладці (2.4.8)
  document.documentElement.style.setProperty('--dock-width', w + 'px');
  $('set-dockwidth').value = w; $('set-dockwidth-val').textContent = w;
});
document.addEventListener('mouseup', () => {
  if (!slicerDown) return;
  const wasDrag = slicerDown.moved && panelOpen;
  slicerDown = null;
  $('dockhandle').classList.remove('dragging');
  if (wasDrag) patchSettings({ dockWidth: Number($('set-dockwidth').value) });
  else setPanel(!panelOpen);
});
// Клавіатурний клік по кнопці-слайсеру (миша обробляється вище, щоб не було подвійного перемикання)
$('dockslicer').addEventListener('click', e => {
  if (e.detail === 0) setPanel(!panelOpen);
});

// ---------- Вікно й клавіші ----------
$('winmin').addEventListener('click', () => window.poruch.winMinimize());
$('winmax').addEventListener('click', () => window.poruch.winMaximizeToggle());
$('winfull').addEventListener('click', () => window.poruch.winFullscreenToggle());
$('winclose').addEventListener('click', () => window.poruch.winClose());
$('titlebar').addEventListener('dblclick', e => {
  if (e.target === $('titlebar') || e.target === $('apptitle')) window.poruch.winMaximizeToggle();
});
window.poruch.onWindowState(st => {
  $('winmax').textContent = st.maximized ? '❐' : '▢';
  $('winfull').textContent = st.fullScreen ? '🗗' : '⛶';
});
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.key === '.') { e.preventDefault(); $('soulpanel').hidden ? showPanel('soulpanel') : hidePanels(); }
  if (e.ctrlKey && e.key === ',') { e.preventDefault(); $('settingspanel').hidden ? showPanel('settingspanel') : hidePanels(); }
  if (e.ctrlKey && e.key === '\\') { e.preventDefault(); setPanel(!panelOpen); }
  if (e.key === 'Escape') { hidePanels(); setPanel(false); closePalette(); }
  if (!isMini && e.key === 'F9') { e.preventDefault(); toggleRecord(); }
  if (e.key === 'F11') { e.preventDefault(); window.poruch.winFullscreenToggle(); }
  if (!isMini && e.ctrlKey && (e.key === '+' || e.key === '=')) { e.preventDefault(); stepZoom(0.1); }
  if (!isMini && e.ctrlKey && e.key === '-') { e.preventDefault(); stepZoom(-0.1); }
  if (!isMini && e.ctrlKey && e.key === '0') { e.preventDefault(); applyZoom(1.25); }
  if (!isMini && e.ctrlKey && /^[1-7]$/.test(e.key)) { const acc = orderedAccounts()[Number(e.key) - 1]; if (acc) { e.preventDefault(); switchAccount(acc.id); } }
  if (!isMini && e.ctrlKey && e.key === 'Tab') { e.preventDefault(); const list = orderedAccounts(); if (list.length) { const i = list.findIndex(a => a.id === activeAccountId); switchAccount(list[(i + (e.shiftKey ? -1 : 1) + list.length) % list.length].id); } }
  if (!isMini && e.ctrlKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); openPalette(); }
  if (!isMini && e.ctrlKey && (e.key === 't' || e.key === 'T')) { e.preventDefault(); addAccount(); }
});

// ---------- Старт ----------
(async () => {
  initLanguageSelects();
  if (!isMini) await initAccounts();
  applySettings(await window.poruch.settingsGet());
  applyLanguage((settings && settings.language) || 'uk');
  $('abouttitle').textContent = 'Poruch ' + await window.poruch.version();
  renderSoulMini();
})();

document.addEventListener('keydown', e => {
  const view = document.querySelector('webview:not([hidden])');
  if (!view) return;
  const map = { PageDown: 'window.scrollBy(0, innerHeight*0.9)', PageUp: 'window.scrollBy(0, -innerHeight*0.9)', End: 'window.scrollTo(0, document.body.scrollHeight)', Home: 'window.scrollTo(0,0)' };
  if (map[e.key] && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); view.executeJavaScript(map[e.key]).catch(()=>{}); }
});

// ---------- Поруч 2.0 ----------
async function dashRefresh(){try{const s=await window.poruch.dashStatus();$('dashstatus').innerHTML=[['CPU',s.cpu],['RAM',s.ram],['Диск',s.disk],['Батарея',s.battery.level+' '+s.battery.status],['IP',s.ip],['Аптайм',s.uptime]].map(x=>'<div><b>'+x[0]+'</b><br>'+esc(x[1])+'</div>').join('');const f=await window.poruch.filesList();$('filelist').innerHTML=[...f.inbox.map(x=>'📥 '+x.name),...f.outbox.map(x=>'📤 '+x.name)].slice(0,8).map(x=>'<li>'+esc(x)+'</li>').join('')||'<li>порожньо</li>'}catch(e){$('dashstatus').textContent='помилка: '+e.message}}
async function tasksRefresh(){try{const t=await window.poruch.tasksList();$('tasklist').innerHTML=t.map(x=>'<li><input type="checkbox" data-task="'+x.id+'" '+(x.done?'checked':'')+'><span class="'+(x.done?'done':'')+'">'+esc(x.text)+'</span><button data-deltask="'+x.id+'">✕</button></li>').join('')||'<li class="hint">Задач нема. Відпочивай, Darling.</li>';document.querySelectorAll('[data-task]').forEach(c=>c.onchange=async()=>{await window.poruch.tasksToggle(+c.dataset.task);tasksRefresh()});document.querySelectorAll('[data-deltask]').forEach(b=>b.onclick=async()=>{await window.poruch.tasksDelete(+b.dataset.deltask);tasksRefresh()})}catch(e){}}
if(!isMini&&$('dash2')){dashRefresh();tasksRefresh();setInterval(dashRefresh,5000);
$('taskform').onsubmit=async e=>{e.preventDefault();const v=$('tasktext').value.trim();if(!v)return;$('tasktext').value='';await window.poruch.tasksAdd(v);tasksRefresh();toast('Задачу додано')};
document.querySelectorAll('[data-quick]').forEach(b=>b.onclick=async()=>{const r=await window.poruch.quickLaunch(b.dataset.quick);toast(r&&r.ok===false?r.error:'Запускаю…')});
document.querySelectorAll('[data-files]').forEach(b=>b.onclick=()=>window.poruch.filesOpen(b.dataset.files));
$('voicesay').onclick=()=>window.poruch.voiceSay('attention');$('voicetask').onclick=()=>window.poruch.voiceSay('task-done');
$('notifytest').onclick=async()=>{await window.poruch.notifyTest();toast('Сповіщення надіслано')};}

// ---------- Поруч 2.1: вкладки, диктування, Wyze, геймпад, drop, сповіщення ----------
if(!isMini&&$('docktabs')){
  const showTab=t=>{
    document.querySelectorAll('.dtab').forEach(b=>b.classList.toggle('active',b.dataset.tab===t));
    document.querySelectorAll('.tabpage').forEach(p=>p.hidden=p.id!=='page-'+t);
    if (settings && settings.dockTab !== t) patchSettings({ dockTab: t });
    if(t==='notify')window.poruch.notifyRead().then(notifyRefresh);
    if(t==='tasks')tasksRefresh();
    if(t==='files')dashRefresh();
    if(t==='apps')appsRefresh();
  };
  window.__poruchShowTab = showTab;
  document.querySelectorAll('.dtab').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));
  document.querySelectorAll('[data-goto]').forEach(b=>b.onclick=()=>showTab(b.dataset.goto));
  window.poruch.settingsGet().then(s=>showTab((s&&s.dockTab)||localStorage.getItem('poruch-tab')||'home'));
  // Магічна галерея Rabbit переїхала з низу панелі у Файли.
  const gal = $('rabbitgallery'); if (gal && $('page-files')) $('page-files').appendChild(gal);
  // notifications center
  async function notifyRefresh(){
    try{const n=await window.poruch.notifyList();
      const unread=n.filter(x=>!x.read).length;
      $('notifybadge').hidden=!unread;$('notifybadge').textContent=unread;
      $('notifylist').innerHTML=n.map(x=>'<li class="'+(x.read?'':'unread')+'"><time>'+esc(new Date(x.ts).toLocaleString('uk-UA'))+'</time><b>'+esc(x.title)+'</b><br>'+esc(x.body)+'</li>').join('')||'<li class="hint">Порожньо. Тиша, Darling.</li>';
    }catch(e){}
  }
  window.poruch.onNotify(()=>notifyRefresh());
  $('notifyclear').onclick=async()=>{await window.poruch.notifyClear();notifyRefresh();toast('Сповіщення очищено')};
  notifyRefresh();
  // task sync + helpers
  window.poruch.onTasksChanged(()=>{tasksRefresh();toast('Задачі синхронізовано')});
  $('taskscopy').onclick=async()=>{const t=await window.poruch.tasksList();
    await window.poruch.clipboardWrite(t.map(x=>(x.done?'[x] ':'[ ] ')+x.text).join('\n'));toast('Список скопійовано')};
  $('tasksclear').onclick=async()=>{const t=await window.poruch.tasksList();
    for(const x of t.filter(a=>a.done))await window.poruch.tasksDelete(x.id);tasksRefresh()};
  // dictation with local Whisper
  let recorder=null,chunks=[];
  $('dictlang').onchange=e=>patchSettings({whisperLang:e.target.value});
  window.poruch.settingsGet().then(s=>{if(s.whisperLang!==undefined)$('dictlang').value=s.whisperLang;
    document.body.classList.toggle('compact',!!s.compact)});
  $('dictbtn').onclick=async()=>{
    if(recorder&&recorder.state==='recording'){recorder.stop();return}
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      chunks=[];recorder=new MediaRecorder(stream);
      recorder.ondataavailable=e=>chunks.push(e.data);
      recorder.onstop=async()=>{
        stream.getTracks().forEach(t=>t.stop());
        $('dictbtn').classList.remove('recording');$('dictbtn').textContent='⏺ Записати голос';
        $('dictstatus').textContent='Whisper думає локально…';
        const buf=await new Blob(chunks,{type:recorder.mimeType}).arrayBuffer();
        const r=await window.poruch.voiceTranscribe(buf,$('dictlang').value);
        if(r.ok){$('dicttext').value=r.text;$('dictstatus').textContent='Готово. Копіюй у чат або кинь у задачі.'}
        else $('dictstatus').textContent='Помилка: '+r.error;
      };
      recorder.start();
      $('dictbtn').classList.add('recording');$('dictbtn').textContent='⏹ Стоп';
      $('dictstatus').textContent='Слухаю… говори, Darling.';
    }catch(e){$('dictstatus').textContent='Мікрофон недоступний: '+e.message}
  };
  $('dictcopy').onclick=async()=>{await window.poruch.clipboardWrite($('dicttext').value);toast('Текст скопійовано')};
  $('dicttask').onclick=async()=>{const v=$('dicttext').value.trim();if(!v)return;
    await window.poruch.tasksAdd(v.slice(0,200));tasksRefresh();toast('Додано в задачі')};
  // Wyze snapshot
  async function wyze(cam){
    $('wyzestatus').textContent='Беру кадр з камери…';
    const r=await window.poruch.wyzeSnapshot(cam);
    if(r.ok){$('wyzeshot').src=r.data;$('wyzeshot').hidden=false;
      $('wyzestatus').textContent='Знімок '+r.ts+' · '+r.path}
    else $('wyzestatus').textContent=r.error;
  }
  $('wyzebtn').onclick=()=>wyze('front');
  $('wyzeback').onclick=()=>wyze('back');
  // gamepad status: system + browser API buttons
  async function padRefresh(){
    let txt='Геймпад не підключено';
    try{const s=await window.poruch.gamepadStatus();
      if(s.connected)txt='✅ '+s.name+' підключено';
    }catch(e){}
    const pads=navigator.getGamepads?[...navigator.getGamepads()].filter(Boolean):[];
    if(pads.length){const p=pads[0];
      const pressed=p.buttons.map((b,i)=>b.pressed?i:null).filter(x=>x!==null);
      txt='✅ '+p.id.slice(0,44)+(pressed.length?' · кнопки: '+pressed.join(','):' · готова до гри');
    }
    $('padstatus').textContent=txt;$('padstatus2').textContent=txt;
  }
  padRefresh();setInterval(padRefresh,2000);
  window.addEventListener('gamepadconnected',padRefresh);
  // file drop
  const dz=$('dropzone');
  ['dragenter','dragover'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add('over')}));
  ['dragleave','drop'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove('over')}));
  dz.addEventListener('drop',async e=>{
    const paths=[...e.dataTransfer.files].map(f=>window.poruch.getPathForFile(f)).filter(Boolean);
    if(!paths.length){$('dropresult').textContent='Не вдалося отримати шляхи файлів.';return}
    $('dropresult').textContent='Обробляю '+paths.length+' файл(и)…';
    const res=await window.poruch.filesDrop(paths);
    $('dropresult').innerHTML=res.map(r=>r.error
      ?'❌ '+esc(r.name)+': '+esc(r.error)
      :'✅ <b>'+esc(r.name)+'</b> · '+esc(r.info)+(r.text?'<br>'+esc(r.text.slice(0,300)):'')).join('<br>');
    dashRefresh();
  });
}


// ---------- Поруч 2.3: додатки (+ ТЗ у 2.3.2) ----------
let tzEditorApp = null;
function specMessage(app, tz) {
  return 'Zero Two, створи додаток «Поруч» за ТЗ нижче.\n\n' +
    'Назва: ' + app.icon + ' ' + app.name + '\n' +
    'Папка додатка: ' + app.path + '/\n' +
    'Файли: index.html + manifest.json (ТЗ також лежить у TZ.md у цій папці)\n\n' +
    'ТЗ:\n' + tz.trim() + '\n\n' +
    'Створи або онови додаток у цій папці за ТЗ, перевір його і повідом результат. Нічого не публікуй.';
}
// Вставка повідомлення в чат головної золотої вкладки й відправка.
// Чернетка, яка вже стояла в полі вводу, зберігається й повертається назад.
async function sendToMainTab(text) {
  const mainId = mainAccountId || (accounts[0] && accounts[0].id);
  if (!mainId) return { ok: false, error: 'no-main' };
  switchAccount(mainId);
  const view = accountViews.get(mainId);
  if (!view) return { ok: false, error: 'no-view' };
  await new Promise(r => setTimeout(r, 600));
  const script = ADAPTER.sendMessageScript(text);
  try { return await view.executeJavaScript(script, true); }
  catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}
async function createBySpec(app, tzOverride) {
  let tz = tzOverride;
  if (tz == null) {
    const r = await window.poruch.appsTzGet(app.slug);
    tz = r && r.ok ? r.tz : (app.tz || '');
    if (r && r.ok) app = { ...app, name: r.name, icon: r.icon, path: r.path };
  }
  if (!tz || !tz.trim()) { toast(t('specempty')); openTzEditor(app); return { ok: false, error: 'empty' }; }
  const text = specMessage(app, tz);
  const res = await sendToMainTab(text);
  if (res && res.ok) { toast(t('specsent')); return res; }
  try { await window.poruch.clipboardWrite(text); } catch {}
  toast(t('speccopied'));
  return res || { ok: false };
}
async function openTzEditor(app) {
  const r = await window.poruch.appsTzGet(app.slug);
  tzEditorApp = r && r.ok ? { ...app, name: r.name, icon: r.icon, path: r.path } : app;
  $('tzeditortitle').textContent = '📋 ' + t('specfor') + ': ' + tzEditorApp.icon + ' ' + tzEditorApp.name;
  $('tzeditortext').value = r && r.ok ? (r.tz || '') : (app.tz || '');
  $('tzeditor').hidden = false;
  $('tzeditortext').focus();
}
async function appsRefresh() {
  const list = $('applist'); if (!list || isMini) return;
  try {
    const r = await window.poruch.appsList();
    if ($('appsdir')) $('appsdir').textContent = r.dir.replace(/^\/home\/[^/]+/, '~');
    list.innerHTML = r.apps.length ? '' : '<li class="hint">' + esc(t('noapps')) + '</li>';
    for (const app of r.apps) {
      const li = document.createElement('li');
      const nm = document.createElement('span'); nm.className = 'appname';
      nm.textContent = app.icon + ' ' + app.name + (app.hasTz ? ' 📋' : '');
      const open = document.createElement('button'); open.textContent = t('open');
      open.disabled = !app.hasIndex;
      open.onclick = () => {
        $('appviewwrap').hidden = false;
        $('appviewtitle').textContent = app.icon + ' ' + app.name;
        $('appview').src = 'file://' + app.index;
      };
      const spec = document.createElement('button'); spec.textContent = '📋 ' + t('spec');
      spec.title = t('specfor') + ': ' + app.name;
      spec.onclick = () => openTzEditor(app);
      const build = document.createElement('button'); build.textContent = '⚡ ' + t('createbyspec');
      build.onclick = () => createBySpec(app);
      const del = document.createElement('button'); del.textContent = '✕'; del.title = t('delapp');
      del.onclick = async () => {
        if (!confirm(t('confirmdelapp', { name: app.name }))) return;
        await window.poruch.appsDelete(app.slug);
        $('appviewwrap').hidden = true;
        if (tzEditorApp && tzEditorApp.slug === app.slug) { $('tzeditor').hidden = true; tzEditorApp = null; }
        toast(t('deleted'));
        appsRefresh();
      };
      li.append(nm, open, spec, build, del);
      list.appendChild(li);
    }
  } catch (e) { list.innerHTML = '<li class="hint">' + esc(e.message) + '</li>'; }
}
async function createAppFromForm(buildAfter) {
  const name = $('appname').value.trim();
  if (!name) { $('appname').focus(); return null; }
  const tz = $('apptz') ? $('apptz').value : '';
  if (buildAfter && !tz.trim()) { toast(t('specempty')); $('apptz').focus(); return null; }
  const r = await window.poruch.appsCreate(name, $('appicon').value.trim() || '🧩', tz);
  if (!r.ok) return null;
  const app = (r.apps || []).find(a => a.slug === r.slug) ||
    { slug: r.slug, name, icon: $('appicon').value.trim() || '🧩', path: r.path, tz };
  $('appname').value = ''; if ($('apptz')) $('apptz').value = '';
  toast(t('created'));
  await appsRefresh();
  if (buildAfter) await createBySpec(app, tz);
  return app;
}
if (!isMini && $('appform')) {
  $('appform').onsubmit = async e => { e.preventDefault(); await createAppFromForm(false); };
  if ($('appcreatebyspec')) $('appcreatebyspec').onclick = () => createAppFromForm(true);
  if ($('tzeditorclose')) $('tzeditorclose').onclick = () => { $('tzeditor').hidden = true; tzEditorApp = null; };
  if ($('tzeditorsave')) $('tzeditorsave').onclick = async () => {
    if (!tzEditorApp) return;
    await window.poruch.appsTzSet(tzEditorApp.slug, $('tzeditortext').value);
    toast(t('specsaved')); appsRefresh();
  };
  if ($('tzeditorcreate')) $('tzeditorcreate').onclick = async () => {
    if (!tzEditorApp) return;
    const tz = $('tzeditortext').value;
    await window.poruch.appsTzSet(tzEditorApp.slug, tz);
    await createBySpec(tzEditorApp, tz);
  };
  $('appsrefresh').onclick = appsRefresh;
  $('appsfolderbtn').onclick = () => window.poruch.appsOpenFolder();
  $('appviewclose').onclick = () => { document.body.classList.remove('app-open'); $('appviewwrap').hidden = true; $('appview').src = 'about:blank'; };
  appsRefresh();
}


// ---------- Поруч 2.4: рейка, віджет персонажа, Ctrl+K, сповіщення ----------
let panelOpen = true;
let panelTab = 'home';
function setPanel(open, tab) {
  panelOpen = !!open; window.__poruchPanelOpen = panelOpen;
  if (tab) panelTab = tab;
  const dock = $('dock');
  if (dock) dock.classList.toggle('hidden', !panelOpen && !isMini);
  document.querySelectorAll('.railbtn').forEach(b =>
    b.classList.toggle('active', panelOpen && b.id === 'railtoggle'));
  if (panelOpen && window.__poruchShowTab) window.__poruchShowTab(panelTab);
  updateSlicer();
}
if ($('railtoggle')) $('railtoggle').addEventListener('click', () => { setPanel(!panelOpen); if (panelOpen) awardInteraction('panel'); });
if ($('railsettings')) $('railsettings').addEventListener('click', () => { const p=$('settingspanel'); if(p) p.hidden=false; });
setPanel(true);
if ($('accounttabs')) $('accounttabs').addEventListener('click', () => awardInteraction('tab'));
if ($('set-autostart2')) $('set-autostart2').addEventListener('change', e => patchSettings({ autostart: e.target.checked }));
if (window.poruch.onOpenAccount) window.poruch.onOpenAccount(id => goToApproval(id));

// Живий віджет: тільки показ стану з ~/.config/muse-live-widget/,
// анімація за activity, рівень/XP/задачі без нарахування.
const LIVE_ANIMS = {
  idle: 'zt-anim-idle.webp', working: 'zt-anim-working.webp',
  making: 'zt-anim-making_something.webp', waiting: 'zt-anim-waiting_for_subagents.webp',
  waking: 'zt-anim-waking.webp', levelup: 'zt-anim-milestone_level_up.webp'
};
let liveActivity = '';
async function liveWidgetRefresh() {
  if (isMini || active === 'rabbit' || !$('livewidget') || !window.poruch.widgetGet) return;
  try {
    const museName = currentMuseName(); const w = await window.poruch.widgetGet(museName);
    if (!w) return;
    let act;
    if (liveTransient && liveTransient.name===museName && Date.now()<liveTransient.until) act=liveTransient.act;
    else if (Date.now()<liveLevelupUntil) act='levelup';
    else if (museName==='Zero Two') act=LIVE_ANIMS[w.activity] ? w.activity : 'idle';
    else act=(approvalCounts.get(activeAccountId)||0)>0 ? 'working' : 'idle';
    const imgKey = museName + '|' + act;
    if (imgKey !== liveActivity) {
      liveActivity = imgKey;
      const src = museAnimSrc(museName, act) || museAvatarSrc(museName);
      $('liveanim').onerror = () => { const fb=museAnimSrc(museName,'idle')||museAvatarSrc(museName); if(fb && !$('liveanim').src.endsWith(fb.split('/').pop())) $('liveanim').src=fb; };
      if (src) { $('liveanim').style.display=''; $('liveanim').src = src; }
      else { $('liveanim').removeAttribute('src'); $('liveanim').style.display='none'; }
      $('liveanim').alt = museName;
      $('livewidget').dataset.activity = act;
      $('livewidget').dataset.muse = museName;
      $('livewidget').title = museName + ': ' + t('interactxp');
    }
    const s = w.state || {};
    $('livename').textContent = s.museName || museName;
    const xp = Number(s.xp) || 0, next = Number(s.xpNext) || 100;
    $('livelevel').textContent = 'LVL ' + (s.level || 1) + ' · ' + xp + '/' + next + ' XP';
    $('livefill').style.width = Math.min(100, next ? xp / next * 100 : 0) + '%';
    if (!liveBusy) $('livetasks').innerHTML = (Array.isArray(s.tasks) ? s.tasks : []).slice(0, 8)
      .map((x,i) => '<li><button class="livetask" data-i="'+i+'" data-title="'+esc(Array.isArray(x)?x[0]:x)+'" title="' + t('taskdone') + '">✓ ' + esc(Array.isArray(x) ? x[0] : x) +
        (Array.isArray(x) && x[1] ? ' <b>+' + esc(x[1]) + ' XP</b>' : '') + '</button></li>').join('') || '<li class="hint">' + t('notasks') + '</li>';
  } catch {}
}
let liveBusy=false, liveLevelupUntil=0, lastInteractAt=0;
function liveFloat(text){const f=$('livefloat');if(!f)return;f.textContent=text;f.classList.remove('show');void f.offsetWidth;f.classList.add('show')}
async function liveAwardResult(res,suffix){
  if(!res||!res.ok)return;
  if(res.gained>0)liveFloat('+'+res.gained+' XP'+(suffix||''));
  else if(res.capped)liveFloat(t('capreached'));
  if(res.levelUp){liveLevelupUntil=Date.now()+3500;const b=$('livelevelup');if(b)b.hidden=false;{const ls=museAnimSrc(currentMuseName(),'levelup'); if(ls)$('liveanim').src=ls; liveTransient={name:currentMuseName(),act:'levelup',until:Date.now()+3500};}$('livewidget').dataset.activity='levelup';setTimeout(()=>{if(b)b.hidden=true;liveActivity='';liveWidgetRefresh()},3600)}
  await liveWidgetRefresh();
}
async function awardInteraction(kind){
  if(isMini||active==='rabbit'||!window.poruch.widgetInteract)return;
  const now=Date.now(); if(now-lastInteractAt<800)return; lastInteractAt=now;
  try{await liveAwardResult(await window.poruch.widgetInteract(kind, currentMuseName()))}catch{}
}
if (!isMini && $('livewidget')) {
  $('liveanim').addEventListener('click', e => { e.stopPropagation(); awardInteraction('character'); });
  $('livetasks').addEventListener('click', async e => {
    const b=e.target.closest('.livetask'); if(!b||liveBusy)return;
    liveBusy=true; b.disabled=true; setLiveTransient(currentMuseName(),'making',3000);
    try{await liveAwardResult(await window.poruch.widgetCompleteTask(Number(b.dataset.i), b.dataset.title, currentMuseName()))}catch{}
    liveBusy=false; liveWidgetRefresh();
  });
  liveWidgetRefresh();
  setInterval(liveWidgetRefresh, 1000);
}


// XP за голосовий режим: адаптер бачить кнопки активного дзвінка
// у вкладці; кожні накопичені 60 с голосової взаємодії = +10 XP тому Muse
// (стеля 300/день у main). Клік по вкладці/панелі = +0,1 XP (дробові
// накопичуються в main, цілий XP кожні 10 кліків). Розмови й аудіо не читаються.
const voiceSeconds = new Map();
async function voiceTick(simulateName, simulateSeconds) {
  if (!simulateName && active === 'rabbit') return;
  const entries = simulateName ? [[simulateName, null]] : [...accountViews].map(([aid, v]) => [(accounts.find(a => a.id === aid) || {}).name, v]);
  for (const [name, view] of entries) {
    if (!name) continue;
    let active = false;
    if (simulateName) active = true;
    else { try { active = await view.executeJavaScript(ADAPTER.voiceScript, true); } catch {} }
    if (!active) continue;
    const sec = (voiceSeconds.get(name) || 0) + (simulateName ? simulateSeconds : 15);
    if (sec >= 60) {
      voiceSeconds.set(name, sec - 60);
      try {
        const res = await window.poruch.widgetVoiceMinute(name);
        if (name === currentMuseName()) await liveAwardResult(res);
        else if (res && res.gained > 0) liveFloat(name + ' +' + res.gained + ' XP 🎙');
      } catch {}
    } else voiceSeconds.set(name, sec);
  }
}
if (!isMini) { setInterval(() => voiceTick(), 15000); window.__poruchVoiceSimulate = (name, seconds) => voiceTick(name, seconds); }

// XP за текст (2.4.7): адаптер віддає тільки довжини — поля вводу й
// останніх відповідей асистента; текст розмов не читається. Набране:
// приріст довжини композера, +1 XP/100 симв., вставка одним махом —
// максимум 500 симв. за спостереження. Відповідь Muse: приріст довжини
// останньої відповіді (той самий data-message-id, або нова відповідь,
// коли попередня ще у стрічці), +1 XP/500 симв. Спільна стеля 150/день
// у main. Перше спостереження вкладки — тільки база, без нарахування;
// зміна чату (попередньої відповіді нема у стрічці) — теж без нарахування.
// У Rabbit XP неактивний: база скидається, щоб період Rabbit не нарахувався
// після повернення.
const textBaseline = new Map();
async function textTick(simulateName, simulateTyped, simulateReply) {
  if (!simulateName && active === 'rabbit') { textBaseline.clear(); return; }
  const entries = simulateName ? [[simulateName, null]] : [...accountViews].map(([aid, v]) => [(accounts.find(a => a.id === aid) || {}).name, v]);
  for (const [name, view] of entries) {
    if (!name) continue;
    let typed = 0, reply = 0;
    if (simulateName) { typed = simulateTyped || 0; reply = simulateReply || 0; }
    else {
      let obs = null;
      try { obs = await view.executeJavaScript(ADAPTER.textScript, true); } catch {}
      if (!obs) continue;
      const last = (obs.replies || [])[(obs.replies || []).length - 1] || null;
      const prev = (obs.replies || [])[(obs.replies || []).length - 2] || null;
      const base = textBaseline.get(name);
      if (!base) {
        textBaseline.set(name, { composer: obs.composer, replyId: last ? last.id : null, replyLen: last ? last.len : 0 });
        continue;
      }
      if (obs.composer != null && base.composer != null && obs.composer > base.composer)
        typed = Math.min(500, obs.composer - base.composer);
      if (last && base.replyId) {
        if (last.id === base.replyId) reply = Math.max(0, last.len - base.replyLen);
        else if (prev && prev.id === base.replyId) reply = last.len;
      }
      reply = Math.min(reply, 5000);
      textBaseline.set(name, { composer: obs.composer, replyId: last ? last.id : null, replyLen: last ? last.len : 0 });
    }
    if (!typed && !reply) continue;
    try {
      const res = await window.poruch.widgetTextChars(name, typed, reply);
      if (name === currentMuseName() && active !== 'rabbit') await liveAwardResult(res, ' ⌨');
      else if (res && res.gained > 0) liveFloat(name + ' +' + res.gained + ' XP ⌨');
    } catch {}
  }
}
if (!isMini) { setInterval(() => textTick(), 2000); window.__poruchTextSimulate = (name, typed, reply) => textTick(name, typed, reply || 0); window.__poruchTextBaseline = () => Object.fromEntries(textBaseline); }

// Ctrl+K: мінімальний перемикач вкладок і додатків.
let paletteItems = [];
let paletteSel = 0;
async function openPalette() {
  const items = orderedAccounts().map(a => ({
    label: (a.id === mainAccountId ? '★ ' : '') + a.name, kind: 'вкладка',
    run: () => switchAccount(a.id)
  }));
  try {
    const r = await window.poruch.appsList();
    for (const app of (r.apps || [])) items.push({
      label: app.icon + ' ' + app.name, kind: 'додаток',
      run: () => { setPanel(true, 'apps'); document.body.classList.add('app-open'); if (app.hasIndex) {
        $('appviewwrap').hidden = false;
        $('appviewtitle').textContent = app.icon + ' ' + app.name;
        $('appview').src = 'file://' + app.index;
      } }
    });
  } catch {}
  paletteItems = items;
  $('palette').hidden = false;
  $('paletteinput').value = '';
  renderPalette('');
  $('paletteinput').focus();
}
function closePalette() { if ($('palette')) $('palette').hidden = true; }
function renderPalette(q) {
  const list = paletteItems.filter(x => x.label.toLowerCase().includes(q.toLowerCase()));
  paletteSel = Math.min(paletteSel, Math.max(0, list.length - 1));
  $('palettelist').innerHTML = '';
  list.forEach((x, i) => {
    const li = document.createElement('li');
    if (i === paletteSel) li.className = 'sel';
    li.textContent = x.label;
    const k = document.createElement('span'); k.className = 'kind'; k.textContent = x.kind;
    li.appendChild(k);
    li.onclick = () => { closePalette(); x.run(); };
    $('palettelist').appendChild(li);
  });
  $('palettelist').dataset.count = list.length;
}
if ($('paletteinput')) {
  $('paletteinput').addEventListener('input', e => { paletteSel = 0; renderPalette(e.target.value); });
  $('paletteinput').addEventListener('keydown', e => {
    const q = e.target.value.toLowerCase();
    const list = paletteItems.filter(x => x.label.toLowerCase().includes(q));
    if (e.key === 'ArrowDown') { e.preventDefault(); paletteSel = Math.min(paletteSel + 1, list.length - 1); renderPalette(e.target.value); }
    if (e.key === 'ArrowUp') { e.preventDefault(); paletteSel = Math.max(paletteSel - 1, 0); renderPalette(e.target.value); }
    if (e.key === 'Enter' && list[paletteSel]) { e.preventDefault(); closePalette(); list[paletteSel].run(); }
    if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
    e.stopPropagation();
  });
}
