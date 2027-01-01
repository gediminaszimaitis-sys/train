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
          // The host redirects paths containing "@" to the "%40" form, so ask for that form directly:
          // a redirected response cannot be stored. It is kept under the original path, which is what the page requests.
          const res = await fetch(file.split('/').map(encodeURIComponent).join('/'), { cache: 'reload' });
          if (!res.ok) throw new Error('Precache failed: ' + file + ' ' + res.status);
          // A redirected response must never be stored: the browser refuses to use it for a page load (net::ERR_FAILED).
          if (res.redirected) throw new Error('Precache failed: ' + file + ' was redirected');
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
  // Exercise videos go straight to the network (and the browser's own cache): never through this worker (see postbuild-web.mjs).
  if (url.pathname.startsWith('/media/')) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // Every page address is the same single-page app, kept under "/" (the host redirects /index.html to "/").
      if (req.mode === 'navigate') return (await cache.match('/')) || fetch(req);
      return (await cache.match(req, { ignoreSearch: true })) || fetch(req);
    })(),
  );
});
