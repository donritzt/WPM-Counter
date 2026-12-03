'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('gebruikt één versleepbaar venster en herstelt het bij een verdwenen scherm', async () => {
  const displays = [
    { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
    { id: 2, bounds: { x: 1920, y: 0, width: 1920, height: 1080 }, workArea: { x: 1920, y: 0, width: 1920, height: 1080 } },
  ];
  const screen = new EventEmitter();
  const powerMonitor = new EventEmitter();
  screen.getAllDisplays = () => displays;
  screen.getPrimaryDisplay = () => displays[0];
  screen.screenToDipPoint = ({ x, y }) => ({ x: x / 2, y: y / 2 });
  screen.getDisplayMatching = (bounds) => displays.find(({ bounds: area }) =>
    bounds.x >= area.x && bounds.x < area.x + area.width &&
    bounds.y >= area.y && bounds.y < area.y + area.height
  ) || displays[0];
  const handlers = {};
  const ipcMain = { handle: (name, handler) => { handlers[name] = handler; } };
  const app = new EventEmitter();
  app.setPath = () => {};
  app.getPath = () => 'appdata';
  app.whenReady = () => Promise.resolve();
  const created = [];
  const sent = [];
  let serverOptions;
  let hookRestarts = 0;
  let menu;
  let tray;
  let quitCount = 0;
  app.quit = () => { quitCount++; };

  class Tray extends EventEmitter {
    constructor(icon) { super(); this.icon = icon; tray = this; }
    setToolTip(text) { this.tooltip = text; }
    setContextMenu(items) { menu = items; }
  }

  class BrowserWindow {
    constructor(options) {
      this.options = options;
      this.visible = true;
      this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height };
      this.webContents = new EventEmitter();
      this.webContents.send = (channel, state) => sent.push({ channel, state });
      this.webContents.reload = () => { this.reloaded = true; };
      created.push(this);
    }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    once() {}
    isVisible() { return this.visible; }
    hide() { this.visible = false; }
    showInactive() { this.visible = true; }
    loadURL() { return Promise.resolve(); }
    getBounds() { return { ...this.bounds }; }
    setBounds(bounds) { this.bounds = { ...bounds }; }
    destroy() { this.destroyed = true; }
    isDestroyed() { return Boolean(this.destroyed); }
  }

  const opened = [];
  const electron = { app, BrowserWindow, screen, ipcMain, powerMonitor, Tray,
    Menu: { buildFromTemplate: (items) => items }, dialog: { showErrorBox() {} },
    shell: { openExternal: async (url) => { opened.push(url); } } };
  const source = fs.readFileSync(path.join(__dirname, '..', 'desktop.js'), 'utf8');
  vm.runInNewContext(source, {
    require(name) {
      if (name === 'electron') return electron;
      if (name === './updates') return { createUpdates() { return {}; } };
      if (name === './server') return { startServer: async (options) => { serverOptions = options; return { shutdown() {}, restartHook() { hookRestarts++; } }; } };
      return require(name);
    },
    __dirname: path.join(__dirname, '..'),
    process: { once() {}, on() {} },
    console,
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(created.length, 1);
  assert.equal(tray.tooltip, 'WPM Counter');
  assert.equal(tray.icon, path.join(__dirname, '..', 'public', 'wpm.ico'));
  menu[0].click();
  assert.equal(created[0].visible, false);
  tray.emit('double-click');
  assert.equal(created[0].visible, true);
  menu[1].click();
  assert.deepEqual(opened, ['http://localhost:3000/']);
  opened.length = 0;
  menu[3].click();
  assert.equal(quitCount, 1);
  powerMonitor.emit('resume');
  assert.equal(hookRestarts, 1);
  created[0].webContents.emit('render-process-gone', {}, { reason: 'crashed' });
  assert.equal(created[0].reloaded, true);
  assert.equal(created[0].options.movable, true);
  assert.equal(created[0].options.hasShadow, false);
  assert.equal(created[0].options.icon, path.join(__dirname, '..', 'public', 'wpm.ico'));
  assert.ok(fs.statSync(created[0].options.icon).size > 0);
  created[0].setBounds({ x: 400, y: 300, width: 231, height: 142 });
  serverOptions.onToggleVisibility();
  assert.equal(created[0].visible, false);
  serverOptions.onToggleVisibility();
  assert.equal(created[0].visible, true);
  assert.equal(created[0].bounds.x, 400);
  assert.equal(created[0].bounds.y, 300);
  const click = { x: 936, y: 720, button: 1, ctrlKey: true };
  serverOptions.onMouseMove(click);
  assert.equal(sent.at(-1).channel, 'overlay:hover');
  assert.equal(sent.at(-1).state.hovered, true);
  assert.equal(sent.at(-1).state.below, false);
  const messageCount = sent.length;
  serverOptions.onMouseMove({ x: 936, y: 666 });
  assert.equal(sent.length, messageCount);
  serverOptions.onMouseMove({ x: 700, y: 666 });
  assert.equal(sent.at(-1).state.hovered, false);
  serverOptions.onMouseDown(click);
  serverOptions.onMouseUp(click);
  assert.deepEqual(opened, ['http://localhost:3000/']);
  serverOptions.onMouseDown(click);
  serverOptions.onMouseUp({ ...click, x: click.x + 14, ctrlKey: false });
  assert.deepEqual(opened, ['http://localhost:3000/', 'http://localhost:3000/']);
  serverOptions.onMouseDown({ ...click, ctrlKey: false });
  serverOptions.onMouseUp(click);
  serverOptions.onMouseDown({ ...click, y: 620 });
  serverOptions.onMouseUp({ ...click, y: 620 });
  serverOptions.onMouseDown(click);
  serverOptions.onMouseUp({ ...click, x: 960 });
  serverOptions.onMouseDown({ ...click, button: 2 });
  serverOptions.onMouseUp({ ...click, button: 2 });
  serverOptions.onToggleVisibility();
  serverOptions.onMouseDown(click);
  serverOptions.onMouseUp(click);
  serverOptions.onToggleVisibility();
  assert.equal(opened.length, 2);
  handlers['overlay:settings']({ sender: created[0].webContents }, true);
  assert.equal(created[0].bounds.width, 536);
  assert.equal(created[0].bounds.height, 362);
  assert.equal(created[0].bounds.x, 400);
  assert.equal(created[0].bounds.y + created[0].bounds.height, 442);
  handlers['overlay:settings']({ sender: created[0].webContents }, false);
  assert.equal(created[0].bounds.x, 400);
  assert.equal(created[0].bounds.y, 300);
  assert.throws(() => handlers['overlay:settings']({ sender: {} }, true), /Onbekend/);
  assert.throws(() => handlers['overlay:dock']({ sender: {} }, 'left'), /Onbekend/);
  assert.throws(() => handlers['overlay:dock']({ sender: created[0].webContents }, 'invalid'), /Ongeldige/);
  handlers['overlay:dock']({ sender: created[0].webContents }, 'left');
  assert.equal(created[0].bounds.x + 48, 0);
  assert.equal(created[0].bounds.y + 48 + 46 / 2, 540);
  handlers['overlay:dock']({ sender: created[0].webContents }, 'right');
  assert.equal(created[0].bounds.x + 48 + 135, 1920);
  assert.equal(created[0].bounds.y + 48 + 46 / 2, 540);
  handlers['overlay:dock']({ sender: created[0].webContents }, 'right');
  assert.equal(created[0].bounds.x + 48 + 135, 3840);
  serverOptions.onDock('right');
  assert.equal(created[0].bounds.x + 48 + 135, 1920);
  serverOptions.onDock('left');
  assert.equal(created[0].bounds.x + 48, 0);
  serverOptions.onDock('left');
  assert.equal(created[0].bounds.x + 48, 1920);
  created[0].setBounds({ x: 2200, y: 300, width: 231, height: 142 });
  serverOptions.onDock('left');
  assert.equal(created[0].bounds.x + 48, 1920);
  created[0].setBounds({ x: 400, y: 300, width: 231, height: 142 });
  displays[0].workArea.height = 1000;
  screen.emit('display-metrics-changed');
  assert.equal(created[0].bounds.x, 400);
  assert.equal(created[0].bounds.y, 300);

  created[0].setBounds({ x: 2200, y: 300, width: 231, height: 142 });
  handlers['overlay:dock']({ sender: created[0].webContents }, 'right');
  assert.equal(created[0].bounds.x + 48 + 135, 3840);
  assert.equal(created[0].bounds.y + 48 + 46 / 2, 540);
  created[0].setBounds({ x: 2200, y: 300, width: 231, height: 142 });
  screen.emit('display-metrics-changed');
  assert.equal(created[0].bounds.x, 2200);
  displays.pop();
  screen.emit('display-removed');
  assert.equal(created[0].bounds.x, -32);
  assert.equal(created[0].bounds.y, 890);
  assert.equal(created.length, 1);
  handlers['overlay:dock']({ sender: created[0].webContents }, 'right');
  handlers['overlay:dock']({ sender: created[0].webContents }, 'right');
  assert.equal(created[0].bounds.x + 48 + 135, 1920);
  displays.push({ id: 3, bounds: { x: 0, y: -1080, width: 1920, height: 1080 }, workArea: { x: 40, y: -1040, width: 1840, height: 1040 } });
  serverOptions.onDock('top');
  assert.equal(created[0].bounds.y + 48, 0);
  assert.equal(created[0].bounds.x + 48 + 135 / 2, 960.5);
  serverOptions.onMouseMove({ x: (created[0].bounds.x + 48 + 60) * 2, y: 20 });
  assert.equal(sent.at(-1).state.hovered, true);
  assert.equal(sent.at(-1).state.below, true);
  serverOptions.onMouseMove({ x: (created[0].bounds.x + 48 + 60) * 2, y: 140 });
  assert.equal(sent.at(-1).state.hovered, true);
  serverOptions.onMouseMove({ x: (created[0].bounds.x + 48 + 60) * 2, y: 180 });
  assert.equal(sent.at(-1).state.hovered, false);
  serverOptions.onDock('top');
  assert.equal(created[0].bounds.y + 48, -1040);
  serverOptions.onDock('top');
  assert.equal(created[0].bounds.y + 48, 0);
  serverOptions.onDock('bottom');
  assert.equal(created[0].bounds.y + 48 + 46, 1000);
  serverOptions.onDock('bottom');
  assert.equal(created[0].bounds.y + 48 + 46, 0);
});
