// Service worker: keeps the app itself on the device so it starts without
// network. The deploy workflow replaces __BUILD__ and __FILES__ (see
// .github/workflows/pages.yml); a new build shows "New version" in the app.
// Content and personal data are cached by the app (IndexedDB/localStorage),
// requests to Supabase are never cached here.
const BUILD = '__BUILD__';
const FILES = ['__FILES__'];
const DEV = BUILD.startsWith('__'); // local copy: always try the network first
const APP_CACHE = `mcc-app-${BUILD}`;
const LIB_CACHE = 'mcc-lib-v1'; // versioned library URLs (esm.sh, jsdelivr) never change
const LIB_HOSTS = ['esm.sh', 'cdn.jsdelivr.net'];

self.addEventListener('install', (event) => {
  if (DEV) return;
  event.waitUntil(caches.open(APP_CACHE).then((cache) =>
    cache.addAll(['./', ...FILES.filter((f) => !f.startsWith('__'))].map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('mcc-app-') && key !== APP_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

async function cacheFirst(cacheName, request, opts) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, opts);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function networkFirst(cacheName, request, opts) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(request, opts);
    if (hit) return hit;
    throw e;
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (LIB_HOSTS.includes(url.hostname)) {
    event.respondWith(cacheFirst(LIB_CACHE, req));
    return;
  }
  if (url.origin !== self.location.origin) return; // Supabase etc.: straight to the network
  if (url.pathname.endsWith('/version.json')) return; // always ask the server which version is current

  if (req.mode === 'navigate') {
    event.respondWith(DEV ? networkFirst(APP_CACHE, './') : cacheFirst(APP_CACHE, './', { ignoreSearch: true }));
    return;
  }
  if (DEV || url.pathname.includes('/data/')) {
    event.respondWith(networkFirst(APP_CACHE, req, { ignoreSearch: true }));
    return;
  }
  event.respondWith(cacheFirst(APP_CACHE, req, { ignoreSearch: true }));
});
