/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-unused-vars */
const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

const FIXED_PORT = 34417;
let mainWindow;
let nextServer;
let portLockServer;

function isPortFree(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once("error", () => resolve(false));
    tester.once("listening", () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, "127.0.0.1");
  });
}

async function acquirePortLock() {
  if (await isPortFree(FIXED_PORT)) {
    portLockServer = net.createServer();
    await new Promise((resolve, reject) => {
      portLockServer.once("error", reject);
      portLockServer.listen(FIXED_PORT, "127.0.0.1", resolve);
    });
    return true;
  }
  return false;
}

function releasePortLock() {
  if (portLockServer) {
    portLockServer.close();
    portLockServer = null;
  }
}

async function cashierUrl() {
  if (!app.isPackaged) return process.env.COUNTER_URL || "http://localhost:3000/pos";

  // The packaged application owns a local Next server on a fixed port so the
  // origin (and therefore localStorage/IndexedDB) is stable across restarts.
  const gotLock = await acquirePortLock();
  if (!gotLock) {
    dialog.showErrorBox(
      "Counter Cashier is already running",
      "Another copy of Counter Cashier is using the required local port.\n\n" +
      "Close the other window, or restart Windows if the previous copy crashed and did not release the port."
    );
    app.quit();
    return null;
  }

  const next = require("next");
  const nextApp = next({ dev: false, dir: app.getAppPath(), hostname: "127.0.0.1" });
  await nextApp.prepare();
  const handle = nextApp.getRequestHandler();
  nextServer = http.createServer((request, response) => handle(request, response));
  await new Promise((resolve, reject) => {
    nextServer.once("error", reject);
    nextServer.listen(FIXED_PORT, "127.0.0.1", resolve);
  });
  return `http://127.0.0.1:${FIXED_PORT}/pos`;
}

async function createWindow() {
  const url = await cashierUrl();
  if (!url) return;

  mainWindow = new BrowserWindow({
    title: "Counter Cashier",
    width: 1440,
    height: 900,
    icon: path.join(__dirname, "..", "assets", "counter-chef.ico"),
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false },
  });
  await mainWindow.loadURL(url);
}

app.whenReady().then(async () => {
  // Electron prints through the installed Windows queue. It intentionally never exposes Node to the web UI.
  ipcMain.handle("receipt:print", async (_event, _bytes) => {
    const printers = await mainWindow.webContents.getPrintersAsync();
    const printer = printers.find((p) => !p.isDefault && p.status === 0) || printers.find((p) => p.isDefault);
    if (!printer) throw new Error("No Windows receipt-printer queue is available. Install the CH-POS80 driver first.");
    throw new Error(`Raw ESC/POS printing requires a CH-POS80 Windows queue. Found: ${printer.name}`);
  });
  await createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) void createWindow(); });
});
app.on("window-all-closed", () => {
  nextServer?.close();
  releasePortLock();
  if (process.platform !== "darwin") app.quit();
});
app.on("before-quit", () => {
  releasePortLock();
});
