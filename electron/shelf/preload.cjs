const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('shelf', {
  get: () => ipcRenderer.invoke('shelf:get'),
  onState: (cb) => ipcRenderer.on('shelf:state', (_event, state) => cb(state)),
  // Only files really dropped on the page have a place on the disk.
  add: (files) => ipcRenderer.invoke('shelf:add', files.map((f) => webUtils.getPathForFile(f)).filter(Boolean)),
  remove: (id) => ipcRenderer.invoke('shelf:remove', id),
  clear: () => ipcRenderer.invoke('shelf:clear'),
  fold: (folded) => ipcRenderer.invoke('shelf:fold', folded),
  close: () => ipcRenderer.invoke('shelf:close'),
  send: () => ipcRenderer.invoke('shelf:send'),
  drag: (ids) => ipcRenderer.invoke('shelf:drag', ids),
});
