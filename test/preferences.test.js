'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');
const { UiohookKey } = require('uiohook-napi');
const { startServer } = require('../server');
const defaultEffects = {
  first: { threshold: 80, type: 'fire', color: '#f97316' },
  second: { threshold: 100, type: 'lightning', color: '#8dd9ff' },
  intensity: 'normal',
};

function connect(port, host) {
  const socket = new WebSocket(`ws://${host}:${port}`, { origin: `http://${host}:${port}` });
  socket.on('open', () => socket.send(JSON.stringify({ type: 'subscribe-preferences' })));
  const messages = [];
  const waiters = [];
  socket.on('message', (message) => {
    const data = JSON.parse(message.toString());
    if (!data.type) return;
    const index = waiters.findIndex((waiter) => waiter.type === data.type);
    if (index >= 0) {
      const [waiter] = waiters.splice(index, 1);
      clearTimeout(waiter.timeout);
      waiter.resolve(data);
    } else {
      messages.push(data);
    }
  });
  return {
    socket,
    next(type) {
      const index = messages.findIndex((message) => message.type === type);
      if (index >= 0) return Promise.resolve(messages.splice(index, 1)[0]);
      return new Promise((resolve, reject) => {
        const waiter = { type, resolve };
        waiter.timeout = setTimeout(() => {
          waiters.splice(waiters.indexOf(waiter), 1);
          reject(new Error(`Geen ${type}-bericht ontvangen`));
        }, 3000);
        waiters.push(waiter);
      });
    },
  };
}

function nextSnapshot(socket, predicate) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.removeListener('message', onMessage);
      reject(new Error('Geen passende meting ontvangen'));
    }, 3000);
    function onMessage(message) {
      const data = JSON.parse(message.toString());
      if (typeof data.wpm !== 'number' || !predicate(data)) return;
      clearTimeout(timeout);
      socket.removeListener('message', onMessage);
      resolve(data);
    }
    socket.on('message', onMessage);
  });
}

test('herstelt de hook na slaapstand zonder dubbele listeners', async (t) => {
  const hook = new EventEmitter();
  let starts = 0;
  let stops = 0;
  hook.start = () => { starts++; };
  hook.stop = () => { stops++; };
  const server = await startServer({ port: 0, hook });
  t.after(() => server.shutdown());
  server.restartHook();
  assert.equal(starts, 2);
  assert.equal(stops, 1);
  assert.equal(hook.listenerCount('keydown'), 1);
  const client = connect(server.port, 'localhost');
  t.after(() => client.socket.terminate());
  await client.next('preferences');
  const snapshot = nextSnapshot(client.socket, (value) => value.keystrokesInWindow === 1);
  hook.emit('keydown', { keycode: UiohookKey.A });
  assert.equal((await snapshot).keystrokesInWindow, 1);
});

test('serveert het WPM-logo voor de pagina en het browsertabblad', async (t) => {
  const hook = new EventEmitter();
  hook.start = () => {};
  hook.stop = () => {};
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wpm-logo-test-'));
  t.after(() => fs.rmdirSync(directory));
  const server = await startServer({ port: 0, hook, preferencesPath: path.join(directory, 'preferences.json') });
  t.after(() => server.shutdown());
  const base = `http://127.0.0.1:${server.port}`;
  const [page, overlayPage, logo] = await Promise.all([
    fetch(base), fetch(`${base}/overlay`), fetch(`${base}/wpm.svg`),
  ]);
  assert.equal(logo.status, 200);
  assert.match(logo.headers.get('content-type'), /^image\/svg\+xml/);
  assert.match(await logo.text(), /<svg/);
  assert.match(await page.text(), /<link rel="icon"[^>]+href="\/wpm\.svg"/);
  assert.match(await overlayPage.text(), /<link rel="icon"[^>]+href="\/wpm\.svg"/);
});

