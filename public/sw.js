/* Museum Wars service worker: makes the game installable and playable offline.
   The two placeholders below are filled in by the build (see vite.config.ts):
   the list of files to keep, and a version that changes whenever they do. */
const VERSION = '__SW_VERSION__';
const FILES = self.__SW_FILES__ || [];
const CACHE = 'museum-wars-' + VERSION;
const HOME = new URL('./', self.location).href;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll([HOME, ...FILES.map(f => new URL(f, self.location).href)].map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('museum-wars-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(HOME)) return;

  // which version is the newest: only the site can say
  if (url.pathname.endsWith('/version.json')) return;

  // the page itself: newest from the network when there is one, the kept copy when there is not
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then(res => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(HOME, copy)); }
          return res;
        })
        .catch(() => caches.match(HOME, { ignoreVary: true }).then(hit => hit || Response.error())),
    );
    return;
  }

  // everything else: the kept copy first (built files carry a fingerprint in their name, so a copy is never stale)
  event.respondWith(
    caches.match(req, { ignoreVary: true }).then(hit => hit || fetch(req).then(res => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })),
  );
});
