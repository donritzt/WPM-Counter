'use strict';

const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { uIOhook, UiohookKey } = require('uiohook-napi');
const { WebSocketServer, WebSocket } = require('ws');

const WINDOW_MS = 10_000;
const ACTIVE_MS = 3_000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_HOURS = 24;
const PORT = 3000;
const HOST = '127.0.0.1';
const THEMES = new Set(['mono', 'amber', 'ice', 'mint', 'slate', 'champagne', 'rose', 'amethyst']);
const SHAPES = new Set(['minimal', 'outline', 'pill', 'glass', 'rail']);
const EFFECTS = new Set(['off', 'fire', 'lightning', 'neon', 'ice']);
const INTENSITIES = new Set(['low', 'normal', 'high']);
const DEFAULT_EFFECTS = {
  first: { threshold: 80, type: 'fire', color: '#f97316' },
  second: { threshold: 100, type: 'lightning', color: '#8dd9ff' },
  intensity: 'normal',
};
const DEFAULT_PREFERENCES_PATH = path.join(
  process.env.APPDATA || path.join(os.homedir(), '.config'),
  'wpm-overlay',
  'display-preferences.json'
);

function validPreferences(value) {
  return value !== null && typeof value === 'object' &&
    THEMES.has(value.theme) && SHAPES.has(value.shape) &&
    (value.effects === undefined || validEffects(value.effects));
}

function validEffects(effects) {
  const validTier = (tier) => tier && typeof tier === 'object' &&
    Number.isInteger(tier.threshold) && tier.threshold >= 0 && tier.threshold <= 300 &&
    EFFECTS.has(tier.type) && typeof tier.color === 'string' && /^#[0-9a-f]{6}$/i.test(tier.color);
  return effects && typeof effects === 'object' && validTier(effects.first) && validTier(effects.second) &&
    effects.first.threshold < effects.second.threshold && INTENSITIES.has(effects.intensity);
}

function normalizePreferences(value, existingEffects = DEFAULT_EFFECTS) {
  const effects = value.effects === undefined ? existingEffects : value.effects;
  return {
    theme: value.theme,
    shape: value.shape,
    effects: {
      first: { threshold: effects.first.threshold, type: effects.first.type, color: effects.first.color },
      second: { threshold: effects.second.threshold, type: effects.second.type, color: effects.second.color },
      intensity: effects.intensity,
    },
  };
}

