// Poruch — неофіційна спільнотна обгортка для Muse (Linux).
// Принцип: офіційне не чіпаємо, своє будуємо поруч.
// muse.ai відкривається як є у webview; пароль обгортка не бачить.
// Жодного скрейпінгу чатів, впорскування в сторінку чи приватних API.
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, shell, powerMonitor, nativeImage, dialog, Notification, session, net, clipboard, desktopCapturer } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn, execFile } = require('child_process');
// TikTok LIVE: анімація у webview має малюватись і коли вікно перекрите OBS,
// інакше CDP-capture для ефіру зависає (occlusion throttling).
// GPU-процес на цьому ноутбуці (Wayland) падав з ENOMEM і вікно ставало чорним,
// хоча сторінки були завантажені. Програмний рендер стабільний для обгортки.
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

const HOME = os.homedir();
const SOUL_DIR = path.join(HOME, '.local', 'share', 'poruch', 'soul');
const EVENTS = path.join(SOUL_DIR, 'events.jsonl');
const STATE_FILE = path.join(SOUL_DIR, 'state.json');
const CONFIG_DIR = path.join(HOME, '.config', 'poruch');
const SETTINGS_FILE = path.join(CONFIG_DIR, 'settings.json');
const WINDOW_FILE = path.join(CONFIG_DIR, 'window.json');
const AUTOSTART_FILE = path.join(HOME, '.config', 'autostart', 'poruch.desktop');
const WIDGET_STATE = path.join(HOME, 'MuseWork', 'widget-state.json');

const DEFAULT_SETTINGS = {
  characterName: 'Zero Two',
  characterAbout: 'Грайлива, бешкетна, впевнена; гострий язик зовні, глибоко емоційна всередині. Чесна навіть коли незручно. Коли робота горить — точна й без дражніння.',
  mood: '',
  dockWidth: 300,
  dockVisible: true,
  animations: true,
  notifications: true,
  alwaysOnTop: false,
  autostart: false,
  startHidden: false,
  zoom: 1.25,
  rabbitZoom: 1,
  transferPrefix: false,
  whisperLang: 'uk',
  compact: false,
  language: 'uk',
  languageMode: 'auto',
  dockTab: 'home'
};
function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) }; }
  catch { return { ...DEFAULT_SETTINGS }; }
}
let settings = loadSettings();
function saveSettings(patch = {}) {
  settings = { ...settings, ...patch };
  settings.dockWidth = Math.min(460, Math.max(220, Number(settings.dockWidth) || 300));
  settings.zoom = Math.min(2.5, Math.max(0.5, Number(settings.zoom) || 1.25));
  settings.rabbitZoom = Math.min(2.5, Math.max(0.5, Number(settings.rabbitZoom) || 1));
  settings.characterName = String(settings.characterName || 'Zero Two').slice(0, 60);
  settings.characterAbout = String(settings.characterAbout || '').slice(0, 1000);
  settings.mood = String(settings.mood || '').slice(0, 160);
  if (!['uk','en','ru','fr','de','pl','es'].includes(settings.language)) settings.language = 'uk';
  if (!['auto','manual'].includes(settings.languageMode)) settings.languageMode = 'auto';
  if (!['home','apps','system','tasks','files','notify'].includes(settings.dockTab)) settings.dockTab = 'home';
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
  if (win && !win.isDestroyed()) {
    win.setAlwaysOnTop(!!settings.alwaysOnTop);
    win.webContents.send('settings', settings);
  }
  if (miniWin && !miniWin.isDestroyed()) miniWin.webContents.send('settings', settings);
  applyAutostart();
  return settings;
}
function execCommand() {
  if (process.env.APPIMAGE) return process.env.APPIMAGE;
  const unpacked = path.join(HOME, 'MuseWork', 'projects', 'poruch', 'dist', 'linux-unpacked', 'poruch');
  if (fs.existsSync(unpacked)) return unpacked;
  return process.execPath;
}
function applyAutostart() {
  try {
    if (settings.autostart) {
      fs.mkdirSync(path.dirname(AUTOSTART_FILE), { recursive: true });
      fs.writeFileSync(AUTOSTART_FILE,
        '[Desktop Entry]\nType=Application\nName=Poruch\nComment=Вона поруч\nExec=' + execCommand() + '\nTerminal=false\nX-GNOME-Autostart-enabled=true\n');
    } else if (fs.existsSync(AUTOSTART_FILE)) fs.unlinkSync(AUTOSTART_FILE);
  } catch (e) { console.error('autostart:', e.message); }
}

const ALLOWED_HOSTS = [
  'muse.ai', 'www.muse.ai',
  'accounts.meta.com', 'www.meta.com', 'meta.com',
  'www.facebook.com', 'facebook.com', 'm.facebook.com',
  'www.instagram.com', 'instagram.com',
  'auth.meta.com', 'login.meta.com',
  'os3.rabbit.tech', 'rabbit.tech', 'www.rabbit.tech', 'm.rabbit.tech',
  'accounts.google.com', 'login.microsoftonline.com', 'appleid.apple.com'
];
function hostAllowed(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    return ALLOWED_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.' + h));
  } catch { return false; }
}

let win = null;
let miniWin = null;
let liveWin = null;
let tray = null;
let quitting = false;
let lastState = '';

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => showWindow());

// ---------- Душа ----------
function ensureSoul() {
  fs.mkdirSync(SOUL_DIR, { recursive: true });
  if (!fs.existsSync(EVENTS)) fs.writeFileSync(EVENTS, '');
}
function readEvents() {
  ensureSoul();
  return fs.readFileSync(EVENTS, 'utf8').split('\n').filter(Boolean).map(l => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean);
}
function appendEvent(type, data = {}) {
  ensureSoul();
  const ev = { ts: new Date().toISOString(), type, ...data };
  fs.appendFileSync(EVENTS, JSON.stringify(ev) + '\n');
  return ev;
}
const CHAPTERS = [
  { id: 'acquaintance', title: 'Знайомство', hint: 'Знає ім\'я і базові вподобання.' },
  { id: 'voice', title: 'Свій голос', hint: 'Сформувала смаки, жарти і власний тон.' },
  { id: 'habits', title: 'Спільні звички й пам\'ять', hint: 'Є ритуали, спільні проєкти й моменти, які вона пам\'ятає.' },
  { id: 'independence', title: 'Самостійність і власна думка', hint: 'Їй доручають справи без контролю; сперечається і пропонує своє.' },
  { id: 'unique', title: 'Унікальність', hint: 'Її вже не сплутати з жодною іншою Muse.' }
];
function soulState() {
  const events = readEvents();
  const sessions = events.filter(e => e.type === 'session_started').length;
  const entries = events.filter(e => e.type === 'entry_added');
  const first = events.length ? events[0].ts : new Date().toISOString();
  const days = Math.max(1, Math.floor((Date.now() - Date.parse(first)) / 86400000) + 1);
  let chapter = 0;
  if (sessions >= 3 || entries.length >= 1) chapter = 1;
  if (days >= 7 && entries.length >= 3) chapter = 2;
  if (days >= 30 && entries.length >= 10) chapter = 3;
  if (days >= 90 && entries.length >= 30) chapter = 4;
  const state = { soulFormat: 1, firstSeen: first, daysTogether: days, sessions, entries: entries.length, chapter: CHAPTERS[chapter].id };
  ensureSoul();
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  const lastEntry = entries.length ? entries[entries.length - 1] : null;
  return { state, chapters: CHAPTERS, chapterIndex: chapter, journal: events.slice(-80).reverse(), lastEntry };
}
function backupSoul(tag) {
  ensureSoul();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(SOUL_DIR, `events.backup-${tag}-${stamp}.jsonl`);
  fs.copyFileSync(EVENTS, dest);
  return dest;
}

