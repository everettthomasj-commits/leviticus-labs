// What both apps (Chat and Code) get from the desktop window (main.js):
//   switchTo('chat' | 'code')  the Chat / Code switch in each top bar
//   complete(text, context)    Tab autocomplete: the predicted rest of what's being typed ('' if none)
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('leviticus', {
  switchTo: name => ipcRenderer.send('lv:switch', name),
  complete: (text, context) => ipcRenderer.invoke('lv:complete', text, context),
});
