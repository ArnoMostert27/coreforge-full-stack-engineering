// src/finance/components/format.js
// Formatting helpers shared by Finance pages.

import { toDate } from "../../utils/dates";

// R12 450.00 (space thousands, dot decimals)
export function rand(n, { sign = false } = {}) {
  const v = Number(n) || 0;
  const [i, d] = Math.abs(v).toFixed(2).split(".");
  const body = "R" + i.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + "." + d;
  if (v < 0) return "−" + body;
  return sign && v > 0 ? "+" + body : body;
}

export function day(value) {
  const d = value instanceof Date ? value : toDate(value);
  return d ? d.toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" }) : "—";
}

export const FREQUENCIES = [["weekly", "Weekly"], ["monthly", "Monthly"], ["quarterly", "Quarterly"], ["yearly", "Yearly"]];
export const freqLabel = (f) => (FREQUENCIES.find((x) => x[0] === f) || [f, f])[1];

export const ASSET_TYPES = [
  ["laptop", "Laptop"], ["desktop", "Desktop / PC"], ["monitor", "Monitor"], ["component", "PC component (RAM, GPU…)"],
  ["peripheral", "Keyboard / mouse / headset"], ["phone", "Phone / tablet"], ["network", "Network gear"], ["furniture", "Furniture"], ["other", "Other"],
];
