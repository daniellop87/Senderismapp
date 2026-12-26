// Servicios externos: búsqueda de lugares (Nominatim), tiempo (Open-Meteo), puntos de interés (Overpass)
import { fetchRetry, haversine } from './utils.js';

// ---------- Geocodificación ----------
let lastNominatim = 0;
async function nominatim(path) {
  // Política de uso de Nominatim: máx. 1 petición/segundo
  const wait = Math.max(0, lastNominatim + 1100 - Date.now());
  lastNominatim = Date.now() + wait;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  const res = await fetchRetry(`https://nominatim.openstreetmap.org/${path}&accept-language=es`, {}, 1);
  return res.json();
}

export async function searchPlaces(q, near) {
  const vb = near ? `&viewbox=${near.getWest()},${near.getNorth()},${near.getEast()},${near.getSouth()}` : '';
  const data = await nominatim(`search?format=jsonv2&limit=8&q=${encodeURIComponent(q)}${vb}`);
  return data.map((d) => ({
    name: d.name || d.display_name.split(',')[0],
    detail: d.display_name,
    lat: +d.lat,
    lng: +d.lon,
    bbox: d.boundingbox?.map(Number),
  }));
}

const revCache = new Map();
export async function reverseName(lat, lng) {
  const k = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  if (revCache.has(k)) return revCache.get(k);
  try {
    const d = await nominatim(`reverse?format=jsonv2&zoom=16&lat=${lat}&lon=${lng}`);
    const a = d.address || {};
    const name = d.name || a.peak || a.road || a.path || a.hamlet || a.village || a.town || a.city || a.municipality || d.display_name?.split(',')[0];
    const place = a.village || a.town || a.city || a.municipality || '';
    const full = name && place && name !== place ? `${name}, ${place}` : name || place || null;
    revCache.set(k, full);
    return full;
  } catch {
    return null;
  }
}

// ---------- Tiempo ----------
// Símbolos monocromos (sin emojis de color) para mantener la estética minimalista
const T = '\uFE0E';
const SUN = '☀' + T, PART = '⛅' + T, CLOUD = '☁' + T, FOG = '≋', RAIN = '☂' + T, SNOW = '❄' + T, STORM = '⚡' + T;
const WMO = {
  0: [SUN, 'Despejado'], 1: [SUN, 'Poco nuboso'], 2: [PART, 'Nubes y claros'], 3: [CLOUD, 'Cubierto'],
  45: [FOG, 'Niebla'], 48: [FOG, 'Niebla helada'], 51: [RAIN, 'Llovizna'], 53: [RAIN, 'Llovizna'], 55: [RAIN, 'Llovizna intensa'],
  61: [RAIN, 'Lluvia débil'], 63: [RAIN, 'Lluvia'], 65: [RAIN, 'Lluvia fuerte'], 66: [RAIN, 'Lluvia helada'], 67: [RAIN, 'Lluvia helada'],
  71: [SNOW, 'Nieve débil'], 73: [SNOW, 'Nieve'], 75: [SNOW, 'Nieve fuerte'], 77: [SNOW, 'Granizo fino'],
  80: [RAIN, 'Chubascos'], 81: [RAIN, 'Chubascos'], 82: [RAIN, 'Chubascos fuertes'], 85: [SNOW, 'Chubascos de nieve'], 86: [SNOW, 'Chubascos de nieve'],
  95: [STORM, 'Tormenta'], 96: [STORM, 'Tormenta con granizo'], 99: [STORM, 'Tormenta con granizo'],
};
export const weatherInfo = (code) => ({ icon: (WMO[code] || ['–'])[0], text: (WMO[code] || ['', '—'])[1] });

/**
 * Previsión diaria (7 días) para varios puntos a la vez.
 * Devuelve, por punto, [{ date: 'AAAA-MM-DD', code, tmax, tmin, pop, gust, good }].
 */
const dailyCache = new Map();
export async function dailyForecast(points) {
  const key = points.map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`).join('|');
  const hit = dailyCache.get(key);
  if (hit && Date.now() - hit.t < 30 * 60000) return hit.data;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${points.map((p) => p.lat.toFixed(4)).join(',')}&longitude=${points.map((p) => p.lng.toFixed(4)).join(',')}` +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_gusts_10m_max&forecast_days=7&timezone=Europe%2FMadrid';
  let data = await (await fetchRetry(url, {}, 2)).json();
  if (!Array.isArray(data)) data = [data];
  const out = data.map((d) => d.daily.time.map((date, i) => {
    const code = d.daily.weather_code[i], pop = d.daily.precipitation_probability_max[i] ?? 0, gust = d.daily.wind_gusts_10m_max[i] ?? 0;
    return {
      date, code, pop, gust,
      tmax: d.daily.temperature_2m_max[i], tmin: d.daily.temperature_2m_min[i],
      // "Buen día para salir": sin tormenta ni nieve, poca probabilidad de lluvia y sin viento fuerte
      good: code <= 3 && pop <= 30 && gust < 55,
      ...weatherInfo(code),
    };
  }));
  dailyCache.set(key, { t: Date.now(), data: out });
  return out;
}

