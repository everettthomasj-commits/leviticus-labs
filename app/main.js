// Leviticus Labs desktop window (Electron, the same shell VS Code uses): two apps in one frameless window.
//   Chat: the chatbot (our own app, builds/leviticus-app, served at /leviticus/index.html).
//   Code: the coding app (Harness's own interface with the Leviticus skin, at /).
// Both stay loaded side by side; the Chat / Code switch in each app's top bar (or Ctrl+1 / Ctrl+2) shows one or
// the other instantly, each keeping its place. Windows' own minimize/maximize/close sit over the top bar.
// Kept loaded for instant opens: X hides the window, a click brings it straight back, it starts hidden at Windows
// login, and the tray icon has Open / Quit.
const { app, BrowserWindow, WebContentsView, Menu, Tray, shell, nativeTheme, net, ipcMain, screen } = require('electron');
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ORIGIN = 'http://localhost:3080';
const URLS = { chat: ORIGIN + '/leviticus/index.html', code: ORIGIN + '/' };
const HARNESS = path.join(__dirname, '..'); // builds/harness
app.setAppUserModelId('LeviticusLabs.App'); // the taskbar shortcut carries the same id: one taskbar button
if (!app.requestSingleInstanceLock()) app.quit(); // a second click focuses the open window instead
nativeTheme.themeSource = 'dark';
Menu.setApplicationMenu(null); // no File/Edit menu; the few shortcuts that matter are handled below

const STARTING = `<!doctype html><meta charset="utf-8"><title>Leviticus Labs</title><style>
  html,body{margin:0;height:100%;background:#000;color:#a1a1aa;font:500 14px system-ui,sans-serif;-webkit-app-region:drag}
  body{display:grid;place-content:center;justify-items:center;gap:18px}
  .m{width:44px;height:44px;border-radius:12px;background:conic-gradient(from 200deg,#fff,#71717a,#fff);box-shadow:inset 0 0 0 8px #000;animation:p 1.4s ease-in-out infinite}
  @keyframes p{50%{opacity:.45}} @media (prefers-reduced-motion:reduce){.m{animation:none}}
</style><div class="m" aria-hidden="true"></div><div role="status">Starting Leviticus Labs…</div>`;

// Ready = the app page answers (200, or 401 / redirect while signing in). While Harness boots, its server
// answers 404 for a few seconds before the page exists, so "any answer" is not enough.
const harnessUp = () => net.fetch(ORIGIN, { redirect: 'manual' }).then(r => [200, 302, 303, 401].includes(r.status), () => false);
// Sign-in link: Harness issues a new token each time it starts; the cookie it sets lasts a year.
const signInUrl = () => new Promise(resolve => execFile('docker', ['logs', '--tail', '200', 'deepseek-harness'], { windowsHide: true },
  (err, out, errOut) => { const t = String(out) + String(errOut); resolve(ORIGIN + '/' + (t.match(/\?token=[\w-]+/g)?.at(-1) ?? '')); }));
// "Drawn" = nothing left to jump in: the Chat app flags data-ready; the Code app's last thing to appear is the
// model name in its message box.
const DRAWN = "document.documentElement.dataset.ready === '1' || !!document.querySelector('[data-slot=\"conversation.input.model.label\"]')?.textContent";

let win, views = {}, active = 'chat', startHidden = false, ready = false, starting = false, opening = false;
const lastAppFile = () => path.join(app.getPath('userData'), 'last-app');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const logFile = () => path.join(app.getPath('userData'), 'app.log');
const log = msg => fs.appendFile(logFile(), `${new Date().toISOString()} ${msg}\n`, () => {});

// Show the window once, when there is something to see: no empty black frame that then fills in.
const reveal = () => { log(`reveal (hidden start: ${startHidden}, visible: ${win.isVisible()})`); if (!startHidden && !win.isVisible()) win.show(); };
const layout = () => { const [width, height] = win.getContentSize(); for (const v of Object.values(views)) v.setBounds({ x: 0, y: 0, width, height }); };
function setActive(name) {
  if (!views[name]) return;
  active = name;
  log(`showing ${name}`);
  for (const [n, v] of Object.entries(views)) v.setVisible(n === name);
  views[name].webContents.focus();
  win.setTitle(views[name].webContents.getTitle() || 'Leviticus Labs');
  fs.writeFile(lastAppFile(), name, () => {});
}