test('synchroniseert voorkeuren tussen clients en bewaart ze na herstart', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wpm-preferences-test-'));
  const preferencesPath = path.join(directory, 'preferences.json');
  const hook = new EventEmitter();
  hook.start = () => {};
  hook.stop = () => {};
  const docked = [];
  let server = await startServer({ port: 0, preferencesPath, publicPath: directory, hook, onDock: (side) => docked.push(side) });
  const clients = [];
  t.after(() => {
    for (const client of clients) client.socket.terminate();
    server.shutdown();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  const a = connect(server.port, 'localhost');
  const b = connect(server.port, '127.0.0.1');
  clients.push(a, b);
  assert.equal((await a.next('preferences')).preferences, null);
  assert.equal((await b.next('preferences')).preferences, null);
  const reloadA = a.next('reload');
  const reloadB = b.next('reload');
  fs.writeFileSync(path.join(directory, 'styles.css'), 'body {}');
  await Promise.all([reloadA, reloadB]);
  a.socket.send(JSON.stringify({ type: 'dock', side: 'right' }));
  assert.equal((await a.next('dock-result')).side, 'right');
  assert.deepEqual(docked, ['right']);
  a.socket.send(JSON.stringify({ type: 'dock', side: 'invalid' }));
  assert.match((await a.next('dock-error')).message, /niet worden verplaatst/);

  const firstA = nextSnapshot(a.socket, (snapshot) => snapshot.keystrokesInWindow === 10);
  const firstB = nextSnapshot(b.socket, (snapshot) => snapshot.keystrokesInWindow === 10);
  for (let i = 0; i < 10; i++) hook.emit('keydown', { keycode: UiohookKey.A });
  const [snapshotA, snapshotB] = await Promise.all([firstA, firstB]);
  assert.deepEqual(snapshotA, snapshotB);
  assert.equal(snapshotA.wpm, 12);
  assert.ok(snapshotA.displayWpm > 0 && snapshotA.displayWpm <= snapshotA.wpm);

  a.socket.send(JSON.stringify({ type: 'subscribe-averages' }));
  const averages = await a.next('hourly-averages');
  assert.equal(averages.periods.length, 1);
  assert.equal(averages.periods[0].average, 12);
  assert.equal(averages.periods[0].current, true);

  const resetA = nextSnapshot(a.socket, (snapshot) => snapshot.keystrokesInWindow === 0);
  const resetB = nextSnapshot(b.socket, (snapshot) => snapshot.keystrokesInWindow === 0);
  a.socket.send('reset');
  const [afterResetA, afterResetB] = await Promise.all([resetA, resetB]);
  assert.deepEqual(afterResetA, afterResetB);
  assert.equal(afterResetA.displayWpm, 0);

  a.socket.send(JSON.stringify({ type: 'migrate-preferences', theme: 'ice', shape: 'pill' }));
  assert.deepEqual((await a.next('preferences')).preferences, { theme: 'ice', shape: 'pill', effects: defaultEffects });
  assert.deepEqual((await b.next('preferences')).preferences, { theme: 'ice', shape: 'pill', effects: defaultEffects });

  b.socket.send(JSON.stringify({ type: 'preferences', theme: 'mint', shape: 'outline' }));
  assert.deepEqual((await a.next('preferences')).preferences, { theme: 'mint', shape: 'outline', effects: defaultEffects });
  assert.deepEqual((await b.next('preferences')).preferences, { theme: 'mint', shape: 'outline', effects: defaultEffects });
  b.socket.send(JSON.stringify({ type: 'preferences', theme: 'invalid', shape: 'pill' }));
  assert.match((await b.next('preferences-error')).message, /Ongeldige/);
  b.socket.send(JSON.stringify({ type: 'migrate-preferences', theme: 'amber', shape: 'pill' }));
  assert.deepEqual((await b.next('preferences')).preferences, { theme: 'mint', shape: 'outline', effects: defaultEffects });

  const effects = {
    first: { threshold: 45, type: 'neon', color: '#123abc' },
    second: { threshold: 110, type: 'ice', color: '#aabbcc' },
    intensity: 'high',
  };
  const expected = { theme: 'champagne', shape: 'glass', effects };
  a.socket.send(JSON.stringify({ type: 'preferences', ...expected }));
  assert.deepEqual((await a.next('preferences')).preferences, expected);
  assert.deepEqual((await b.next('preferences')).preferences, expected);
  for (const invalid of [
    { ...effects, second: { ...effects.second, threshold: 45 } },
    { ...effects, first: { ...effects.first, color: 'red' } },
    { ...effects, intensity: 'extreme' },
  ]) {
    a.socket.send(JSON.stringify({ type: 'preferences', theme: 'champagne', shape: 'glass', effects: invalid }));
    assert.match((await a.next('preferences-error')).message, /Ongeldige/);
  }
  b.socket.send(JSON.stringify({ type: 'preferences', theme: 'rose', shape: 'rail' }));
  const legacyUpdate = { theme: 'rose', shape: 'rail', effects };
  assert.deepEqual((await a.next('preferences')).preferences, legacyUpdate);
  assert.deepEqual((await b.next('preferences')).preferences, legacyUpdate);

  a.socket.terminate();
  b.socket.terminate();
  server.shutdown();
  server = await startServer({ port: 0, preferencesPath, hook });
  const c = connect(server.port, 'localhost');
  clients.push(c);
  assert.deepEqual((await c.next('preferences')).preferences, legacyUpdate);
});

test('stuurt geen nieuwe berichten naar een oudere widget zonder voorkeurenprotocol', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wpm-legacy-test-'));
  const hook = new EventEmitter();
  hook.start = () => {};
  hook.stop = () => {};
  const server = await startServer({ port: 0, preferencesPath: path.join(directory, 'preferences.json'), hook });
  const legacy = new WebSocket(`ws://127.0.0.1:${server.port}`, { origin: `http://127.0.0.1:${server.port}` });
  const received = [];
  legacy.on('message', (message) => received.push(JSON.parse(message.toString())));
  const modern = connect(server.port, 'localhost');
  t.after(() => {
    legacy.terminate();
    modern.socket.terminate();
    server.shutdown();
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await modern.next('preferences');
  modern.socket.send(JSON.stringify({ type: 'preferences', theme: 'ice', shape: 'minimal' }));
  await modern.next('preferences');
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.ok(received.some((message) => typeof message.wpm === 'number'));
  assert.ok(received.every((message) => !message.type || message.type === 'state'));
});

test('behoudt eerder opgeslagen thema en stijl bij toevoegen van effecten', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wpm-old-settings-test-'));
  const preferencesPath = path.join(directory, 'preferences.json');
  fs.writeFileSync(preferencesPath, JSON.stringify({ theme: 'ice', shape: 'pill' }));
  const hook = new EventEmitter();
  hook.start = () => {};
  hook.stop = () => {};
  const server = await startServer({ port: 0, preferencesPath, hook });
  const client = connect(server.port, 'localhost');
  t.after(() => {
    client.socket.terminate();
    server.shutdown();
    fs.rmSync(directory, { recursive: true, force: true });
  });
  assert.deepEqual((await client.next('preferences')).preferences, {
    theme: 'ice', shape: 'pill', effects: defaultEffects,
  });
});

test('schakelt de widget eenmaal per Ctrl+1 in of uit zonder de meting te stoppen', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wpm-shortcut-test-'));
  const hook = new EventEmitter();
  hook.start = () => {};
  hook.stop = () => {};
  let toggles = 0;
  const mouseEvents = [];
  const server = await startServer({
    port: 0,
    preferencesPath: path.join(directory, 'preferences.json'),
    hook,
    onToggleVisibility: () => { toggles++; },
    onMouseDown: (event) => mouseEvents.push(['down', event.x]),
    onMouseUp: (event) => mouseEvents.push(['up', event.x]),
    onMouseMove: (event) => mouseEvents.push(['move', event.x]),
  });

  const client = connect(server.port, 'localhost');
  let stopped = false;
  t.after(() => {
    client.socket.terminate();
    if (!stopped) server.shutdown();
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await client.next('preferences');
  hook.emit('mousedown', { x: 10 });
  hook.emit('mouseup', { x: 10 });
  hook.emit('mousemove', { x: 10 });
  assert.deepEqual(mouseEvents, [['down', 10], ['up', 10], ['move', 10]]);
  const one = { keycode: UiohookKey['1'], ctrlKey: true };
  const snapshot = nextSnapshot(client.socket, (value) => value.keystrokesInWindow === 1);
  hook.emit('keydown', one);
  hook.emit('keydown', one);
  assert.equal(toggles, 1);
  hook.emit('keyup', one);
  hook.emit('keydown', one);
  assert.equal(toggles, 2);
  hook.emit('keydown', { keycode: UiohookKey.A });
  await snapshot;
  hook.emit('keyup', one);
  hook.emit('keydown', { ...one, shiftKey: true });
  hook.emit('keyup', one);
  hook.emit('keydown', { ...one, altKey: true });
  hook.emit('keyup', one);
  hook.emit('keydown', { ...one, metaKey: true });
  hook.emit('keyup', one);
  hook.emit('keydown', { keycode: UiohookKey['1'], shiftKey: true });
  hook.emit('keyup', one);
  hook.emit('keydown', { keycode: UiohookKey['1'] });
  hook.emit('keyup', one);
  assert.equal(toggles, 2);
  server.shutdown();
  stopped = true;
  assert.equal(hook.listenerCount('keydown'), 0);
  assert.equal(hook.listenerCount('keyup'), 0);
  assert.equal(hook.listenerCount('mousedown'), 0);
  assert.equal(hook.listenerCount('mouseup'), 0);
  assert.equal(hook.listenerCount('mousemove'), 0);
});

test('verplaatst de widget eenmaal per Ctrl+pijl en negeert andere combinaties', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wpm-dock-shortcut-test-'));
  const hook = new EventEmitter();
  hook.start = () => {};
  hook.stop = () => {};
  const docked = [];
  const server = await startServer({
    port: 0,
    preferencesPath: path.join(directory, 'preferences.json'),
    hook,
    onDock: (side) => docked.push(side),
  });
  t.after(() => {
    server.shutdown();
    fs.rmdirSync(directory);
  });
  const left = { keycode: UiohookKey.ArrowLeft, ctrlKey: true };
  const right = { keycode: UiohookKey.ArrowRight, ctrlKey: true };
  hook.emit('keydown', left);
  hook.emit('keydown', left);
  hook.emit('keyup', left);
  hook.emit('keydown', left);
  hook.emit('keyup', left);
  hook.emit('keydown', right);
  hook.emit('keyup', right);
  for (const modifier of ['altKey', 'shiftKey', 'metaKey']) {
    hook.emit('keydown', { ...left, [modifier]: true });
    hook.emit('keyup', left);
  }
  hook.emit('keydown', { keycode: UiohookKey.ArrowLeft });
  hook.emit('keydown', left);
  hook.emit('keyup', left);
  hook.emit('keydown', { keycode: UiohookKey.ArrowLeft, altKey: true });
  hook.emit('keyup', left);
  hook.emit('keydown', { keycode: UiohookKey.ArrowUp, ctrlKey: true });
  hook.emit('keydown', { keycode: UiohookKey.ArrowDown, ctrlKey: true });
  assert.deepEqual(docked, ['left', 'left', 'right', 'top', 'bottom']);
});
