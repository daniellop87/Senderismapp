// Service worker: la app funciona sin conexión y cachea las teselas de mapa ya vistas/descargadas.
// VERSION la sustituye el despliegue automático por el commit de git: cada versión nueva cambia este fichero,
// el navegador instala el service worker nuevo y la app se recarga sola (ver js/update.js).
const VERSION = '71158ea';
const APP_CACHE = `senderismapp-app-${VERSION}`;
const TILE_CACHE = 'senderismapp-tiles-v1';
const APP_FILES = [
  './',
  'index.html',
  'css/app.css',
  'css/mobile.css',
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
  'js/version.js',
  'js/config.js',
  'js/license.js',
  'js/pro.js',
  'js/buy.js',
  'css/web.css',
  'comprar.html',
  'legal.html',
  'js/native.js',
  'js/turns.js',
  'js/thumbs.js',
  'js/backup.js',
  'js/update.js',
  'js/sun.js',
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
  e.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(APP_FILES.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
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
  if (url.origin === self.location.origin && !url.pathname.startsWith('/api/')) {
    e.respondWith(
      // no-cache: se revalida siempre con el servidor (evita la caché HTTP de 10 min de GitHub Pages)
      fetch(req.mode === 'navigate' ? url.href : req, { cache: url.pathname.endsWith('version.json') ? 'no-store' : 'no-cache' })
        .then((res) => {
          if (res.ok && !url.pathname.endsWith('version.json')) caches.open(APP_CACHE).then((c) => c.put(req, res.clone()));
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))),
    );
  }
});
