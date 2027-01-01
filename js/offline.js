// Descarga de teselas a lo largo de la ruta para usar el mapa sin conexión.
// Solo se descarga un pasillo alrededor de la ruta (no rectángulos enteros), con concurrencia baja
// para respetar las políticas de uso de los servidores de mapas libres.
export const TILE_CACHE = 'senderismapp-tiles-v1';

const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

export function tilesForRoute(pts, { minZoom = 10, maxZoom = 15, bufferM = 600 } = {}) {
  const set = new Set();
  for (let z = minZoom; z <= maxZoom; z++) {
    const tileM = (40075016 * Math.cos((pts[0].lat * Math.PI) / 180)) / 2 ** z;
    const buf = Math.max(0, Math.ceil(bufferM / tileM));
    let lastKey = null;
    for (const p of pts) {
      const x = lon2x(p.lon, z), y = lat2y(p.lat, z);
      const k = `${x}/${y}`;
      if (k === lastKey) continue;
      lastKey = k;
      for (let dx = -buf; dx <= buf; dx++) for (let dy = -buf; dy <= buf; dy++) set.add(`${z}/${x + dx}/${y + dy}`);
    }
  }
  return [...set].map((s) => s.split('/').map(Number));
}

export function tileUrl(template, z, x, y, subdomains = 'abc') {
  const s = subdomains[(x + y) % subdomains.length];
  return template.replace('{s}', s).replace('{z}', z).replace('{x}', x).replace('{y}', y).replace('{r}', '');
}

/** Teselas de un rectángulo (zona visible del mapa). */
export function tilesForBounds(b, { minZoom = 10, maxZoom = 15 } = {}) {
  const out = [];
  for (let z = minZoom; z <= maxZoom; z++) {
    const x0 = lon2x(b.west, z), x1 = lon2x(b.east, z), y0 = lat2y(b.north, z), y1 = lat2y(b.south, z);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push([z, x, y]);
  }
  return out;
}

/** Descarga las teselas de una ruta (pts) o de una lista de teselas ya calculada (tiles). */
export async function downloadTiles(layers, pts, onProgress, signal, tiles = tilesForRoute(pts)) {
  const urls = [];
  for (const L of layers) for (const [z, x, y] of tiles) if (z <= (L.maxNative || 17)) urls.push(tileUrl(L.url, z, x, y, L.subdomains));
  if (urls.length > 6000) throw new Error(`Zona demasiado grande para descargarla (${urls.length} teselas). Acerca el mapa o descarga por rutas.`);
  const cache = await caches.open(TILE_CACHE);
  let done = 0, failed = 0, i = 0;
  const worker = async () => {
    while (i < urls.length) {
      if (signal?.aborted) return;
      const url = urls[i++];
      try {
        if (!(await cache.match(url))) {
          const res = await fetch(url, { mode: 'cors' });
          if (res.ok) await cache.put(url, res); else failed++;
        }
      } catch { failed++; }
      onProgress?.(++done, urls.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { total: urls.length, failed };
}

export async function cacheInfo() {
  if (!('caches' in window)) return { count: 0 };
  const cache = await caches.open(TILE_CACHE);
  const keys = await cache.keys();
  let usage = null;
  if (navigator.storage?.estimate) {
    const e = await navigator.storage.estimate();
    usage = e.usage;
  }
  return { count: keys.length, usage };
}

export const clearTiles = () => caches.delete(TILE_CACHE);
