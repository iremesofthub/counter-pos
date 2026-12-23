/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-unused-vars */
const { app, BrowserWindow, ipcMain, dialog, Menu } = require("electron");
const { autoUpdater } = require("electron-updater");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

const FIXED_PORT = 34417;
// Keep these in sync with the Next.js CustomTitleBar (h-[38px], bg-zinc-950/90).
const TITLE_BAR = { height: 38, color: "#09090b", symbolColor: "#ffffff" };
const UPDATE_FIRST_CHECK_DELAY_MS = 4_000;
const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

const isDev = !app.isPackaged;
let mainWindow;
let nextServer;
let updateTimer;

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

async function cashierUrl() {
  if (!app.isPackaged) return process.env.COUNTER_URL || "http://localhost:3000/pos";

  // The packaged application owns a local Next server on a fixed port so the
  // origin (and therefore localStorage/IndexedDB) is stable across restarts.
  const free = await isPortFree(FIXED_PORT);
  if (!free) {
    dialog.showErrorBox(
      "Port 34417 is already in use",
      "Another program (not Counter Cashier) is using the local port the app needs.\n\n" +
      "Close that program or change its port, then start Counter Cashier again."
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

function sendToRenderer(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(channel, payload);
}

function releaseNotesToText(notes) {
  if (!notes) return "";
  if (typeof notes === "string") return notes;
  if (Array.isArray(notes)) {
    return notes
      .map((entry) => (entry && typeof entry === "object" && "note" in entry ? entry.note : String(entry ?? "")))
      .filter(Boolean)
      .join("\n\n");
  }
  return "";
}

/**
 * Auto-update feed.
 *
 * electron-builder copies `build.publish` from package.json into resources/app-update.yml
 * inside the packaged app, and electron-updater reads the feed from there. Replace the
 * placeholder GitHub `owner`/`repo` in package.json (or switch to the "generic" provider
 * with your own HTTPS URL) before publishing a release: `npm run publish:cashier`.
 */
function setupAutoUpdater() {
  // electron-updater needs an installed app with app-update.yml; never run it in dev.
  if (isDev) return;

  autoUpdater.autoDownload = false; // The user chooses from the in-app update modal.
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("update-available", (info) => {
    sendToRenderer("update:available", {
      version: info.version,
      releaseNotes: releaseNotesToText(info.releaseNotes),
      releaseDate: info.releaseDate ?? null,
    });
  });

  autoUpdater.on("update-not-available", () => {
    // Already on the latest version; nothing to show.
  });

  autoUpdater.on("download-progress", (progress) => {
    const percent = Number.isFinite(progress.percent) ? Math.min(100, Math.max(0, Math.round(progress.percent))) : 0;
    sendToRenderer("update:progress", percent);
  });

  autoUpdater.on("update-downloaded", (info) => {
    sendToRenderer("update:downloaded", { version: info.version });
  });

  autoUpdater.on("error", (error) => {
    // Offline tills, DNS hiccups or an unreachable feed are expected: log and keep running.
    const message = error instanceof Error ? error.message : String(error);
    console.warn("[autoUpdater] Update error:", message);
    sendToRenderer("update:error", message);
  });

  const check = () => {
    autoUpdater.checkForUpdates().catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.warn("[autoUpdater] Update check failed:", message);
    });
  };

  // Give the renderer time to mount the UpdateModal listeners, then check on a schedule.
  setTimeout(check, UPDATE_FIRST_CHECK_DELAY_MS);
  updateTimer = setInterval(check, UPDATE_CHECK_INTERVAL_MS);
}

async function createWindow() {
  const url = await cashierUrl();
  if (!url) return;

  mainWindow = new BrowserWindow({
    title: "Counter Cashier",
    width: 1440,
    height: 900,
    backgroundColor: TITLE_BAR.color,
    icon: path.join(__dirname, "..", "assets", "counter-chef.ico"),
    // Frameless look: the Next.js CustomTitleBar draws the header and the native
    // Windows minimize/maximize/close buttons blend into it via Window Controls Overlay.
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: TITLE_BAR.color,
      symbolColor: TITLE_BAR.symbolColor,
      height: TITLE_BAR.height,
    },
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false },
  });
  mainWindow.setMenu(null);
  await mainWindow.loadURL(url);
}

function registerIpcHandlers() {
  // Electron prints through the installed Windows queue. It intentionally never exposes Node to the web UI.
  ipcMain.handle("receipt:print", async (_event, _bytes) => {
    const printers = await mainWindow.webContents.getPrintersAsync();
    const printer = printers.find((p) => !p.isDefault && p.status === 0) || printers.find((p) => p.isDefault);
    if (!printer) throw new Error("No Windows receipt-printer queue is available. Install the CH-POS80 driver first.");
    throw new Error(`Raw ESC/POS printing requires a CH-POS80 Windows queue. Found: ${printer.name}`);
  });

  ipcMain.handle("app:get-version", () => app.getVersion());

  ipcMain.handle("update:start", async () => {
    if (isDev) return;
    try {
      await autoUpdater.downloadUpdate();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn("[autoUpdater] Update download failed:", message);
      sendToRenderer("update:error", message);
    }
  });

  ipcMain.handle("update:install", () => {
    if (isDev) return;
    autoUpdater.quitAndInstall();
  });
}

const gotInstanceLock = app.requestSingleInstanceLock();
if (!gotInstanceLock) {
  app.quit();
}

app.whenReady().then(async () => {
  // No default Electron menu bar anywhere; the custom title bar replaces it.
  Menu.setApplicationMenu(null);
  registerIpcHandlers();
  await createWindow();
  setupAutoUpdater();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) void createWindow(); });
});
app.on("before-quit", () => {
  clearInterval(updateTimer);
});
app.on("second-instance", () => {
  // Someone tried to run a second copy: focus the existing window.
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});
app.on("window-all-closed", () => {
  nextServer?.close();
  if (process.platform !== "darwin") app.quit();
});
