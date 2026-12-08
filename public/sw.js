// public/sw.js — CoreForge service worker.
// Makes CoreForge installable and keeps the app shell available.
// Always tries the network first, so a new deploy shows up straight away;
// cached files are only used when offline. Firebase / API calls are never cached.

const CACHE = "coreforge-shell-v2";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && (req.mode === "navigate" || url.pathname.startsWith("/assets/") || /\.(png|svg|webp|css|js)$/.test(url.pathname))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req.mode === "navigate" ? "/index.html" : req, copy));
        }
        return res;
      })
      // Offline: use the cached copy. If there is none, return a clean network
      // error (never "undefined", which crashes with "Failed to convert value to 'Response'").
      .catch(async () => (await caches.match(req.mode === "navigate" ? "/index.html" : req)) || Response.error())
  );
});

// Clicking a CoreForge notification focuses the app (or opens it) on that page.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || "/briefing";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if ("focus" in w) { w.navigate(link); return w.focus(); }
      }
      return self.clients.openWindow(link);
    })
  );
});
