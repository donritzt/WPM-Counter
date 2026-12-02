'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('herstart de widget bij serverwijzigingen en sluit daarna netjes af', async () => {
  const watcher = new EventEmitter();
  watcher.close = () => { watcher.closed = true; };
  const children = [];
  function spawn() {
    const child = new EventEmitter();
    child.connected = true;
    child.messages = [];
    child.send = (message, callback) => { child.messages.push(message.type); callback(null); };
    child.kill = () => { child.killed = true; };
    children.push(child);
    return child;
  }
  const signals = {};
  const mockProcess = { once: (signal, callback) => { signals[signal] = callback; } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'launch.js'), 'utf8'), {
    require(name) {
      if (name === 'node:fs') return { watch: (_dir, callback) => { watcher.on('change', callback); return watcher; } };
      if (name === 'node:child_process') return { spawn };
      if (name === 'electron') return 'electron';
      return require(name);
    },
    __dirname: path.join(__dirname, '..'),
    process: mockProcess,
    setTimeout,
    clearTimeout,
    console,
  });
  watcher.emit('change', 'change', 'server.js');
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.deepEqual(children[0].messages, ['wpm:shutdown']);
  children[0].emit('close', 0, null);
  assert.equal(children.length, 2);
  signals.SIGINT();
  assert.deepEqual(children[1].messages, ['wpm:shutdown']);
  children[1].emit('close', 0, null);
  assert.equal(watcher.closed, true);
});
