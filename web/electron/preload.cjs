/* eslint-disable @typescript-eslint/no-require-imports */
const { contextBridge, ipcRenderer } = require("electron");

/** Subscribes to a main-process event and returns an unsubscribe function. */
function subscribe(channel, callback) {
  if (typeof callback !== "function") return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld("counterDesktop", {
  printEscPos: (printerName, bytes) => ipcRenderer.invoke("receipt:print", { printerName, bytes }),
  listPrinters: () => ipcRenderer.invoke("printers:list"),
});

// Typed on the Next.js side in src/lib/electron.ts.
contextBridge.exposeInMainWorld("electronAPI", {
  getAppVersion: () => ipcRenderer.invoke("app:get-version"),
  onUpdateAvailable: (callback) => subscribe("update:available", callback),
  onDownloadProgress: (callback) => subscribe("update:progress", callback),
  onUpdateDownloaded: (callback) => subscribe("update:downloaded", callback),
  onUpdateError: (callback) => subscribe("update:error", callback),
  startUpdate: () => ipcRenderer.invoke("update:start"),
  installUpdate: () => ipcRenderer.invoke("update:install"),
  minimizeWindow: () => ipcRenderer.invoke("window:minimize"),
  toggleMaximize: () => ipcRenderer.invoke("window:toggle-maximize"),
  closeWindow: () => ipcRenderer.invoke("window:close"),
  isWindowMaximized: () => ipcRenderer.invoke("window:is-maximized"),
  onMaximizedChange: (callback) => subscribe("window:maximized", callback),
  setWindowBackground: (color) => ipcRenderer.invoke("window:set-background", color),
});
