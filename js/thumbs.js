// Imágenes de las rutas: foto libre del lugar (Wikimedia Commons) sobre un mapa con el recorrido.

/** Foto de cada ruta del catálogo (nombre del fichero en Commons). Sin foto, se ve solo el mapa. */
const PHOTOS = {
  'pica-estats': 'Pica_Estats.jpg',
  pedraforca: 'Pedraforca2.jpg',
  'montserrat-sant-jeroni': 'Montserrat-aire.jpg',
  'puigmal-nuria': 'Puigmal_Fontalba.jpg',
  'cami-vell-nuria': 'Nuria13.jpg',
  'turo-home': "Observatori_Turo_de_l'Home.JPG",
  matagalls: 'Cim_matagalls.JPG',
  'la-mola': 'La_Mola,_Matadepera.jpg',
  'mont-rebei': 'MontRebei1.jpg',
  'cami-ronda-palafrugell': 'Calella_de_Palafrugell_-_53619347398.jpg',
  'sant-maurici-amitges': 'Estany_de_Sant_Maurici_-_panoramio_(1).jpg',
  'roca-corbatera': 'ElMontsant.jpg',
  'mont-caro': 'Mont_Caro_(enhanced).jpg',
  'sant-pere-rodes': 'Monasterio_Sant_Pere_de_Rodes.JPG',
  taga: 'Taga3.jpg',
  'la-mola-circular': 'La_Mola,_Matadepera.jpg',
  'cap-creus-circular': 'Cap_de_Creus2.jpg',
};

const W = 360, H = 190;
const project = ([lat, lon], z) => {
  const n = 256 * 2 ** z, s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
};
const pc = (v, total) => `${((v / total) * 100).toFixed(2)}%`;

/** Mapa estático (teselas + recorrido) como HTML. points: [[lat, lon], …] */
export function mapThumb(points, layer) {
  if (!points || points.length < 2) return '';
  const max = Math.min(16, layer.maxNative || 16);
  const lats = points.map((p) => p[0]), lons = points.map((p) => p[1]);
  const corners = [[Math.max(...lats), Math.min(...lons)], [Math.min(...lats), Math.max(...lons)]];
  let z = max;
  for (; z > 3; z--) {
    const [a, b] = corners.map((c) => project(c, z));
    if (b[0] - a[0] <= W * 0.8 && b[1] - a[1] <= H * 0.7) break;
  }
  const [a, b] = corners.map((c) => project(c, z));
  const x0 = (a[0] + b[0]) / 2 - W / 2, y0 = (a[1] + b[1]) / 2 - H / 2;
  let tiles = '';
  for (let x = Math.floor(x0 / 256); x * 256 < x0 + W; x++) {
    for (let y = Math.floor(y0 / 256); y * 256 < y0 + H; y++) {
      const url = layer.url.replace('{s}', (layer.subdomains || 'a')[0]).replace('{z}', z).replace('{x}', x).replace('{y}', y).replace('{r}', '').replace(/&/g, '&amp;');
      tiles += `<img src="${url}" alt="" loading="lazy" style="left:${pc(x * 256 - x0, W)};top:${pc(y * 256 - y0, H)};width:${pc(256, W)};height:${pc(256, H)}">`;
    }
  }
  const step = Math.max(1, Math.floor(points.length / 150));
  const xy = points.filter((_, i) => i % step === 0 || i === points.length - 1).map((p) => project(p, z)).map(([x, y]) => `${(x - x0).toFixed(1)},${(y - y0).toFixed(1)}`);
  const [sx, sy] = xy[0].split(',');
  return `<div class="thumb">${tiles}<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <polyline points="${xy.join(' ')}" class="halo"/><polyline points="${xy.join(' ')}" class="line"/><circle cx="${sx}" cy="${sy}" r="5"/></svg></div>`;
}

// Fotos: una sola consulta para todas, con autor y licencia, y se recuerda una semana
const CACHE = 'senderismapp.photos.v1';
const plain = (html) => new DOMParser().parseFromString(html || '', 'text/html').body.textContent.trim();
let photos = null, loading = null;
export const routePhoto = (id) => photos?.[id] || null;

export function loadRoutePhotos() {
  return (loading ??= (async () => {
    try {
      const saved = JSON.parse(localStorage.getItem(CACHE));
      if (saved && Date.now() - saved.at < 7 * 86400000) return (photos = saved.photos);
    } catch { /* se vuelve a pedir */ }
    const titles = [...new Set(Object.values(PHOTOS))].map((f) => `File:${f}`).join('|');
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=720&titles=${encodeURIComponent(titles)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { query } = await res.json();
    const back = Object.fromEntries((query.normalized || []).map((n) => [n.to, n.from]));
    const byFile = {};
    for (const p of Object.values(query.pages || {})) {
      const i = p.imageinfo?.[0];
      if (!i?.thumburl?.startsWith('https:') || !i.descriptionurl?.startsWith('https:')) continue;
      const m = i.extmetadata || {};
      byFile[(back[p.title] || p.title).slice(5)] = { src: i.thumburl, page: i.descriptionurl, credit: `${plain(m.Artist?.value).slice(0, 40) || 'Wikimedia Commons'} · ${plain(m.LicenseShortName?.value) || 'ver licencia'}` };
    }
    photos = Object.fromEntries(Object.entries(PHOTOS).filter(([, f]) => byFile[f]).map(([id, f]) => [id, byFile[f]]));
    localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), photos }));
    return photos;
  })().catch(() => { loading = null; return null; }));
}
