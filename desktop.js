'use strict';

const { app, BrowserWindow, dialog, ipcMain, Menu, powerMonitor, screen, shell, Tray } = require('electron');
const path = require('node:path');
const { startServer } = require('./server');
const { createUpdates } = require('./updates');

app.setPath('userData', path.join(app.getPath('appData'), 'wpm-overlay'));

const WIDGET_WIDTH = 135;
const WIDGET_HEIGHT = 46;
const EFFECT_PADDING = 48;
const WIDTH = WIDGET_WIDTH + EFFECT_PADDING * 2;
const HEIGHT = WIDGET_HEIGHT + EFFECT_PADDING * 2;
const SETTINGS_WIDTH = 440 + EFFECT_PADDING * 2;
const SETTINGS_HEIGHT = 305 + HEIGHT - 85;
const MARGIN = 16;
const CLICK_TOLERANCE = 10;
const CONTROLS_HEIGHT = 33;
let overlay;
let defaultBounds;
let stopServer;
let restartHook;
let tray;
let widgetPress;
let lastDock;
let hoverState;

function boundsFor(display) {
  const area = display.workArea;
  return {
    x: area.x + MARGIN - EFFECT_PADDING,
    y: area.y + area.height - WIDGET_HEIGHT - EFFECT_PADDING - MARGIN,
    width: WIDTH,
    height: HEIGHT,
  };
}

