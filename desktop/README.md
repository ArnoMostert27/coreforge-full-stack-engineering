# CoreForge desktop app (Windows)

A small Windows app that opens the live CoreForge site in its own window.

- The app icon follows your theme: window, taskbar, Desktop and Start menu shortcuts.
- Website pushes update the app automatically (it always loads the live site).
- Installs for the current Windows user only. No admin rights, no drivers, no background services.
- Uninstall: Windows Settings → Apps → CoreForge → Uninstall.

## Get the installer (easy way)

1. GitHub → **Actions** → **CoreForge desktop installer** → **Run workflow**.
2. When it finishes (about 5 minutes), open the run and download **CoreForge-Setup** under Artifacts.
3. Unzip it and double-click **CoreForge-Setup.exe**. It installs and opens CoreForge.

Windows may show "Windows protected your PC" because the installer isn't code-signed yet.
Click **More info → Run anyway**.

## Build it on your own PC instead

```
cd desktop; npm install; npm run dist
```

The installer appears in `desktop/dist/CoreForge-Setup.exe`.

## What it touches on Windows

- Its own install folder in `%LOCALAPPDATA%\Programs\CoreForge`
- One settings file (window size, theme) in `%APPDATA%\CoreForge`
- The icon of its own CoreForge shortcuts (only shortcuts that open CoreForge)

Nothing else.