async function open() {
  if (opening) return;
  opening = true;
  try {
    if (!(await harnessUp())) {
      for (const v of Object.values(views)) v.setVisible(false);
      await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(STARTING));
      starting = true;
      reveal(); // Harness is still starting: show the Starting screen rather than nothing
      while (!(await harnessUp())) await sleep(500);
    }
    if (!views.chat) for (const name of ['chat', 'code']) {
      const v = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js') } });
      v.setBackgroundColor('#000000');
      views[name] = v;
      wire(v.webContents, name);
      win.contentView.addChildView(v);
    }
    layout();
    // Already signed in (the usual case): load straight away. Otherwise sign in first (Harness's page sets the cookie).
    const signedIn = (await win.webContents.session.cookies.get({ url: ORIGIN })).some(c => c.name.startsWith('dsh-auth'));
    if (!signedIn) await views.code.webContents.loadURL(await signInUrl()).catch(() => {});
    await Promise.all(Object.entries(views).map(([n, v]) => v.webContents.loadURL(URLS[n]).catch(() => {})));
    setActive(active);
    for (let i = 0; i < 80; i++) { // up to 8s
      if (await views[active].webContents.executeJavaScript(DRAWN).catch(() => false)) break;
      await sleep(100);
    }
    ready = true;
    reveal();
  } catch (e) { log(`open failed: ${e?.stack || e}`); } finally { opening = false; }
}

// Everything each app's page needs from the window: logging, sign-in, links, shortcuts.
function wire(wc, name) {
  let signingIn = false;
  wc.on('console-message', e => { if (e.level === 'error' || e.level === 'warning') log(`${name} page ${e.level}: ${e.message}`); });
  wc.on('did-fail-load', (e, code, desc, url) => log(`${name} load failed ${code} ${desc} ${url.slice(0, 60)}`));
  wc.on('render-process-gone', (e, d) => log(`${name} page crashed: ${d.reason}`));
  wc.on('page-title-updated', (e, title) => { if (name === active) win.setTitle(title); });
  wc.on('did-navigate', async (e, url, code) => {
    log(`${name} navigated ${code} ${url.replace(/token=[\w-]+/, 'token=…').slice(0, 60)}`);
    if (code === 404 || code >= 500) return open(); // Harness mid-restart: Starting screen until it is ready
    // Sign-in cookie expired or Harness was reinstalled: it answers 401, so sign in with the current link (once),
    // then go back to this app's own page.
    if (code === 401 && !signingIn) {
      signingIn = true;
      await wc.loadURL(await signInUrl()).catch(() => {});
      if (name === 'chat') await wc.loadURL(URLS.chat).catch(() => {});
      signingIn = false;
    }
  });
  // Links to anything but the apps open in the normal browser. The Chat app's link to the engine's built-in view
  // (/?classic=1) is the Code app: switch to it instead.
  wc.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN) && !url.startsWith('data:')) { e.preventDefault(); shell.openExternal(url); }
    else if (name === 'chat' && url.includes('?classic=1')) { e.preventDefault(); setActive('code'); }
  });
  wc.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown' || !i.control) return;
    const k = i.key.toLowerCase();
    if (k === '1' && !i.shift) setActive('chat');
    else if (k === '2' && !i.shift) setActive('code');
    else if (k === 'r') wc.reload();
    else if (k === '=' || k === '+') wc.setZoomLevel(wc.getZoomLevel() + 0.5);
    else if (k === '-') wc.setZoomLevel(wc.getZoomLevel() - 0.5);
    else if (k === '0') wc.setZoomLevel(0);
    else if (i.shift && k === 'i') wc.toggleDevTools();
    else return;
    e.preventDefault();
  });
}

