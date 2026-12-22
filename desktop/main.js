// CoreForge desktop app (Windows).
//
// A small Electron shell around the live CoreForge site. Pushes to GitHub still
// update the app automatically, because it loads the live site every time.
//
// What the shell adds over "Install app" from the browser:
//   • the window + taskbar icon follow the theme you pick in CoreForge
//   • the Desktop, Start menu and pinned-taskbar shortcuts follow it too
//   • proper Windows notifications under the CoreForge name
//   • zoom: Ctrl + / Ctrl - / Ctrl 0 and Ctrl + mouse wheel, kept in sync with
//     Settings → Display & accessibility → Display size
//
// The site tells the shell about theme changes through preload.js
// (window.coreforgeDesktop.setTheme), called from src/theme.js.

const { app, BrowserWindow, ipcMain, shell, Menu, nativeImage } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { execFile } = require("child_process");

// ---------------- Settings ----------------

const APP_URL = process.env.COREFORGE_URL || "https://app.coreforgetech.co.za/briefing";
const APP_ORIGIN = new URL(APP_URL).origin;
const APP_ID = "com.coreforge.desktop";
const SHORTCUT_NAME = "CoreForge.lnk";

// Must match the ids in src/theme.js.
const THEMES = [
  "ember",
  "arctic-steel",
  "blueprint",
  "carbon-racing",
  "royal-sapphire",
  "arctic-intelligence",
  "platinum-executive",
];
const DEFAULT_THEME = "ember";

// Zoom steps for Ctrl + / Ctrl - (the same sizes Settings offers, plus a few).
const ZOOM_STEPS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;

// ---------------- Small helpers ----------------

// Icons ship inside the installer (extraResources) — or next to this file in dev.
function iconDir() {
  return app.isPackaged ? path.join(process.resourcesPath, "icons") : path.join(__dirname, "icons");
}

function iconFile(themeId, ext) {
  return path.join(iconDir(), themeId + "." + ext);
}

const stateFile = () => path.join(app.getPath("userData"), "desktop-state.json");

function readState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile(), "utf8"));
  } catch {
    return {};
  }
}

function writeState(patch) {
  const next = { ...readState(), ...patch };
  try {
    fs.writeFileSync(stateFile(), JSON.stringify(next, null, 2));
  } catch (err) {
    console.error("Could not save desktop state:", err);
  }
  return next;
}

function sameOrigin(url) {
  try {
    return new URL(url).origin === APP_ORIGIN;
  } catch {
    return false;
  }
}

function openOutside(url) {
  // Only hand web and mail links to Windows; ignore anything else (file:, etc.).
  if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
}

// ---------------- Shortcut icons ----------------

// Every CoreForge shortcut Windows might show: Desktop, Start menu, pinned taskbar.
function shortcutPaths() {
  const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  return [
    path.join(app.getPath("desktop"), SHORTCUT_NAME),
    path.join(appData, "Microsoft", "Windows", "Start Menu", "Programs", SHORTCUT_NAME),
    path.join(appData, "Microsoft", "Internet Explorer", "Quick Launch", "User Pinned", "TaskBar", SHORTCUT_NAME),
  ];
}

// Points each existing CoreForge shortcut at the theme's .ico.
// Only shortcuts that open THIS app are touched.
function updateShortcutIcons(themeId) {
  if (process.platform !== "win32") return;
  const ico = iconFile(themeId, "ico");
  if (!fs.existsSync(ico)) return;
  const exe = path.normalize(process.execPath).toLowerCase();
  let changed = false;

  for (const lnk of shortcutPaths()) {
    if (!fs.existsSync(lnk)) continue;
    try {
      const info = shell.readShortcutLink(lnk);
      if (path.normalize(info.target || "").toLowerCase() !== exe) continue;
      if (info.icon === ico) continue;
      shell.writeShortcutLink(lnk, "update", { icon: ico, iconIndex: 0 });
      changed = true;
    } catch (err) {
      console.error("Could not update shortcut", lnk, err);
    }
  }

  // Ask Windows to redraw icons. If Explorer is slow to notice, the new icon
  // shows after the next refresh / sign-in.
  if (changed) {
    const tool = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "ie4uinit.exe");
    if (fs.existsSync(tool)) execFile(tool, ["-show"], () => {});
  }
}

// ---------------- Window ----------------

let win = null;

// ---------------- Zoom ----------------

function setZoom(factor, { tellPage }) {
  if (!win || win.isDestroyed()) return;
  const f = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(factor) || 1));
  win.webContents.setZoomFactor(f);
  // Settings shows the current size, so let the page know about keyboard zoom.
  if (tellPage) win.webContents.send("cf:zoom-changed", Math.round(f * 100) / 100);
}

function stepZoom(direction) {
  if (!win) return;
  const now = win.webContents.getZoomFactor();
  let next;
  if (direction > 0) next = ZOOM_STEPS.find((z) => z > now + 0.001) ?? MAX_ZOOM;
  else next = [...ZOOM_STEPS].reverse().find((z) => z < now - 0.001) ?? MIN_ZOOM;
  setZoom(next, { tellPage: true });
}