function syncDisplays() {
  const displays = screen.getAllDisplays();
  const nextDefaultBounds = boundsFor(screen.getPrimaryDisplay());
  if (!overlay) {
    overlay = new BrowserWindow({
      ...nextDefaultBounds,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      movable: true,
      skipTaskbar: true,
      show: false,
      alwaysOnTop: true,
      title: 'WPM Overlay',
      icon: path.join(__dirname, 'public', 'wpm.ico'),
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    overlay.setAlwaysOnTop(true, 'screen-saver');
    overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    overlay.once('ready-to-show', () => overlay.showInactive());
    overlay.webContents.on('did-fail-load', (_event, code, description) => {
      console.error(`Overlay kon niet laden (${code}): ${description}`);
    });
    overlay.webContents.on('did-finish-load', () => { hoverState = undefined; });
    overlay.webContents.on('render-process-gone', (_event, details) => {
      console.error('Overlayproces gestopt:', details.reason);
      if (!overlay.isDestroyed()) overlay.webContents.reload();
    });
    overlay.loadURL('http://localhost:3000/overlay').catch((error) => {
      console.error('Overlay kon niet laden:', error.message);
    });
  } else {
    const bounds = overlay.getBounds();
    const atDefault = bounds.x === defaultBounds.x &&
      bounds.y + bounds.height - HEIGHT === defaultBounds.y;
    const widget = widgetBounds(bounds);
    const visible = displays.some(({ workArea }) =>
      widget.x < workArea.x + workArea.width && widget.x + widget.width > workArea.x &&
      widget.y < workArea.y + workArea.height && widget.y + widget.height > workArea.y
    );
    if (atDefault || !visible) {
      overlay.setBounds({
        ...nextDefaultBounds,
        y: nextDefaultBounds.y + HEIGHT - bounds.height,
        width: bounds.width,
        height: bounds.height,
      });
    }
  }
  defaultBounds = nextDefaultBounds;
}

function widgetBounds(bounds) {
  return {
    x: bounds.x + EFFECT_PADDING,
    y: bounds.y + bounds.height - EFFECT_PADDING - WIDGET_HEIGHT,
    width: WIDGET_WIDTH,
    height: WIDGET_HEIGHT,
  };
}

ipcMain.handle('overlay:settings', (event, open) => {
  if (typeof open !== 'boolean') throw new TypeError('Ongeldige instellingenstatus');
  if (!overlay || overlay.webContents !== event.sender) throw new Error('Onbekend overlayvenster');

  const bounds = overlay.getBounds();
  const area = screen.getDisplayMatching(widgetBounds(bounds)).workArea;
  const width = open ? Math.min(SETTINGS_WIDTH, area.width) : WIDTH;
  const height = open ? Math.min(SETTINGS_HEIGHT, area.height) : HEIGHT;
  const x = open ? Math.max(area.x - EFFECT_PADDING, Math.min(bounds.x, area.x + area.width - width + EFFECT_PADDING)) : bounds.x;
  const y = open ? Math.max(area.y, Math.min(bounds.y + bounds.height - height, area.y + area.height - height + EFFECT_PADDING)) :
    bounds.y + bounds.height - height;
  overlay.setBounds({ x, y, width, height });
});

function dockOverlay(side) {
  if (!overlay) throw new Error('Widget is niet beschikbaar');
  if (!['left', 'right', 'top', 'bottom'].includes(side)) throw new TypeError('Ongeldige schermrand');

  const bounds = overlay.getBounds();
  const display = screen.getDisplayMatching(widgetBounds(bounds));
  let target = display;
  if (lastDock && lastDock.side === side && lastDock.displayId === display.id &&
      lastDock.x === bounds.x && lastDock.y === bounds.y) {
    const vertical = side === 'top' || side === 'bottom';
    const displays = screen.getAllDisplays().slice().sort((a, b) =>
      (vertical ? a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x :
        a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y) || a.id - b.id
    );
    const index = displays.findIndex((item) => item.id === display.id);
    if (index >= 0) {
      const direction = side === 'right' || side === 'bottom' ? 1 : -1;
      target = displays[(index + direction + displays.length) % displays.length];
    }
  }
  const area = side === 'top' || side === 'bottom' ? target.workArea : target.bounds;
  const x = side === 'left' ? area.x - EFFECT_PADDING :
    side === 'right' ? area.x + area.width - WIDGET_WIDTH - EFFECT_PADDING :
      area.x + Math.round((area.width - WIDGET_WIDTH) / 2) - EFFECT_PADDING;
  const y = side === 'top' ? area.y - EFFECT_PADDING :
    side === 'bottom' ? area.y + area.height - WIDGET_HEIGHT - EFFECT_PADDING :
      area.y + Math.round((area.height - WIDGET_HEIGHT) / 2) - EFFECT_PADDING;
  overlay.setBounds({ x, y, width: WIDTH, height: HEIGHT });
  lastDock = { side, displayId: target.id, x, y };
  overlay.webContents.send('overlay:docked');
}

function toggleOverlayVisibility() {
  if (!overlay) return;
  if (overlay.isVisible()) overlay.hide();
  else overlay.showInactive();
}

function widgetPoint(event) {
  if (!overlay || !overlay.isVisible()) return null;
  const point = screen.screenToDipPoint({ x: event.x, y: event.y });
  const bounds = overlay.getBounds();
  const widget = widgetBounds(bounds);
  if (point.x < widget.x || point.x >= widget.x + widget.width ||
      point.y < widget.y || point.y >= widget.y + widget.height) return null;
  return point;
}

function onMouseDown(event) {
  widgetPress = event.button === 1 && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey
    ? widgetPoint(event) : null;
}

function onMouseMove(event) {
  if (!overlay || !overlay.isVisible()) return;
  const point = screen.screenToDipPoint({ x: event.x, y: event.y });
  const widget = widgetBounds(overlay.getBounds());
  const area = screen.getDisplayMatching(widget).workArea;
  const below = widget.y - CONTROLS_HEIGHT < area.y;
  const top = widget.y - (below ? 0 : CONTROLS_HEIGHT);
  const bottom = widget.y + widget.height + (below ? CONTROLS_HEIGHT : 0);
  const hovered = point.x >= widget.x && point.x < widget.x + widget.width &&
    point.y >= top && point.y < bottom;
  if (!hoverState || hovered !== hoverState.hovered || below !== hoverState.below) {
    hoverState = { hovered, below };
    overlay.webContents.send('overlay:hover', hoverState);
  }
}

function onMouseUp(event) {
  const start = widgetPress;
  widgetPress = null;
  if (!start || event.button !== 1 || event.altKey || event.shiftKey || event.metaKey) return;
  const end = widgetPoint(event);
  if (!end || Math.abs(end.x - start.x) > CLICK_TOLERANCE || Math.abs(end.y - start.y) > CLICK_TOLERANCE) return;
  openDashboard();
}

function openDashboard() {
  shell.openExternal('http://localhost:3000/').catch((error) => {
    console.error('De WPM-pagina kon niet worden geopend:', error.message);
    dialog.showErrorBox('WPM-pagina kon niet worden geopend', error.message);
  });
}

function createTray() {
  tray = new Tray(path.join(__dirname, 'public', 'wpm.ico'));
  tray.setToolTip('WPM Counter');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Widget tonen / verbergen', click: toggleOverlayVisibility },
    { label: 'Dashboard openen', click: openDashboard },
    { type: 'separator' },
    { label: 'Afsluiten', click: () => app.quit() },
  ]));
  tray.on('double-click', () => {
    if (overlay && !overlay.isVisible()) overlay.showInactive();
  });
}

