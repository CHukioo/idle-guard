'use strict';

const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  powerMonitor,
  ipcMain,
  Notification,
  nativeImage,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { moveMouseInCircle } = require('./mouse');

const CIRCLE_DURATION_MS = 5000;
const CIRCLE_RADIUS_PX = 60;

const DEFAULTS = {
  enabled: true,
  idleValue: 1,
  idleUnit: 'minutes', // 'seconds' | 'minutes'
  hotkey: 'Control+Shift+F6',
  launchAtStartup: false,
};

const HOTKEYS = ['Control+Shift+F6', 'Control+Alt+F6', 'Alt+Shift+F6', 'Control+F6'];

let settings = { ...DEFAULTS };
let tray = null;
let win = null;
let isQuitting = false;
let isMoving = false;
let registeredHotkey = null;

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const asset = (name) => path.join(__dirname, '..', 'assets', name);

function loadSettings() {
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    settings = { ...DEFAULTS, ...raw };
  } catch {
    settings = { ...DEFAULTS };
  }
  sanitizeSettings();
}

function sanitizeSettings() {
  if (!HOTKEYS.includes(settings.hotkey)) settings.hotkey = DEFAULTS.hotkey;
  if (settings.idleUnit !== 'seconds' && settings.idleUnit !== 'minutes') {
    settings.idleUnit = DEFAULTS.idleUnit;
  }
  let v = Number(settings.idleValue);
  if (!Number.isFinite(v)) v = DEFAULTS.idleValue;
  v = Math.round(v);
  const min = settings.idleUnit === 'seconds' ? 10 : 1;
  const max = settings.idleUnit === 'seconds' ? 3600 : 240;
  settings.idleValue = Math.min(max, Math.max(min, v));
  settings.enabled = Boolean(settings.enabled);
  settings.launchAtStartup = Boolean(settings.launchAtStartup);
}

function saveSettings() {
  try {
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  } catch (err) {
    console.error('Failed to save settings:', err);
  }
}

function idleThresholdSeconds() {
  return settings.idleUnit === 'minutes' ? settings.idleValue * 60 : settings.idleValue;
}

function hotkeyLabel() {
  return settings.hotkey.replace('Control', 'Ctrl').replace(/\+/g, ' + ');
}

function applyLoginItem() {
  if (!app.isPackaged) return; // avoid registering the dev electron.exe
  app.setLoginItemSettings({ openAtLogin: settings.launchAtStartup });
}

function registerHotkey() {
  if (registeredHotkey) {
    globalShortcut.unregister(registeredHotkey);
    registeredHotkey = null;
  }
  const ok = globalShortcut.register(settings.hotkey, toggleEnabled);
  if (ok) registeredHotkey = settings.hotkey;
  return ok;
}

function notify(body) {
  if (Notification.isSupported()) {
    new Notification({ title: 'IdleGuard', body, silent: true }).show();
  }
}

function toggleEnabled() {
  settings.enabled = !settings.enabled;
  saveSettings();
  updateTray();
  notify(
    settings.enabled
      ? `Active — mouse will move after ${settings.idleValue} ${settings.idleUnit} of inactivity.`
      : `Paused — press ${hotkeyLabel()} to reactivate.`
  );
  if (win && !win.isDestroyed()) {
    win.webContents.send('state-changed', publicState());
  }
}

function publicState() {
  return { ...settings, hotkeys: HOTKEYS, isMoving };
}

function updateTray() {
  if (!tray) return;
  const icon = settings.enabled ? 'tray-active.ico' : 'tray-paused.ico';
  tray.setImage(nativeImage.createFromPath(asset(icon)));
  tray.setToolTip(`IdleGuard — ${settings.enabled ? 'Active' : 'Paused'} (${hotkeyLabel()})`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Settings', click: showWindow },
      { type: 'separator' },
      {
        label: `Active\t${hotkeyLabel()}`,
        type: 'checkbox',
        checked: settings.enabled,
        click: toggleEnabled,
      },
      { type: 'separator' },
      {
        label: 'Quit IdleGuard',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ])
  );
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(asset('tray-active.ico')));
  tray.on('double-click', showWindow);
  updateTray();
}

function createWindow() {
  win = new BrowserWindow({
    width: 440,
    height: 620,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    icon: asset('tray-active.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });
}

function showWindow() {
  if (!win || win.isDestroyed()) createWindow();
  win.show();
  win.focus();
}

function startIdleLoop() {
  setInterval(() => {
    if (!settings.enabled || isMoving) return;
    if (powerMonitor.getSystemIdleTime() >= idleThresholdSeconds()) {
      isMoving = true;
      moveMouseInCircle(CIRCLE_DURATION_MS, CIRCLE_RADIUS_PX).finally(() => {
        isMoving = false;
      });
    }
  }, 1000);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', showWindow);

  app.whenReady().then(() => {
    app.setAppUserModelId('com.idleguard.app');
    loadSettings();
    applyLoginItem();
    createTray();
    createWindow();
    registerHotkey();
    startIdleLoop();
  });

  app.on('window-all-closed', () => {
    // Keep running in the tray.
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });
}

ipcMain.handle('settings:get', () => publicState());

ipcMain.handle('settings:set', (_event, patch) => {
  const prevHotkey = settings.hotkey;
  settings = { ...settings, ...patch };
  sanitizeSettings();
  saveSettings();
  if (settings.hotkey !== prevHotkey) registerHotkey();
  applyLoginItem();
  updateTray();
  return publicState();
});
