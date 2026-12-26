// Copia de seguridad: rutas, preferencias y fotos en un único fichero JSON.
import * as store from './storage.js';
import * as photos from './photos.js';

const toDataURL = (blob) => new Promise((ok, ko) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => ko(r.error);
  r.readAsDataURL(blob);
});
const toBlob = (url) => {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url || '');
  if (!m) return null;
  return new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] });
};

export async function createBackup() {
  const list = [];
  for (const p of await photos.allPhotos()) list.push(JSON.stringify({ ...p, full: await toDataURL(p.full), thumb: await toDataURL(p.thumb) }));
  const routes = store.listRoutes();
  const head = JSON.stringify({ app: 'senderismapp', format: 1, date: new Date().toISOString(), prefs: store.getPrefs(), routes });
  // Las fotos van en trozos para no crear una cadena gigante en memoria
  const parts = [head.slice(0, -1), ',"photos":['];
  list.forEach((s, i) => parts.push(i ? ',' : '', s));
  parts.push(']}');
  return { blob: new Blob(parts, { type: 'application/json' }), routes: routes.length, photos: list.length };
}

/** Restaura sin borrar nada: añade lo que falta y, si una ruta ya existe, se queda la versión más reciente. */
export async function restoreBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('El fichero está dañado o no es una copia'); }
  if (data?.app !== 'senderismapp' || !Array.isArray(data.routes)) throw new Error('Este fichero no es una copia de Senderismapp');
  const routes = store.importRoutes(data.routes);
  let n = 0;
  for (const p of Array.isArray(data.photos) ? data.photos : []) {
    const full = toBlob(p.full), thumb = toBlob(p.thumb);
    if (!full || !thumb || !store.validId(p.id) || !store.validId(p.route)) continue;
    const num = (v) => (Number.isFinite(v) ? v : null);
    await photos.putPhoto({ id: p.id, route: p.route, ts: num(p.ts), lat: num(p.lat), lon: num(p.lon), dist: num(p.dist), ele: num(p.ele), source: String(p.source || ''), full, thumb });
    n++;
  }
  return { ...routes, photos: n };
}
