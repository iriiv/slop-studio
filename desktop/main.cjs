const { app, BrowserWindow, dialog, shell, session, Menu } = require('electron');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const port = 18787;
const origin = 'http://127.0.0.1:' + port;
const key = randomUUID();
let studio;
let closeServer;
let closing = false;

function external(raw) {
  if (!URL.canParse(raw)) return;
  const url = new URL(raw);
  const codex = url.protocol === 'codex:' && (
    (url.host === 'threads' && /^\/[\da-f-]{36}$/i.test(url.pathname)) ||
    (url.host === 'new' && path.isAbsolute(url.searchParams.get('path') || ''))
  );
  if (codex || url.protocol === 'https:') {
    void shell.openExternal(url.href).catch(() => dialog.showErrorBox('Cannot open link', 'Check the default application for this link.'));
  }
}

function focus() {
  if (!studio || studio.isDestroyed()) return;
  if (studio.isMinimized()) studio.restore();
  studio.show();
  studio.focus();
}

async function openStudio() {
  if (!app.isPackaged) app.dock?.setIcon(path.join(__dirname, 'icon.png'));
  process.env.SLOP_DATA_DIR = path.join(app.getPath('userData'), 'data');
  process.env.SLOP_PROJECTS_DIR = path.join(app.getPath('home'), 'Slop Studio Games');
  // Applications started outside a terminal often lack user-installed CLI paths.
  if (process.platform !== 'win32') {
    const home = app.getPath('home');
    process.env.PATH = [process.env.PATH, '/usr/local/bin', '/opt/homebrew/bin',
      path.join(home, '.local/bin'), path.join(home, '.npm-global/bin')].filter(Boolean).join(':');
  }
  const { startStudio } = await import('./server/src/desktop.mjs');
  closeServer = await startStudio(port, key);
  const local = session.defaultSession;
  local.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  local.webRequest.onBeforeSendHeaders((details, callback) => {
    if (new URL(details.url).origin === origin) details.requestHeaders['X-Studio-Key'] = key;
    else delete details.requestHeaders['X-Studio-Key'];
    callback({ requestHeaders: details.requestHeaders });
  });
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  studio = new BrowserWindow({
    width: 1440, height: 920, minWidth: 850, minHeight: 600, show: false,
    title: 'Slop Studio', backgroundColor: '#211c39', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false },
  });
  const guard = (event, url) => {
    if (new URL(url).origin === origin) return;
    event.preventDefault();
    external(url);
  };
  studio.webContents.on('will-navigate', guard);
  studio.webContents.on('will-redirect', guard);
  studio.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(origin + '/api/')) return {
      action: 'allow', overrideBrowserWindowOptions: { parent: studio,
        webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true } },
    };
    external(url);
    return { action: 'deny' };
  });
  studio.once('ready-to-show', focus);
  studio.on('closed', () => app.quit());
  await studio.loadURL(origin);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', focus);
  app.on('before-quit', event => {
    if (!closeServer) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    void closeServer().finally(() => { closeServer = undefined; app.quit(); });
  });
  app.whenReady().then(openStudio).catch(error => {
    dialog.showErrorBox('Slop Studio could not start', error.code === 'EADDRINUSE'
      ? 'Local port 18787 is busy. Close the other instance and try again.' : error.message);
    app.quit();
  });
}
