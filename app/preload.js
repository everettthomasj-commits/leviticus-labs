// The Chat / Code switch in both apps' top bars: asks the desktop window (main.js) to show the other app.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('leviticus', {
  switchTo: name => ipcRenderer.send('lv:switch', name),
});
