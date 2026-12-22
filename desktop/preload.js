// CoreForge desktop app — the only bridge between the website and the shell.
// The site can report its theme, ask for a zoom level, and hear about zoom
// changes made with the keyboard. It cannot reach files, Windows or Node.

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("coreforgeDesktop", {
  isDesktop: true,
  setTheme(themeId) {
    if (typeof themeId === "string" && themeId.length < 40) {
      ipcRenderer.send("cf:set-theme", themeId);
    }
  },
  setZoom(factor) {
    const f = Number(factor);
    if (Number.isFinite(f) && f >= 0.5 && f <= 3) {
      ipcRenderer.send("cf:set-zoom", f);
    }
  },
  onZoomChanged(callback) {
    if (typeof callback !== "function") return () => {};
    const listener = (_event, factor) => {
      if (typeof factor === "number") callback(factor);
    };
    ipcRenderer.on("cf:zoom-changed", listener);
    return () => ipcRenderer.removeListener("cf:zoom-changed", listener);
  },
});
