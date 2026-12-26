// Persistencia local (rutas guardadas, preferencias, grabación en curso)
const KEY = 'senderismapp.routes.v1';
const PREFS = 'senderismapp.prefs.v1';
const REC = 'senderismapp.recording.v1';

const read = (k, def) => {
  try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
};

export const listRoutes = () => read(KEY, []).sort((a, b) => b.updated - a.updated);
export const getRoute = (id) => read(KEY, []).find((r) => r.id === id);

export function saveRoute(route) {
  const all = read(KEY, []);
  route.updated = Date.now();
  if (!route.id) {
    route.id = (crypto.randomUUID?.() || String(Date.now()) + Math.random().toString(16).slice(2));
    route.created = route.updated;
  }
  const i = all.findIndex((r) => r.id === route.id);
  if (i >= 0) all[i] = route; else all.push(route);
  if (!write(KEY, all)) throw new Error('No queda espacio en el almacenamiento del navegador');
  return route;
}

export function deleteRoute(id) {
  write(KEY, read(KEY, []).filter((r) => r.id !== id));
  const { [id]: _, ...rest } = read(TRIPS, {});
  write(TRIPS, rest);
}

export const validId = (id) => typeof id === 'string' && /^[\w.-]{1,80}$/.test(id);
const SHAPES = ['circular', 'idavuelta', 'lineal'];
/** Añade rutas de una copia de seguridad, descartando lo que no tenga la forma esperada. */
export function importRoutes(list) {
  const all = read(KEY, []);
  let added = 0, updated = 0, skipped = 0;
  for (const r of list) {
    const pts = Array.isArray(r?.track) ? r.track.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) : [];
    if (!validId(r?.id) || pts.length < 2) { skipped++; continue; }
    const st = r.stats || {};
    const n = (v) => (Number.isFinite(v) ? v : 0);
    const clean = {
      ...r, name: String(r.name || 'Ruta'), track: pts, updated: n(r.updated) || Date.now(),
      stats: { distance: n(st.distance), up: n(st.up), down: n(st.down), time: n(st.time), difficulty: String(st.difficulty || ''), shape: SHAPES.includes(st.shape) ? st.shape : null },
      waypoints: (Array.isArray(r.waypoints) ? r.waypoints : []).filter((w) => Number.isFinite(w?.lat) && Number.isFinite(w?.lng)),
    };
    const i = all.findIndex((x) => x.id === r.id);
    if (i < 0) { all.push(clean); added++; } else if (clean.updated > all[i].updated) { all[i] = clean; updated++; } else skipped++;
  }
  if (!write(KEY, all)) throw new Error('No queda espacio en el almacenamiento del navegador');
  return { added, updated, skipped };
}

// Salidas preparadas para usarlas sin cobertura: previsión y puntos de interés de cada ruta guardada
const TRIPS = 'senderismapp.trips.v1';
export const getTrip = (id) => (id ? read(TRIPS, {})[id] || null : null);
export const setTrip = (id, t) => write(TRIPS, { ...read(TRIPS, {}), [id]: t });

export const getPrefs = () => read(PREFS, {});
export const setPrefs = (p) => write(PREFS, { ...getPrefs(), ...p });

export const getRecording = () => read(REC, null);
export const setRecording = (r) => (r ? write(REC, r) : localStorage.removeItem(REC));

// Códigos de una letra para guardar tipos de vía/superficie sin ocupar mucho espacio
const WT = { path: 'p', alpine: 'a', track: 't', footway: 'f', steps: 's', cycleway: 'c', street: 'k', road: 'r', ferry: 'y', free: 'x', unknown: 'u' };
const SF = { paved: 'p', gravel: 'g', natural: 'n', grass: 'h', rock: 'r', sand: 's', unknown: 'u' };
const inv = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k]));
const WTi = inv(WT), SFi = inv(SF);

/** Compacta una traza para guardar: [lat, lon, ele, ts, vía, superficie, sac] */
export const packPoints = (pts) => pts.map((p) => [
  +p.lat.toFixed(6), +p.lon.toFixed(6), p.ele != null ? Math.round(p.ele * 10) / 10 : null,
  p.ts || 0, WT[p.waytype] || 'u', SF[p.surface] || 'u', p.sac && p.sac !== 'none' ? p.sac : '', ...(p.turn ? [p.turn] : []),
]);

export const unpackPoints = (arr) => arr.map(([lat, lon, ele, ts, w, s, sac, turn]) => ({
  lat, lon, ele, ts: ts || null,
  waytype: WTi[w] || 'unknown',
  surface: SFi[s] || 'unknown',
  sac: sac || 'none',
  ...(turn ? { turn } : {}),
}));
