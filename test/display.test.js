'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('vervangt vuur door bliksem boven 100 zichtbare WPM', () => {
  function element() {
    const classes = new Set();
    return {
      dataset: {},
      style: { values: {}, setProperty(name, value) { this.values[name] = value; } },
      classList: {
        toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
        remove(name) { classes.delete(name); },
        contains(name) { return classes.has(name); },
      },
      addEventListener() {},
      insertAdjacentHTML() {},
      setAttribute() {},
      textContent: '',
    };
  }
  const elements = new Map();
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, element());
      return elements.get(selector);
    },
    querySelectorAll: () => [],
    body: { classList: { contains: () => false } },
    documentElement: { dataset: {} },
  };
  let socket;
  let watchdog;
  let now = 0;
  class Clock extends Date { static now() { return now; } }
  class MockSocket {
    static OPEN = 1;
    constructor() { this.listeners = {}; this.readyState = 1; socket = this; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    send() {}
    close() { this.closed = true; }
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8'), {
    document,
    window: {},
    location: { host: 'localhost:3000' },
    localStorage: { getItem: () => null, setItem() {} },
    WebSocket: MockSocket,
    Date: Clock,
    setInterval: (callback) => { watchdog = callback; },
    setTimeout: () => 1,
    clearTimeout() {},
    console,
  });
  const widget = elements.get('#widget');
  const value = elements.get('#wpm');
  const message = (displayWpm) => socket.listeners.message({
    data: JSON.stringify({ wpm: 90, displayWpm, active: true }),
  });
  now = 5001;
  watchdog();
  assert.equal(socket.closed, true);
  socket.closed = false;
  message(80);
  now = 10000;
  watchdog();
  assert.equal(socket.closed, false);
  message(80);
  assert.equal(value.textContent, 80);
  assert.equal(widget.classList.contains('on-fire'), false);
  message(81);
  assert.equal(value.textContent, 81);
  assert.equal(widget.classList.contains('on-fire'), true);
  assert.equal(widget.classList.contains('on-lightning'), false);
  message(100);
  assert.equal(widget.classList.contains('on-fire'), true);
  assert.equal(widget.classList.contains('on-lightning'), false);
  message(101);
  assert.equal(widget.classList.contains('on-fire'), false);
  assert.equal(widget.classList.contains('on-lightning'), true);
  message(100);
  assert.equal(widget.classList.contains('on-fire'), true);
  assert.equal(widget.classList.contains('on-lightning'), false);
  message(80);
  assert.equal(widget.classList.contains('on-fire'), false);
  assert.equal(widget.classList.contains('on-lightning'), false);
  message(101);
  socket.listeners.close();
  assert.equal(widget.classList.contains('on-fire'), false);
  assert.equal(widget.classList.contains('on-lightning'), false);
  assert.equal(value.textContent, '–');
  socket.listeners.message({ data: JSON.stringify({
    type: 'preferences',
    preferences: {
      theme: 'slate', shape: 'rail',
      effects: {
        first: { threshold: 20, type: 'neon', color: '#123456' },
        second: { threshold: 30, type: 'ice', color: '#abcdef' },
        intensity: 'low',
      },
    },
  }) });
  message(25);
  assert.equal(widget.classList.contains('on-neon'), true);
  assert.equal(widget.style.values['--effect-color'], '#123456');
  assert.equal(widget.dataset.intensity, 'low');
  message(31);
  assert.equal(widget.classList.contains('on-neon'), false);
  assert.equal(widget.classList.contains('on-ice'), true);
  assert.equal(widget.style.values['--effect-color'], '#abcdef');
  socket.listeners.message({ data: JSON.stringify({
    type: 'preferences',
    preferences: {
      theme: 'slate', shape: 'rail',
      effects: {
        first: { threshold: 20, type: 'neon', color: '#123456' },
        second: { threshold: 30, type: 'off', color: '#abcdef' },
        intensity: 'high',
      },
    },
  }) });
  assert.equal(widget.classList.contains('on-ice'), false);
  assert.equal(widget.dataset.intensity, 'high');
});

test('tekent uurgemiddelden zonder lijnen over ontbrekende uren', () => {
  function element(tag = '') {
    return {
      tag, attributes: {}, children: [], hidden: false,
      dataset: {}, style: { setProperty() {} },
      classList: { contains: () => false, toggle() {}, remove() {} },
      addEventListener() {},
      insertAdjacentHTML() {},
      setAttribute(name, value) { this.attributes[name] = String(value); },
      toggleAttribute(name, enabled) { if (enabled) this.attributes[name] = ''; else delete this.attributes[name]; },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
    };
  }
  const elements = new Map();
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, element());
      return elements.get(selector);
    },
    querySelectorAll: () => [],
    createElement: element,
    createElementNS: (_namespace, tag) => element(tag),
    body: { classList: { contains: () => false } },
    documentElement: { dataset: {} },
  };
  let socket;
  class MockSocket {
    static OPEN = 1;
    constructor() { this.listeners = {}; socket = this; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    send() {}
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8'), {
    document, window: {}, location: { host: 'localhost:3000' },
    localStorage: { getItem: () => null }, WebSocket: MockSocket,
    setTimeout: () => 1, setInterval() {}, clearTimeout() {}, console,
  });
  const message = (values) => socket.listeners.message({
    data: JSON.stringify({
      type: 'hourly-averages',
      periods: values.map((average, index) => ({ start: index * 3600000, end: (index + 1) * 3600000, average, current: index === 0 })),
    }),
  });
  message([90, 70, null, 30]);
  const chart = elements.get('#averages-chart');
  const data = elements.get('#chart-data');
  assert.equal('hidden' in chart.attributes, false);
  assert.equal(elements.get('#chart-empty').hidden, true);
  assert.equal(elements.get('#chart-max').textContent, '100');
  assert.equal(data.children.filter((node) => node.tag === 'circle').length, 3);
  const lines = data.children.filter((node) => node.tag === 'polyline');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].attributes.points.split(' ').length, 2);
  assert.equal(elements.get('#averages-body').children.length, 4);
  message([25]);
  assert.equal(data.children.length, 1);
  assert.equal(data.children[0].tag, 'circle');
  message([null]);
  assert.equal('hidden' in chart.attributes, true);
  assert.equal(elements.get('#chart-empty').hidden, false);
  assert.equal(data.children.length, 0);
});
