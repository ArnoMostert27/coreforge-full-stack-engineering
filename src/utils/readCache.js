// src/utils/readCache.js
// Saves Firestore reads on the free plan (50 000 a day).
//
// cached(key, fn): reuses the result of fn() for TTL_MS, shared by every page
// in this browser tab. Used by the "overview" readers (Briefing, Assistant,
// Calendar, Notifications, Search, Dashboard) — not by edit screens, which
// always read fresh.
//
// reportReadError(err): if Firebase says the daily limit is used up, tells the
// whole app (QuotaBanner listens for it).

const TTL_MS = 60 * 1000;
const store = new Map();

export const QUOTA_EVENT = "cf-quota-exhausted";

export function isQuotaError(err) {
  return err?.code === "resource-exhausted" || /RESOURCE_EXHAUSTED|quota/i.test(String(err?.message || ""));
}

export function reportReadError(err) {
  if (isQuotaError(err)) {
    try { sessionStorage.setItem(QUOTA_EVENT, String(Date.now())); } catch { /* storage off */ }
    window.dispatchEvent(new Event(QUOTA_EVENT));
  }
}

export function cached(key, fn, ttl = TTL_MS) {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.promise;
  const promise = Promise.resolve()
    .then(fn)
    .catch((err) => {
      store.delete(key);
      reportReadError(err);
      throw err;
    });
  store.set(key, { at: Date.now(), promise });
  return promise;
}

// Call after a write that overview screens should see straight away.
export function clearReadCache(prefix = "") {
  [...store.keys()].forEach((k) => { if (k.startsWith(prefix)) store.delete(k); });
}
