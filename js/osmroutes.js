// Rutas señalizadas de OpenStreetMap (GR, PR, SL, caminos históricos…) vía Overpass.
// Datos © colaboradores de OpenStreetMap (ODbL).
import { fetchRetry, haversine } from './utils.js';

const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

export const NETWORKS = {
  iwn: { label: 'Internacional', short: 'GR', color: '#e4ebe6' },
  nwn: { label: 'Gran Recorrido', short: 'GR', color: '#e4ebe6' },
  rwn: { label: 'Pequeño Recorrido / regional', short: 'PR', color: '#a7c9b2' },
  lwn: { label: 'Sendero local', short: 'SL', color: '#5b8f6e' },
};

async function overpass(q, signal) {
  let err;
  for (const url of SERVERS) {
    try {
      const res = await fetchRetry(url, {
        method: 'POST', signal,
        body: 'data=' + encodeURIComponent(q),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      }, 0);
      const text = await res.text();
      if (!text.trimStart().startsWith('{')) throw new Error('Respuesta no válida');
      return JSON.parse(text);
    } catch (e) {
      if (signal?.aborted) throw e;
      err = e;
    }
  }
  throw err || new Error('Overpass no disponible');
}

const FILTER = 'rel["route"~"^(hiking|foot)$"]';

function info(el) {
  const t = el.tags || {};
  const net = NETWORKS[t.network] || { label: 'Ruta señalizada', short: '', color: '#a7c9b2' };
  const km = parseFloat(String(t.distance || '').replace(',', '.'));
  return {
    id: el.id,
    ref: t.ref || '',
    name: t.name || t['name:ca'] || t['name:es'] || t.ref || `Ruta ${el.id}`,
    network: t.network || '',
    netLabel: net.label,
    color: net.color,
    km: isFinite(km) ? km : null,
    from: t.from || '', to: t.to || '',
    roundtrip: t.roundtrip === 'yes',
    operator: t.operator || '',
    website: t.website || '',
    bounds: el.bounds || null,
  };
}

/** Rutas que pasan a menos de `radius` metros de un punto (solo etiquetas y extensión). */
export async function routesNear(lat, lng, radius = 3000, signal) {
  const d = await overpass(`[out:json][timeout:25];${FILTER}(around:${radius},${lat.toFixed(5)},${lng.toFixed(5)});out tags bb 80;`, signal);
  return d.elements.map(info);
}

/**
 * Rutas dentro del área visible, con la geometría recortada al área (ligero).
 * Devuelve [{ ...info, lines: [[[lat, lon], ...], ...] }]
 */
export async function routesInBounds(b, signal) {
  const bb = `${b.getSouth().toFixed(4)},${b.getWest().toFixed(4)},${b.getNorth().toFixed(4)},${b.getEast().toFixed(4)}`;
  const d = await overpass(`[out:json][timeout:30][bbox:${bb}];${FILTER};out geom(${bb}) 60;`, signal);
  return d.elements.map((el) => ({ ...info(el), lines: wayLines(el) }));
}

/** Geometría completa de una ruta. */
export async function routeGeometry(id, signal) {
  const d = await overpass(`[out:json][timeout:30];rel(id:${id});out geom;`, signal);
  const el = d.elements[0];
  if (!el) throw new Error('Ruta no encontrada');
  return { ...info(el), lines: wayLines(el), stages: (el.members || []).filter((m) => m.type === 'relation').length };
}

function wayLines(el) {
  return (el.members || [])
    .filter((m) => m.type === 'way' && m.geometry?.length > 1 && !/^(stop|platform|guidepost)/.test(m.role || ''))
    .map((m) => m.geometry.filter(Boolean).map((g) => [g.lat, g.lon]));
}

/**
 * Une los tramos (en el orden de la relación) en una sola traza, girando cada tramo
 * para que empiece donde acabó el anterior.
 */
export function stitch(lines) {
  if (!lines.length) return [];
  const d = (a, b) => haversine(a, b);
  let out = [...lines[0]];
  for (let i = 1; i < lines.length; i++) {
    const w = lines[i];
    const end = out[out.length - 1];
    // en el segundo tramo puede que el primero estuviera al revés
    if (i === 1) {
      const best = Math.min(d(end, w[0]), d(end, w[w.length - 1]));
      const alt = Math.min(d(out[0], w[0]), d(out[0], w[w.length - 1]));
      if (alt < best) out.reverse();
    }
    const e = out[out.length - 1];
    const seg = d(e, w[0]) <= d(e, w[w.length - 1]) ? w : [...w].reverse();
    out.push(...(d(e, seg[0]) < 1 ? seg.slice(1) : seg));
  }
  return out;
}

/** Distancia mínima (m) de un punto a un conjunto de líneas. */
export function distanceToLines(lat, lng, lines) {
  let best = Infinity;
  for (const l of lines) for (const p of l) {
    if (Math.abs(p[0] - lat) > 0.2 || Math.abs(p[1] - lng) > 0.3) continue;
    best = Math.min(best, haversine([lat, lng], p));
  }
  return best;
}
