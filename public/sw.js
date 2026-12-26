// Network-first Service Worker for DUSTLINE PWA (fresh updates online, offline solo fallback).
const CACHE = 'dustline-v2.2';
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './css/style.css?v=2.2',
  './js/main.js?v=2.2',
  './js/config.js',
  './js/settings.js',
  './js/hardware.js',
  './js/controls.js',
  './js/audio.js',
  './js/textures.js',
  './js/world.js',
  './js/physics.js',
  './js/entities.js',
  './js/ai.js',
  './js/net.js',
  './js/hud.js'
];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE).catch(() => {})));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith('http')) return;
  if (req.url.includes('/ws') || req.url.includes('/health')) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req).then(hit => hit || caches.match('./index.html')))
  );
});