/**
 * Previsión horaria siguiendo la ruta: para cada hora de marcha, el tiempo en el punto
 * por el que se pasará a esa hora (a esa altitud).
 */
export async function routeWeather(pts, startDate) {
  const total = pts[pts.length - 1].time || 3600;
  const hours = Math.min(24, Math.ceil(total / 3600));
  const samples = [];
  for (let h = 0; h <= hours; h++) {
    const t = Math.min(total, h * 3600);
    let i = pts.findIndex((p) => p.time >= t);
    if (i < 0) i = pts.length - 1;
    samples.push({ p: pts[i], at: new Date(startDate.getTime() + t * 1000) });
  }
  const lat = samples.map((s) => s.p.lat.toFixed(4)).join(',');
  const lon = samples.map((s) => s.p.lon.toFixed(4)).join(',');
  const ele = samples.map((s) => Math.round(s.p.ele ?? 0)).join(',');
  // Horas en la zona horaria del navegador para que coincidan con la hora de salida elegida
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'auto';
  const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&elevation=${ele}` +
    `&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m` +
    `&timezone=${encodeURIComponent(tz)}&start_date=${day(samples[0].at)}&end_date=${day(samples[samples.length - 1].at)}`;
  const res = await fetchRetry(url, {}, 2);
  let data = await res.json();
  if (!Array.isArray(data)) data = [data];
  return samples.map((s, k) => {
    const d = data[k] || data[0];
    const H = d.hourly;
    // buscar la hora de la previsión más cercana al paso por ese punto
    const target = s.at.getTime();
    let best = 0, bd = Infinity;
    H.time.forEach((tt, j) => {
      const diff = Math.abs(new Date(tt).getTime() - target); // "AAAA-MM-DDTHH:MM" se interpreta como hora local
      if (diff < bd) { bd = diff; best = j; }
    });
    const code = H.weather_code[best];
    return {
      at: s.at,
      dist: s.p.dist,
      ele: s.p.ele,
      temp: H.temperature_2m[best],
      feels: H.apparent_temperature[best],
      pop: H.precipitation_probability?.[best],
      rain: H.precipitation[best],
      wind: H.wind_speed_10m[best],
      gust: H.wind_gusts_10m[best],
      ...weatherInfo(code),
    };
  });
}

// ---------- Puntos de interés ----------
export const POI_TYPES = {
  peak: { ico: '⛰️', label: 'Cima' },
  spring: { ico: '💧', label: 'Fuente' },
  drinking_water: { ico: '🚰', label: 'Agua potable' },
  alpine_hut: { ico: '🏠', label: 'Refugio guardado' },
  wilderness_hut: { ico: '🛖', label: 'Refugio libre' },
  shelter: { ico: '⛺', label: 'Refugio / abrigo' },
  viewpoint: { ico: '👁️', label: 'Mirador' },
  waterfall: { ico: '🌊', label: 'Cascada' },
  cave_entrance: { ico: '🕳️', label: 'Cueva' },
  saddle: { ico: '〰️', label: 'Collado' },
  parking: { ico: '🅿️', label: 'Aparcamiento' },
  camp_site: { ico: '🏕️', label: 'Camping' },
};

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

export async function poisAlongRoute(pts, radius = 250) {
  // Simplificar la línea a ~1 punto cada 250 m para la consulta "around"
  const line = [];
  let lastD = -Infinity;
  for (const p of pts) if (p.dist - lastD >= radius) { line.push(p); lastD = p.dist; }
  line.push(pts[pts.length - 1]);
  const poly = line.slice(0, 400).map((p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join(',');
  const a = `(around:${radius},${poly})`;
  const q = `[out:json][timeout:25];(
    node["natural"~"^(peak|spring|saddle|cave_entrance)$"]${a};
    node["waterway"="waterfall"]${a};
    node["amenity"~"^(drinking_water|shelter|parking)$"]${a};
    nwr["tourism"~"^(alpine_hut|wilderness_hut|viewpoint|camp_site)$"]${a};
  );out center 300;`;
  let data, err;
  for (const url of OVERPASS) {
    try {
      const res = await fetchRetry(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, 1);
      data = await res.json();
      break;
    } catch (e) { err = e; }
  }
  if (!data) throw err || new Error('Overpass no disponible');
  return data.elements.map((el) => {
    const t = el.tags || {};
    const type = t.natural || (t.waterway === 'waterfall' ? 'waterfall' : null) || t.tourism || t.amenity;
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
    // distancia a lo largo de la ruta
    let best = 0, bd = Infinity;
    for (let i = 0; i < pts.length; i += 3) {
      const d = haversine([lat, lon], [pts[i].lat, pts[i].lon]);
      if (d < bd) { bd = d; best = i; }
    }
    return {
      id: el.id, type, lat, lon,
      name: t.name || POI_TYPES[type]?.label || type,
      ele: t.ele ? parseFloat(t.ele) : null,
      along: pts[best].dist, off: bd,
      ...POI_TYPES[type],
    };
  }).filter((p) => p.ico && p.lat != null && !(p.type === 'parking' && p.off > 120)).sort((x, y) => x.along - y.along);
}

// ---------- Avisos de meteo adversa a partir de la previsión de la ruta ----------
export function weatherAlerts(hours) {
  const out = [];
  const at = (h) => new Date(h.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const worst = (k) => hours.reduce((a, h) => ((h[k] ?? -Infinity) > (a[k] ?? -Infinity) ? h : a), hours[0]);
  const storm = hours.find((h) => /tormenta/i.test(h.text));
  if (storm) out.push({ level: 'bad', text: `Tormenta prevista sobre las ${at(storm)}. Evita cimas y crestas a esa hora.` });
  const g = worst('gust');
  if (g.gust >= 50) out.push({ level: g.gust >= 70 ? 'bad' : 'warn', text: `Rachas de viento de ${Math.round(g.gust)} km/h sobre las ${at(g)}.` });
  const r = worst('rain');
  if (r.rain >= 4) out.push({ level: r.rain >= 10 ? 'bad' : 'warn', text: `Lluvia intensa (${Math.round(r.rain)} mm/h) sobre las ${at(r)}. Cuidado con barrancos y roca mojada.` });
  if (hours.some((h) => /niev|helada/i.test(h.text))) out.push({ level: 'warn', text: 'Nieve o hielo en la ruta: puede hacer falta crampones y piolet.' });
  if (hours.some((h) => /niebla/i.test(h.text))) out.push({ level: 'warn', text: 'Niebla prevista: será fácil perder el sendero.' });
  const hot = worst('feels');
  if (hot.feels >= 33) out.push({ level: 'warn', text: `Sensación de ${Math.round(hot.feels)}° sobre las ${at(hot)}. Lleva más agua y sal temprano.` });
  const cold = hours.reduce((a, h) => (h.feels < a.feels ? h : a), hours[0]);
  if (cold.feels <= -5) out.push({ level: 'warn', text: `Sensación de ${Math.round(cold.feels)}° sobre las ${at(cold)}. Lleva abrigo, guantes y gorro.` });
  return out;
}

// ---------- Fotos libres de la zona (Wikimedia Commons) ----------
const plain = (html) => new DOMParser().parseFromString(html || '', 'text/html').body.textContent.trim();
export async function areaPhotos(points, signal) {
  const seen = new Map();
  for (const p of points) {
    const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=geosearch' +
      `&ggscoord=${p.lat.toFixed(5)}%7C${p.lon.toFixed(5)}&ggsradius=1200&ggslimit=10&ggsnamespace=6&prop=imageinfo&iiprop=url%7Cextmetadata%7Cmime&iiurlwidth=480`;
    const pages = Object.values((await (await fetchRetry(url, { signal }, 1)).json()).query?.pages || {});
    for (const pg of pages) {
      const ii = pg.imageinfo?.[0];
      if (!ii?.thumburl || ii.mime !== 'image/jpeg' || !/^https:/.test(ii.thumburl) || !/^https:/.test(ii.descriptionurl)) continue;
      const m = ii.extmetadata || {};
      seen.set(pg.pageid, { thumb: ii.thumburl, page: ii.descriptionurl, title: pg.title.replace(/^File:|\.\w+$/g, ''), author: plain(m.Artist?.value).slice(0, 60) || 'Autor en Commons', license: plain(m.LicenseShortName?.value) || 'ver licencia' });
    }
  }
  return [...seen.values()].slice(0, 12);
}
