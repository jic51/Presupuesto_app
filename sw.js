/* Service worker: deja la app disponible sin internet.
   Sube CACHE cuando cambie cualquier archivo. Los datos del usuario NO pasan
   por aquí: viven en localStorage y nunca salen del dispositivo. */
var CACHE = 'finanzas-pro-v3.19.0';
var FILES = [
  './', './index.html', './manifest.webmanifest', './assets/icon.svg',
  './assets/css/app.css',
  './assets/js/config.js', './assets/js/engine.js', './assets/js/storage.js',
  './assets/js/classify.js', './assets/js/import.js', './assets/js/pdf-read.js',
  './assets/js/firebase-config.js', './assets/js/sync.js',
  './assets/js/ui.js', './assets/js/ui-import.js', './assets/js/ui-plan.js', './assets/js/app.js'
];
/* pdf.js pesa ~1.7 MB: se guarda aparte y sin bloquear la instalación. Si falla
   (red lenta, poco espacio), la app igual queda offline; solo el PDF pediría red.
   Firebase NO se precarga: solo se descarga si activas la copia en la nube, y a
   partir de ahí el propio service worker lo guarda al pasar por él. */
var EXTRA = ['./assets/vendor/pdf.min.mjs', './assets/vendor/pdf.worker.min.mjs'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(FILES).then(function () {
      c.addAll(EXTRA).catch(function () { /* opcional: no romper la instalación */ });
    });
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

/* La app pregunta qué versión está sirviendo: sin esto, mirar la pantalla no
   dice si el teléfono se quedó con la copia vieja guardada. */
self.addEventListener('message', function (e) {
  if (!e.data || e.data.q !== 'version') return;
  var r = { version: CACHE.replace('finanzas-pro-v', '') };
  if (e.ports && e.ports[0]) e.ports[0].postMessage(r);
  else if (e.source) e.source.postMessage(r);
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