// Tab autocomplete (both apps, via preload.js): after a short pause in typing, DeepSeek Flash predicts the next few
// words. The call is made here so the OpenRouter key never reaches a page; it is read from the engine's credential
// store once. About $0.00002 per prediction. Only one in flight: a newer request cancels the older one.
let orKey = null, predicting = null;
const openRouterKey = () => orKey ? Promise.resolve(orKey) : new Promise(resolve => execFile('docker',
  ['exec', 'deepseek-harness', 'sh', '-c', "sed -n 's/^  OPENROUTER_API_KEY: *//p' /root/.dsh/.credentials.yaml"], { windowsHide: true },
  (err, out) => resolve(orKey = String(out || '').trim().replace(/^['"]|['"]$/g, '') || null)));
// The model repeats the last word as typed, then continues: whether that word is finished or not (and so whether a
// space comes next) is then exact, instead of a guess.
const COMPLETE = 'You autocomplete a message someone is typing to an AI assistant. Reply with ONLY this, on one line: '
  + 'their last word exactly as typed (even if unfinished), immediately followed by how they would continue: finish that '
  + 'word if it is unfinished, then the rest of their sentence, at most 10 more words, in their voice. '
  + 'No quotes, no explanations. If you cannot guess well, reply with nothing.';
/** Turn the model's "<last word><continuation>" into just the part to add after what's typed. Exported for the test. */
const suffixOf = (text, reply) => {
  const s = String(reply || '').split('\n')[0].replace(/^["'`]|["'`]$/g, '');
  const last = (text.match(/\S+\s*$/) || [''])[0].trimEnd();
  let add;
  if (last && s.startsWith(last)) add = s.slice(last.length); // the usual case: exact join
  else add = /\w$/.test(text) && /^\w/.test(s) ? ' ' + s : s; // the model skipped the repeat: assume a new word
  if (/\s$/.test(text)) add = add.trimStart(); // they already typed the space
  return add.trim() ? add.slice(0, 90) : '';
};
ipcMain.handle('lv:complete', async (e, text, context) => {
  if (!Object.values(views).some(v => v.webContents === e.sender)) return '';
  text = String(text || '').slice(-1500);
  if (text.trim().length < 4) return '';
  predicting?.abort();
  const ctl = predicting = new AbortController();
  const key = await openRouterKey();
  if (!key || ctl.signal.aborted) return '';
  try {
    const r = await net.fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: 'deepseek/deepseek-v4.1-flash', provider: { sort: 'price' }, reasoning: { enabled: false },
        max_tokens: 24, temperature: 0.2,
        messages: [
          { role: 'system', content: COMPLETE },
          ...(context ? [{ role: 'user', content: `For context, the assistant's last reply was:\n${String(context).slice(0, 800)}` }] : []),
          { role: 'user', content: `Text typed so far:\n${text}\n\nIts last word as typed: "${(text.match(/\S+\s*$/) || [''])[0].trimEnd()}"` },
        ],
      }),
    });
    if (r.status === 401) orKey = null; // key changed in Settings: read it again next time
    if (!r.ok) return '';
    return suffixOf(text, (await r.json()).choices?.[0]?.message?.content);
  } catch { return ''; }
});

// The switch in each app's top bar (app/preload.js). Only our two pages may ask.
ipcMain.on('lv:switch', (e, name) => {
  if (Object.values(views).some(v => v.webContents === e.sender) && (name === 'chat' || name === 'code')) setActive(name);
});

// Housekeeping, hidden: starting Harness if it is down, the link watcher, updates. Runs at start and on every
// open. Not `detached`: on Windows, PowerShell started detached from Electron exits 0 without running (tested).
let lastHousekeeping = 0;
const housekeeping = () => (Date.now() - lastHousekeeping > 60_000) && (lastHousekeeping = Date.now(), spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', path.join(HARNESS, 'launch.ps1'), '-WindowOpened'],
  { stdio: 'ignore', windowsHide: true }).unref()); // at most once a minute, so rapid clicks don't pile up
// A click: show now if there is something to see, otherwise open() shows it the moment the app has drawn.
const show = () => {
  startHidden = false;
  if (!win) return;
  if (ready || starting) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); views[active]?.webContents.focus(); }
  housekeeping();
};

// Fit the screen it opens on (1400x900 at most, never taller or wider than the work area), centred.
const fitScreen = () => {
  const wa = screen.getPrimaryDisplay().workArea;
  const width = Math.min(1400, wa.width - 48), height = Math.min(900, wa.height - 48);
  return { width, height, x: wa.x + Math.round((wa.width - width) / 2), y: wa.y + Math.round((wa.height - height) / 2) };
};

let quitting = false, tray;
app.on('second-instance', show); // a click on the icon while it runs (open or hidden)
app.on('before-quit', () => { quitting = true; });
app.whenReady().then(() => {
  startHidden = process.argv.includes('--hidden'); // Windows login start: load in the background, show on first click
  try { active = fs.readFileSync(lastAppFile(), 'utf8').trim() === 'code' ? 'code' : 'chat'; } catch {} // reopen where you left off
  // Start with Windows, hidden. (Not packaged, so electron.exe is told which app folder to run.)
  app.setLoginItemSettings({ openAtLogin: true, path: process.execPath, args: [__dirname, '--hidden'] });
  win = new BrowserWindow({
    ...fitScreen(), minWidth: 900, minHeight: 600, backgroundColor: '#000000', title: 'Leviticus Labs',
    icon: path.join(HARNESS, 'app.ico'), show: false, // shown by reveal() once the app has drawn
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#000000', symbolColor: '#d4d4d8', height: 36 },
  });
  win.on('resize', layout);
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } }); // X hides; Quit is in the tray
  tray = new Tray(path.join(HARNESS, 'app.ico'));
  tray.setToolTip('Leviticus Labs');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Leviticus Labs', click: show },
    { label: 'Chat', click: () => (setActive('chat'), show()) },
    { label: 'Code', click: () => (setActive('code'), show()) },
    { type: 'separator' }, { label: 'Quit', click: () => app.quit() },
  ]));
  tray.on('click', show);
  open();
  housekeeping();
});
