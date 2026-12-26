'use strict';
// Sandboxed Electron main process for Boom Wars Windows Desktop App.
const { app, BrowserWindow, shell, session } = require('electron');
const path = require('path');

// Force full hardware GPU acceleration for crisp high-FPS WebGL rendering
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('enable-gpu-rasterization');

// Single instance lock
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let mainWindow = null;

function createWindow() {
  const fs = require('fs');
  const icoPath = path.join(__dirname, 'icon.ico');
  const iconBundled = path.join(__dirname, 'public', 'icon-512.png');
  const iconDev = path.join(__dirname, '..', 'public', 'icon-512.png');
  const iconPath = fs.existsSync(icoPath) ? icoPath : fs.existsSync(iconBundled) ? iconBundled : iconDev;
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 800,
    minHeight: 540,
    backgroundColor: '#131f1b',
    title: 'Boom Wars — Tactical Battle Royale',
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  // Restrict external links to the system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Allow fullscreen / pointer-lock requests for the game itself only
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    const allowed = ['fullscreen', 'pointerLock', 'clipboard-sanitized-write'];
    callback(allowed.includes(permission));
  });

  const bundledIndex = path.join(__dirname, 'public', 'index.html');
  const devIndex = path.join(__dirname, '..', 'public', 'index.html');
  mainWindow.loadFile(fs.existsSync(bundledIndex) ? bundledIndex : devIndex);

  // Toggle native fullscreen with F11
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F11' && input.type === 'keyDown') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      event.preventDefault();
    }
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
