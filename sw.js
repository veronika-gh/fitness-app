// Service worker: appka funguje offline. Pri každej zmene súborov zvýš VERSION.
const VERSION = 'v45';
const CACHE = 'fitness-' + VERSION;
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/app.js',
  './js/db.js',
  './js/sources.js',
  './js/params.js',
  './js/goals.js',
  './js/ui.js',
  './js/body.js',
  './js/training.js',
  './js/workout.js',
  './js/nutrition.js',
  './js/ndimport.js',
  './js/health.js',
  './js/supplements.js',
  './js/widgets.js',
  './js/reminders.js',
  './js/summary.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Najprv cache, potom sieť (súbory appky sa menia len s novou verziou).
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).catch(() => caches.match('./index.html'))),
  );
});
