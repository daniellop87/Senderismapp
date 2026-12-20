// Enrutado por senderos con BRouter (datos OpenStreetMap + elevación SRTM)
// y clasificación de tipos de vía / superficie / dificultad SAC.
import { fetchRetry, haversine } from './utils.js';

const BROUTER_URL = 'https://brouter.de/brouter';

export const SPORTS = [
  // hiking-mountain sigue senderos y evita el asfalto mucho mejor que los demás perfiles a pie
  { id: 'hike', name: 'Senderismo', ico: 's-mountain', profile: 'hiking-mountain', foot: true },
  { id: 'walk', name: 'Paseo', ico: 's-walk', profile: 'hiking-beta', foot: true },
  { id: 'short', name: 'Más corta', ico: 's-hike', profile: 'shortest', foot: true },
  { id: 'mtb', name: 'BTT', ico: 's-mtb', profile: 'mtb', foot: false, speed: 13 },
  { id: 'gravel', name: 'Gravel', ico: 's-gravel', profile: 'gravel', foot: false, speed: 17 },
  { id: 'trekking', name: 'Cicloturismo', ico: 's-trekking', profile: 'trekking', foot: false, speed: 16 },
];
export const sportIcon = (s) => `<svg><use href="#${s.ico}"/></svg>`;

export const sportById = (id) => SPORTS.find((s) => s.id === id) || SPORTS[0];

// ---------- Categorías (estilo Komoot) ----------
export const WAYTYPES = {
  path: { label: 'Sendero', color: '#c6ff3d' },
  alpine: { label: 'Sendero alpino', color: '#a770ff' },
  track: { label: 'Pista / camino', color: '#ffc43d' },
  footway: { label: 'Camino peatonal', color: '#3df2ff' },
  steps: { label: 'Escaleras', color: '#7c5cff' },
  cycleway: { label: 'Carril bici', color: '#3d8bff' },
  street: { label: 'Calle / camino asfaltado', color: '#9aa4b2' },
  road: { label: 'Carretera', color: '#ff2e88' },
  ferry: { label: 'Ferry', color: '#15aabf' },
  free: { label: 'Tramo libre (campo a través)', color: '#ff8a3d' },
  unknown: { label: 'Desconocido', color: '#5b6472' },
};

export const SURFACES = {
  paved: { label: 'Asfaltado / pavimentado', color: '#9aa4b2' },
  gravel: { label: 'Grava / compactado', color: '#ffc43d' },
  natural: { label: 'Tierra / natural', color: '#ff8a3d' },
  grass: { label: 'Hierba', color: '#c6ff3d' },
  rock: { label: 'Roca / piedra', color: '#a770ff' },
  sand: { label: 'Arena', color: '#f0d58c' },
  unknown: { label: 'Desconocida', color: '#5b6472' },
};

export const SAC = {
  T1: { label: 'T1 Senderismo', color: '#ffd43b' },
  T2: { label: 'T2 Sendero de montaña', color: '#ff5c6c' },
  T3: { label: 'T3 Montaña exigente', color: '#ff2e88' },
  T4: { label: 'T4 Alpino', color: '#3d8bff' },
  T5: { label: 'T5 Alpino exigente', color: '#1864ab' },
  T6: { label: 'T6 Alpino difícil', color: '#a770ff' },
  none: { label: 'Sin clasificar', color: '#5b6472' },
};

const SAC_MAP = {
  hiking: 'T1',
  mountain_hiking: 'T2',
  demanding_mountain_hiking: 'T3',
  alpine_hiking: 'T4',
  demanding_alpine_hiking: 'T5',
  difficult_alpine_hiking: 'T6',
};

function parseTags(str) {
  const t = {};
  if (!str) return t;
  for (const kv of str.split(' ')) {
    const i = kv.indexOf('=');
    if (i > 0) t[kv.slice(0, i)] = kv.slice(i + 1);
  }
  return t;
}

export function classify(tags) {
  const hw = tags.highway;
  const sac = SAC_MAP[tags.sac_scale] || 'none';
  let waytype = 'unknown';
  if (tags.route === 'ferry') waytype = 'ferry';
  else if (hw === 'path' || hw === 'bridleway') waytype = sac >= 'T4' && sac !== 'none' ? 'alpine' : 'path';
  else if (hw === 'track') waytype = 'track';
  else if (hw === 'footway' || hw === 'pedestrian') waytype = 'footway';
  else if (hw === 'steps') waytype = 'steps';
  else if (hw === 'cycleway') waytype = 'cycleway';
  else if (['residential', 'living_street', 'service', 'unclassified', 'road'].includes(hw)) waytype = 'street';
  else if (/^(tertiary|secondary|primary|trunk|motorway)(_link)?$/.test(hw || '')) waytype = 'road';

  const s = tags.surface;
  let surface = 'unknown';
  if (s) {
    if (/^(asphalt|paved|concrete.*|paving_stones|sett|cobblestone|metal|wood|chipseal|unhewn_cobblestone)$/.test(s)) surface = 'paved';
    else if (/^(compacted|fine_gravel|gravel|pebblestone|unpaved)$/.test(s)) surface = 'gravel';
    else if (/^(dirt|ground|earth|mud|soil|woodchips)$/.test(s)) surface = 'natural';
    else if (/^(grass|grass_paver)$/.test(s)) surface = 'grass';
    else if (/^(rock|stone|scree)$/.test(s)) surface = 'rock';
    else if (/^(sand)$/.test(s)) surface = 'sand';
  } else if (waytype === 'road' || waytype === 'street' || waytype === 'cycleway') surface = 'paved';
  else if (waytype === 'track') surface = tags.tracktype === 'grade1' ? 'paved' : 'gravel';
  else if (waytype === 'path' || waytype === 'alpine') surface = 'natural';
  return { waytype, surface, sac };
}

