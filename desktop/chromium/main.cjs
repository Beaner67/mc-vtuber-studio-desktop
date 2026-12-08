const { app, BrowserWindow, dialog, ipcMain, screen, session } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { createInterface } = require('node:readline');

let studio;
let relay;
let quitting = false;

function fail(message) {
  if (quitting) return;
  quitting = true;
  dialog.showErrorBox('MC VTuber Studio', message);
  app.quit();
}

function startRelay() {
  return new Promise((resolve, reject) => {
    relay = spawn(path.join(process.resourcesPath, 'studio-relay'), ['--relay', '--parent-stdin'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let diagnostic = '';
    relay.stderr.on('data', chunk => { diagnostic = (diagnostic + chunk).slice(-2048); });
    const timer = setTimeout(() => reject(new Error('The local OBS relay did not start in time.')), 15000);
    relay.once('error', err => { clearTimeout(timer); reject(err); });
    relay.once('exit', () => {
      clearTimeout(timer);
      const message = diagnostic.trim() || 'The local OBS relay stopped.';
      if (studio) fail(message);
      else reject(new Error(message));
    });
    createInterface({ input: relay.stdout }).on('line', line => {
      const match = /^Studio: (http:\/\/127\.0\.0\.1:\d+\/)\s*$/.exec(line);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
}

function savedWindow(file) {
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    const { x, y, width, height } = state;
    if (![x, y, width, height].every(Number.isInteger) || width < 1 || height < 1) return {};
    if (screen.getAllDisplays().some(({ workArea: a }) =>
      x >= a.x && y >= a.y && x + 96 <= a.x + a.width && y + 36 <= a.y + a.height)) return state;
  } catch { /* First launch or stale geometry. */ }
  return {};
}

async function openStudio() {
  const url = await startRelay();
  const file = path.join(app.getPath('userData'), 'window.json');
  const saved = savedWindow(file);
  studio = new BrowserWindow({
    width: saved.width ?? 1440, height: saved.height ?? 900, x: saved.x, y: saved.y,
    minWidth: 1100, minHeight: 700, show: false, frame: false, backgroundColor: '#101013',
    icon: path.join(process.resourcesPath, 'studio.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  const contents = studio.webContents;
  const origin = new URL(url).origin;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event, target) => { if (target !== url) event.preventDefault(); });
  const allowed = new Set(['media', 'clipboard-sanitized-write', 'fullscreen']);
  session.defaultSession.setPermissionCheckHandler((wc, permission, requestingOrigin, details) =>
    wc === contents && requestingOrigin === origin && (!details.embeddingOrigin || details.embeddingOrigin === origin) && allowed.has(permission));
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(wc === contents && details.isMainFrame && details.requestingUrl === url && allowed.has(permission));
  });
  ipcMain.on('studio-window', (event, cmd) => {
    if (event.sender !== contents || event.senderFrame !== contents.mainFrame || event.senderFrame.url !== url) return;
    if (cmd === 'minimize') studio.minimize();
    if (cmd === 'maximize') studio.isMaximized() ? studio.unmaximize() : studio.maximize();
    if (cmd === 'close') studio.close();
  });
  studio.on('close', () => {
    try { fs.writeFileSync(file, JSON.stringify({ ...studio.getNormalBounds(), maximized: studio.isMaximized() })); }
    catch (err) { console.error('Could not save window position:', err.message); }
  });
  studio.once('ready-to-show', () => { if (saved.maximized) studio.maximize(); studio.show(); });
  await studio.loadURL(url);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (studio && !studio.isDestroyed()) { if (studio.isMinimized()) studio.restore(); studio.focus(); }
  });
  app.on('before-quit', () => { quitting = true; relay?.stdin.end(); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(openStudio).catch(err => fail(err.message));
}
