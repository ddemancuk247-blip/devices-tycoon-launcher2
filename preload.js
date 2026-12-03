const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcherAPI', {
  minimize: () => ipcRenderer.send('window-minimize'),
  close: () => ipcRenderer.send('window-close'),
  checkStatus: () => ipcRenderer.invoke('check-status'),
  downloadGame: (remoteData) => ipcRenderer.invoke('download-game', remoteData),
  launchGame: (checksums) => ipcRenderer.invoke('launch-game', checksums),
  onProgress: (callback) => ipcRenderer.on('download-progress', (_, data) => callback(data))
});
