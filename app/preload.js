const { contextBridge, ipcRenderer, webUtils } = require('electron')
addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.platform = process.platform })
contextBridge.exposeInMainWorld('retro', {
  call: (action, value) => ipcRenderer.invoke('retro', action, value),
  drop: file => ipcRenderer.invoke('retro', 'drop', webUtils.getPathForFile(file)),
  listen: listener => ipcRenderer.on('update', (_, type, data) => listener(type, data))
})
