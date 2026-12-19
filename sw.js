/* sw.js – Service Worker (UI-Agent): Offline-Start & App-Modus.
   Strategie: zuerst Netz (damit Updates sofort ankommen), bei Offline aus dem Cache.
   Bei jedem Release CACHE-Version erhöhen. */
const CACHE = 'hero-tycoon-v4.1';
const CORE = ['./', './index.html', './manifest.json', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).catch(() => {}));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('hero-tycoon-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const net = await Promise.race([
        fetch(req, {cache: 'no-cache'}),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 6000)),
      ]);
      if (net && net.ok) cache.put(req, net.clone()).catch(() => {});
      return net;
    } catch (err) {
      const hit = await cache.match(req) || await cache.match(req, {ignoreSearch: true});
      if (hit) return hit;
      if (req.mode === 'navigate') { const idx = await cache.match('./index.html') || await cache.match('./'); if (idx) return idx; }
      throw err;
    }
  })());
});
