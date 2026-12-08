// src/services/briefingAiService.js
// Talks to /api/briefing-ai (Vercel function). The Anthropic key never reaches the browser.

import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../firebase";

const ENDPOINT = "/api/briefing-ai";

export function monthKey() {
  return new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 7);
}

// { enabled, capZar, usdToZar } — enabled is false locally (vite dev has no /api) or without a key.
export async function aiStatus() {
  try {
    const r = await fetch(ENDPOINT, { headers: { Accept: "application/json" } });
    if (!r.ok) return { enabled: false, reason: "unavailable" };
    const j = await r.json();
    return { ...j, reason: j.enabled ? "" : "not-configured" };
  } catch {
    return { enabled: false, reason: "unavailable" };
  }
}

// Rand spent on AI so far this month (read from Firestore).
export async function monthlySpendZar(usdToZar = 19) {
  try {
    const snap = await getDoc(doc(db, "aiUsage", monthKey()));
    if (!snap.exists()) return 0;
    return (Number(snap.data().costUsd) || 0) * usdToZar;
  } catch {
    return null;
  }
}

async function call(body) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");
  const token = await user.getIdToken();
  const r = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  let j = {};
  try {
    j = await r.json();
  } catch {
    /* non-JSON error page */
  }
  if (!r.ok) {
    const err = new Error(j.error || "The AI assistant is unavailable right now.");
    err.status = r.status;
    err.spentZar = j.spentZar;
    throw err;
  }
  return j;
}

export function askSummary(context) {
  return call({ mode: "summary", context });
}

export function askQuestion(context, messages) {
  return call({ mode: "chat", context, messages });
}

// Business Assistant: same endpoint, same R50 cap, company-wide prompt.
export function askAssistant(context, messages) {
  return call({ mode: "assistant", context, messages });
}

// Finance app (admins): same endpoint, same R50 cap, finance prompt.
export function askFinance(context, messages) {
  return call({ mode: "finance", context, messages });
}

// Cache the morning summary per person, per day, per briefing content (saves cost).
function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return String(h);
}

export function cachedSummary(email, context) {
  try {
    const raw = localStorage.getItem("cf-brief-" + email);
    if (!raw) return null;
    const c = JSON.parse(raw);
    return c.day === new Date().toDateString() && c.hash === hash(context) ? c.text : null;
  } catch {
    return null;
  }
}

export function saveSummary(email, context, text) {
  try {
    localStorage.setItem("cf-brief-" + email, JSON.stringify({ day: new Date().toDateString(), hash: hash(context), text }));
  } catch {
    /* storage unavailable */
  }
}
