/* Service worker: deja la app disponible sin internet.
   Sube CACHE cuando cambie cualquier archivo. Los datos del usuario NO pasan
   por aquí: viven en localStorage y nunca salen del dispositivo. */
var CACHE = 'finanzas-pro-v3.0.0';
var FILES = [
  './', './index.html', './manifest.webmanifest', './assets/icon.svg',
  './assets/css/app.css',
  './assets/js/config.js', './assets/js/engine.js', './assets/js/storage.js',
  './assets/js/ui.js', './assets/js/ui-plan.js', './assets/js/app.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  /* Red primero para traer la versión nueva; caché si no hay internet. */
  e.respondWith(
    fetch(e.request).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      return res;
    }).catch(function () {
      return caches.match(e.request).then(function (hit) { return hit || caches.match('./index.html'); });
    })
  );
});
