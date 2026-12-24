'use strict';
var CACHE = 'e-cot-5';
var FILES = ['./', 'index.html', 'style.css?v=39', 'exceljs.min.js?v=32', 'jszip.min.js?v=32', 'xlsx.full.min.js?v=32',
  'db.js?v=32', 'export.js?v=36', 'app.js?v=39', 'photo-serge.jpg?v=32', 'manifest.json', 'icon-192.png', 'icon-512.png', 'icon-192-maskable.png', 'icon-512-maskable.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return Promise.allSettled(FILES.map(function (f) { return c.add(f); })); }));
  self.skipWaiting();
});
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
/* Réseau d'abord (pour recevoir les mises à jour), cache si hors ligne. */
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) {
    if (r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
    return r;
  }).catch(function () { return caches.match(e.request).then(function (r) { return r || caches.match('./'); }); }));
});
