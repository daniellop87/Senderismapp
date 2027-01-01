// Enrutado por senderos con BRouter (datos OpenStreetMap + elevación SRTM)
// y clasificación de tipos de vía / superficie / dificultad SAC.
import { CONFIG } from './config.js';
import { isTurn } from './turns.js';
import { fetchRetry, haversine } from './utils.js';

// Servidor principal: para usar uno propio basta con cambiar esta dirección
const BROUTER_URL = CONFIG.providers.router;
// Reserva cuando el principal no responde: OSRM de FOSSGIS (sin tipos de vía ni giros, pero por caminos)
const OSRM_URL = CONFIG.providers.backupRouter;
const FOOT_PROFILES = new Set(['hiking-mountain', 'hiking-beta']);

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
  path: { label: 'Sendero', color: '#b9d6c2' },
  alpine: { label: 'Sendero alpino', color: '#ffffff' },
  track: { label: 'Pista / camino', color: '#5b8f6e' },
  footway: { label: 'Camino peatonal', color: '#7aa78a' },
  steps: { label: 'Escaleras', color: '#a0b8a8' },
  cycleway: { label: 'Carril bici', color: '#4f8a78' },
  street: { label: 'Calle / camino asfaltado', color: '#7d8a83' },
  road: { label: 'Carretera', color: '#5a6660' },
  ferry: { label: 'Ferry', color: '#4f7d8a' },
  free: { label: 'Tramo libre (campo a través)', color: '#dfe6e1' },
  unknown: { label: 'Desconocido', color: '#3f4f45' },
};

export const SURFACES = {
  paved: { label: 'Asfaltado / pavimentado', color: '#7d8a83' },
  gravel: { label: 'Grava / compactado', color: '#a7c4b0' },
  natural: { label: 'Tierra / natural', color: '#5b8f6e' },
  grass: { label: 'Hierba', color: '#3d8560' },
  rock: { label: 'Roca / piedra', color: '#d5e0d8' },
  sand: { label: 'Arena', color: '#c2c9a8' },
  unknown: { label: 'Desconocida', color: '#3f4f45' },
};

export const SAC = {
  T1: { label: 'T1 Senderismo', color: '#3d6b52' },
  T2: { label: 'T2 Sendero de montaña', color: '#5b8f6e' },
  T3: { label: 'T3 Montaña exigente', color: '#8db89a' },
  T4: { label: 'T4 Alpino', color: '#b9d6c2' },
  T5: { label: 'T5 Alpino exigente', color: '#dfece3' },
  T6: { label: 'T6 Alpino difícil', color: '#ffffff' },
  none: { label: 'Sin clasificar', color: '#3f4f45' },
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

  const url = `${BROUTER_URL}?lonlats=${a.lng.toFixed(6)},${a.lat.toFixed(6)}|${b.lng.toFixed(6)},${b.lat.toFixed(6)}&profile=${profile}&alternativeidx=${alt}&format=geojson&timode=2`;
  let data;
  try {
    const res = await fetchRetry(url, { signal }, 3);
    data = await res.json();
  } catch (e) {
    if (signal?.aborted) throw e;
    // Si la alternativa pedida no existe, probar con la principal
    if (alt > 0) return routeSegment(a, b, { profile, alt: 0, mode, signal });
    if (!NO_WAY.test(e.message)) {
      const spare = await backupSegment(a, b, profile, signal).catch(() => null);
      if (signal?.aborted) throw e;
      if (spare) return spare; // no se guarda en caché: la próxima vez se vuelve a probar el principal
    }
    const seg = await freeSegment(a, b, signal);
    seg.error = humanError(e.message);
    return seg;
  }

  let f = data.features[0];
  let note = null;
  // Los perfiles de senderismo evitan los senderos alpinos (SAC T4+) y para llegar a muchas cimas
  // dan rodeos enormes. Si el rodeo es desproporcionado, se prueba el sendero directo.
  const crow = haversine([a.lat, a.lng], [b.lat, b.lng]);
  const len = +f.properties['track-length'];
  if (FOOT_PROFILES.has(profile) && len > 2.2 * crow + 1500) {
    try {
      const res2 = await fetchRetry(url.replace(`profile=${profile}`, 'profile=shortest'), { signal }, 2);
      const f2 = (await res2.json()).features[0];
      if (+f2.properties['track-length'] < 0.6 * len) {
        f = f2;
        note = 'Ruta directa por un sendero exigente (el camino fácil daba un gran rodeo). Revisa la dificultad SAC.';
      }
    } catch (e) {
      if (signal?.aborted) throw e;
    }
  }
  const points = parsePoints(f);
  const seg = { points, time: +f.properties['total-time'] || null, free: false, note };
  cache.set(key, seg);
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return seg;
}

