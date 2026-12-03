'use strict';

const wpm = document.querySelector('#wpm');
const widget = document.querySelector('#widget');
widget.insertAdjacentHTML('afterbegin', `
  <svg class="effect-art" viewBox="0 0 225 136" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="flame-gradient" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
        <stop offset="0" stop-color="var(--effect-color)" stop-opacity="0"/>
        <stop offset=".25" stop-color="var(--effect-color)" stop-opacity=".5"/>
        <stop offset=".8" stop-color="var(--effect-color)" stop-opacity=".9"/>
        <stop offset="1" stop-color="var(--effect-color)" stop-opacity=".3"/>
      </linearGradient>
      <linearGradient id="flame-core" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="var(--effect-color)" stop-opacity="0"/>
        <stop offset=".6" stop-color="var(--effect-color)" stop-opacity=".65"/>
        <stop offset="1" stop-color="white" stop-opacity=".65"/>
      </linearGradient>
    </defs>
    <g class="flame-art">
      <g class="flame-body" fill="url(#flame-gradient)">
        <path d="M47 48 C42 43 46 37 52 33 C49 39 53 40 55 42 C56 36 60 32 58 25 C65 31 68 40 63 48 Z"/>
        <path d="M67 48 C63 42 69 38 70 31 C72 36 73 38 75 40 C78 33 82 29 79 19 C89 27 91 38 84 48 Z"/>
        <path d="M92 48 C88 42 95 36 96 29 C97 34 100 37 102 39 C105 31 111 27 108 17 C118 25 120 39 111 48 Z"/>
        <path d="M117 48 C113 43 120 37 121 32 C123 36 125 39 127 41 C131 34 137 30 134 22 C144 29 145 39 138 48 Z"/>
        <path d="M145 48 C141 43 148 39 149 31 C151 36 153 38 155 40 C158 35 163 31 161 25 C170 31 173 41 166 48 Z"/>
        <path d="M172 49 C169 45 175 40 176 34 C182 38 187 45 182 50 Z"/>
      </g>
      <g class="flame-inner" fill="url(#flame-core)" opacity=".7">
        <path d="M52 48 C49 44 53 40 56 35 C56 42 62 43 63 48 Z"/>
        <path d="M73 48 C70 43 77 40 78 34 C79 41 85 43 86 48 Z"/>
        <path d="M97 48 C94 43 101 40 104 33 C104 41 110 43 111 48 Z"/>
        <path d="M126 48 C123 44 130 40 132 34 C133 41 140 44 141 48 Z"/>
        <path d="M155 48 C152 44 159 41 160 36 C162 42 168 44 169 48 Z"/>
      </g>
      <g class="flame-embers" fill="var(--effect-color)">
        <circle cx="59" cy="25" r=".65"/><circle cx="91" cy="23" r=".55"/>
        <circle cx="122" cy="25" r=".7"/><circle cx="161" cy="23" r=".55"/>
      </g>
    </g>
    <g class="lightning-art" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <g class="lightning-trace">
        <path d="M46 48 L38 43 43 37 51 38 58 31 66 34 73 27 83 31 91 24 101 29 109 23 119 29 128 25 139 30 149 24 157 31 167 28 174 36 183 36 187 43 181 48 M183 48 L193 53 187 59 195 65 187 70 194 76 185 82 188 88 179 91 M178 91 L169 98 160 94 152 101 143 97 134 103 124 98 114 104 105 98 95 102 86 96 77 101 69 95 60 99 51 92 44 91 M44 91 L35 86 40 80 31 74 38 68 30 62 38 56 37 51 46 48"/>
        <path d="M58 31 L55 24 50 21 M73 27 L76 19 72 14 M101 29 L104 20 100 16 M139 30 L143 21 150 18 M167 28 L171 20 177 17 M193 53 L201 49 205 43 M195 65 L204 68 209 64 M194 76 L202 81 205 88 M160 94 L164 102 169 105 M124 98 L121 107 125 112 M86 96 L82 105 75 108 M51 92 L46 100 39 104 M31 74 L22 76 18 82 M38 56 L28 51 25 45"/>
      </g>
      <g class="lightning-branches">
        <path d="M50 38 L46 30 39 28 M83 31 L86 23 92 19 M119 29 L124 19 119 13 M149 24 L153 18 159 16 M187 59 L198 57 202 54 M185 82 L198 85 201 91 M143 97 L138 107 132 110 M105 98 L99 108 94 111 M60 99 L55 107 49 110 M38 68 L24 66 20 61"/>
      </g>
    </g>
  </svg>
`);
const dot = document.querySelector('#status-dot');
const status = document.querySelector('#status');
const pause = document.querySelector('#pause');
const reset = document.querySelector('#reset');
const settingsToggle = document.querySelector('#settings-toggle');
const settingsClose = document.querySelector('#settings-close');
const settingsPanel = document.querySelector('#settings-panel');
const themeSelect = document.querySelector('#theme');
const shapeSelect = document.querySelector('#shape');
const firstThreshold = document.querySelector('#first-threshold');
const firstEffect = document.querySelector('#first-effect');
const firstColor = document.querySelector('#first-color');
const secondThreshold = document.querySelector('#second-threshold');
const secondEffect = document.querySelector('#second-effect');
const secondColor = document.querySelector('#second-color');
const effectIntensity = document.querySelector('#effect-intensity');
const preferenceFields = [themeSelect, shapeSelect, firstThreshold, firstEffect, firstColor,
  secondThreshold, secondEffect, secondColor, effectIntensity];
