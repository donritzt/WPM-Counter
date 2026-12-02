'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayWindow', {
  setSettingsOpen: (open) => ipcRenderer.invoke('overlay:settings', open),
  dock: (side) => ipcRenderer.invoke('overlay:dock', side),
  onDocked: (callback) => ipcRenderer.on('overlay:docked', () => callback()),
  onHover: (callback) => ipcRenderer.on('overlay:hover', (_event, state) => callback(state)),
});
