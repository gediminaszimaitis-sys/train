/* TRAIN service worker. Generated into dist/sw.js by scripts/postbuild-web.mjs; do not edit dist/sw.js. */
const VERSION = '__VERSION__';
const CACHE = 'train-' + VERSION;
const FILES = __FILES__;

// A new version installs in the background and WAITS: the page decides when to switch (never during a workout).
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        FILES.map(async (file) => {
          const res = await fetch(file, { cache: 'reload' });
          if (!res.ok) throw new Error('Precache failed: ' + file + ' ' + res.status);
          await cache.put(file, res);
        }),
      );
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('train-') && key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // Every page address is the same single-page app, so it opens offline too.
      if (req.mode === 'navigate') return (await cache.match('/index.html')) || fetch(req);
      return (await cache.match(req, { ignoreSearch: true })) || fetch(req);
    })(),
  );
});
