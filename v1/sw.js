/* Daira — service worker: offline shell for iPhone / Android PWA */
'use strict';

const CACHE = 'daira-v1-legacy';
const PRECACHE = [
  './',
  './index.html',
  './styles.css?v=23',
  './domain.js?v=23',
  './seed.js?v=24',
  './i18n.js?v=24',
  './app.js?v=24',
  './banner.js?v=24',
  './qrcode.min.js?v=23',
  './html2pdf.bundle.min.js?v=23',
  './manifest.webmanifest',
  './apple-touch-icon.png',
  './icons/icon-32.png',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './hero.jpg',
  './argan-nuts.jpg',
  './coop-women.jpg',
  './olive-oil.jpg'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Don't fail the whole SW if one asset 404s (GitHub Pages / cache-busting)
    await Promise.all(PRECACHE.map(async (url) => {
      try { await cache.add(url); }
      catch (err) { console.warn('[daira-sw] precache skip', url, err); }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put('./index.html', copy));
        return res;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req).then(res => {
        if (res && res.ok && (url.pathname.match(/\.(js|css|png|jpg|jpeg|webp|svg|woff2?|webmanifest)$/) || /[?&]v=d+/.test(url.search))) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => cached);
    })
  );
});
