'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const electron = require('electron');

const watchedFiles = new Set(['desktop.js', 'server.js', 'preload.js']);
let child;
let restartRequested = false;
let exiting = false;
let restartTimer;
let stopTimer;

const watcher = fs.watch(__dirname, (_event, filename) => {
  if (filename && !watchedFiles.has(filename.toString())) return;
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    if (exiting) return;
    restartRequested = true;
    console.log('Code gewijzigd; WPM wordt opnieuw gestart...');
    stopChild();
  }, 400);
});
watcher.on('error', (error) => {
  console.error('Automatisch bijwerken is gestopt:', error.message);
  exiting = true;
  process.exitCode = 1;
  stopChild();
});

function stopChild() {
  if (!child) return;
  const current = child;
  if (current.connected) {
    current.send({ type: 'wpm:shutdown' }, (error) => {
      if (error && child === current) {
        console.error('WPM kon niet netjes afsluiten:', error.message);
        current.kill();
      }
    });
  } else {
    current.kill();
  }
  clearTimeout(stopTimer);
  stopTimer = setTimeout(() => {
    if (child === current) {
      console.error('WPM reageerde niet op afsluiten; proces wordt gestopt.');
      current.kill();
    }
  }, 5000);
}

function launch() {
  child = spawn(electron, [path.join(__dirname, 'desktop.js')], {
    cwd: __dirname,
    stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
  });
  child.on('error', (error) => {
    console.error('WPM kon niet starten:', error.message);
    exiting = true;
    process.exitCode = 1;
  });
  child.on('close', (code, signal) => {
    clearTimeout(stopTimer);
    child = null;
    if (!exiting && restartRequested) {
      restartRequested = false;
      launch();
      return;
    }
    watcher.close();
    clearTimeout(restartTimer);
    if (!exiting && code !== 0) {
      console.error('WPM is onverwacht gestopt:', signal || code);
      process.exitCode = 1;
    }
  });
}

function shutdown() {
  if (exiting) return;
  exiting = true;
  watcher.close();
  clearTimeout(restartTimer);
  stopChild();
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
launch();
