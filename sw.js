/* Nestling service worker — offline-first cache for cheap phones / patchy data. */
const CACHE = 'nestling-v51';
const ASSETS = [
  './',
  './index.html',
  './app.css',
  './manifest.webmanifest',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/mama-help.png',
  './js/app.js',
  './js/icons.js',
  './js/capture.js',
  './js/vision.js',
  './js/data.js',
  './js/store.js',
  './js/sound.js',
  './js/insights.js',
  './js/track.js',
  './js/breath.js',
  './js/chat.js',
  './js/i18n.js',
  './js/i18n-checks.js',
  './js/voice.js',
  './js/weather.js',
  './js/config.js',
  './js/db.js'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // weather, maps etc. always go live — never frozen in the cache
  if (url.pathname.startsWith('/api/')) return;    // live server data — never cache
  e.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
        return res; // errors are never cached
      }).catch(() => cached);
    })
  );
});