const preferencesMessage = document.querySelector('#preferences-message');
const averagesBody = document.querySelector('#averages-body');
const averagesChart = document.querySelector('#averages-chart');
const chartData = document.querySelector('#chart-data');
const chartMax = document.querySelector('#chart-max');
const chartEmpty = document.querySelector('#chart-empty');
const preferenceKey = 'wpm-display-preferences';
const themes = ['mono', 'amber', 'ice', 'mint', 'slate', 'champagne', 'rose', 'amethyst'];
const shapes = ['minimal', 'outline', 'pill', 'glass', 'rail'];
const effectTypes = ['fire', 'lightning', 'neon', 'ice'];
const defaultEffects = {
  first: { threshold: 80, type: 'fire', color: '#f97316' },
  second: { threshold: 100, type: 'lightning', color: '#8dd9ff' },
  intensity: 'normal',
};
const dockButtons = document.querySelectorAll('[data-dock]');
if (document.body.classList.contains('overlay-page') && !window.overlayWindow) {
  document.body.classList.replace('overlay-page', 'dashboard-page');
  settingsPanel.hidden = false;
  settingsToggle.setAttribute('aria-expanded', 'true');
}
let socket;
let lastMessageAt = Date.now();
let paused = false;
let hasConnected = false;
let reloading = false;
let preferencesTimeout;
let currentPreferences = { theme: 'mono', shape: 'minimal', effects: defaultEffects };
let lastDisplayValue = null;
let legacyPreferences = null;

function renderEffect() {
  const { first, second, intensity } = currentPreferences.effects;
  const selected = lastDisplayValue !== null && lastDisplayValue > second.threshold ? second :
    lastDisplayValue !== null && lastDisplayValue > first.threshold ? first : null;
  for (const type of effectTypes) widget.classList.toggle(`on-${type}`, selected?.type === type);
  if (selected && selected.type !== 'off') widget.style.setProperty('--effect-color', selected.color);
  widget.dataset.intensity = intensity;
}

function applyPreferences(preferences) {
  const theme = themes.includes(preferences?.theme) ? preferences.theme : 'mono';
  const shape = shapes.includes(preferences?.shape) ? preferences.shape : 'minimal';
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.shape = shape;
  themeSelect.value = theme;
  shapeSelect.value = shape;
  const effects = preferences?.effects || defaultEffects;
  firstThreshold.value = String(effects.first.threshold);
  firstEffect.value = effects.first.type;
  firstColor.value = effects.first.color;
  secondThreshold.value = String(effects.second.threshold);
  secondEffect.value = effects.second.type;
  secondColor.value = effects.second.color;
  effectIntensity.value = effects.intensity;
  currentPreferences = { theme, shape, effects };
  renderEffect();
}

try {
  const saved = localStorage.getItem(preferenceKey);
  if (saved) {
    const parsed = JSON.parse(saved);
    if (themes.includes(parsed?.theme) && shapes.includes(parsed?.shape)) {
      legacyPreferences = { theme: parsed.theme, shape: parsed.shape, effects: parsed.effects || defaultEffects };
      applyPreferences(legacyPreferences);
    }
  }
} catch (error) {
  console.error('Eerdere weergavevoorkeuren konden niet worden gelezen:', error);
}

function savePreferences() {
  if (socket.readyState !== WebSocket.OPEN) {
    applyPreferences(currentPreferences);
    preferencesMessage.textContent = 'GEEN VERBINDING';
    return;
  }
  const first = Number(firstThreshold.value);
  const second = Number(secondThreshold.value);
  if (firstThreshold.value === '' || secondThreshold.value === '' ||
      !Number.isInteger(first) || !Number.isInteger(second) ||
      first < 0 || second > 300 || first >= second) {
    preferencesMessage.textContent = 'DREMPEL 2 MOET HOGER ZIJN (0–300 WPM)';
    return;
  }
  const effects = {
    first: { threshold: first, type: firstEffect.value, color: firstColor.value },
    second: { threshold: second, type: secondEffect.value, color: secondColor.value },
    intensity: effectIntensity.value,
  };
  preferencesMessage.textContent = 'OPSLAAN...';
  socket.send(JSON.stringify({ type: 'preferences', theme: themeSelect.value, shape: shapeSelect.value, effects }));
}

