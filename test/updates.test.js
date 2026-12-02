'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createUpdates } = require('../updates');

function fakeUpdater() {
  const updater = new EventEmitter();
  updater.checkForUpdates = async () => updater.emit('update-available', { version: '1.2.0' });
  updater.downloadUpdate = async () => updater.emit('update-downloaded', { version: '1.2.0' });
  updater.quitAndInstall = (...args) => { updater.installArgs = args; };
  return updater;
}

test('update flow: available, download, install', async () => {
  const updater = fakeUpdater();
  const states = [];
  const updates = createUpdates(updater, (state) => states.push(state.status), () => {});
  assert.equal(updater.autoDownload, false);
  await updates.check();
  await updates.download();
  updates.install();
  assert.deepEqual(states, ['available', 'downloading', 'downloaded', 'installing']);
  assert.deepEqual(updater.installArgs, [true, true]);
});

test('missing releases are reported as unreleased, not as an error', async () => {
  const updater = fakeUpdater();
  updater.checkForUpdates = async () => {
    throw Object.assign(new Error('x'), { code: 'ERR_UPDATER_NO_PUBLISHED_VERSIONS' });
  };
  const updates = createUpdates(updater, () => {}, () => {});
  await updates.check();
  assert.equal(updates.getState().status, 'unreleased');
});

test('install is refused before an update is downloaded', () => {
  const updates = createUpdates(fakeUpdater(), () => {}, () => {});
  assert.throws(() => updates.install());
});