// ---------- Enrutado ----------
const cache = new Map();
const keyOf = (profile, alt, a, b) => `${profile}|${alt}|${a.lat.toFixed(6)},${a.lng.toFixed(6)}|${b.lat.toFixed(6)},${b.lng.toFixed(6)}`;

/**
 * Calcula un tramo entre dos puntos.
 * Devuelve { points: [{lat, lon, ele, waytype, surface, sac}], time, free, error }
 */
export async function routeSegment(a, b, { profile, alt = 0, mode = 'route', signal } = {}) {
  if (mode === 'free') return freeSegment(a, b, signal);
  const key = keyOf(profile, alt, a, b);
  if (cache.has(key)) return cache.get(key);

  const url = `${BROUTER_URL}?lonlats=${a.lng.toFixed(6)},${a.lat.toFixed(6)}|${b.lng.toFixed(6)},${b.lat.toFixed(6)}&profile=${profile}&alternativeidx=${alt}&format=geojson`;
  let data;
  try {
    const res = await fetchRetry(url, { signal }, 3);
    data = await res.json();
  } catch (e) {
    if (signal?.aborted) throw e;
    // Si la alternativa pedida no existe, probar con la principal
    if (alt > 0) return routeSegment(a, b, { profile, alt: 0, mode, signal });
    const seg = await freeSegment(a, b, signal);
    seg.error = humanError(e.message);
    return seg;
  }

  const f = data.features[0];
  const coords = f.geometry.coordinates; // [lon, lat, ele]
  const msgs = (f.properties.messages || []).slice(1);
  const points = [];
  let mi = 0;
  let cur = msgs.length ? classify(parseTags(msgs[0][9])) : classify({});
  for (let i = 0; i < coords.length; i++) {
    const [lon, lat, ele] = coords[i];
    points.push({ lat, lon, ele: ele ?? null, ...cur });
    // Cada mensaje describe el tramo que TERMINA en su coordenada
    if (mi < msgs.length) {
      const mlon = +msgs[mi][0] / 1e6, mlat = +msgs[mi][1] / 1e6;
      if (Math.abs(mlon - lon) < 2e-6 && Math.abs(mlat - lat) < 2e-6) {
        mi++;
        if (mi < msgs.length) cur = classify(parseTags(msgs[mi][9]));
      }
    }
  }
  // La clase de cada punto describe el tramo que lleva HASTA él; el primero toma la del siguiente
  if (points.length > 1) Object.assign(points[0], { waytype: points[1].waytype, surface: points[1].surface, sac: points[1].sac });
  const seg = { points, time: +f.properties['total-time'] || null, free: false };
  cache.set(key, seg);
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return seg;
}

function humanError(msg = '') {
  if (/not.*mapped|no.*track.*found|position not|from-position|to-position/i.test(msg)) return 'No hay caminos cerca de ese punto: se ha unido en línea recta.';
  if (/timeout|failed to fetch|network/i.test(msg)) return 'Sin conexión con el servidor de rutas: tramo en línea recta.';
  return 'No se encontró ruta por caminos: tramo en línea recta.';
}

/** Tramo libre (línea recta), densificado y con elevación de Open-Meteo. */
async function freeSegment(a, b, signal) {
  const d = haversine([a.lat, a.lng], [b.lat, b.lng]);
  const n = Math.max(1, Math.min(99, Math.ceil(d / 30)));
  const points = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    points.push({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lng + (b.lng - a.lng) * t, ele: null, waytype: 'free', surface: 'unknown', sac: 'none' });
  }
  try {
    await fillElevation(points, signal);
  } catch { /* sin elevación */ }
  return { points, time: null, free: true };
}

const eleCache = new Map();
export async function fillElevation(points, signal) {
  const todo = points.filter((p) => p.ele == null);
  for (let i = 0; i < todo.length; i += 100) {
    const chunk = todo.slice(i, i + 100);
    const key = chunk.map((p) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join('|');
    let elev = eleCache.get(key);
    if (!elev) {
      const url = `https://api.open-meteo.com/v1/elevation?latitude=${chunk.map((p) => p.lat.toFixed(5)).join(',')}&longitude=${chunk.map((p) => p.lon.toFixed(5)).join(',')}`;
      const res = await fetchRetry(url, { signal }, 2);
      elev = (await res.json()).elevation;
      eleCache.set(key, elev);
    }
    chunk.forEach((p, j) => (p.ele = elev[j] ?? null));
  }
}
