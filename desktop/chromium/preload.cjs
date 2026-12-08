const { contextBridge, ipcRenderer } = require('electron');

if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('studioWindow', {
    postMessage(command) {
      if (['minimize', 'maximize', 'close'].includes(command)) ipcRenderer.send('studio-window', command);
    },
  });
}
