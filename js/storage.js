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
}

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
  p.ts || 0, WT[p.waytype] || 'u', SF[p.surface] || 'u', p.sac && p.sac !== 'none' ? p.sac : '',
]);

export const unpackPoints = (arr) => arr.map(([lat, lon, ele, ts, w, s, sac]) => ({
  lat, lon, ele, ts: ts || null,
  waytype: WTi[w] || 'unknown',
  surface: SFi[s] || 'unknown',
  sac: sac || 'none',
}));
