/* Daira — retired root service worker.
   v1 used to cache its app shell here; v1 now lives in ./v1/ with its own worker.
   This one drops the old cache, unregisters itself and reloads open pages
   so phones that installed v1 see the "new address" page. */
'use strict';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== 'daira-v1-legacy').map(k => caches.delete(k)));
    await self.registration.unregister();
    const pages = await self.clients.matchAll({ type: 'window' });
    pages.forEach(c => { if (!new URL(c.url).pathname.includes('/v1/')) c.navigate(c.url); });
  })());
});