// ---------- Статус ----------
let lastSent = '';
function computeStatus() {
  let state = 'idle';
  let text = '';
  let source = 'оболонка';
  let limits = null;
  let updatedAt = null;
  try {
    const raw = JSON.parse(fs.readFileSync(WIDGET_STATE, 'utf8'));
    updatedAt = fs.statSync(WIDGET_STATE).mtime.toISOString();
    if (raw && typeof raw.state === 'string') {
      state = raw.state;
      text = typeof raw.text === 'string' ? raw.text : '';
      source = 'файл статусу Muse';
    }
    if (raw && raw.limits && typeof raw.limits === 'object') limits = raw.limits;
  } catch { /* файла нема */ }
  const idleSec = powerMonitor.getSystemIdleTime();
  const hour = new Date().getHours();
  if (state === 'idle' && idleSec > 900) { state = 'sleeping'; source = 'оболонка: довга тиша'; }
  else if (state === 'idle' && (hour >= 23 || hour < 6) && idleSec > 300) { state = 'sleeping'; source = 'оболонка: ніч і тиша'; }
  return { state, text, source, idleSec, limits, updatedAt, online: net.isOnline() };
}
function pushStatus() {
  const s = computeStatus();
  if (s.state === 'waiting' && lastState !== 'waiting' && settings.notifications && Notification.isSupported()) {
    if (!win || !win.isFocused()) {
      const n = new Notification({ title: settings.characterName + ' чекає', body: s.text || 'Потрібне твоє рішення.' });
      n.on('click', showWindow);
      n.show();
    }
  }
  lastState = s.state;
  const key = JSON.stringify({ state: s.state, text: s.text, source: s.source, limits: s.limits, online: s.online });
  if (key === lastSent) return;
  lastSent = key;
  for (const w of [win, miniWin]) if (w && !w.isDestroyed()) w.webContents.send('status', s);
  updateTrayMenu(s);
}


// ---------- Акаунти Muse (вкладки, до 7) ----------
// Кожен акаунт = окрема Electron session partition, свій логін muse.ai.
// Перший акаунт лишається на старій partition persist:poruch — наявний
// логін не втрачається. Нові: persist:poruch-account-<id>.
const ACCOUNTS_FILE = path.join(CONFIG_DIR, 'accounts.json');
const MAX_ACCOUNTS = 7;
function loadAccounts() {
  try {
    const raw = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8'));
    if (raw && Array.isArray(raw.accounts) && raw.accounts.length) {
      const accounts = raw.accounts.slice(0, MAX_ACCOUNTS).map(a => ({
        id: String(a.id), name: String(a.name || 'Muse').slice(0, 40),
        partition: String(a.partition), manual: !!a.manual
      }));
      const activeId = accounts.some(a => a.id === raw.activeId) ? raw.activeId : accounts[0].id;
      // Головна вкладка: збережена, або та, що зветься як персонаж (Zero Two), або перша.
      let mainId = accounts.some(a => a.id === raw.mainId) ? raw.mainId : null;
      if (!mainId) { const byName = accounts.find(a => a.name === settings.characterName || a.name.startsWith(settings.characterName + ',')); mainId = byName ? byName.id : accounts[0].id; }
      return { accounts, activeId, mainId };
    }
  } catch {}
  return { accounts: [{ id: 'main', name: 'Muse 1', partition: 'persist:poruch' }], activeId: 'main', mainId: 'main' };
}
let accountsState = loadAccounts();
function saveAccounts() {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(accountsState, null, 2));
  return accountsState;
}
const downloadPartitions = new Set();
function attachDownloads(partition) {
  if (downloadPartitions.has(partition)) return;
  downloadPartitions.add(partition);
  const ses = session.fromPartition(partition);
  ses.on('will-download', (_e, item) => {
    const dir = app.getPath('downloads');
    let dest = path.join(dir, item.getFilename());
    if (fs.existsSync(dest)) {
      const ext = path.extname(dest); const base = dest.slice(0, dest.length - ext.length);
      let i = 1; while (fs.existsSync(`${base} (${i})${ext}`)) i++;
      dest = `${base} (${i})${ext}`;
    }
    item.setSavePath(dest);
    item.once('done', (_ev, state) => {
      if (win && !win.isDestroyed()) win.webContents.send('download', { state, path: dest, name: path.basename(dest) });
      if (state === 'completed' && settings.notifications && Notification.isSupported()) {
        const n = new Notification({ title: 'Завантажено', body: path.basename(dest) });
        n.on('click', () => shell.showItemInFolder(dest));
        n.show();
      }
    });
  });
}

