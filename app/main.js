// Leviticus Labs desktop window (Electron, the same shell VS Code uses): a frameless window around Harness,
// with Windows' own minimize/maximize/close drawn over the page's top bar. No browser frame, no address text.
// Kept loaded for instant opens: X hides the window instead of quitting, a click brings it straight back,
// it starts hidden at Windows login, and the tray icon has Open / Quit.
const { app, BrowserWindow, Menu, Tray, shell, nativeTheme, net } = require('electron');
const { execFile, spawn } = require('node:child_process');
const path = require('node:path');

const ORIGIN = 'http://localhost:3080';
const APP = ORIGIN + '/leviticus/index.html'; // our own app (builds/leviticus-app); Harness's own page stays at / as Classic view
let classic = false; // tray: switch between our app and Classic view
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

let win, signingIn = false, startHidden = false, ready = false, starting = false;
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Show the window once, when there is something to see: no empty black frame that then fills in.
const reveal = () => { if (!startHidden && !win.isVisible()) win.show(); };
async function open() {
  if (!(await harnessUp())) {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(STARTING));
    starting = true;
    reveal(); // Harness is still starting: show the Starting screen rather than nothing
    while (!(await harnessUp())) await sleep(500);
  }
  // Already signed in (the usual case): load straight away. Otherwise fetch the sign-in link first.
  const signedIn = (await win.webContents.session.cookies.get({ url: ORIGIN })).some(c => c.name.startsWith('dsh-auth'));
  try {
    if (!signedIn) await win.loadURL(await signInUrl()); // Harness's page sets the sign-in cookie
    await win.loadURL(classic ? ORIGIN + '/' : APP);
  } catch { return setTimeout(open, 1000); }
  // Wait (up to 8s) until the app is fully drawn, then show it: our app sets data-ready once chats and models
  // are in; Classic view's last thing to appear is the model name in the message box.
  for (let i = 0; i < 80; i++) {
    if (await win.webContents.executeJavaScript("document.documentElement.dataset.ready === '1' || !!document.querySelector('[data-slot=\"conversation.input.model.label\"]')?.textContent").catch(() => false)) break;
    await sleep(100);
  }
  ready = true;
  reveal();
}

// Housekeeping, hidden: starting Harness if it is down, the link watcher, updates. Runs at start and on every
// open. Not `detached`: on Windows, PowerShell started detached from Electron exits 0 without running (tested).
let lastHousekeeping = 0;
const housekeeping = () => (Date.now() - lastHousekeeping > 60_000) && (lastHousekeeping = Date.now(), spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', path.join(HARNESS, 'launch.ps1'), '-WindowOpened'],
  { stdio: 'ignore', windowsHide: true }).unref()); // at most once a minute, so rapid clicks don't pile up
// A click: show now if there is something to see, otherwise open() shows it the moment the app has drawn.
const show = () => {
  startHidden = false;
  if (!win) return;
  if (ready || starting) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  housekeeping();
};

let quitting = false, tray;
app.on('second-instance', show); // a click on the icon while it runs (open or hidden)
app.on('before-quit', () => { quitting = true; });
app.whenReady().then(() => {
  startHidden = process.argv.includes('--hidden'); // Windows login start: load in the background, show on first click
  // Start with Windows, hidden. (Not packaged, so electron.exe is told which app folder to run.)
  app.setLoginItemSettings({ openAtLogin: true, path: process.execPath, args: [__dirname, '--hidden'] });
  win = new BrowserWindow({
    width: 1400, height: 900, backgroundColor: '#000000', title: 'Leviticus Labs',
    icon: path.join(HARNESS, 'app.ico'), show: false, // shown by reveal() once the app has drawn
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#000000', symbolColor: '#d4d4d8', height: 36 },
  });
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } }); // X hides; Quit is in the tray
  tray = new Tray(path.join(HARNESS, 'app.ico'));
  tray.setToolTip('Leviticus Labs');
  const switchView = () => { classic = !classic; win.loadURL(classic ? ORIGIN + '/' : APP); show(); buildTray(); };
  const buildTray = () => tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Leviticus Labs', click: show },
    { label: classic ? 'Back to Leviticus Labs' : 'Classic view', click: switchView }, { type: 'separator' }, { label: 'Quit', click: () => app.quit() }]));
  buildTray();
  tray.on('click', show);
  // A small log for when something goes wrong: %APPDATA%\leviticus-labs\app.log (page errors, failed loads).
  const logFile = path.join(app.getPath('userData'), 'app.log');
  const log = msg => require('node:fs').appendFile(logFile, `${new Date().toISOString()} ${msg}\n`, () => {});
  win.webContents.on('console-message', e => { if (e.level === 'error' || e.level === 'warning') log(`page ${e.level}: ${e.message}`); });
  win.webContents.on('did-fail-load', (e, code, desc, url) => log(`load failed ${code} ${desc} ${url.slice(0, 60)}`));
  win.webContents.on('did-navigate', (e, url, code) => {
    log(`navigated ${code} ${url.replace(/token=[\w-]+/, 'token=…').slice(0, 60)}`);
    if (code === 404 || code >= 500) open(); // Harness mid-restart: back to the Starting screen until it is ready
  });
  win.webContents.on('render-process-gone', (e, d) => log(`page crashed: ${d.reason}`));
  // Sign-in cookie expired or Harness was reinstalled: it answers 401, so sign in with the current link (once).
  win.webContents.on('did-navigate', async (e, url, code) => {
    if (code === 401 && !signingIn) { // never loops
      signingIn = true;
      await win.loadURL(await signInUrl()).catch(() => {});
      if (!classic) await win.loadURL(APP).catch(() => {}); // our app sends a lost sign-in here; come back to it
    }
  });
  // Links to anything but the app open in the normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('did-navigate', (e, url) => { if (url.includes('?classic=1')) { classic = true; buildTray(); } else if (url.startsWith(APP)) { classic = false; buildTray(); } });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN) && !url.startsWith('data:')) { e.preventDefault(); shell.openExternal(url); } });
  // Shortcuts the removed menu used to provide: reload, zoom, developer tools.
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown' || !i.control) return;
    const k = i.key.toLowerCase(), wc = win.webContents;
    if (k === 'r') wc.reload();
    else if (k === '=' || k === '+') wc.setZoomLevel(wc.getZoomLevel() + 0.5);
    else if (k === '-') wc.setZoomLevel(wc.getZoomLevel() - 0.5);
    else if (k === '0') wc.setZoomLevel(0);
    else if (i.shift && k === 'i') wc.toggleDevTools();
    else return;
    e.preventDefault();
  });
  open();
  housekeeping();
});