function parsePoints(f) {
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
  for (const [i, cmd] of f.properties.voicehints || []) if (isTurn(cmd) && points[i]) points[i].turn = cmd;
  return points;
}

/** Guarda un tramo ya calculado para no volver a pedirlo al servidor. */
export const seedSegment = (a, b, profile, points) => cache.set(keyOf(profile, 0, a, b), { points, time: null, free: false, note: null });

/** Ruta por varios puntos en una sola petición, partida en un tramo por cada par de puntos. */
export async function routeVia(wps, { profile, signal } = {}) {
  const url = `${BROUTER_URL}?lonlats=${wps.map((w) => `${w.lng.toFixed(6)},${w.lat.toFixed(6)}`).join('|')}&profile=${profile}&alternativeidx=0&format=geojson&timode=2`;
  const pts = parsePoints((await (await fetchRetry(url, { signal }, 1)).json()).features[0]);
  // Cortes: el punto de la traza más cercano a cada punto pedido, siempre avanzando
  const near = wps.map((w) => pts.map((p) => haversine([w.lat, w.lng], [p.lat, p.lon])));
  const cuts = splitAt(near, pts.length);
  return cuts.slice(1).map((c, n) => ({ points: pts.slice(cuts[n], c + 1) }));
}
/** Elige un índice por fila, en orden creciente, con la suma de distancias mínima. */
export function splitAt(near, len) {
  const last = near.length - 1;
  const back = [];
  let cost = near[0].map((d, i) => (i ? Infinity : d)); // empieza en el primer punto
  for (let r = 1; r <= last; r++) {
    const next = [], from = [];
    let best = Infinity, bi = 0;
    for (let i = 0; i < len; i++) {
      if (i && cost[i - 1] < best) { best = cost[i - 1]; bi = i - 1; }
      next[i] = best + near[r][i]; from[i] = bi;
    }
    back[r] = from; cost = next;
  }
  const cuts = [len - 1]; // y acaba en el último
  for (let r = last; r > 0; r--) cuts.unshift(back[r][cuts[0]]);
  return cuts;
}

const NO_WAY = /not.*mapped|no.*track.*found|position not|from-position|to-position/i;
async function backupSegment(a, b, profile, signal) {
  const foot = FOOT_PROFILES.has(profile) || profile === 'shortest';
  const url = `${OSRM_URL}/routed-${foot ? 'foot/route/v1/foot' : 'bike/route/v1/bike'}/${a.lng.toFixed(6)},${a.lat.toFixed(6)};${b.lng.toFixed(6)},${b.lat.toFixed(6)}?overview=full&geometries=geojson`;
  const d = await (await fetchRetry(url, { signal }, 1)).json();
  const c = d.routes?.[0]?.geometry.coordinates;
  const far = (p, q) => haversine([p.lat, p.lng], [q[1], q[0]]) > 150;
  // Si el camino que conoce queda lejos de lo pedido, no sirve
  if (!c || c.length < 2 || far(a, c[0]) || far(b, c[c.length - 1])) return null;
  const points = c.map(([lon, lat]) => ({ lat, lon, ele: null, waytype: 'unknown', surface: 'unknown', sac: 'none' }));
  try { await fillElevation(points, signal); } catch { /* sin elevación */ }
  return { points, time: null, free: false, note: 'El servidor principal no responde: ruta calculada con el de reserva, sin tipos de camino ni giros.' };
}

function humanError(msg = '') {
  if (NO_WAY.test(msg)) return 'No hay caminos cerca de ese punto: se ha unido en línea recta.';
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
      const url = `${CONFIG.providers.weather}/elevation?latitude=${chunk.map((p) => p.lat.toFixed(5)).join(',')}&longitude=${chunk.map((p) => p.lon.toFixed(5)).join(',')}`;
      const res = await fetchRetry(url, { signal }, 2);
      elev = (await res.json()).elevation;
      eleCache.set(key, elev);
    }
    chunk.forEach((p, j) => (p.ele = elev[j] ?? null));
  }
}
