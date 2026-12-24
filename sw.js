'use strict';
var CACHE = 'e-cot-7';
var FILES = ["./", "index.html", "icon-192.png", "manifest.json", "style.css?v=40", "exceljs.min.js?v=32", "jszip.min.js?v=32", "xlsx.full.min.js?v=32", "db.js?v=32", "export.js?v=36", "app.js?v=40", "photo-serge.jpg?v=32", "icon-512.png", "icon-192-maskable.png", "icon-512-maskable.png"];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    /* 'reload' : on prend les fichiers sur le serveur, jamais dans la mémoire du navigateur.
       addAll : si un fichier manque, l'installation est reportée au lieu de laisser une copie incomplète. */
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  /* Supprime toutes les anciennes versions gardées sur le téléphone. */
  e.waitUntil(caches.keys().then(function (noms) {
    return Promise.all(noms.filter(function (n) { return n !== CACHE && /^(e-cot|ebwa)/i.test(n); }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});
/* Réseau d'abord (pour recevoir les mises à jour), copie la plus récente si hors ligne. */
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  var page = req.mode === 'navigate', cle = page ? 'index.html' : req;
  e.respondWith(fetch(req, { cache: 'no-cache' }).then(function (r) {
    if (r.ok) { var copie = r.clone(); e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(cle, copie); })); }
    return r;
  }).catch(function () {
    return caches.open(CACHE).then(function (c) { return c.match(cle).then(function (r) { return r || c.match(req, { ignoreSearch: true }); }); });
  }));
});
