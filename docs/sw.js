'use strict';

/* The app used to live at the site root and registered a service worker for
   /qrforge/. This file replaces that worker: it drops every cache the old one
   kept, unregisters itself, and reloads the page so the visitor lands on the
   download page. Nothing else uses this file; the app keeps its own worker at
   app/sw.js. */

self.addEventListener('install', () => { self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((c) => { if (c.url) c.navigate(c.url).catch(() => {}); });
  })());
});

self.addEventListener('fetch', () => {});
