// Cómo llegar en coche al inicio de la ruta (OSRM, con BRouter de reserva).
import { CONFIG } from './config.js';
import { fetchRetry } from './utils.js';

/**
 * Devuelve { coords: [[lat, lon]], distance (m), duration (s), end: [lat, lon] }.
 * "end" es el último punto al que se llega en coche: el router lo ajusta a la carretera
 * más cercana al aparcamiento, así que puede quedar un tramo a pie hasta el inicio.
 */
export async function driveRoute(from, to, signal) {
  try {
    const url = `${CONFIG.providers.driving}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const d = await (await fetchRetry(url, { signal }, 2)).json();
    if (d.code !== 'Ok' || !d.routes?.length) throw new Error(d.message || 'Sin ruta en coche');
    const r = d.routes[0];
    const coords = r.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
    return { coords, distance: r.distance, duration: r.duration, end: coords[coords.length - 1] };
  } catch (e) {
    if (signal?.aborted) throw e;
    const url = `https://brouter.de/brouter?lonlats=${from.lng},${from.lat}|${to.lng},${to.lat}&profile=car-fast&alternativeidx=0&format=geojson`;
    const f = (await (await fetchRetry(url, { signal }, 1)).json()).features[0];
    const coords = f.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
    return { coords, distance: +f.properties['track-length'], duration: +f.properties['total-time'], end: coords[coords.length - 1] };
  }
}

export function currentPosition(timeout = 15000) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Sin geolocalización'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, ele: p.coords.altitude, accuracy: p.coords.accuracy, ts: p.timestamp }),
      (e) => reject(new Error(e.code === 1 ? 'Permiso de ubicación denegado' : 'No se pudo obtener tu ubicación')),
      { enableHighAccuracy: false, timeout, maximumAge: 300000 },
    );
  });
}
