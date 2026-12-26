// Fotos del camino: se guardan en el navegador (IndexedDB) con su posición en la ruta.
const DB = 'senderismapp-photos';
const STORE = 'photos';

let dbp;
function db() {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const s = req.result.createObjectStore(STORE, { keyPath: 'id' });
      s.createIndex('route', 'route');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(out?.result ?? out);
    t.onerror = () => reject(t.error);
  });
}

export const putPhoto = (p) => tx('readwrite', (s) => s.put(p));
export const deletePhoto = (id) => tx('readwrite', (s) => s.delete(id));
export async function photosFor(route) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = d.transaction(STORE).objectStore(STORE).index('route').getAll(route);
    req.onsuccess = () => resolve(req.result.sort((a, b) => (a.dist ?? 0) - (b.dist ?? 0)));
    req.onerror = () => reject(req.error);
  });
}
/** Mueve las fotos de una ruta a otra (p.ej. del borrador a la ruta guardada). */
export async function movePhotos(from, to) {
  const list = await photosFor(from);
  for (const p of list) await putPhoto({ ...p, route: to });
  return list.length;
}
export async function deletePhotosFor(route) {
  for (const p of await photosFor(route)) await deletePhoto(p.id);
}

/** Redimensiona la imagen (respetando la orientación) a JPEG. */
export async function resize(file, max) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  return new Promise((r) => c.toBlob(r, 'image/jpeg', max > 400 ? 0.82 : 0.7));
}

// ---------- EXIF: posición GPS y fecha de la foto ----------
export async function readExif(file) {
  try {
    const buf = await file.slice(0, 256 * 1024).arrayBuffer();
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xffd8) return {};
    let o = 2;
    while (o < v.byteLength - 4) {
      const marker = v.getUint16(o);
      const len = v.getUint16(o + 2);
      if (marker === 0xffe1 && v.getUint32(o + 4) === 0x45786966) return parseTiff(v, o + 10);
      if ((marker & 0xff00) !== 0xff00) break;
      o += 2 + len;
    }
  } catch { /* sin EXIF */ }
  return {};
}

function parseTiff(v, t) {
  const le = v.getUint16(t) === 0x4949;
  const u16 = (o) => v.getUint16(t + o, le);
  const u32 = (o) => v.getUint32(t + o, le);
  const ifd = (off) => {
    const n = u16(off);
    const tags = {};
    for (let i = 0; i < n; i++) {
      const e = off + 2 + i * 12;
      tags[u16(e)] = { type: u16(e + 2), count: u32(e + 4), at: e + 8 };
    }
    return tags;
  };
  const rational = (tag, i = 0) => {
    const off = u32(tag.at) + i * 8;
    return u32(off) / (u32(off + 4) || 1);
  };
  const ascii = (tag) => {
    const off = tag.count > 4 ? u32(tag.at) : tag.at;
    let s = '';
    for (let i = 0; i < tag.count - 1; i++) s += String.fromCharCode(v.getUint8(t + off + i));
    return s;
  };
  const out = {};
  const ifd0 = ifd(u32(4));
  if (ifd0[0x8769]) {
    const ex = ifd(u32(ifd0[0x8769].at));
    if (ex[0x9003]) {
      const m = ascii(ex[0x9003]).match(/(\d+):(\d+):(\d+) (\d+):(\d+):(\d+)/);
      if (m) out.ts = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
    }
  }
  if (ifd0[0x8825]) {
    const g = ifd(u32(ifd0[0x8825].at));
    if (g[2] && g[4]) {
      const dms = (tag) => rational(tag, 0) + rational(tag, 1) / 60 + rational(tag, 2) / 3600;
      const latRef = String.fromCharCode(v.getUint8(g[1].at));
      const lonRef = String.fromCharCode(v.getUint8(g[3].at));
      out.lat = dms(g[2]) * (latRef === 'S' ? -1 : 1);
      out.lon = dms(g[4]) * (lonRef === 'W' ? -1 : 1);
      if (g[6]) out.ele = rational(g[6]);
      if (!isFinite(out.lat) || !isFinite(out.lon) || (out.lat === 0 && out.lon === 0)) { delete out.lat; delete out.lon; }
    }
  }
  return out;
}

export const allPhotos = () => tx('readonly', (s) => s.getAll());
