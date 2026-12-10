/*
 * Yearlong service worker.
 *  - Offline: pages are network-first; the last copy of each page you opened
 *    is shown when there is no connection. Hashed build assets are cache-first.
 *  - Push: shows reminders sent by /api/cron/reminders.
 * Registered as /sw.js?dev=1 in development, where caching is turned off.
 */
const VERSION = "v3";
const PAGES = `tracker-pages-${VERSION}`;
const ASSETS = `tracker-assets-${VERSION}`;
const DEV = new URL(self.location.href).searchParams.has("dev");

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith("tracker-") && key !== PAGES && key !== ASSETS) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

const OFFLINE_HTML = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline · Yearlong</title><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0c0e;color:#e6e8ea;font:15px system-ui,sans-serif">
<div style="max-width:320px;padding:24px;text-align:center"><p style="font-weight:600;font-size:17px">You’re offline</p>
<p style="color:#a1a7ae">This page hasn’t been opened on this device yet. Pages you’ve opened before still work offline.</p>
<button onclick="location.reload()" style="margin-top:8px;height:40px;padding:0 16px;border:0;border-radius:10px;background:#3dd68c;color:#06140d;font-weight:600">Try again</button></div></body></html>`;

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (DEV || req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/login" || url.pathname.startsWith("/oauth/")) return;

  // Hashed build assets never change: cache-first.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(ASSETS).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  // Full page loads: network-first, fall back to the last copy.
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          // Don't keep redirects (e.g. to /login) or errors.
          if (res.ok && !res.redirected) (await caches.open(PAGES)).put(req, res.clone());
          return res;
        } catch {
          const cache = await caches.open(PAGES);
          return (await cache.match(req, { ignoreSearch: false })) || (await cache.match(req, { ignoreSearch: true })) ||
            new Response(OFFLINE_HTML, { headers: { "content-type": "text/html; charset=utf-8" } });
        }
      })(),
    );
  }
});

// Signing out clears saved pages.
self.addEventListener("message", (event) => {
  if (event.data === "clear-cache") {
    event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("tracker-")).map((k) => caches.delete(k)))));
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Yearlong", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Yearlong", {
      body: data.body || "",
      tag: data.tag,
      renotify: Boolean(data.tag),
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only ever open pages of this site.
  let target = new URL(event.notification.data?.url || "/", self.location.origin);
  if (target.origin !== self.location.origin) target = new URL("/", self.location.origin);
  target = target.href;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of wins) {
        if (new URL(w.url).origin === self.location.origin) {
          await w.focus();
          return w.navigate(target);
        }
      }
      return self.clients.openWindow(target);
    })(),
  );
});
