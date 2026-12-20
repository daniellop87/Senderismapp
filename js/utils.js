// Utilidades generales

const R = 6371008.8; // radio terrestre medio (m)
const toRad = (d) => (d * Math.PI) / 180;

/** Distancia en metros entre [lat, lon] y [lat, lon]. */
export function haversine(a, b) {
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Punto más cercano de un punto p a un segmento a-b (proyección equirectangular local). */
export function projectOnSegment(p, a, b) {
  const kx = Math.cos(toRad(p[0]));
  const ax = a[1] * kx, ay = a[0], bx = b[1] * kx, by = b[0], px = p[1] * kx, py = p[0];
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return { point: q, t, dist: haversine(p, q) };
}

export function formatDist(m) {
  if (m == null || isNaN(m)) return '–';
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toLocaleString('es-ES', { minimumFractionDigits: m < 10000 ? 2 : 1, maximumFractionDigits: m < 10000 ? 2 : 1 })} km`;
}

export function formatDuration(sec, withSeconds = false) {
  if (sec == null || isNaN(sec)) return '–';
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (withSeconds) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

export const formatElev = (m) => (m == null || isNaN(m) ? '–' : `${Math.round(m).toLocaleString('es-ES')} m`);

let toastTimer;
export function toast(msg, ms = 3000) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

let loadingCount = 0;
export function loading(on, text) {
  loadingCount = Math.max(0, loadingCount + (on ? 1 : -1));
  const el = document.getElementById('loading');
  if (text) document.getElementById('loading-text').textContent = text;
  el.hidden = loadingCount === 0;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** fetch con reintentos y backoff exponencial (servidores públicos a veces devuelven 429/5xx). */
export async function fetchRetry(url, opts = {}, retries = 3) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, opts);
      if (res.ok) return res;
      const body = await res.text().catch(() => '');
      lastErr = new Error(body.slice(0, 300) || `HTTP ${res.status}`);
      lastErr.status = res.status;
      // Errores 4xx que no sean 429 suelen ser definitivos (p.ej. "punto fuera de la red de caminos")
      if (res.status >= 400 && res.status < 500 && res.status !== 429 && !/timeout|busy|overload/i.test(body)) {
        // BRouter devuelve 400 tanto para errores reales como transitorios: reintentar una vez
        if (i >= 1) throw lastErr;
      }
    } catch (e) {
      if (opts.signal?.aborted) throw e;
      lastErr = e;
      if (e.status && e.status >= 400 && e.status < 500 && e.status !== 429 && i >= 1) throw e;
    }
    await sleep(600 * 2 ** i);
  }
  throw lastErr;
}

export function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function downloadFile(name, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

export function slugify(s) {
  return (s || 'ruta').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'ruta';
}
