// POP TRADE Academy — service worker (app ሆኖ እንዲጫን እና ኢንተርኔት ሲቋረጥ የመጨረሻውን ገፅ እንዲያሳይ)
const CACHE = "poptrade-v1";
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
