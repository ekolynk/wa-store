const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('waStoreSetup', {
  save: values => ipcRenderer.invoke('setup:save', values),
  onInitial: callback => {
    ipcRenderer.on('setup:initial', (_event, values) => callback(values))
  },
})
