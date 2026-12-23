// Bump VERSION on every release: it renames the cache and invalidates old ones.
const VERSION = 'v3';
const CACHE_NAME = 'ps2-hud-store-' + VERSION;

// Resolve everything against the SW scope so it works at / (localhost)
// and under a GitHub Pages subpath (/Elvira-MandoBit/).
const SCOPE = self.registration.scope;
const PRECACHE_URLS = [
  './',
  'index.html',
  'style.css?v=3',
  'app.js?v=3',
  'manifest.json',
  'icon-192.png',
  'icon-512.png'
].map((p) => new URL(p, SCOPE).href);

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // allSettled: a single missing file must not abort the whole install.
      Promise.allSettled(
        PRECACHE_URLS.map((u) => cache.add(new Request(u, { cache: 'reload' })))
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-first, bypassing the browser HTTP cache (GitHub Pages sends max-age=600).
  e.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(req, { ignoreSearch: true });
        if (hit) return hit;
        if (req.mode === 'navigate') {
          return (await caches.match(new URL('index.html', SCOPE).href)) || Response.error();
        }
        return Response.error();
      })
  );
});
