// CoreForge desktop app — the only bridge between the website and the shell.
// It exposes one function and nothing else: the site can report its theme,
// and cannot reach files, Windows or Node.

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("coreforgeDesktop", {
  isDesktop: true,
  setTheme(themeId) {
    if (typeof themeId === "string" && themeId.length < 40) {
      ipcRenderer.send("cf:set-theme", themeId);
    }
  },
});
