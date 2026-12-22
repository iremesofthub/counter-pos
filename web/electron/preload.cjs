/* eslint-disable @typescript-eslint/no-require-imports */
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("counterDesktop", {
  printEscPos: (bytes) => ipcRenderer.invoke("receipt:print", bytes),
});
