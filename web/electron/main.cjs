/* eslint-disable @typescript-eslint/no-require-imports */
const { app, BrowserWindow, ipcMain, dialog, Menu, powerSaveBlocker, shell } = require("electron");
const { autoUpdater } = require("electron-updater");
const { printRawWindows } = require("./raw-print.cjs");
const { createHub } = require("./hub.cjs");
const { isSignInUrl, signInReturn, SIGNED_IN_PAGE } = require("./google-signin.cjs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

const FIXED_PORT = 34417;
// Matches the CustomTitleBar surfaces (#0f0f0f dark, ~bg in light). Its 54px
// height lives in globals.css as --titlebar-height; the window itself is
// frameless so the Next.js title bar can own the drag region and draw its own
// window controls. The renderer keeps the surface in sync with the app theme.
const LIGHT_BACKGROUND = "#fbfbfb";
const DARK_BACKGROUND = "#0f0f0f";
const UPDATE_FIRST_CHECK_DELAY_MS = 4_000;
const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

const isDev = !app.isPackaged;
let mainWindow;
let nextServer;
let updateTimer;
// The newest version the feed offered, so the header button can show its red dot on any screen.
let availableVersion = null;
// Set while Google sign-in is open in the person's browser: until when its answer is expected.
let signInUntil = 0;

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
      "Another program (not CULINA) is using the local port the app needs.\n\n" +
      "Close that program or change its port, then start CULINA again."
    );
    app.quit();
    return null;
  }

  // The installer does not ship next.config.ts, so hand Next the config the build saved
  // (as the standalone server does). Without it, pages fail with DYNAMIC_SERVER_USAGE.
  const { config } = require(path.join(app.getAppPath(), ".next", "required-server-files.json"));
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(config);

  const next = require("next");
  const nextApp = next({ dev: false, dir: app.getAppPath(), hostname: "127.0.0.1" });
  await nextApp.prepare();
  const handle = nextApp.getRequestHandler();
  nextServer = http.createServer((request, response) => {
    // The browser coming back from Google: hand the answer to the app window, which started it.
    const back = Date.now() < signInUntil ? signInReturn(request) : null;
    if (!back) return handle(request, response);
    signInUntil = 0;
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    response.end(SIGNED_IN_PAGE);
    void mainWindow?.loadURL(`http://127.0.0.1:${FIXED_PORT}${back}`);
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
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
    availableVersion = info.version;
    sendToRenderer("update:available", {
      version: info.version,
      releaseNotes: releaseNotesToText(info.releaseNotes),
      releaseDate: info.releaseDate ?? null,
    });
  });

  autoUpdater.on("update-not-available", () => {
    availableVersion = null;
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
  mainWindow = new BrowserWindow({
    title: "CULINA",
    width: 1440,
    height: 900,
    backgroundColor: LIGHT_BACKGROUND,
    icon: path.join(__dirname, "..", "assets", "culina.ico"),
    // The Next.js CustomTitleBar draws the bar; Windows draws minimize / maximize / close over its right end.
    titleBarStyle: "hidden",
    titleBarOverlay: { color: LIGHT_BACKGROUND, symbolColor: "#18181b", height: 55 },
    // A minimised till must still pass orders to the kitchen on time.
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  mainWindow.setMenu(null);
  mainWindow.on("maximize", () => sendToRenderer("window:maximized", true));
  mainWindow.on("unmaximize", () => sendToRenderer("window:maximized", false));
  // Starting the built-in server takes a moment, so the logo is up while it does.
  await mainWindow.loadFile(path.join(__dirname, "splash.html"));
  const url = await cashierUrl();
  if (url) await mainWindow.loadURL(url);
}

let hub;
let awake = null;

/** A sleeping till would cut off the kitchen and waiter devices. */
function keepAwake() {
  const on = hub.status().running;
  if (on && awake === null) awake = powerSaveBlocker.start("prevent-app-suspension");
  if (!on && awake !== null) {
    powerSaveBlocker.stop(awake);
    awake = null;
  }
}

/** The Wi-Fi hub for kitchen and waiter devices; see electron/hub.cjs. Off until switched on. */
async function setupHub() {
  hub = createHub({
    file: path.join(app.getPath("userData"), "hub.json"),
    // Tell the cashier screen at once that the kitchen moved an order.
    onChange: () => sendToRenderer("hub:changes"),
  });
  const handle = (channel, action) => ipcMain.handle(channel, (event, value) => {
    if (event.sender !== mainWindow?.webContents) throw new Error("Not allowed.");
    return action(value);
  });
  handle("hub:status", () => hub.status());
  handle("hub:set-enabled", async (on) => {
    await hub.setEnabled(on === true);
    keepAwake();
    return hub.status();
  });
  handle("hub:pair-code", (kind) => hub.pairCode(kind));
  handle("hub:remove", (id) => {
    hub.remove(id);
    return hub.status();
  });
  handle("hub:set-staff", (value) => hub.setStaff(value?.business, value?.staff));
  handle("hub:set-orders", (value) => hub.setOrders(value?.business, value?.orders));
  handle("hub:changes", () => hub.changes());
  handle("hub:saved", (seqs) => hub.saved(Array.isArray(seqs) ? seqs : []));
  await hub.start();
  keepAwake();
}

function registerIpcHandlers() {
  // Electron prints through an explicitly chosen installed Windows queue. It intentionally
  // never exposes Node to the web UI, and never guesses from the default printer or status.
  ipcMain.handle("printers:list", async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return [];
    const printers = await mainWindow.webContents.getPrintersAsync();
    const names = printers
      .map((printer) => printer.name)
      .filter((name) => typeof name === "string" && name.trim().length > 0);
    return [...new Set(names)].sort((a, b) => a.localeCompare(b));
  });

  ipcMain.handle("receipt:print", async (_event, payload) => {
    const printerName = payload && typeof payload.printerName === "string" ? payload.printerName.trim() : "";
    if (!printerName) throw new Error("Choose a Windows printer in Settings before printing receipts.");
    if (!payload || (!Array.isArray(payload.bytes) && !(payload.bytes instanceof Uint8Array))) {
      throw new Error("The receipt has no printable data.");
    }
    await printRawWindows(printerName, payload.bytes);
  });

  ipcMain.handle("window:minimize", () => mainWindow?.minimize());

  ipcMain.handle("window:toggle-maximize", () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return mainWindow.isMaximized();
  });

  ipcMain.handle("window:close", () => mainWindow?.close());

  ipcMain.handle("window:is-maximized", () => Boolean(mainWindow?.isMaximized()));

  ipcMain.handle("window:set-background", (_event, color) => {
    if (color !== LIGHT_BACKGROUND && color !== DARK_BACKGROUND) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setBackgroundColor(color);
    mainWindow.setTitleBarOverlay({ color, symbolColor: color === DARK_BACKGROUND ? "#ffffff" : "#18181b", height: 55 });
  });

  ipcMain.handle("app:get-version", () => {
    if (app.isPackaged) return app.getVersion();
    // Dev runs `electron electron/main.cjs`, where app.getVersion() reports Electron's version.
    try {
      return require("../package.json").version;
    } catch {
      return app.getVersion();
    }
  });

  ipcMain.handle("update:pending", () => availableVersion);

  // Google sign-in happens in the person's own browser. False (the development window, which has
  // no server here to come back to) means the page should sign in inside the window instead.
  ipcMain.handle("auth:sign-in", async (_event, url) => {
    if (!nextServer || !isSignInUrl(url)) return false;
    signInUntil = Date.now() + 10 * 60 * 1000;
    await shell.openExternal(url);
    return true;
  });

  // The header's "check for updates" button. "failed" (offline, feed unreachable) is never
  // reported as up to date.
  ipcMain.handle("update:check", async () => {
    if (isDev) return { status: "dev" };
    try {
      const result = await autoUpdater.checkForUpdates();
      if (!result) return { status: "failed" };
      return result.isUpdateAvailable
        ? { status: "available", version: result.updateInfo.version }
        : { status: "current" };
    } catch (error) {
      console.warn("[autoUpdater] Update check failed:", error instanceof Error ? error.message : String(error));
      return { status: "failed" };
    }
  });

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
    autoUpdater.quitAndInstall(true, true);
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
  await setupHub();
  await createWindow();
  setupAutoUpdater();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) void createWindow(); });
});
app.on("before-quit", () => {
  clearInterval(updateTimer);
  void hub?.stop();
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
