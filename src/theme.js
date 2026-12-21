// src/theme.js
// Command center themes. Each person picks their own; it is remembered on
// this device (localStorage). The colours themselves live in src/themes.css.
// Each add-on theme also has its own logo (src/assets/themes/). Ember forge
// keeps the original CoreForge logo — it is never changed.
// Dec 2026: the app icon (tab icon, and in the desktop app the window, taskbar
// and shortcut icons) also follows the theme — see applyTheme().

import { useSyncExternalStore } from "react";
import arcticSteelLogo from "./assets/themes/arctic-steel.webp";
import arcticSteelMark from "./assets/themes/arctic-steel-mark.webp";
import blueprintLogo from "./assets/themes/blueprint.webp";
import blueprintMark from "./assets/themes/blueprint-mark.webp";
import carbonRacingLogo from "./assets/themes/carbon-racing.webp";
import carbonRacingMark from "./assets/themes/carbon-racing-mark.webp";
import royalSapphireLogo from "./assets/themes/royal-sapphire.webp";
import royalSapphireMark from "./assets/themes/royal-sapphire-mark.webp";
import arcticIntelligenceLogo from "./assets/themes/arctic-intelligence.webp";
import arcticIntelligenceMark from "./assets/themes/arctic-intelligence-mark.webp";
import platinumExecutiveLogo from "./assets/themes/platinum-executive.webp";
import platinumExecutiveMark from "./assets/themes/platinum-executive-mark.webp";

export const THEMES = [
  { id: "ember", name: "Ember forge", tagline: "The original CoreForge look", light: false, swatches: ["#0b0c0e", "#14171c", "#ff6a00", "#ffb52e"] },
  { id: "arctic-steel", name: "Arctic steel", tagline: "Cool, calm, easy on the eyes", light: false, swatches: ["#0a0e14", "#131a24", "#5aa9e6", "#a8d4f5"] },
  { id: "blueprint", name: "Blueprint", tagline: "Engineering drawings", light: false, swatches: ["#0c1a2e", "#132640", "#7eb6e8", "#ff7a2f"] },
  { id: "carbon-racing", name: "Carbon racing", tagline: "Motorsport pit wall", light: false, swatches: ["#0e0e10", "#18181b", "#e10600", "#c9c9ce"] },
  { id: "royal-sapphire", name: "Royal sapphire", tagline: "Prestigious international technology company", light: false, swatches: ["#080c20", "#151d3b", "#4169e1", "#d4af37"] },
  { id: "arctic-intelligence", name: "Arctic intelligence", tagline: "Light, crisp, analytical", light: true, swatches: ["#e8edf2", "#ffffff", "#0077b6", "#64748b"] },
  { id: "platinum-executive", name: "Platinum executive", tagline: "Light, warm, boardroom", light: true, swatches: ["#f1f0ed", "#ffffff", "#927348", "#a3a9b2"] },
];

// Logo per add-on theme. Ember is absent on purpose: it uses the original logo.
const THEME_LOGOS = {
  "arctic-steel": { logo: arcticSteelLogo, mark: arcticSteelMark },
  blueprint: { logo: blueprintLogo, mark: blueprintMark },
  "carbon-racing": { logo: carbonRacingLogo, mark: carbonRacingMark },
  "royal-sapphire": { logo: royalSapphireLogo, mark: royalSapphireMark },
  "arctic-intelligence": { logo: arcticIntelligenceLogo, mark: arcticIntelligenceMark },
  "platinum-executive": { logo: platinumExecutiveLogo, mark: platinumExecutiveMark },
};

export const DEFAULT_THEME = "ember";
const CHANGE_EVENT = "cf-theme-change";
const STORE_KEY = "cf-theme";

function isKnown(id) {
  return THEMES.some((t) => t.id === id);
}

export function getSavedTheme() {
  try {
    const id = localStorage.getItem(STORE_KEY);
    return isKnown(id) ? id : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

// Applies a theme to the whole app (and Finance) immediately.
export function applyTheme(id) {
  const theme = THEMES.find((t) => t.id === id) || THEMES[0];
  document.documentElement.dataset.theme = theme.id;

  // Phone / installed-app status bar colour follows the theme background.
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme.swatches[0]);

  // Browser-tab icon follows the theme (public/icons/<theme>.svg).
  const icon = document.querySelector('link[rel="icon"]');
  if (icon) icon.setAttribute("href", "/icons/" + theme.id + ".svg");

  // CoreForge desktop app (desktop/ folder): swap the window, taskbar and
  // shortcut icons too. In a normal browser this does nothing.
  try {
    window.coreforgeDesktop?.setTheme(theme.id);
  } catch {
    /* not running in the desktop app */
  }

  return theme.id;
}

// Applies and remembers the theme on this device.
export function saveTheme(id) {
  const applied = applyTheme(id);
  try {
    localStorage.setItem(STORE_KEY, applied);
  } catch {
    /* storage unavailable — theme still applies for this visit */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return applied;
}

// ---- React: the active theme's logo (updates live when the theme changes) ----

function subscribe(callback) {
  window.addEventListener(CHANGE_EVENT, callback);
  return () => window.removeEventListener(CHANGE_EVENT, callback);
}

function currentThemeId() {
  return document.documentElement.dataset.theme || DEFAULT_THEME;
}

export function useActiveTheme() {
  return useSyncExternalStore(subscribe, currentThemeId);
}

// { logo, mark } for an add-on theme, or null for Ember (keep the original logo).
export function useThemeLogo() {
  const id = useActiveTheme();
  return THEME_LOGOS[id] || null;
}
