// Gives the Leviticus Labs app (and only it: main.js checks the page) its project files on this PC, for the
// Code space's editor and preview. The engine's own API can read files but not save them.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('leviticus', {
  list: dir => ipcRenderer.invoke('lv:list', dir),
  read: file => ipcRenderer.invoke('lv:read', file),
  write: (file, text) => ipcRenderer.invoke('lv:write', file, text),
  mtime: file => ipcRenderer.invoke('lv:mtime', file),
  ports: () => ipcRenderer.invoke('lv:ports'),
});
