const CACHE_NAME = 'clv-clave-v12';
const PRECACHE_URLS = [
  '/offline.html',
  '/manifest.json',
  '/store-config.js',
  '/scripts/ifood-plus.js',
  '/scripts/ceo-charts.js',
  '/assets/brand/clave-logo.webp',
  '/assets/cats/todos.webp',
  '/assets/cats/cavaquinho.webp',
  '/assets/cats/violao.webp',
  '/assets/cats/7cordas.webp',
  '/assets/cats/bandolim.webp',
  '/assets/cats/percussao.webp',
  '/assets/cats/sonoridade.webp',
  '/assets/cats/outros.webp',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/styles/clave-ifood.css',
  '/vendor/lucide.min.js',
  '/vendor/supabase.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/downloads/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(async () => {
        const cached = await caches.match('/offline.html');
        return cached || Response.error();
      })
    );
  }
});