function renderAverages(periods) {
  const format = new Intl.DateTimeFormat('nl-NL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const rows = periods.map((period) => {
    const row = document.createElement('tr');
    const range = document.createElement('td');
    const average = document.createElement('td');
    range.textContent = `${format.format(period.start)} - ${format.format(period.end)}${period.current ? ' *' : ''}`;
    average.textContent = period.average === null ? '–' : String(period.average);
    row.append(range, average);
    return row;
  });
  averagesBody.replaceChildren(...rows);
  renderAveragesChart(periods);
}

function renderAveragesChart(periods) {
  const values = periods.slice(0, 25).reverse().map((period) => period.average);
  const measurements = values.filter((value) => value !== null);
  averagesChart.toggleAttribute('hidden', measurements.length === 0);
  chartEmpty.hidden = measurements.length !== 0;
  if (!measurements.length) {
    chartData.replaceChildren();
    return;
  }

  const maximum = Math.max(20, Math.ceil(Math.max(...measurements) / 20) * 20);
  chartMax.textContent = String(maximum);
  const nodes = [];
  let segment = [];
  const svgElement = (name, attributes) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  };
  const finishSegment = () => {
    if (segment.length > 1) nodes.push(svgElement('polyline', { class: 'chart-line', points: segment.join(' ') }));
    segment = [];
  };
  values.forEach((value, index) => {
    if (value === null) {
      finishSegment();
      return;
    }
    const x = 25 + (24 - (values.length - 1 - index)) * 179 / 24;
    const y = 82 - value * 68 / maximum;
    segment.push(`${x},${y}`);
    nodes.push(svgElement('circle', { class: 'chart-point', cx: x, cy: y, r: 2.5 }));
  });
  finishSegment();
  chartData.replaceChildren(...nodes);
}

async function setSettingsOpen(open) {
  settingsToggle.disabled = true;
  settingsClose.disabled = true;
  let succeeded = false;
  try {
    if (window.overlayWindow) await window.overlayWindow.setSettingsOpen(open);
    settingsPanel.hidden = !open;
    settingsToggle.setAttribute('aria-expanded', String(open));
    succeeded = true;
  } catch (error) {
    console.error('Instellingenvenster kon niet worden aangepast:', error);
    status.textContent = 'Instellingenvenster kon niet worden aangepast';
  } finally {
    settingsToggle.disabled = false;
    settingsClose.disabled = false;
    if (succeeded) {
      if (open) themeSelect.focus();
      else settingsToggle.focus();
    }
  }
  return succeeded;
}

