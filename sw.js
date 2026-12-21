// Service worker: la app funciona sin conexión y cachea las teselas de mapa ya vistas/descargadas.
const APP_CACHE = 'senderismapp-app-v6';
const TILE_CACHE = 'senderismapp-tiles-v1';
const APP_FILES = [
  './',
  'index.html',
  'css/app.css',
  'js/app.js',
  'js/utils.js',
  'js/router.js',
  'js/track.js',
  'js/profile.js',
  'js/gpx.js',
  'js/storage.js',
  'js/services.js',
  'js/offline.js',
  'js/recorder.js',
  'js/catalog.js',
  'js/photos.js',
  'js/access.js',
  'js/catalog-tracks.js',
  'js/polyline.js',
  'js/osmroutes.js',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'manifest.webmanifest',
];
const TILE_HOSTS = /tile\.opentopomap\.org|tile\.openstreetmap\.org|arcgisonline\.com|waymarkedtrails\.org|ign\.es|tile-cyclosm|basemaps\.cartocdn\.com/;
const MAX_TILES = 8000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== APP_CACHE && k !== TILE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

let puts = 0;
async function trimTiles() {
  const c = await caches.open(TILE_CACHE);
  const keys = await c.keys();
  if (keys.length > MAX_TILES) await Promise.all(keys.slice(0, keys.length - MAX_TILES).map((k) => c.delete(k)));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Teselas: primero caché, luego red (y se guardan)
  if (TILE_HOSTS.test(url.hostname)) {
    e.respondWith(
      caches.open(TILE_CACHE).then(async (c) => {
        const hit = await c.match(req.url);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res.ok || res.type === 'opaque') {
            c.put(req.url, res.clone());
            if (++puts % 200 === 0) trimTiles();
          }
          return res;
        } catch {
          return new Response('', { status: 504 });
        }
      }),
    );
    return;
  }

  // Ficheros de la app: red primero (para recibir actualizaciones), caché si no hay conexión
  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(APP_CACHE).then((c) => c.put(req, res.clone()));
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))),
    );
  }
});
