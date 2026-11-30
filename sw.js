const CACHE_NAME = 'brick-arcade-v19';

const CORE_ASSETS = [
  './',
  './index.html',
  './arcade-logo.svg',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './shared/arcade.css?v=7',
  './shared/arcade.js?v=2',
  './shared/cloud-config.js?v=2',
  './shared/cloud.js?v=7',
  './style.css?v=7',
  './game.js?v=2',
  './hub.css?v=15',
  './hub.js?v=13',
  './hub-music.js?v=5',
  './audio.js?v=2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
