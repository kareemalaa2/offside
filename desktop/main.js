// OFFSIDE for Windows (Electron shell).
// The window shows the live OFFSIDE web app, so the program never needs re-installing:
// every update to the website appears here automatically. Offline it runs from the app's own cache.
// Closing the window keeps OFFSIDE running in the tray, so device reminders still beep / pop up.
const { app, BrowserWindow, shell, Tray, Menu, nativeImage } = require('electron');
const path = require('path');

const APP_URL = 'https://kareemalaa2.github.io/offside/';
const SITE = 'https://kareemalaa2.github.io/';
const ICON = path.join(__dirname, 'build', 'icon.png');

let win = null;
let tray = null;
let quitting = false;

// only one OFFSIDE window at a time
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', showWindow);

// Windows needs this for notifications to show with the OFFSIDE name/icon
app.setAppUserModelId('io.github.kareemalaa2.offside');

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: 'OFFSIDE',
    icon: ICON,
    backgroundColor: '#0b0b0d',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      backgroundThrottling: false, // keep the 1-second timers and reminders running in the tray
      spellcheck: false,
    },
  });
  win.removeMenu();
  win.once('ready-to-show', () => win.show());
  win.loadURL(APP_URL);

  // links outside OFFSIDE (phone numbers, help pages) open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(SITE)) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(SITE)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });

  // F5 / Ctrl+R reload, Ctrl+= / Ctrl+- zoom
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const ctrl = input.control || input.meta;
    if (input.key === 'F5' || (ctrl && input.key.toLowerCase() === 'r')) win.webContents.reload();
    if (ctrl && (input.key === '=' || input.key === '+')) win.webContents.setZoomLevel(win.webContents.getZoomLevel() + 0.5);
    if (ctrl && input.key === '-') win.webContents.setZoomLevel(win.webContents.getZoomLevel() - 0.5);
    if (ctrl && input.key === '0') win.webContents.setZoomLevel(0);
  });

  // first start with no internet and nothing cached yet: try again every 5 seconds
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3) setTimeout(() => win && win.loadURL(APP_URL), 5000);
  });

  // closing the window hides it to the tray (use the tray menu to really exit)
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip('OFFSIDE');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'فتح OFFSIDE', click: showWindow },
      { label: 'تحديث', click: () => win && win.webContents.reload() },
      { type: 'separator' },
      {
        label: 'خروج',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on('click', showWindow);
}

app.whenReady().then(() => {
  createWindow();
  createTray();
});
app.on('before-quit', () => {
  quitting = true;
});
app.on('window-all-closed', () => {
  if (quitting) app.quit();
});