function readPreferences(file) {
  let contents;
  try {
    contents = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const preferences = JSON.parse(contents);
  if (!validPreferences(preferences)) throw new Error('Ongeldige opgeslagen weergavevoorkeuren');
  return normalizePreferences(preferences);
}

const characterKeys = new Set([
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('').map((key) => UiohookKey[key]),
  ...[
    'Space', 'Semicolon', 'Equal', 'Comma', 'Minus', 'Period', 'Slash',
    'Backquote', 'BracketLeft', 'Backslash', 'BracketRight', 'Quote',
    'Numpad0', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5',
    'Numpad6', 'Numpad7', 'Numpad8', 'Numpad9', 'NumpadMultiply',
    'NumpadAdd', 'NumpadSubtract', 'NumpadDecimal', 'NumpadDivide',
  ].map((key) => UiohookKey[key]),
  0x0056, // Extra character key on ISO keyboards.
]);

function isCharacterKey(event) {
  // Ctrl+Alt can be AltGr, which produces characters on many layouts.
  return characterKeys.has(event.keycode) && !event.metaKey &&
    !(event.ctrlKey && !event.altKey) && !(event.altKey && !event.ctrlKey);
}

function createMeter() {
  let timestamps = [];
  let paused = false;

  function prune(now) {
    timestamps = timestamps.filter((timestamp) => now - timestamp < WINDOW_MS);
  }

  return {
    record(event, now = Date.now()) {
      if (!paused && isCharacterKey(event)) {
        prune(now);
        timestamps.push(now);
      }
    },
    snapshot(now = Date.now()) {
      prune(now);
      const idle = timestamps.length ? Math.max(0, now - timestamps[timestamps.length - 1]) : WINDOW_MS;
      const fade = Math.max(0, Math.min(1, (WINDOW_MS - idle) / (WINDOW_MS - ACTIVE_MS)));
      return {
        wpm: Math.round((timestamps.length / 5) * 6 * fade),
        active: !paused && timestamps.length > 0 && idle < ACTIVE_MS,
        keystrokesInWindow: timestamps.length,
      };
    },
    setPaused(value) {
      paused = value;
      timestamps = [];
    },
    reset() {
      timestamps = [];
    },
    isPaused() {
      return paused;
    },
  };
}

function createHourlyAverages(start) {
  let periodStart = start;
  let sum = 0;
  let count = 0;
  const completed = [];

  function advance(now) {
    const elapsed = Math.floor((now - periodStart) / HOUR_MS);
    if (elapsed < 1) return false;
    const firstRetained = Math.max(0, elapsed - MAX_HOURS);
    for (let index = firstRetained; index < elapsed; index++) {
      completed.push({
        start: periodStart + index * HOUR_MS,
        end: periodStart + (index + 1) * HOUR_MS,
        average: index === 0 && count ? Math.round(sum / count) : null,
        current: false,
      });
    }
    if (completed.length > MAX_HOURS) completed.splice(0, completed.length - MAX_HOURS);
    periodStart += elapsed * HOUR_MS;
    sum = 0;
    count = 0;
    return true;
  }

  return {
    record(now, snapshot) {
      const changed = advance(now);
      if (snapshot.active) {
        sum += snapshot.wpm;
        count++;
      }
      return changed;
    },
    periods() {
      return [{
        start: periodStart,
        end: periodStart + HOUR_MS,
        average: count ? Math.round(sum / count) : null,
        current: true,
      }, ...completed.slice().reverse()];
    },
  };
}

async function startServer({
  port = PORT,
  preferencesPath = DEFAULT_PREFERENCES_PATH,
  publicPath = path.join(__dirname, 'public'),
  hook = uIOhook,
  onDock,
  onToggleVisibility,
  onMouseDown,
  onMouseUp,
  onMouseMove,
} = {}) {
  const meter = createMeter();
  let displayedWpm = 0;
  let lastDisplayUpdate = Date.now();
  const hourlyAverages = createHourlyAverages(lastDisplayUpdate);
  let lastAveragesBroadcast = lastDisplayUpdate;
  let latestSnapshot = { ...meter.snapshot(lastDisplayUpdate), displayWpm: 0 };
  let preferences = readPreferences(preferencesPath);
  const files = {
    '/': ['index.html', 'text/html; charset=utf-8'],
    '/overlay': ['overlay.html', 'text/html; charset=utf-8'],
    '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
    '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
    '/wpm.svg': ['wpm.svg', 'image/svg+xml'],
  };

  const server = http.createServer((request, response) => {
    const file = files[request.url];
    if (request.method !== 'GET' || !file) {
      response.writeHead(404);
      response.end('Niet gevonden');
      return;
    }
    fs.readFile(path.join(publicPath, file[0]), (error, data) => {
      if (error) {
        console.error('Kan een paginabestand niet lezen:', error.message);
        response.writeHead(500);
        response.end('Interne serverfout');
        return;
      }
      response.writeHead(200, {
        'Content-Type': file[1],
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(data);
    });
  });

  const sockets = new WebSocketServer({
    server,
    maxPayload: 1024,
    verifyClient: ({ origin }) => {
      const actualPort = server.address().port;
      return origin === `http://localhost:${actualPort}` || origin === `http://127.0.0.1:${actualPort}`;
    },
  });
  const preferenceSubscribers = new WeakSet();
  const averagesSubscribers = new WeakSet();

  function broadcast(data) {
    const message = JSON.stringify(data);
    for (const client of sockets.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(message);
    }
  }

  function broadcastState() {
    broadcast({ type: 'state', paused: meter.isPaused() });
    displayedWpm = 0;
    lastDisplayUpdate = Date.now();
    latestSnapshot = { ...meter.snapshot(lastDisplayUpdate), displayWpm: 0 };
    broadcast(latestSnapshot);
  }

  function broadcastMeasurement() {
    const now = Date.now();
    const snapshot = meter.snapshot(now);
    const newHour = hourlyAverages.record(now, snapshot);
    const progress = Math.min(Math.max(0, now - lastDisplayUpdate) / 140, 1);
    displayedWpm += (snapshot.wpm - displayedWpm) * progress;
    if (snapshot.keystrokesInWindow === 0) displayedWpm = 0;
    lastDisplayUpdate = now;
    latestSnapshot = { ...snapshot, displayWpm: Math.round(displayedWpm) };
    broadcast(latestSnapshot);
    if (newHour || now - lastAveragesBroadcast >= 5000) {
      const message = JSON.stringify({ type: 'hourly-averages', periods: hourlyAverages.periods() });
      for (const client of sockets.clients) {
        if (client.readyState === WebSocket.OPEN && averagesSubscribers.has(client)) client.send(message);
      }
      lastAveragesBroadcast = now;
    }
  }

  function preferencesMessage() {
    return { type: 'preferences', preferences };
  }

  function broadcastToSubscribers(data) {
    const message = JSON.stringify(data);
    for (const client of sockets.clients) {
      if (client.readyState === WebSocket.OPEN && preferenceSubscribers.has(client)) client.send(message);
    }
  }

  sockets.on('connection', (socket) => {
    socket.send(JSON.stringify({ type: 'state', paused: meter.isPaused() }));
    socket.send(JSON.stringify(latestSnapshot));
    socket.on('error', (error) => console.error('WebSocket-fout:', error.message));
    socket.on('message', (message, isBinary) => {
      if (isBinary) return;
      const command = message.toString();
      if (command === 'pause') meter.setPaused(true);
      else if (command === 'resume') meter.setPaused(false);
      else if (command === 'reset') meter.reset();
      else {
        let update;
        try {
          update = JSON.parse(command);
        } catch (error) {
          console.error('Ongeldige WebSocket-opdracht:', error.message);
          return;
        }
        if (update?.type === 'subscribe-preferences') {
          preferenceSubscribers.add(socket);
          socket.send(JSON.stringify(preferencesMessage()));
          return;
        }
        if (update?.type === 'subscribe-averages') {
          averagesSubscribers.add(socket);
          socket.send(JSON.stringify({ type: 'hourly-averages', periods: hourlyAverages.periods() }));
          return;
        }
        if (update?.type === 'dock') {
          if ((update.side !== 'left' && update.side !== 'right') || typeof onDock !== 'function') {
            socket.send(JSON.stringify({ type: 'dock-error', message: 'Widget kan niet worden verplaatst' }));
            return;
          }
          try {
            onDock(update.side);
            socket.send(JSON.stringify({ type: 'dock-result', side: update.side }));
          } catch (error) {
            console.error('Widget kon niet worden verplaatst:', error.message);
            socket.send(JSON.stringify({ type: 'dock-error', message: 'Widget kon niet worden verplaatst' }));
          }
          return;
        }
        if (update?.type !== 'preferences' && update?.type !== 'migrate-preferences') return;
        if (!preferenceSubscribers.has(socket)) {
          socket.send(JSON.stringify({ type: 'preferences-error', message: 'Weergave-instellingen zijn niet verbonden' }));
          return;
        }
        if (!validPreferences(update)) {
          socket.send(JSON.stringify({ type: 'preferences-error', message: 'Ongeldige weergave-instellingen' }));
          return;
        }
        if (update.type === 'migrate-preferences' && preferences !== null) {
          socket.send(JSON.stringify(preferencesMessage()));
          return;
        }
        const next = normalizePreferences(update, preferences?.effects);
        try {
          fs.mkdirSync(path.dirname(preferencesPath), { recursive: true });
          const temporaryPath = `${preferencesPath}.tmp`;
          fs.writeFileSync(temporaryPath, JSON.stringify(next), 'utf8');
          fs.renameSync(temporaryPath, preferencesPath);
        } catch (error) {
          console.error('Weergavevoorkeuren konden niet worden opgeslagen:', error.message);
          socket.send(JSON.stringify({ type: 'preferences-error', message: 'Opslaan van weergave-instellingen mislukt' }));
          return;
        }
        preferences = next;
        broadcastToSubscribers(preferencesMessage());
        return;
      }
      broadcastState();
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => {
      server.removeListener('error', reject);
      server.on('error', (error) => console.error('Serverfout:', error.message));
      let oneDown = false;
      const arrowsDown = new Set();
      const arrowSides = new Map([
        [UiohookKey.ArrowLeft, 'left'],
        [UiohookKey.ArrowRight, 'right'],
        [UiohookKey.ArrowUp, 'top'],
        [UiohookKey.ArrowDown, 'bottom'],
      ]);
      const onKeydown = (event) => {
        if (typeof onToggleVisibility === 'function' && event.keycode === UiohookKey['1']) {
          if (!oneDown && event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
            onToggleVisibility();
          }
          oneDown = true;
        }
        if (typeof onDock === 'function' && arrowSides.has(event.keycode)) {
          if (!arrowsDown.has(event.keycode) && event.ctrlKey &&
              !event.altKey && !event.shiftKey && !event.metaKey) {
            try {
              onDock(arrowSides.get(event.keycode));
            } catch (error) {
              console.error('Widget kon niet worden verplaatst:', error.message);
            }
          }
          arrowsDown.add(event.keycode);
        }
        meter.record(event);
      };
      const onKeyup = (event) => {
        if (event.keycode === UiohookKey['1']) oneDown = false;
        arrowsDown.delete(event.keycode);
      };
      hook.on('keydown', onKeydown);
      hook.on('keyup', onKeyup);
      if (onMouseDown) hook.on('mousedown', onMouseDown);
      if (onMouseUp) hook.on('mouseup', onMouseUp);
      if (onMouseMove) hook.on('mousemove', onMouseMove);
      const removeHookListeners = () => {
        hook.removeListener('keydown', onKeydown);
        hook.removeListener('keyup', onKeyup);
        if (onMouseDown) hook.removeListener('mousedown', onMouseDown);
        if (onMouseUp) hook.removeListener('mouseup', onMouseUp);
        if (onMouseMove) hook.removeListener('mousemove', onMouseMove);
      };
      try {
        hook.start();
      } catch (error) {
        removeHookListeners();
        sockets.close();
        server.close();
        reject(error);
        return;
      }
      let reloadTimer;
      let frontendWatcher;
      try {
        if (!publicPath.includes('.asar')) {
          frontendWatcher = fs.watch(publicPath, (_event, filename) => {
            if (filename && !['index.html', 'overlay.html', 'styles.css', 'app.js', 'wpm.svg'].includes(filename.toString())) return;
            clearTimeout(reloadTimer);
            reloadTimer = setTimeout(() => {
              broadcastToSubscribers({ type: 'reload' });
            }, 300);
          });
          frontendWatcher.on('error', (error) => {
            console.error('Automatisch vernieuwen van de weergave is gestopt:', error.message);
            broadcastToSubscribers({ type: 'reload-error', message: 'Automatisch vernieuwen is gestopt' });
          });
        }
      } catch (error) {
        hook.stop();
        removeHookListeners();
        sockets.close();
        server.close();
        reject(error);
        return;
      }
      const actualPort = server.address().port;
      console.log(`WPM-widget beschikbaar op http://localhost:${actualPort}`);
      const interval = setInterval(broadcastMeasurement, 100);
      let hookRunning = true;
      resolve({ port: actualPort, restartHook: () => {
        if (hookRunning) {
          hook.stop();
          hookRunning = false;
        }
        oneDown = false;
        arrowsDown.clear();
        hook.start();
        hookRunning = true;
      }, shutdown: () => {
        clearInterval(interval);
        clearTimeout(reloadTimer);
        frontendWatcher?.close();
        if (hookRunning) hook.stop();
        removeHookListeners();
        for (const client of sockets.clients) client.terminate();
        sockets.close();
        server.close();
      } });
    });
  });
}

if (require.main === module) {
  startServer().then(({ shutdown }) => {
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  }).catch((error) => {
    console.error('WPM-server kon niet starten:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { createMeter, createHourlyAverages, isCharacterKey, startServer };