preferenceFields.forEach((field) => field.addEventListener('change', savePreferences));
settingsToggle.addEventListener('click', () => setSettingsOpen(settingsPanel.hidden));
settingsClose.addEventListener('click', () => setSettingsOpen(false));
dockButtons.forEach((button) => {
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      if (typeof window.overlayWindow?.onDocked === 'function') {
        if (!settingsPanel.hidden && !(await setSettingsOpen(false))) return;
        await window.overlayWindow.dock(button.dataset.dock);
      } else if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'dock', side: button.dataset.dock }));
      } else {
        preferencesMessage.textContent = 'GEEN VERBINDING';
      }
    } catch (error) {
      console.error('Widget kon niet worden verplaatst:', error);
      status.textContent = 'Widget kon niet worden verplaatst';
    } finally {
      button.disabled = !window.overlayWindow && socket.readyState !== WebSocket.OPEN;
    }
  });
});
if (window.overlayWindow) {
  window.overlayWindow.onHover(({ hovered, below }) => {
    document.body.classList.toggle('widget-hovered', hovered);
    document.body.classList.toggle('controls-below', below);
  });
  window.overlayWindow.onDocked(() => {
    settingsPanel.hidden = true;
    settingsToggle.setAttribute('aria-expanded', 'false');
  });
}
function connect() {
  socket = new WebSocket(`ws://${location.host}`);

  socket.addEventListener('open', () => {
    lastMessageAt = Date.now();
    if (hasConnected) {
      reloadPage();
      return;
    }
    hasConnected = true;
    pause.disabled = false;
    reset.disabled = false;
    if (!window.overlayWindow) dockButtons.forEach((button) => { button.disabled = false; });
    status.textContent = 'Verbonden';
    socket.send(JSON.stringify({ type: 'subscribe-preferences' }));
    if (averagesBody) socket.send(JSON.stringify({ type: 'subscribe-averages' }));
    preferencesTimeout = setTimeout(() => {
      preferencesMessage.textContent = 'HERSTART DE SERVER VOOR THEMA’S';
    }, 3000);
  });

  socket.addEventListener('message', (event) => {
    lastMessageAt = Date.now();
    let data;
    try {
      data = JSON.parse(event.data);
    } catch (error) {
      console.error('Ongeldig bericht van de server:', error);
      return;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      console.error('Ongeldig bericht van de server');
      return;
    }
    if (data.type === 'state') {
      paused = data.paused;
      pause.textContent = paused ? '▶' : 'Ⅱ';
      pause.title = paused ? 'Hervatten' : 'Pauzeren';
      pause.setAttribute('aria-label', paused ? 'Meting hervatten' : 'Meting pauzeren');
      status.textContent = paused ? 'Meting gepauzeerd' : 'Meting actief';
      return;
    }
    if (data.type === 'preferences') {
      clearTimeout(preferencesTimeout);
      if (data.preferences === null && legacyPreferences) {
        socket.send(JSON.stringify({ type: 'migrate-preferences', ...legacyPreferences }));
        legacyPreferences = null;
        return;
      }
      applyPreferences(data.preferences || {});
      legacyPreferences = null;
      if (data.preferences) {
        try {
          localStorage.setItem(preferenceKey, JSON.stringify(currentPreferences));
        } catch (error) {
          console.error('Lokale kopie van weergavevoorkeuren kon niet worden opgeslagen:', error);
        }
      }
      preferenceFields.forEach((field) => { field.disabled = false; });
      preferencesMessage.textContent = 'LOKAAL OPGESLAGEN';
      return;
    }
    if (data.type === 'preferences-error') {
      applyPreferences(currentPreferences);
      preferencesMessage.textContent = data.message;
      console.error(data.message);
      return;
    }
    if (data.type === 'hourly-averages') {
      if (averagesBody) renderAverages(data.periods);
      return;
    }
    if (data.type === 'dock-result') {
      preferencesMessage.textContent = 'WIDGET VERPLAATST';
      return;
    }
    if (data.type === 'dock-error') {
      preferencesMessage.textContent = data.message;
      console.error(data.message);
      return;
    }
    if (data.type === 'reload') {
      reloadPage();
      return;
    }
    if (data.type === 'reload-error') {
      preferencesMessage.textContent = data.message;
      console.error(data.message);
      return;
    }
    const displayValue = data.displayWpm === undefined ? data.wpm : data.displayWpm;
    if (typeof data.wpm === 'number' && Number.isFinite(data.wpm) && data.wpm >= 0 &&
        typeof displayValue === 'number' && Number.isFinite(displayValue) && displayValue >= 0 &&
        typeof data.active === 'boolean') {
      wpm.textContent = displayValue;
      lastDisplayValue = displayValue;
      renderEffect();
      dot.classList.toggle('active', data.active);
    } else {
      console.error('Onbekend of ongeldig WPM-bericht ontvangen');
    }
  });

  socket.addEventListener('close', () => {
    clearTimeout(preferencesTimeout);
    pause.disabled = true;
    reset.disabled = true;
    if (!window.overlayWindow) dockButtons.forEach((button) => { button.disabled = true; });
    preferenceFields.forEach((field) => { field.disabled = true; });
    preferencesMessage.textContent = 'GEEN VERBINDING';
    dot.classList.remove('active');
    lastDisplayValue = null;
    renderEffect();
    wpm.textContent = '–';
    status.textContent = 'Verbinding verbroken, opnieuw verbinden';
    setTimeout(connect, 1000);
  });

  socket.addEventListener('error', () => socket.close());
}

setInterval(() => {
  if (socket && socket.readyState === WebSocket.OPEN && Date.now() - lastMessageAt > 5000) {
    console.error('Geen gegevens ontvangen; verbinding wordt opnieuw opgebouwd.');
    socket.close();
  }
}, 1000);

async function reloadPage() {
  if (reloading) return;
  reloading = true;
  if (window.overlayWindow && !settingsPanel.hidden) {
    const closed = await setSettingsOpen(false);
    if (!closed) {
      reloading = false;
      return;
    }
  }
  location.reload();
}

pause.addEventListener('click', () => {
  if (socket.readyState === WebSocket.OPEN) socket.send(paused ? 'resume' : 'pause');
});
reset.addEventListener('click', () => {
  if (socket.readyState === WebSocket.OPEN) socket.send('reset');
});

connect();
