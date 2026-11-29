// Offline cache. The 14 MB of WASM + model are cache-first (immutable); the app shell is network-first.
const CACHE = 'jejeg-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Runtime + models may come from a CDN (VITE_ASSET_BASE); those paths are versioned, so cache them forever too.
  const cdnAsset = url.origin !== location.origin && /\/tasks-vision-[^/]+\/|\/models\/.+\.task$/.test(url.pathname);
  if (url.origin !== location.origin && !cdnAsset) return;
  const immutable = cdnAsset || url.pathname.startsWith('/wasm/') || url.pathname.startsWith('/models/') || url.pathname.startsWith('/assets/');
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (immutable) {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    }
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(req.mode === 'navigate' ? '/' : req, res.clone());
      return res;
    } catch {
      return (await cache.match(req.mode === 'navigate' ? '/' : req)) ?? Response.error();
    }
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all[0]) return all[0].focus();
    return self.clients.openWindow('/app');
  })());
});