ipcMain.handle('overlay:dock', (event, side) => {
  if (!overlay || overlay.webContents !== event.sender) throw new Error('Onbekend overlayvenster');
  dockOverlay(side);
});

const UPDATE_CHECK_INTERVAL = 6 * 60 * 60 * 1000;
let updates;

async function handleUpdateState(state) {
  const options = { type: 'info', title: 'WPM Counter', defaultId: 0, cancelId: 1, noLink: true };
  try {
    if (state.status === 'available') {
      const { response } = await dialog.showMessageBox({
        ...options,
        message: `Nieuwe versie ${state.version} is beschikbaar.`,
        detail: 'Wil je de update nu downloaden?',
        buttons: ['Downloaden', 'Later'],
      });
      if (response === 0) await updates.download();
    } else if (state.status === 'downloaded') {
      const { response } = await dialog.showMessageBox({
        ...options,
        message: `Versie ${state.version} is klaar om te installeren.`,
        detail: 'WPM Counter sluit kort en start automatisch opnieuw.',
        buttons: ['Nu installeren', 'Later'],
      });
      if (response === 0) updates.install();
    }
  } catch (error) {
    console.error('Updateactie mislukt:', error.message);
  }
}

function startUpdates() {
  const { autoUpdater } = require('electron-updater');
  updates = createUpdates(autoUpdater, (state) => { void handleUpdateState(state); });
  void updates.check();
  setInterval(() => { void updates.check(); }, UPDATE_CHECK_INTERVAL).unref();
}

const hasInstanceLock = !app.isPackaged || app.requestSingleInstanceLock();
if (!hasInstanceLock) app.quit();

app.whenReady().then(async () => {
  if (!hasInstanceLock) return;
  try {
    const server = await startServer({
      preferencesPath: path.join(app.getPath('userData'), 'display-preferences.json'),
      onDock: dockOverlay,
      onToggleVisibility: toggleOverlayVisibility,
      onMouseDown,
      onMouseUp,
      onMouseMove,
    });
    stopServer = server.shutdown;
    restartHook = server.restartHook;
    syncDisplays();
    createTray();
    powerMonitor.on('resume', () => {
      try {
        restartHook();
      } catch (error) {
        console.error('Toetsenregistratie herstellen mislukt:', error.message);
        dialog.showErrorBox('WPM Counter', `Toetsenregistratie herstellen mislukt. Herstart de app.\n${error.message}`);
      }
    });
    screen.on('display-added', syncDisplays);
    screen.on('display-removed', syncDisplays);
    screen.on('display-metrics-changed', syncDisplays);
    if (app.isPackaged) startUpdates();
  } catch (error) {
    console.error('WPM kon niet starten:', error.message);
    dialog.showErrorBox('WPM kon niet starten', error.message);
    app.exit(1);
  }
});

app.on('before-quit', () => {
  if (stopServer) stopServer();
});
process.once('SIGINT', () => app.quit());
process.once('SIGTERM', () => app.quit());
process.on('message', (message) => {
  if (message?.type === 'wpm:shutdown') app.quit();
});
process.on('disconnect', () => app.quit());
