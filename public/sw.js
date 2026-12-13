/* Guarda o app e os trechos do mapa já vistos, para abrir mais rápido e funcionar com pouca internet */
var V = 'cwb-app-v15', TILES = 'cwb-tiles-v1', LIB = 'cwb-lib-v1';
var SHELL = ['./', './index.html', './style.js', './app.js', './manifest.webmanifest', './region.json', './zones.json', './parks.json', './bairros.json', './icons/icon-192.png', './icons/icon-512.png', './icons/logo.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return [V, TILES, LIB].indexOf(k) < 0; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function trim(name, max) {
  caches.open(name).then(function (c) { c.keys().then(function (ks) { if (ks.length > max) ks.slice(0, ks.length - max).forEach(function (k) { c.delete(k); }); }); });
}
var n = 0;

self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var u = new URL(req.url);

  if (u.hostname === 'tiles.openfreemap.org') {          // mapa: usa o guardado e atualiza por trás
    e.respondWith(caches.open(TILES).then(function (c) {
      return c.match(req).then(function (hit) {
        var net = fetch(req).then(function (r) { if (r.ok) { c.put(req, r.clone()); if (++n % 200 === 0) trim(TILES, 6000); } return r; }).catch(function () { return hit; });
        return hit || net;
      });
    }));
    return;
  }
  if (/(^|\.)unpkg\.com$|cdn\.jsdelivr\.net$|fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {   // bibliotecas e fontes
    e.respondWith(caches.open(LIB).then(function (c) {
      return c.match(req).then(function (hit) { return hit || fetch(req).then(function (r) { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }); });
    }));
    return;
  }
  if (u.origin === location.origin && u.pathname.indexOf('/api/') === 0) return;
  if (u.origin === location.origin) {                    // arquivos do app: tenta a versão nova primeiro
    e.respondWith(fetch(req).then(function (r) {
      var cp = r.clone(); caches.open(V).then(function (c) { c.put(req, cp); }); return r;
    }).catch(function () { return caches.match(req).then(function (h) { return h || caches.match('./index.html'); }); }));
  }
});