function applyThemeIcon(themeId) {
  if (!THEMES.includes(themeId)) return;
  const png = iconFile(themeId, "png");
  const ico = iconFile(themeId, "ico");
  if (win && fs.existsSync(png)) win.setIcon(nativeImage.createFromPath(png));

  // The taskbar BUTTON is drawn from the window's "app details", not from
  // setIcon — so point those at the theme's .ico as well.
  if (win && process.platform === "win32" && fs.existsSync(ico)) {
    try {
      win.setAppDetails({
        appId: APP_ID,
        appIconPath: ico,
        appIconIndex: 0,
        relaunchCommand: '"' + process.execPath + '"',
        relaunchDisplayName: "CoreForge",
      });
    } catch (err) {
      console.error("Could not set the taskbar icon:", err);
    }
  }

  const state = readState();
  if (state.theme !== themeId) {
    writeState({ theme: themeId });
    updateShortcutIcons(themeId);
  }
}

function offlinePage(reason) {
  const html = `<!doctype html><meta charset="utf-8"><title>CoreForge</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#0b0c0e;color:#e5e7eb;font-family:Segoe UI,sans-serif">
<div style="text-align:center;max-width:420px">
<h2 style="margin:0 0 8px">Can't reach CoreForge</h2>
<p style="color:#9ca3af;margin:0 0 20px">Check your internet connection, then try again.</p>
<p style="color:#6b7280;font-size:12px;margin:0 0 20px">${String(reason).replace(/[<>&]/g, "")}</p>
<button onclick="location.href='${APP_URL}'" style="background:#ff6a00;color:#0b0c0e;border:0;border-radius:8px;padding:10px 18px;font-weight:700;cursor:pointer">Try again</button>
</div></body>`;
  return "data:text/html;charset=utf-8," + encodeURIComponent(html);
}

function createWindow() {
  const state = readState();
  const theme = THEMES.includes(state.theme) ? state.theme : DEFAULT_THEME;
  const bounds = state.bounds || { width: 1400, height: 900 };

  win = new BrowserWindow({
    ...bounds,
    minWidth: 900,
    minHeight: 600,
    title: "CoreForge",
    icon: iconFile(theme, "png"),
    backgroundColor: "#0b0c0e",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  if (state.maximized) win.maximize();
  win.once("ready-to-show", () => win.show());

  // Remember size and position.
  const saveBounds = () => {
    if (!win || win.isDestroyed()) return;
    writeState({ maximized: win.isMaximized(), ...(win.isMaximized() ? {} : { bounds: win.getBounds() }) });
  };
  win.on("resize", saveBounds);
  win.on("move", saveBounds);
  win.on("close", saveBounds);

  // CoreForge pages stay in the app; everything else (Gmail compose, client
  // websites, WhatsApp links) opens in the normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (sameOrigin(url)) return { action: "allow" };
    openOutside(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (sameOrigin(url) || url.startsWith("data:text/html")) return;
    event.preventDefault();
    openOutside(url);
  });

  // No internet → friendly retry screen instead of a blank window.
  win.webContents.on("did-fail-load", (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3 = navigation aborted, harmless
    win.loadURL(offlinePage(desc || "Error " + code));
    void url;
  });

  // Ctrl + mouse wheel zoom.
  win.webContents.on("zoom-changed", (_e, direction) => {
    stepZoom(direction === "in" ? 1 : -1);
  });

  // Keyboard: Ctrl + / Ctrl - / Ctrl 0 zoom, F5 / Ctrl+R reload,
  // Ctrl+Shift+I developer tools.
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const key = input.key.toLowerCase();
    const zoomIn = input.control && (key === "=" || key === "+" || input.code === "NumpadAdd");
    const zoomOut = input.control && (key === "-" || key === "_" || input.code === "NumpadSubtract");
    const zoomReset = input.control && (key === "0" || input.code === "Numpad0");
    if (zoomIn || zoomOut) {
      stepZoom(zoomIn ? 1 : -1);
      event.preventDefault();
    } else if (zoomReset) {
      setZoom(1, { tellPage: true });
      event.preventDefault();
    } else if (input.key === "F5" || (input.control && key === "r")) {
      win.webContents.reload();
      event.preventDefault();
    } else if (input.control && input.shift && key === "i") {
      win.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  win.loadURL(APP_URL);
  win.on("closed", () => {
    win = null;
  });
}

// ---------------- App lifecycle ----------------

// One CoreForge window only: opening it again focuses the existing one.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  // Windows notifications show "CoreForge" as the sender.
  app.setAppUserModelId(APP_ID);

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);

    // The site calls this whenever the theme changes (and once on load).
    ipcMain.on("cf:set-theme", (event, themeId) => {
      if (!win || event.sender !== win.webContents) return;
      if (!sameOrigin(event.senderFrame?.url || "")) return;
      if (typeof themeId !== "string" || !THEMES.includes(themeId)) return;
      applyThemeIcon(themeId);
    });

    // Settings → Display size.
    ipcMain.on("cf:set-zoom", (event, factor) => {
      if (!win || event.sender !== win.webContents) return;
      if (!sameOrigin(event.senderFrame?.url || "")) return;
      if (typeof factor !== "number" || !Number.isFinite(factor)) return;
      setZoom(factor, { tellPage: false });
    });

    createWindow();
  });

  app.on("window-all-closed", () => app.quit());
}