// ---------- Вікно ----------
function loadWindowState() {
  try { return JSON.parse(fs.readFileSync(WINDOW_FILE, 'utf8')); } catch { return {}; }
}
let saveWinTimer = null;
function saveWindowState() {
  if (!win || win.isDestroyed()) return;
  clearTimeout(saveWinTimer);
  saveWinTimer = setTimeout(() => {
    try {
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
      fs.writeFileSync(WINDOW_FILE, JSON.stringify({
        bounds: win.getNormalBounds(), maximized: win.isMaximized(), fullScreen: win.isFullScreen()
      }, null, 2));
    } catch {}
  }, 400);
}
function webPreferences() {
  return { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, webviewTag: true, backgroundThrottling: false };
}
function createWindow() {
  const saved = loadWindowState();
  const b = saved.bounds || {};
  win = new BrowserWindow({
    width: b.width || 1440, height: b.height || 900,
    x: b.x, y: b.y,
    minWidth: 720, minHeight: 520, frame: false,
    show: !settings.startHidden,
    alwaysOnTop: !!settings.alwaysOnTop,
    title: 'Poruch — поруч',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    backgroundColor: '#17131f',
    webPreferences: webPreferences()
  });
  if (saved.maximized) win.maximize();
  if (saved.fullScreen) win.setFullScreen(true);
  win.loadFile(path.join(__dirname, 'index.html'));
  win.on('close', e => { saveWindowState(); if (!quitting) { e.preventDefault(); win.hide(); } });
  for (const ev of ['resize', 'move', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) win.on(ev, saveWindowState);
  win.on('focus', pushStatus);
  win.on('blur', pushStatus);
  const pushWinState = () => { if (win && !win.isDestroyed()) win.webContents.send('window-state', { maximized: win.isMaximized(), fullScreen: win.isFullScreen() }); };
  win.on('maximize', pushWinState);
  win.on('unmaximize', pushWinState);
  win.on('enter-full-screen', pushWinState);
  win.on('leave-full-screen', pushWinState);

  win.webContents.on('did-attach-webview', (_e, contents) => {
    contents.setBackgroundThrottling(false);
    contents.setWindowOpenHandler(({ url }) => {
      if (hostAllowed(url)) contents.loadURL(url);
      else if (/^https?:/.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (e, url) => {
      if (url.startsWith('file://' + APPS_DIR + '/')) return; // локальні додатки Поруч
      if (!hostAllowed(url)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
    });
    contents.session.setPermissionRequestHandler((_wc, permission, cb) => {
      cb(['media', 'notifications', 'clipboard-sanitized-write'].includes(permission));
    });
    contents.on('context-menu', (_ev, params) => {
      const items = [];
      if (params.linkURL) items.push({ label: 'Відкрити посилання в браузері', click: () => shell.openExternal(params.linkURL) });
      if (params.selectionText) items.push({ label: 'Копіювати', role: 'copy' });
      if (params.isEditable) items.push({ label: 'Вставити', role: 'paste' }, { label: 'Вирізати', role: 'cut' });
      items.push({ label: 'Виділити все', role: 'selectAll' }, { type: 'separator' },
        { label: 'Назад', enabled: contents.canGoBack(), click: () => contents.goBack() },
        { label: 'Оновити', click: () => contents.reload() });
      Menu.buildFromTemplate(items).popup({ window: win });
    });
  });

  for (const a of accountsState.accounts) attachDownloads(a.partition);
}

// Міні-вікно присутності поверх інших вікон: той самий стан, без чату.
function toggleMini() {
  if (miniWin && !miniWin.isDestroyed()) { miniWin.close(); miniWin = null; return false; }
  miniWin = new BrowserWindow({
    width: 250, height: 340, minWidth: 200, minHeight: 260,
    frame: false, alwaysOnTop: true, skipTaskbar: true, resizable: true,
    title: 'Poruch — міні', backgroundColor: '#17131f', webPreferences: webPreferences()
  });
  miniWin.loadFile(path.join(__dirname, 'index.html'), { query: { mini: '1' } });
  miniWin.on('closed', () => { miniWin = null; });
  miniWin.webContents.once('did-finish-load', () => { lastSent = ''; pushStatus(); });
  return true;
}

function showWindow() { if (win) { win.show(); win.focus(); } }
function toggleWindow() { if (!win) return; if (win.isVisible()) win.hide(); else showWindow(); }
function sendToMain(channel) { showWindow(); if (win) win.webContents.send(channel); }

function updateTrayMenu(s) {
  if (!tray) return;
  const status = s || computeStatus();
  tray.setToolTip(`Poruch — ${settings.characterName}: ${status.state}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `${settings.characterName} — ${status.text || status.state}`, enabled: false },
    { type: 'separator' },
    { label: 'Показати / сховати', click: toggleWindow },
    { label: 'Міні-вікно поверх', click: () => toggleMini() },
    { label: 'Душа', click: () => sendToMain('open-soul') },
    { label: 'Налаштування', click: () => sendToMain('open-settings') },
    { type: 'separator' },
    { label: 'Про програму', click: () => sendToMain('open-about') },
    { label: 'Вийти', click: () => { quitting = true; app.quit(); } }
  ]));
}
function createTray() {
  const iconPath = path.join(__dirname, '..', 'assets', 'icon.png');
  let img = nativeImage.createFromPath(iconPath);
  if (!img.isEmpty()) img = img.resize({ width: 22, height: 22 });
  tray = new Tray(img);
  updateTrayMenu();
  tray.on('click', toggleWindow);
}

app.whenReady().then(() => {
  const rabbitSession = session.fromPartition('persist:poruch-rabbit');
  rabbitSession.on('will-download', (_e, item) => {
    const dir = path.join(os.homedir(), 'MuseWork', 'outbox', 'rabbit-gallery');
    fs.mkdirSync(dir, { recursive: true });
    let dest = path.join(dir, item.getFilename());
    if (fs.existsSync(dest)) dest = path.join(dir, Date.now() + '-' + item.getFilename());
    item.setSavePath(dest);
    item.once('done', (_ev, state) => { if (win && !win.isDestroyed()) win.webContents.send('rabbit:downloaded', { path: dest, state }); });
  });
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    desktopCapturer.getSources({ types: ['window', 'screen'] })
      .then(sources => callback(sources[0] ? { video: sources[0] } : null))
      .catch(() => callback(null));
  });
  ensureSoul();
  appendEvent('session_started', {});
  createWindow();
  try { createTray(); } catch (err) { console.error('tray unavailable:', err.message); }
  globalShortcut.register('Control+Alt+m', toggleWindow);
  globalShortcut.register('Control+Alt+p', () => toggleMini());
  setInterval(pushStatus, 1000);
  pushStatus();
  app.on('activate', showWindow);
});
app.on('before-quit', () => { quitting = true; globalShortcut.unregisterAll(); });
app.on('window-all-closed', () => { /* живемо в треї */ });

// ---------- IPC ----------

// ---------- Poruch 2.0 dashboard ----------
const TASKS_FILE = path.join(CONFIG_DIR, 'tasks.json');
function loadTasks(){ try{return JSON.parse(fs.readFileSync(TASKS_FILE,'utf8'))}catch{return[]} }
const TASKS_MIRROR=path.join(HOME,'MuseWork','poruch-tasks.json');
function saveTasks(t){ fs.mkdirSync(CONFIG_DIR,{recursive:true}); const s=JSON.stringify(t,null,2); fs.writeFileSync(TASKS_FILE,s); try{fs.mkdirSync(path.dirname(TASKS_MIRROR),{recursive:true}); if(!fs.existsSync(TASKS_MIRROR)||fs.readFileSync(TASKS_MIRROR,'utf8')!==s)fs.writeFileSync(TASKS_MIRROR,s);}catch{} return t; }
function recent(dir,n=6){ try{return fs.readdirSync(dir).map(name=>{const f=path.join(dir,name);const s=fs.statSync(f);return{name,path:f,size:s.size,mtime:s.mtimeMs,dir:s.isDirectory()}}).sort((a,b)=>b.mtime-a.mtime).slice(0,n)}catch{return[]} }
function battery(){ try{const b='/sys/class/power_supply/BAT0/';return{level:fs.readFileSync(b+'capacity','utf8').trim()+'%',status:fs.readFileSync(b+'status','utf8').trim()}}catch{return{level:'—',status:''}} }
ipcMain.handle('dash:status',()=>{let disk='—';try{const s=fs.statfsSync(HOME);disk=Math.round(s.bavail*s.bsize/1e9)+' GB вільно'}catch{} const nets=Object.values(os.networkInterfaces()).flat().filter(x=>x&&x.family==='IPv4'&&!x.internal).map(x=>x.address); return{cpu:os.loadavg()[0].toFixed(2),ram:Math.round((os.totalmem()-os.freemem())/os.totalmem()*100)+'%',disk,battery:battery(),uptime:Math.floor(os.uptime()/3600)+' год',ip:nets[0]||'—',host:os.hostname()}});
ipcMain.handle('tasks:list',()=>loadTasks());
ipcMain.handle('tasks:add',(_e,text)=>{const t=loadTasks();t.unshift({id:Date.now(),text:String(text||'').slice(0,200),done:false,ts:new Date().toISOString()});return saveTasks(t.slice(0,100))});
ipcMain.handle('tasks:toggle',(_e,id)=>{const t=loadTasks();const x=t.find(a=>a.id===id);if(x)x.done=!x.done;return saveTasks(t)});
ipcMain.handle('tasks:delete',(_e,id)=>saveTasks(loadTasks().filter(a=>a.id!==id)));
ipcMain.handle('files:list',()=>({inbox:recent(path.join(HOME,'MuseWork','inbox')),outbox:recent(path.join(HOME,'MuseWork','outbox'))}));
ipcMain.handle('files:open',(_e,which)=>{const dirs={inbox:path.join(HOME,'MuseWork','inbox'),outbox:path.join(HOME,'MuseWork','outbox'),photo:path.join(HOME,'MuseWork','windows-ready','FOTO'),video:path.join(HOME,'MuseWork','windows-ready','READY')};const d=dirs[which]||dirs.outbox;fs.mkdirSync(d,{recursive:true});return shell.openPath(d)});
ipcMain.handle('quick:launch',(_e,what)=>{const cmds={game:[path.join(HOME,'MuseWork','projects','unity-2d-game','Builds','Linux','ZeroTwoPlatformer'),[]],unity:[path.join(HOME,'Unity','Hub','Editor','6000.7.1f1','Editor','Unity'),['-projectPath',path.join(HOME,'MuseWork','projects','unity-2d-game')]],blender:[path.join(HOME,'software','blender-4.5.3-linux-x64','blender'),[]]}; if(what==='terminal'){const t=['gnome-terminal','kgx','xterm'].find(x=>fs.existsSync('/usr/bin/'+x));if(!t)return{ok:false,error:'термінал не знайдено'};const ch=spawn('/usr/bin/'+t,[],{detached:true,stdio:'ignore',env:{...process.env,XDG_RUNTIME_DIR:process.env.XDG_RUNTIME_DIR||('/run/user/'+process.getuid()),WAYLAND_DISPLAY:process.env.WAYLAND_DISPLAY||'wayland-0'}});ch.unref();return{ok:true}} if(what==='tiktok')return shell.openExternal('https://www.tiktok.com/tiktokstudio'); if(what==='wyze')return shell.openExternal('http://127.0.0.1:5080'); const c=cmds[what]; if(!c||!fs.existsSync(c[0]))return{ok:false,error:'не знайдено: '+what}; const ch=spawn(c[0],c[1],{detached:true,stdio:'ignore',env:{...process.env,XDG_RUNTIME_DIR:process.env.XDG_RUNTIME_DIR||('/run/user/'+process.getuid()),WAYLAND_DISPLAY:process.env.WAYLAND_DISPLAY||'wayland-0'}});ch.unref();return{ok:true}});
ipcMain.handle('voice:say',(_e,phrase)=>{const ok=['attention','done','task-done','video-ready','image-ready','waiting'];const ph=ok.includes(phrase)?phrase:'attention';execFile(path.join(HOME,'MuseWork','projects','voice-notify','say.sh'),[ph],()=>{});return{ok:true,phrase:ph}});
// Поруч 2.4: живий віджет (тільки показ) + нативні сповіщення схвалень.
const LIVE_WIDGET_DIR = path.join(HOME, '.config', 'muse-live-widget');
const TEAM_STATE_FILE = path.join(CONFIG_DIR, 'team-state.json');
const TEAM_DEFAULTS = {
  // Bundled example companions: empty task lists, add your own.
  'Rebecca': [], 'Bobo': [], 'Ельза': [], 'Jessy': [], 'Maggy': [], 'Кейтрін': []
};
function widgetStateLoad(){try{return JSON.parse(fs.readFileSync(path.join(LIVE_WIDGET_DIR,'state.json'),'utf8'))}catch{return{museName:'Zero Two',level:1,xp:0,xpNext:100,tasks:[]}}}
function widgetStateSave(s){fs.mkdirSync(LIVE_WIDGET_DIR,{recursive:true});const f=path.join(LIVE_WIDGET_DIR,'state.json');fs.writeFileSync(f+'.tmp',JSON.stringify(s,null,2));fs.renameSync(f+'.tmp',f);return s}
function teamStateLoad(){try{return JSON.parse(fs.readFileSync(TEAM_STATE_FILE,'utf8'))}catch{return{}}}
function teamStateSave(all){fs.mkdirSync(CONFIG_DIR,{recursive:true});fs.writeFileSync(TEAM_STATE_FILE+'.tmp',JSON.stringify(all,null,2));fs.renameSync(TEAM_STATE_FILE+'.tmp',TEAM_STATE_FILE)}
// Стан саме цього Muse: Zero Two — muse-live-widget/state.json, команда — poruch/team-state.json, невідомий — порожній.
function museStateLoad(name){
  name=String(name||'Zero Two');
  if(name==='Zero Two') return {state:widgetStateLoad(), save:s=>widgetStateSave(s)};
  if(TEAM_DEFAULTS[name]){
    const all=teamStateLoad();
    if(!all[name]){all[name]={museName:name,level:1,xp:0,xpNext:100,tasks:TEAM_DEFAULTS[name]};teamStateSave(all)}
    return {state:all[name], save:s=>{const a=teamStateLoad();a[name]=s;teamStateSave(a);return s}};
  }
  // Новий профіль (2.4.4): стан заводиться автоматично LVL1 0/100, задачі порожні.
  const all=teamStateLoad();
  if(!all[name]){all[name]={museName:name,level:1,xp:0,xpNext:100,tasks:[]};teamStateSave(all)}
  return {state:all[name], save:s=>{const a=teamStateLoad();a[name]=s;teamStateSave(a);return s}};
}
function xpNextForLevel(l){if(l<=5)return 100*Math.pow(2,l-1);return Math.round(1600*Math.pow(1.05,l-5))}
function widgetAward(s,amount){let gained=Math.max(0,Math.round(Number(amount)||0));s.level=Math.min(80,Math.max(1,Number(s.level)||1));s.xp=Math.max(0,Number(s.xp)||0);s.xpNext=xpNextForLevel(s.level);s.xp+=gained;let levelUp=false;while(s.level<80&&s.xp>=s.xpNext){s.xp-=s.xpNext;s.level++;s.xpNext=xpNextForLevel(s.level);levelUp=true}return{gained,levelUp}}
ipcMain.handle('widget:get', (_e, name) => {
  let activity = 'idle';
  try { activity = fs.readFileSync(path.join(LIVE_WIDGET_DIR, 'activity'), 'utf8').trim() || 'idle'; } catch {}
  return { activity, state: museStateLoad(name).state };
});
ipcMain.handle('widget:complete-task', (_e, index, title, name) => {
  const {state:s, save} = museStateLoad(name); const tasks=Array.isArray(s.tasks)?s.tasks:[];
  const i=Number(index); const task=tasks[i];
  if(!task) return {ok:false,reason:'no-task',state:s};
  const tname=Array.isArray(task)?task[0]:task;
  if(title && String(title)!==String(tname)) return {ok:false,reason:'changed',state:s};
  const xp=Array.isArray(task)?Number(task[1])||0:0;
  tasks.splice(i,1); s.tasks=tasks;
  const r=widgetAward(s,xp); save(s);
  return {ok:true,...r,state:s};
});
ipcMain.handle('widget:interact', (_e, kind, name) => {
  const {state:s, save} = museStateLoad(name); const today=new Date().toLocaleDateString('en-CA');
  if(s.interactionDate!==today){s.interactionDate=today;s.interactionXpToday=0;s.interactionCountToday=0;s.interactionFraction=0}
  const base={character:5,tab:0.1,panel:0.1,palette:0.1}[String(kind)]||0;
  const count=Number(s.interactionCountToday)||0;
  const mult=count<10?1:count<30?0.5:count<60?0.2:0;
  const capLeft=Math.max(0,110-(Number(s.interactionXpToday)||0));
  const frac=(Number(s.interactionFraction)||0)+base*mult;
  const amount=Math.min(capLeft,Math.floor(frac+1e-9));
  s.interactionFraction=Math.round((frac-amount)*1000)/1000;
  s.interactionCountToday=count+1;
  if(amount<=0){save(s);return{ok:true,gained:0,levelUp:false,capped:capLeft<=0||mult===0,state:s}}
  s.interactionXpToday=(Number(s.interactionXpToday)||0)+amount;
  const r=widgetAward(s,amount); save(s);
  return {ok:true,...r,state:s};
});
ipcMain.handle('widget:voice-minute', (_e, name) => {
  const {state:s, save} = museStateLoad(name); const today=new Date().toLocaleDateString('en-CA');
  if(s.voiceDate!==today){s.voiceDate=today;s.voiceXpToday=0;s.voiceMinutesToday=0}
  const capLeft=Math.max(0,300-(Number(s.voiceXpToday)||0));
  const amount=Math.min(capLeft,10);
  s.voiceMinutesToday=(Number(s.voiceMinutesToday)||0)+1;
  if(amount<=0){save(s);return{ok:true,gained:0,levelUp:false,capped:true,state:s}}
  s.voiceXpToday=(Number(s.voiceXpToday)||0)+amount;
  const r=widgetAward(s,amount); save(s);
  return {ok:true,...r,state:s};
});
ipcMain.handle('widget:text-chars', (_e, name, typedChars, replyChars) => {
  // XP за текст (2.4.7): набране +1 XP/100 симв., відповідь +1 XP/500 симв.,
  // спільна стеля 150 XP/день, дробове накопичення в стані. Вставка одним
  // махом рахується максимум 500 символів (renderer + тут запобіжник).
  const {state:s, save} = museStateLoad(name); const today=new Date().toLocaleDateString('en-CA');
  if(s.textDate!==today){s.textDate=today;s.textXpToday=0;s.textTypedToday=0;s.textReplyToday=0;s.textFraction=0}
  const typed=Math.max(0,Math.min(500,Math.floor(Number(typedChars)||0)));
  const reply=Math.max(0,Math.min(5000,Math.floor(Number(replyChars)||0)));
  s.textTypedToday=(Number(s.textTypedToday)||0)+typed;
  s.textReplyToday=(Number(s.textReplyToday)||0)+reply;
  const capLeft=Math.max(0,150-(Number(s.textXpToday)||0));
  const frac=(Number(s.textFraction)||0)+typed/100+reply/500;
  const amount=Math.min(capLeft,Math.floor(frac+1e-9));
  s.textFraction=Math.round(Math.min(frac-amount,0.999)*10000)/10000;
  if(amount<=0){save(s);return{ok:true,gained:0,levelUp:false,capped:capLeft<=0,state:s}}
  s.textXpToday=(Number(s.textXpToday)||0)+amount;
  const r=widgetAward(s,amount); save(s);
  return {ok:true,...r,state:s};
});
const approvalNotified = new Map();
ipcMain.handle('approvals:notify', (_e, accountId, name, count) => {
  const prev = approvalNotified.get(accountId) || 0;
  approvalNotified.set(accountId, count);
  if (!settings.notifications || count <= prev || !Notification.isSupported()) return false;
  if (win && win.isFocused() && win.isVisible()) return false;
  const n = new Notification({
    title: '✋ ' + String(name || 'Muse') + ' чекає схвалення',
    body: count + ' карток схвалення у «Поруч». Клік — перейти на вкладку.'
  });
  n.on('click', () => { showWindow(); if (win && !win.isDestroyed()) win.webContents.send('open-account', accountId); });
  n.show();
  return true;
});
// Автоаватар нових профілів (2.4.4): кеш ~/.config/poruch/avatars/
const AVATARS_DIR = path.join(CONFIG_DIR, 'avatars');
function avatarFileFor(name){
  const slug = String(name||'muse').toLowerCase().replace(/[^a-z0-9а-яіїєґ]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,40) || 'muse';
  const hash = require('crypto').createHash('sha1').update(String(name)).digest('hex').slice(0,8);
  return path.join(AVATARS_DIR, slug + '-' + hash + '.png');
}
ipcMain.handle('avatar:get', (_e, name) => {
  try { const f = avatarFileFor(name); if (fs.existsSync(f) && fs.statSync(f).size > 0) return 'file://' + f; } catch {}
  return null;
});
ipcMain.handle('avatar:cache', (_e, name, dataUrl) => {
  try {
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m || m[2].length > 3000000) return null;
    fs.mkdirSync(AVATARS_DIR, { recursive: true });
    const f = avatarFileFor(name);
    fs.writeFileSync(f + '.tmp', Buffer.from(m[2], 'base64'));
    fs.renameSync(f + '.tmp', f);
    return 'file://' + f;
  } catch { return null; }
});
ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:set', (_e, patch) => saveSettings(patch || {}));
ipcMain.handle('soul:get', () => soulState());
ipcMain.handle('soul:add-entry', (_e, text) => {
  const clean = String(text || '').trim().slice(0, 500);
  if (clean) appendEvent('entry_added', { text: clean, by: 'людина' });
  return soulState();
});
ipcMain.handle('soul:tap', () => { appendEvent('character_tapped', {}); return true; });
ipcMain.handle('soul:open-folder', () => shell.openPath(SOUL_DIR));
ipcMain.handle('soul:export', async () => {
  const res = await dialog.showSaveDialog(win, {
    title: 'Експорт душі',
    defaultPath: path.join(app.getPath('documents'), 'poruch-soul.json'),
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (res.canceled || !res.filePath) return { ok: false };
  const archive = { soulFormat: 1, app: 'poruch', exportedAt: new Date().toISOString(), character: { name: settings.characterName, about: settings.characterAbout }, events: readEvents() };
  fs.writeFileSync(res.filePath, JSON.stringify(archive, null, 2));
  appendEvent('soul_exported', {});
  return { ok: true, path: res.filePath };
});
ipcMain.handle('soul:import', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Імпорт душі', properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (res.canceled || !res.filePaths.length) return { ok: false };
  let archive;
  try { archive = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8')); }
  catch { return { ok: false, error: 'Файл не читається як JSON.' }; }
  if (!archive || !Array.isArray(archive.events)) return { ok: false, error: 'Це не архів душі Poruch.' };
  const incoming = archive.events.filter(e => e && typeof e.ts === 'string' && typeof e.type === 'string');
  backupSoul('import');
  const seen = new Set(readEvents().map(e => e.ts + '|' + e.type + '|' + (e.text || '')));
  let added = 0;
  for (const e of incoming) {
    const key = e.ts + '|' + e.type + '|' + (e.text || '');
    if (!seen.has(key)) { fs.appendFileSync(EVENTS, JSON.stringify(e) + '\n'); seen.add(key); added++; }
  }
  appendEvent('soul_imported', { added });
  return { ok: true, added, soul: soulState() };
});
ipcMain.handle('soul:delete', () => {
  const backup = backupSoul('delete');
  fs.writeFileSync(EVENTS, '');
  appendEvent('session_started', {});
  return { ok: true, backup, soul: soulState() };
});
ipcMain.handle('app:open-external', (_e, url) => { if (/^https?:/.test(url)) shell.openExternal(url); });
ipcMain.handle('app:clear-session', async (_e, accountId) => {
  const acc = accountsState.accounts.find(a => a.id === accountId) || accountsState.accounts[0];
  const ses = session.fromPartition(acc.partition);
  await ses.clearStorageData();
  await ses.clearCache();
  // Сесію стерто — автоназва більше не відповідає логіну, повертаємо «Muse N».
  if (!acc.manual) { acc.name = 'Muse ' + (accountsState.accounts.indexOf(acc) + 1); saveAccounts(); }
  return { ok: true };
});
ipcMain.handle('accounts:list', () => ({ ...accountsState, max: MAX_ACCOUNTS }));
ipcMain.handle('accounts:add', () => {
  if (accountsState.accounts.length >= MAX_ACCOUNTS) return { ok: false, error: 'max', ...accountsState, max: MAX_ACCOUNTS };
  const id = 'a' + Date.now().toString(36);
  const acc = { id, name: 'Muse ' + (accountsState.accounts.length + 1), partition: 'persist:poruch-account-' + id };
  accountsState.accounts.push(acc);
  accountsState.activeId = id;
  attachDownloads(acc.partition);
  saveAccounts();
  return { ok: true, account: acc, ...accountsState, max: MAX_ACCOUNTS };
});
ipcMain.handle('accounts:rename', (_e, id, name) => {
  // Ручна назва (подвійний клік) має пріоритет: автоназва її не перетирає.
  const acc = accountsState.accounts.find(a => a.id === id);
  if (acc) { acc.name = String(name || '').trim().slice(0, 40) || acc.name; acc.manual = true; saveAccounts(); }
  return { ok: !!acc, ...accountsState, max: MAX_ACCOUNTS };
});
ipcMain.handle('accounts:auto-name', (_e, id, name) => {
  // Автоназва = ім'я Muse залогіненого акаунта, як його показує muse.ai.
  const acc = accountsState.accounts.find(a => a.id === id);
  const clean = String(name || '').trim().slice(0, 40);
  if (acc && !acc.manual && clean && acc.name !== clean) { acc.name = clean; saveAccounts(); }
  return { ok: !!acc, ...accountsState, max: MAX_ACCOUNTS };
});
ipcMain.handle('accounts:set-active', (_e, id) => {
  if (accountsState.accounts.some(a => a.id === id)) { accountsState.activeId = id; saveAccounts(); }
  return { ok: true, ...accountsState, max: MAX_ACCOUNTS };
});
ipcMain.handle('accounts:remove', async (_e, id) => {
  if (accountsState.accounts.length <= 1) return { ok: false, error: 'last', ...accountsState, max: MAX_ACCOUNTS };
  const idx = accountsState.accounts.findIndex(a => a.id === id);
  if (idx < 0) return { ok: false, error: 'not-found', ...accountsState, max: MAX_ACCOUNTS };
  const [acc] = accountsState.accounts.splice(idx, 1);
  if (accountsState.activeId === id) accountsState.activeId = accountsState.accounts[Math.max(0, idx - 1)].id;
  if (accountsState.mainId === id) accountsState.mainId = accountsState.accounts[0].id;
  saveAccounts();
  try {
    const ses = session.fromPartition(acc.partition);
    await ses.clearStorageData();
    await ses.clearCache();
  } catch (e) { console.error('account session clear:', e.message); }
  return { ok: true, removed: acc.id, ...accountsState, max: MAX_ACCOUNTS };
});

// ---------- Poruch 2.3: порядок вкладок, головна вкладка, додатки ----------
ipcMain.handle('accounts:reorder', (_e, ids) => {
  if (Array.isArray(ids)) {
    const byId = new Map(accountsState.accounts.map(a => [a.id, a]));
    const next = ids.map(id => byId.get(id)).filter(Boolean);
    for (const a of accountsState.accounts) if (!next.includes(a)) next.push(a);
    accountsState.accounts = next.slice(0, MAX_ACCOUNTS);
    saveAccounts();
  }
  return { ok: true, ...accountsState, max: MAX_ACCOUNTS };
});
ipcMain.handle('accounts:set-main', (_e, id) => {
  if (accountsState.accounts.some(a => a.id === id)) { accountsState.mainId = id; saveAccounts(); }
  return { ok: true, ...accountsState, max: MAX_ACCOUNTS };
});
// Додатки Поруч: ~/.local/share/poruch/apps/<slug>/index.html + manifest.json
const APPS_DIR = path.join(HOME, '.local', 'share', 'poruch', 'apps');
function ensureApps() {
  fs.mkdirSync(APPS_DIR, { recursive: true });
  const ex = path.join(APPS_DIR, 'example-note');
  if (!fs.existsSync(ex)) {
    fs.mkdirSync(ex, { recursive: true });
    fs.writeFileSync(path.join(ex, 'manifest.json'), JSON.stringify({ name: 'Приклад: нотатка', icon: '📝', version: '1.0' }, null, 2));
    fs.writeFileSync(path.join(ex, 'index.html'),
      '<!doctype html><meta charset="utf-8"><title>Нотатка</title>' +
      '<style>body{font-family:system-ui;background:#17131f;color:#f2ecf7;margin:14px}textarea{width:100%;height:70vh;background:#241b33;color:#f2ecf7;border:1px solid #4a3a66;border-radius:10px;padding:10px;font:inherit}</style>' +
      '<h3>📝 Нотатка</h3><p>Приклад додатка Поруч. Текст зберігається локально в цьому додатку.</p>' +
      '<textarea id="t" placeholder="Пиши тут…"></textarea>' +
      '<script>const t=document.getElementById("t");t.value=localStorage.getItem("note")||"";t.oninput=()=>localStorage.setItem("note",t.value)</script>');
  }
  return APPS_DIR;
}
function safeAppDir(slug) {
  const safe = String(slug || '').replace(/[^a-z0-9а-яіїєґ-]/gi, '');
  const dir = path.join(APPS_DIR, safe);
  if (!safe || !dir.startsWith(APPS_DIR + path.sep) || !fs.existsSync(dir)) return null;
  return { safe, dir };
}
function readAppTz(dir, man) {
  try { return fs.readFileSync(path.join(dir, 'TZ.md'), 'utf8'); } catch {}
  return String((man && (man.tz || man.spec)) || '');
}
function listApps() {
  ensureApps();
  return fs.readdirSync(APPS_DIR, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => {
    const dir = path.join(APPS_DIR, d.name);
    let man = {};
    try { man = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); } catch {}
    const tz = readAppTz(dir, man);
    return { slug: d.name, name: String(man.name || d.name).slice(0, 60), icon: String(man.icon || '🧩').slice(0, 4),
             path: dir, index: path.join(dir, 'index.html'), hasIndex: fs.existsSync(path.join(dir, 'index.html')), tz, hasTz: !!tz.trim() };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
ipcMain.handle('apps:list', () => ({ dir: ensureApps(), apps: listApps() }));
ipcMain.handle('apps:create', (_e, name, icon, tz) => {
  ensureApps();
  const clean = String(name || '').trim().slice(0, 60);
  if (!clean) return { ok: false, error: 'empty' };
  let slug = clean.toLowerCase().replace(/[^a-z0-9а-яіїєґ]+/gi, '-').replace(/^-+|-+$/g, '') || 'app';
  let dir = path.join(APPS_DIR, slug); let i = 2;
  while (fs.existsSync(dir)) { dir = path.join(APPS_DIR, slug + '-' + i++); }
  fs.mkdirSync(dir, { recursive: true });
  const spec = String(tz || '').slice(0, 20000);
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ name: clean, icon: String(icon || '🧩').slice(0, 4), version: '1.0', tz: spec }, null, 2));
  if (spec.trim()) fs.writeFileSync(path.join(dir, 'TZ.md'), spec.endsWith('\n') ? spec : spec + '\n');
  fs.writeFileSync(path.join(dir, 'index.html'),
    '<!doctype html><meta charset="utf-8"><title>' + clean.replace(/</g, '') + '</title>' +
    '<style>body{font-family:system-ui;background:#17131f;color:#f2ecf7;margin:14px}</style>' +
    '<h3>' + String(icon || '🧩') + ' ' + clean.replace(/</g, '') + '</h3>' +
    '<p>Новий додаток Поруч. Редагуй index.html у папці додатка — і він стане твоїм.</p>');
  return { ok: true, slug: path.basename(dir), path: dir, dir: APPS_DIR, apps: listApps() };
});
ipcMain.handle('apps:delete', (_e, slug) => {
  const found = safeAppDir(slug);
  if (!found) return { ok: false, error: 'not-found' };
  fs.rmSync(found.dir, { recursive: true, force: true });
  return { ok: true, dir: APPS_DIR, apps: listApps() };
});
ipcMain.handle('apps:tz-get', (_e, slug) => {
  const found = safeAppDir(slug);
  if (!found) return { ok: false, error: 'not-found' };
  let man = {};
  try { man = JSON.parse(fs.readFileSync(path.join(found.dir, 'manifest.json'), 'utf8')); } catch {}
  return { ok: true, slug: found.safe, path: found.dir, name: String(man.name || found.safe), icon: String(man.icon || '🧩').slice(0, 4), tz: readAppTz(found.dir, man) };
});
ipcMain.handle('apps:tz-set', (_e, slug, tz) => {
  const found = safeAppDir(slug);
  if (!found) return { ok: false, error: 'not-found' };
  const spec = String(tz || '').slice(0, 20000);
  fs.writeFileSync(path.join(found.dir, 'TZ.md'), spec && !spec.endsWith('\n') ? spec + '\n' : spec);
  let man = {};
  try { man = JSON.parse(fs.readFileSync(path.join(found.dir, 'manifest.json'), 'utf8')); } catch {}
  man.tz = spec;
  if (!man.name) man.name = found.safe;
  if (!man.icon) man.icon = '🧩';
  if (!man.version) man.version = '1.0';
  fs.writeFileSync(path.join(found.dir, 'manifest.json'), JSON.stringify(man, null, 2));
  return { ok: true, slug: found.safe, path: found.dir, tz: spec, apps: listApps() };
});
ipcMain.handle('apps:open-folder', () => shell.openPath(ensureApps()));
app.whenReady().then(() => { try { ensureApps(); } catch (e) { console.error('apps:', e.message); } });

ipcMain.handle('app:toggle-mini', () => toggleMini());
// Запис розмови: відео вікна через системний портал PipeWire.
ipcMain.handle('rabbit:list-images', () => {
  const dir = path.join(os.homedir(), 'MuseWork', 'outbox', 'rabbit-gallery');
  try { return fs.readdirSync(dir).filter(f => /\.(png|jpe?g|webp|gif)$/i.test(f)).sort().reverse().slice(0, 60).map(f => path.join(dir, f)); } catch { return []; }
});
ipcMain.handle('rabbit:open-folder', () => { const dir = path.join(os.homedir(), 'MuseWork', 'outbox', 'rabbit-gallery'); fs.mkdirSync(dir, { recursive: true }); return shell.openPath(dir); });
ipcMain.handle('diag:log' , (_e, msg) => { try { fs.appendFileSync(path.join(os.homedir(), 'MuseWork', 'poruch-record.log'), new Date().toISOString() + ' ' + msg + '\n'); } catch {} return true; });
let recordDir = null;
let recordFrame = 0;
let recordLast = 0;
let recordMic = null;
let recordStamp = null;
let recordTimes = [];
let recordStartMs = 0;
ipcMain.handle('record:start', (_e, rect) => {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  recordStamp = stamp;
  recordDir = path.join(os.homedir(), 'MuseWork', 'outbox', 'recordings', '.frames-' + stamp);
  fs.mkdirSync(recordDir, { recursive: true });
  recordFrame = 0; recordLast = 0; recordTimes = []; recordStartMs = Date.now();
  const { spawn } = require('child_process');
  recordMic = spawn('ffmpeg', ['-y', '-f', 'pulse', '-i', 'alsa_output.pci-0000_00_1f.3.analog-stereo.monitor', '-f', 'pulse', '-i', 'default', '-filter_complex', '[1:a]highpass=f=120,afftdn=nf=-25,agate=threshold=0.02:ratio=4:attack=5:release=200[mic];[0:a][mic]amix=inputs=2:duration=longest:normalize=0[a]', '-map', '[a]', '-ar', '48000', '-ac', '2', path.join(recordDir, 'mic.wav')], { stdio: 'ignore' });
  if (win && !win.isDestroyed()) {
    win.webContents.beginFrameSubscription(false, image => {
      const now = Date.now();
      if (now - recordLast < 33 || !recordDir) return;
      recordLast = now; recordFrame++; recordTimes.push(now - recordStartMs);
      try { let img = image; if (rect && rect.winW) { const sz = image.getSize(); const kx = sz.width / rect.winW, ky = sz.height / rect.winH; img = image.crop({ x: Math.round(rect.x*kx), y: Math.round(rect.y*ky), width: Math.round(rect.width*kx), height: Math.round(rect.height*ky) }); } fs.writeFileSync(path.join(recordDir, 'f' + String(recordFrame).padStart(6, '0') + '.jpg'), img.resize({ width: 1080 }).toJPEG(88)); } catch {}
    });
  }
  return { stamp };
});
ipcMain.handle('record:stop', async () => {
  if (win && !win.isDestroyed()) win.webContents.endFrameSubscription();
  const dir = recordDir; const stamp = recordStamp; const frames = recordFrame;
  recordDir = null;
  if (recordMic) { try { recordMic.kill('SIGINT'); } catch {} recordMic = null; }
  await new Promise(r => setTimeout(r, 800));
  const outDir = path.join(os.homedir(), 'MuseWork', 'outbox', 'recordings');
  const mp4 = path.join(outDir, 'poruch-' + stamp + '.mp4');
  const { execFile } = require('child_process');
  const micWav = path.join(dir, 'mic.wav');
  const hasMic = fs.existsSync(micWav) && fs.statSync(micWav).size > 1000;
  let list = ''; for (let i = 0; i < frames; i++) { const dur = ((recordTimes[i+1] ?? (recordTimes[i] + 33)) - recordTimes[i]) / 1000; list += "file 'f" + String(i+1).padStart(6,'0') + ".jpg'\nduration " + Math.max(dur, 0.01).toFixed(3) + '\n'; } if (frames) list += "file 'f" + String(frames).padStart(6,'0') + ".jpg'\n"; fs.writeFileSync(path.join(dir, 'list.txt'), list); const args = ['-y', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt')];
  if (hasMic) args.push('-i', micWav);
  args.push('-vf', 'fps=30,scale=1080:1080:force_original_aspect_ratio=decrease:flags=lanczos,pad=1080:1080:(ow-iw)/2:(oh-ih)/2:white', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p');
  if (hasMic) args.push('-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '192k', '-shortest');
  args.push(mp4);
  await new Promise(resolve => execFile('ffmpeg', args, () => resolve()));
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  return { mp4: fs.existsSync(mp4) ? mp4 : null, frames };
});
ipcMain.handle('transfer:clipboard-read' , () => clipboard.readText());
ipcMain.handle('transfer:clipboard-write', (_e, text) => { clipboard.writeText(String(text || '')); return true; });
ipcMain.handle('app:version', () => app.getVersion());

ipcMain.handle('window:minimize', e => { const w = BrowserWindow.fromWebContents(e.sender); if (w) { w.setAlwaysOnTop(false); w.minimize(); } });
ipcMain.handle('window:maximize-toggle', e => {
  const w = BrowserWindow.fromWebContents(e.sender); if (!w) return;
  w.setAlwaysOnTop(false); if (w.isFullScreen()) w.setFullScreen(false); else if (w.isMaximized()) w.unmaximize(); else w.maximize();
});
ipcMain.handle('window:fullscreen-toggle', e => { const w = BrowserWindow.fromWebContents(e.sender); if (w) { w.setAlwaysOnTop(false); w.setFullScreen(!w.isFullScreen()); } });
ipcMain.handle('window:close', e => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.close(); });

if(process.env.PORUCH_SHOT){app.whenReady().then(()=>setTimeout(async()=>{try{const img=await win.webContents.capturePage();fs.writeFileSync(process.env.PORUCH_SHOT,img.toPNG())}catch(e){console.error(e)} app.quit()},6000))}

// ---------- Poruch 2.1 ----------
const NOTIF_FILE=path.join(CONFIG_DIR,'notifications.json');
function loadNotifs(){try{return JSON.parse(fs.readFileSync(NOTIF_FILE,'utf8'))}catch{return[]}}
function saveNotifs(n){fs.mkdirSync(CONFIG_DIR,{recursive:true});fs.writeFileSync(NOTIF_FILE,JSON.stringify(n.slice(0,100),null,2));return n.slice(0,100)}
function pushNotification(title,body){
  const n={id:Date.now()+Math.random(),ts:new Date().toISOString(),title:String(title),body:String(body||''),read:false};
  saveNotifs([n,...loadNotifs()]);
  if(settings.notifications&&Notification.isSupported())new Notification({title:n.title,body:n.body}).show();
  if(win&&!win.isDestroyed())win.webContents.send('notify:new',n);
  return n;
}
ipcMain.handle('notify:list',()=>loadNotifs());
ipcMain.handle('notify:clear',()=>saveNotifs([]));
ipcMain.handle('notify:read',()=>saveNotifs(loadNotifs().map(n=>({...n,read:true}))));
ipcMain.handle('notify:test',()=>{pushNotification('Поруч 2.1','Я тут, Darling. Сповіщення працюють.');return true});
// task sync: external edits of mirror file flow back into the app
try{
  let syncTimer=null;
  const onMirror=()=>{clearTimeout(syncTimer);syncTimer=setTimeout(()=>{
    try{const s=fs.readFileSync(TASKS_MIRROR,'utf8');const t=JSON.parse(s);
      if(Array.isArray(t)&&JSON.stringify(t)!==JSON.stringify(loadTasks())){
        fs.mkdirSync(CONFIG_DIR,{recursive:true});fs.writeFileSync(TASKS_FILE,JSON.stringify(t,null,2));
        if(win&&!win.isDestroyed())win.webContents.send('tasks:changed');
        pushNotification('Задачі оновлено','Список задач синхронізовано з poruch-tasks.json');
      }}catch{}},400)};
  fs.mkdirSync(path.dirname(TASKS_MIRROR),{recursive:true});
  if(!fs.existsSync(TASKS_MIRROR))saveTasks(loadTasks());
  fs.watch(path.dirname(TASKS_MIRROR),(_e,f)=>{if(f==='poruch-tasks.json')onMirror()});
  try{if(fs.statSync(TASKS_MIRROR).mtimeMs>fs.statSync(TASKS_FILE).mtimeMs)onMirror()}catch{}
}catch(e){console.error('task sync',e.message)}
// voice dictation: local faster-whisper from ~/MuseWork/venv, model medium (cached)
const TRANSCRIBE_PY=path.join(CONFIG_DIR,'transcribe.py');
function ensureTranscribePy(){
  fs.mkdirSync(CONFIG_DIR,{recursive:true});
  fs.writeFileSync(TRANSCRIBE_PY,
"import sys, wave\nimport numpy as np\nfrom faster_whisper import WhisperModel\nwav,lang=sys.argv[1],(sys.argv[2] or None)\nwith wave.open(wav,'rb') as w:\n    audio=np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).astype(np.float32)/32768.0\nmodel=WhisperModel('medium',device='cpu',compute_type='int8')\nsegs,info=model.transcribe(audio,language=lang,vad_filter=True)\nprint(' '.join(s.text.strip() for s in segs).strip())\n");
}
function run(cmd,args,timeout=180000){return new Promise((res,rej)=>{
  execFile(cmd,args,{timeout,maxBuffer:8*1024*1024},(e,stdout,stderr)=>e?rej(new Error((stderr||e.message||'').slice(-400))):res(stdout));
});}
async function transcribeFile(file,lang){
  ensureTranscribePy();
  const wav=path.join(os.tmpdir(),'poruch-voice-'+Date.now()+'.wav');
  await run('ffmpeg',['-y','-i',file,'-ar','16000','-ac','1',wav],60000);
  const py=path.join(HOME,'MuseWork','venv','bin','python');
  if(!fs.existsSync(py))throw new Error('venv з faster-whisper не знайдено: '+py);
  const out=await run(py,[TRANSCRIBE_PY,wav,lang||'']);
  try{fs.unlinkSync(wav)}catch{}
  return out.trim();
}
ipcMain.handle('voice:transcribe',async(_e,buf,lang)=>{
  try{
    const tmp=path.join(os.tmpdir(),'poruch-voice-'+Date.now()+'.webm');
    fs.writeFileSync(tmp,Buffer.from(buf));
    const text=await transcribeFile(tmp,lang||settings.whisperLang||'uk');
    try{fs.unlinkSync(tmp)}catch{}
    pushNotification('Диктування готове',text.slice(0,120)||'(порожньо)');
    return{ok:true,text};
  }catch(e){return{ok:false,error:e.message}}
});
// Wyze snapshot via local RTSP bridge
ipcMain.handle('wyze:snapshot',async(_e,cam)=>{
  const name=cam==='back'?'back_yard_cam':'front_porch_cam';
  const out=path.join(HOME,'MuseWork','outbox','wyze-'+(cam==='back'?'back':'front')+'.jpg');
  try{
    fs.mkdirSync(path.dirname(out),{recursive:true});
    await run('ffmpeg',['-y','-rtsp_transport','tcp','-i','rtsp://127.0.0.1:8554/'+name,'-frames:v','1','-vf','scale=640:-1','-q:v','4',out],25000);
    const data='data:image/jpeg;base64,'+fs.readFileSync(out).toString('base64');
    return{ok:true,path:out,data,ts:new Date().toLocaleTimeString('uk-UA')};
  }catch(e){return{ok:false,error:'Камера не відповіла: '+e.message.slice(-160)}}
});
// file drop processing
ipcMain.handle('files:drop',async(_e,paths)=>{
  const inbox=path.join(HOME,'MuseWork','inbox');fs.mkdirSync(inbox,{recursive:true});
  const results=[];
  for(const src of (paths||[]).slice(0,10)){
    try{
      if(!src||!fs.existsSync(src)||fs.statSync(src).isDirectory()){results.push({name:path.basename(String(src)),error:'не файл'});continue}
      let dest=path.join(inbox,path.basename(src));
      if(path.resolve(src)!==path.resolve(dest)){
        if(fs.existsSync(dest))dest=path.join(inbox,Date.now()+'-'+path.basename(src));
        fs.copyFileSync(src,dest);
      }
      const ext=path.extname(dest).toLowerCase();const size=fs.statSync(dest).size;
      let info=Math.round(size/1024)+' КБ';
      if(['.mp4','.mov','.mkv','.webm','.mp3','.wav','.ogg','.m4a','.jpg','.jpeg','.png','.nef'].includes(ext)){
        try{const probe=await run('ffprobe',['-v','quiet','-print_format','json','-show_format','-show_streams',dest],30000);
          const j=JSON.parse(probe);const v=(j.streams||[]).find(s=>s.width);const dur=j.format&&j.format.duration;
          if(v)info+=' · '+v.width+'×'+v.height;
          if(dur)info+=' · '+Math.round(dur)+' с';
        }catch{}
      }
      let text='';
      if(['.mp3','.wav','.ogg','.m4a','.mp4','.mov','.webm'].includes(ext)&&size<300*1024*1024){
        try{text=await transcribeFile(dest,settings.whisperLang||'uk')}catch(e){text='(транскрипт не вдався: '+e.message.slice(-120)+')'}
      }
      if(['.txt','.md'].includes(ext))text=fs.readFileSync(dest,'utf8').slice(0,500);
      results.push({name:path.basename(dest),path:dest,info,text});
    }catch(e){results.push({name:path.basename(String(src)),error:e.message})}
  }
  if(results.length)pushNotification('Файли оброблено',results.map(r=>r.name).join(', '));
  return results;
});
ipcMain.handle('gamepad:status',()=>{
  let name='';
  try{const dev=fs.readFileSync('/proc/bus/input/devices','utf8');
    const blocks=dev.split('\n\n');
    const hit=blocks.find(b=>/Pro Controller|Xbox|DualSense|DualShock|Wireless Controller|Gamepad/i.test(b)&&!/IMU|Motion|Touchpad/i.test(b));
    if(hit){const m=hit.match(/Name="([^"]+)"/);name=m?m[1]:''}
  }catch{}
  return{connected:!!name||fs.existsSync('/dev/input/js0'),name:name||(fs.existsSync('/dev/input/js0')?'геймпад (js0)':'')};
});
// microphone permission for dictation + self screenshot for testing
app.whenReady().then(()=>{
  try{session.defaultSession.setPermissionRequestHandler((_wc,perm,cb)=>cb(perm==='media'||perm==='notifications'))}catch{}
  const shot=process.env.PORUCH_SHOT;
  if(shot)setTimeout(async()=>{
    try{
      if(win&&process.env.PORUCH_TAB)await win.webContents.executeJavaScript("document.querySelector('[data-tab=\""+process.env.PORUCH_TAB+"\"]')?.click()");
      await new Promise(r=>setTimeout(r,1200));
      const img=await win.webContents.capturePage();
      fs.writeFileSync(shot,img.toPNG());
      console.log('PORUCH_SHOT_SAVED',shot);
    }catch(e){console.error('shot',e.message)}
  },16000);
});
