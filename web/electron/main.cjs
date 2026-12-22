/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-unused-vars */
const { app, BrowserWindow, ipcMain } = require("electron");
const http = require("node:http");
const path = require("node:path");

let mainWindow;
let nextServer;

async function cashierUrl() {
  if (!app.isPackaged) return process.env.COUNTER_URL || "http://localhost:3000/pos";

  // The packaged application owns a local Next server: there is no separate
  // terminal or development server for a cashier to start.
  const next = require("next");
  const nextApp = next({ dev: false, dir: app.getAppPath(), hostname: "127.0.0.1" });
  await nextApp.prepare();
  const handle = nextApp.getRequestHandler();
  nextServer = http.createServer((request, response) => handle(request, response));
  const port = await new Promise((resolve, reject) => {
    nextServer.once("error", reject);
    nextServer.listen(0, "127.0.0.1", () => resolve(nextServer.address().port));
  });
  return `http://127.0.0.1:${port}/pos`;
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    title: "Counter Cashier",
    width: 1440,
    height: 900,
    icon: path.join(__dirname, "..", "assets", "counter-chef.ico"),
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false },
  });
  await mainWindow.loadURL(await cashierUrl());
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
  if (process.platform !== "darwin") app.quit();
});
