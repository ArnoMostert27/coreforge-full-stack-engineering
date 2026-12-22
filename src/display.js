// src/display.js
// Display & accessibility settings — personal, remembered on this device
// (like the theme). Two separate controls:
//
//   Display size  makes EVERYTHING bigger (text, buttons, spacing, icons).
//                 In the CoreForge desktop app this uses the app's own zoom,
//                 so Ctrl + / Ctrl - / Ctrl 0 and this setting stay in sync.
//                 In a normal browser it uses CSS zoom.
//   Text size     makes only the TEXT bigger. Works because the build step in
//                 vite.config.js turns every px font size into
//                 calc(px * var(--cf-text-scale)).

import { useSyncExternalStore } from "react";

export const DISPLAY_SIZES = [
  { value: 0.9, label: "90%", note: "Compact" },
  { value: 1, label: "100%", note: "Default" },
  { value: 1.1, label: "110%" },
  { value: 1.25, label: "125%" },
  { value: 1.5, label: "150%" },
  { value: 1.75, label: "175%" },
];

export const TEXT_SIZES = [
  { value: 1, label: "100%", note: "Default" },
  { value: 1.15, label: "115%" },
  { value: 1.3, label: "130%" },
  { value: 1.5, label: "150%" },
  { value: 1.75, label: "175%" },
];

const STORE_KEY = "cf-display";
const CHANGE_EVENT = "cf-display-change";
const DEFAULTS = { zoom: 1, text: 1 };
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const MIN_TEXT = 0.8;
const MAX_TEXT = 2;

function clamp(n, lo, hi, fallback) {
  const x = Number(n);
  if (!Number.isFinite(x)) return fallback;
  return Math.min(hi, Math.max(lo, x));
}

function desktop() {
  try {
    const d = window.coreforgeDesktop;
    return d && typeof d.setZoom === "function" ? d : null;
  } catch {
    return null;
  }
}

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
    return {
      zoom: clamp(raw.zoom, MIN_ZOOM, MAX_ZOOM, DEFAULTS.zoom),
      text: clamp(raw.text, MIN_TEXT, MAX_TEXT, DEFAULTS.text),
    };
  } catch {
    return { ...DEFAULTS };
  }
}

let current = read();

function write(prefs) {
  current = prefs;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable — still applies for this visit */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function getDisplayPrefs() {
  return current;
}

// Applies the saved sizes to the page (and to the desktop app's zoom).
export function applyDisplayPrefs(prefs = current) {
  const root = document.documentElement;
  root.style.setProperty("--cf-text-scale", String(prefs.text));
  // Lets screen-size rules make room earlier when text is large.
  root.dataset.cfText = prefs.text >= 1.25 ? "large" : "normal";

  const app = desktop();
  if (app) {
    // Desktop app: real zoom, so layouts and screen-size rules adapt properly.
    root.style.zoom = "";
    root.style.setProperty("--cf-zoom", "1");
    app.setZoom(prefs.zoom);
  } else {
    root.style.zoom = prefs.zoom === 1 ? "" : String(prefs.zoom);
    root.style.setProperty("--cf-zoom", String(prefs.zoom));
  }
}

export function saveDisplayPrefs(patch) {
  const next = {
    zoom: clamp(patch.zoom ?? current.zoom, MIN_ZOOM, MAX_ZOOM, DEFAULTS.zoom),
    text: clamp(patch.text ?? current.text, MIN_TEXT, MAX_TEXT, DEFAULTS.text),
  };
  write(next);
  applyDisplayPrefs(next);
  return next;
}

export function resetDisplayPrefs() {
  return saveDisplayPrefs(DEFAULTS);
}

// Desktop app: Ctrl + / Ctrl - / Ctrl 0 / Ctrl + mouse wheel change the zoom in
// the app itself; remember that here so Settings shows the right size.
export function listenForDesktopZoom() {
  const app = desktop();
  if (!app || typeof app.onZoomChanged !== "function") return;
  app.onZoomChanged((factor) => {
    const zoom = clamp(factor, MIN_ZOOM, MAX_ZOOM, current.zoom);
    if (Math.abs(zoom - current.zoom) < 0.001) return;
    write({ ...current, zoom });
  });
}

export function isDesktopApp() {
  return !!desktop();
}

// ---- React ----
function subscribe(callback) {
  window.addEventListener(CHANGE_EVENT, callback);
  return () => window.removeEventListener(CHANGE_EVENT, callback);
}

export function useDisplayPrefs() {
  return useSyncExternalStore(subscribe, getDisplayPrefs);
}
