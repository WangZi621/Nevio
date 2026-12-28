// Nevio for the desktop: the pilot app in its own window, with the model inside the download.
//
// The app's files and the model are served from the installation itself (nevio://pilot/...), so cases are
// scored on this computer and the app window makes no network requests at all. The one thing that uses the
// internet is sign-in: the same Cloudflare Access login as the web version, so only people on a pilot
// site can open it. Once signed in, it works offline for 30 days.
const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, session, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const WEB = path.join(__dirname, 'web');
const ORIGIN = 'nevio://pilot';
const START = `${ORIGIN}/app/index.html`;
// The address Access guards. Tests point it at a local server (only when run from source: `defaultApp`);
// an installed app always uses the real one.
const GATE = (process.defaultApp && process.env.NEVIO_GATE_URL) || 'https://nevio.systems/app/';
const OFFLINE_DAYS = 30;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

protocol.registerSchemesAsPrivileged([{ scheme: 'nevio', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

let main = null;     // the app
let other = null;    // the sign-in window or the "you're offline" page
let signInSession = null;

// ---------------------------------------------------------------- the app's own files
async function serve(request) {
  const url = new URL(request.url);
  const notFound = () => new Response('Not found', { status: 404 });
  if (url.host !== 'pilot') return notFound();
  const file = path.join(WEB, path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(WEB + path.sep)) return notFound();
  try {
    const body = await fs.readFile(file);
    return new Response(body, { headers: { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Content-Length': String(body.length) } });
  } catch {
    return notFound();
  }
}

// ---------------------------------------------------------------- who may open it
const stampFile = () => path.join(app.getPath('userData'), 'signed-in.json');
// A time in the future (a changed clock or an edited file) doesn't count.
async function lastSignIn() {
  try { const at = Number(JSON.parse(await fs.readFile(stampFile(), 'utf8')).at); return at > 0 && at <= Date.now() + 5 * 60000 ? at : 0; } catch { return 0; }
}
// If the file can't be written, the app still opens; it just needs the internet again next time.
const markSignedIn = () => fs.writeFile(stampFile(), JSON.stringify({ at: Date.now() })).catch(() => {});
// Signed out at the gate, or by the person: nothing left that could open the app without signing in again.
const forgetSignIn = async () => { await fs.rm(stampFile(), { force: true }).catch(() => {}); await signInSession.clearCache(); };
const APP_MARK = '/app/app.js'; // what the app's own page always loads; a Wi-Fi or proxy page doesn't

// Ask the guarded address, never a cached answer: the app's page means Access lets this person in, a
// redirect means they must sign in.
function checkAccess() {
  return new Promise(resolve => {
    const request = net.request({ url: GATE, session: signInSession, useSessionCookies: true, redirect: 'manual', cache: 'no-store' });
    const timer = setTimeout(() => { done('offline'); request.abort(); }, 8000);
    const done = state => { clearTimeout(timer); resolve(state); };
    request.on('redirect', () => { done('signed-out'); request.abort(); });
    request.on('response', response => {
      const code = response.statusCode;
      let page = '';
      response.on('data', part => { if (page.length < 1e6) page += part.toString('utf8'); });
      response.on('end', () => done(code === 200 && page.includes(APP_MARK) ? 'signed-in' : code === 401 || code === 403 ? 'signed-out' : 'offline'));
      response.on('error', () => done('offline'));
    });
    request.on('error', () => done('offline'));
    request.end();
  });
}

async function start() {
  const state = await checkAccess();
  if (state === 'signed-in') { await markSignedIn(); return openApp(); }
  if (state === 'signed-out') { await forgetSignIn(); return openSignIn(); }
  if (Date.now() - await lastSignIn() < OFFLINE_DAYS * 864e5) return openApp();
  return openOffline();
}

// ---------------------------------------------------------------- windows
const PREFS = { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false };
const external = url => {
  try {
    const u = new URL(url);
    // an email to us, with a subject and text at most (the feedback form writes them)
    const mail = u.protocol === 'mailto:' && u.pathname === 'hello@nevio.systems' && url.length < 2000 && [...u.searchParams.keys()].every(k => k === 'subject' || k === 'body');
    if (mail || (u.protocol === 'https:' && ['nevio.systems', 'www.nevio.systems', 'github.com'].includes(u.hostname))) shell.openExternal(url);
  } catch { /* not an address */ }
};
const replaceOther = next => { const old = other; other = next; if (old && !old.isDestroyed()) old.destroy(); };

function openApp() {
  if (main && !main.isDestroyed()) { main.focus(); return; }
  main = new BrowserWindow({ width: 1180, height: 860, minWidth: 380, minHeight: 600, title: 'Nevio', backgroundColor: '#EEF4FC', autoHideMenuBar: true, webPreferences: { ...PREFS, preload: path.join(__dirname, 'preload.js') } });
  const contents = main.webContents;
  contents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  contents.on('will-navigate', (event, url) => { if (!url.startsWith(`${ORIGIN}/app/`)) { event.preventDefault(); external(url); } });
  // The app asks before a case that isn't saved is thrown away. Electron would otherwise just refuse to close.
  contents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(main, { type: 'question', buttons: ['Stay', 'Leave'], defaultId: 0, cancelId: 0, message: "Leave this case? It hasn't been saved." });
    if (choice === 1) event.preventDefault();
  });
  main.on('closed', () => { main = null; });
  // No direct connections around the block on network requests, and a crashed page comes back by itself.
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  contents.on('render-process-gone', (event, details) => { if (details.reason !== 'clean-exit' && main && !main.isDestroyed()) contents.reload(); });
  main.loadURL(START);
  replaceOther(null);
}

function openSignIn() {
  const window = new BrowserWindow({ width: 520, height: 720, title: 'Sign in to Nevio', backgroundColor: '#F7FAFE', autoHideMenuBar: true, webPreferences: { ...PREFS, session: signInSession } });
  const contents = window.webContents;
  const allowed = url => { try { const u = new URL(url); return u.origin === new URL(GATE).origin || u.hostname.endsWith('.cloudflareaccess.com'); } catch { return false; } };
  contents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  contents.on('will-navigate', (event, url) => { if (!allowed(url)) { event.preventDefault(); external(url); } });
  contents.on('did-navigate', async (event, url, code) => {
    // Back on the guarded address with the app's own page: Access has let this person in.
    if (code !== 200 || !url.startsWith(GATE)) return;
    const own = await contents.executeJavaScript(`document.documentElement.outerHTML.includes(${JSON.stringify(APP_MARK)})`).catch(() => false);
    if (own) { await markSignedIn(); openApp(); }
  });
  // No internet: say so, instead of an empty window.
  contents.on('did-fail-load', (event, code, text, url, isMainFrame) => { if (isMainFrame && code !== -3 && !window.isDestroyed()) openOffline(); });
  window.loadURL(GATE).catch(() => {});
  replaceOther(window);
}

function openOffline() {
  const window = new BrowserWindow({ width: 520, height: 520, title: 'Nevio', backgroundColor: '#F7FAFE', autoHideMenuBar: true, webPreferences: PREFS });
  window.webContents.on('will-navigate', (event, url) => { event.preventDefault(); if (url === `${ORIGIN}/desktop/retry`) start(); });
  window.loadURL(`${ORIGIN}/desktop/offline.html`);
  replaceOther(window);
}

async function signOut() {
  const open = main && !main.isDestroyed() ? main : null;
  const options = { type: 'question', buttons: ['Cancel', 'Sign out'], defaultId: 0, cancelId: 0, message: 'Sign out of Nevio?', detail: "Saved cases stay on this computer. A case you haven't saved is lost." };
  if (open && dialog.showMessageBoxSync(open, options) !== 1) return;
  await signInSession.clearStorageData();
  await forgetSignIn();
  openSignIn();          // first, so the app doesn't quit for having no window
  if (open) open.destroy();
}

const inApp = code => () => { if (main && !main.isDestroyed()) main.webContents.executeJavaScript(code).catch(() => {}); };
const menu = () => Menu.buildFromTemplate([
  ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
  { label: 'File', submenu: [{ label: 'Sign out', click: signOut }, { role: 'quit' }] },
  { role: 'editMenu' },
  { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
  { label: 'Help', submenu: [{ label: 'How to use Nevio', click: inApp("location.hash = '#/help'") }, { label: 'Email the Nevio team', click: () => external('mailto:hello@nevio.systems') }, { type: 'separator' }, { label: `Version ${app.getVersion()}`, enabled: false }] },
]);

// ---------------------------------------------------------------- start
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const window = main || other; if (window) { if (window.isMinimized()) window.restore(); window.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    protocol.handle('nevio', serve);
    ipcMain.on('nevio-signout', () => signOut());
    ipcMain.on('nevio-confirm', (event, message) => {
      event.returnValue = dialog.showMessageBoxSync(BrowserWindow.fromWebContents(event.sender), { type: 'question', buttons: ['Cancel', 'OK'], defaultId: 0, cancelId: 0, message: String(message) }) === 1;
    });

    // The app's own window never goes online: nothing about a case can leave this computer.
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (details, callback) => callback({ cancel: true }));
    // The camera (a USB dermatoscope) is for the app's own pages only, and never the microphone.
    session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
      const own = String(details.requestingUrl || '').startsWith(`${ORIGIN}/`);
      // the camera (never the microphone), and writing the chart note to the clipboard (never reading it)
      // and keeping its saved cases (persistent storage)
      callback(own && (['clipboard-sanitized-write', 'persistent-storage'].includes(permission) || (permission === 'media' && !(details.mediaTypes || []).includes('audio'))));
    });
    session.defaultSession.setPermissionCheckHandler((contents, permission, origin) => ['media', 'clipboard-sanitized-write', 'persistent-storage'].includes(permission) && String(origin).startsWith(ORIGIN));

    // The sign-in window keeps its own cookies, and doesn't download the web app a second time.
    signInSession = session.fromPartition('persist:signin');
    // No spell checker, so no dictionary is downloaded in the background.
    for (const s of [session.defaultSession, signInSession]) { s.setSpellCheckerEnabled(false); s.setSpellCheckerLanguages([]); }
    signInSession.webRequest.onBeforeRequest({ urls: ['https://nevio.systems/app/sw.js*', 'https://nevio.systems/assets/model/*', 'https://nevio.systems/assets/ort/*'] }, (details, callback) => callback({ cancel: true }));
    signInSession.setPermissionRequestHandler((contents, permission, callback) => callback(false));

    Menu.setApplicationMenu(menu());
    start();
  });
}
