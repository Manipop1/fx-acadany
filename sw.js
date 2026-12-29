// POP TRADE Academy — service worker (app ሆኖ እንዲጫን፣ ኢንተርኔት ሲቋረጥ የመጨረሻውን ገፅ እንዲያሳይ፣ እና የዋጋ ማንቂያ ኖቲፊኬሽን)
const CACHE = "poptrade-v2";
const SHELL = ["/", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  // የራሳችን ገፆች ብቻ፤ /api/ እና Firebase ፈፅሞ አይያዙም
  if (req.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (req.mode === "navigate") {
    // ሁሌ አዲሱን ስሪት ከኢንተርኔት፤ ኢንተርኔት ከሌለ የተቀመጠውን
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put("/", copy)); return r; })
      .catch(() => caches.match(req).then(r => r || caches.match("/"))));
    return;
  }
  e.respondWith(caches.match(req).then(r => r || fetch(req)));
});

// የዋጋ ማንቂያ — ስልክ ላይ ኖቲፊኬሽን
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "POP TRADE Academy", {
    body: d.body || "", icon: "/icon-192.png", badge: "/icon-192.png", vibrate: [200, 100, 200], tag: d.tag || "pt-alert-" + Date.now(), data: { url: d.url || "/#/alerts" }
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => {
    for (const w of ws) if ("focus" in w) { w.navigate(url).catch(() => {}); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
