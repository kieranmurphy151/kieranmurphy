/* Shotline offline support. Pages, code and data: network first, so an update shows as soon as there's signal,
   with the last copy kept for when there isn't. Map tiles: kept once seen, when the tile server allows it. */
var V = 'shotline-v4', TILES = 'shotline-tiles';
var SHELL = ['./', 'index.html', 'app.js', 'data/wrecks.json', 'data/land.json', 'data/coast.json', '../vendor/leaflet/leaflet.js', '../vendor/leaflet/leaflet.css'];
var TILE_HOST = /tiles\.emodnet-bathymetry\.eu|server\.arcgisonline\.com|tile\.openstreetmap\.org|openseamap\.org/;
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return /^shotline-/.test(k) && k !== V && k !== TILES; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request; if (r.method !== 'GET') return;
  var u = new URL(r.url);
  if (TILE_HOST.test(u.hostname)) { e.respondWith(tile(r)); return; }
  if (u.origin !== location.origin) return;   // fonts and the like: the browser's own handling
  e.respondWith(fetch(r).then(function (res) {
    if (res.ok) { var cp = res.clone(); caches.open(V).then(function (c) { c.put(r, cp); }); }
    return res;
  }).catch(function () {
    return caches.match(r, { ignoreSearch: true }).then(function (m) { return m || (r.mode === 'navigate' ? caches.match('index.html') : Response.error()); });
  }));
});
function tile(r) {
  return caches.open(TILES).then(function (c) {
    return c.match(r).then(function (hit) {
      if (hit) return hit;
      return fetch(r).then(function (res) {
        if (res.ok && res.type !== 'opaque') { c.put(r, res.clone()); trim(c); }   // opaque tiles would eat the storage quota
        return res;
      });
    });
  });
}
var trimming = false;
function trim(c) {
  if (trimming) return; trimming = true;
  c.keys().then(function (ks) { var n = ks.length - 1500; return Promise.all(ks.slice(0, Math.max(0, n)).map(function (k) { return c.delete(k); })); })
    .then(function () { trimming = false; }, function () { trimming = false; });
}
