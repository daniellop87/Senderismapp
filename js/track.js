// Construcción de la traza combinada y cálculo de estadísticas
import { haversine } from './utils.js';

/**
 * Une los tramos en una sola traza con distancia acumulada.
 * points: [{lat, lon, ele, dist, waytype, surface, sac, seg}]
 */
export function buildTrack(segments) {
  const pts = [];
  segments.forEach((s, si) => {
    if (!s) return;
    s.points.forEach((p, i) => {
      if (i === 0 && pts.length) return; // evitar duplicar el punto de unión
      pts.push({ ...p, seg: si });
    });
  });
  return finalizeTrack(pts);
}

export function finalizeTrack(pts) {
  let d = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i) d += haversine([pts[i - 1].lat, pts[i - 1].lon], [pts[i].lat, pts[i].lon]);
    pts[i].dist = d;
  }
  interpolateMissingEle(pts);
  smoothEle(pts);
  return pts;
}

function interpolateMissingEle(pts) {
  let last = -1;
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].ele == null) continue;
    if (last === -1) for (let j = 0; j < i; j++) pts[j].ele = pts[i].ele;
    else if (i - last > 1) {
      for (let j = last + 1; j < i; j++) {
        const t = (pts[j].dist - pts[last].dist) / (pts[i].dist - pts[last].dist || 1);
        pts[j].ele = pts[last].ele + (pts[i].ele - pts[last].ele) * t;
      }
    }
    last = i;
  }
  if (last >= 0) for (let j = last + 1; j < pts.length; j++) pts[j].ele = pts[last].ele;
}

/** Elevación suavizada (ventana por distancia) para pendientes y desnivel sin ruido. */
function smoothEle(pts) {
  const W = 40; // metros a cada lado
  let lo = 0, hi = 0, sum = 0, cnt = 0;
  for (let i = 0; i < pts.length; i++) {
    while (hi < pts.length && pts[hi].dist <= pts[i].dist + W) {
      if (pts[hi].ele != null) { sum += pts[hi].ele; cnt++; }
      hi++;
    }
    while (pts[lo].dist < pts[i].dist - W) {
      if (pts[lo].ele != null) { sum -= pts[lo].ele; cnt--; }
      lo++;
    }
    pts[i].eleS = cnt ? sum / cnt : pts[i].ele;
  }
}

/** Desnivel con histéresis (evita sumar el ruido del modelo de elevación). */
export function ascentDescent(pts, from = 0, to = pts.length - 1, threshold = 4) {
  let up = 0, down = 0;
  if (to <= from) return { up, down };
  let ref = pts[from].eleS ?? pts[from].ele;
  for (let i = from + 1; i <= to; i++) {
    const e = pts[i].eleS ?? pts[i].ele;
    if (e == null) continue;
    const diff = e - ref;
    if (diff >= threshold) { up += diff; ref = e; }
    else if (diff <= -threshold) { down -= diff; ref = e; }
  }
  return { up, down };
}

/**
 * Tiempo acumulado por punto.
 * - A pie: función de Tobler calibrada con la norma DIN 33466 (la que usan las guías de montaña).
 * - En bici: velocidad media ajustada por pendiente.
 */
export function computeTimes(pts, sport, fitness = 1) {
  if (!pts.length) return 0;
  pts[0].time = 0;
  let t = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].dist - pts[i - 1].dist;
    if (dx <= 0) { pts[i].time = t; continue; }
    const dz = (pts[i].eleS ?? 0) - (pts[i - 1].eleS ?? 0);
    const slope = dz / dx;
    let v; // m/s
    if (sport.foot) {
      v = (6 * Math.exp(-3.5 * Math.abs(slope + 0.05)) / 3.6) * 0.82; // Tobler (~4,1 km/h en llano)
      const w = pts[i].waytype;
      if (w === 'alpine' || pts[i].sac >= 'T3' && pts[i].sac !== 'none') v *= 0.75;
      else if (w === 'free') v *= 0.8;
      else if (w === 'steps') v *= 0.8;
    } else {
      const base = sport.speed / 3.6;
      v = slope > 0 ? base / (1 + slope * 12) : base * Math.min(1.6, 1 - slope * 5);
      if (pts[i].surface === 'natural' || pts[i].surface === 'rock') v *= 0.8;
    }
    t += dx / Math.max(0.15, v * fitness);
    pts[i].time = t;
  }
  // Calibrar con DIN 33466 para excursiones a pie
  if (sport.foot) {
    const km = pts[pts.length - 1].dist / 1000;
    const { up, down } = ascentDescent(pts);
    const h = km / 4, v = up / 300 + down / 500;
    const din = (Math.max(h, v) + Math.min(h, v) / 2) * 3600 / fitness;
    const k = din / (t || 1);
    // Mezcla: forma del perfil de Tobler, total cercano a DIN
    const factor = 0.5 + 0.5 * k;
    for (const p of pts) p.time *= factor;
    t *= factor;
  }
  return t;
}

export function computeStats(pts, sport, fitness) {
  if (pts.length < 2) return null;
  const total = pts[pts.length - 1].dist;
  const { up, down } = ascentDescent(pts);
  let max = -Infinity, min = Infinity;
  for (const p of pts) {
    if (p.ele == null) continue;
    max = Math.max(max, p.ele);
    min = Math.min(min, p.ele);
  }
  const time = computeTimes(pts, sport, fitness);
  const breakdown = { waytype: {}, surface: {}, sac: {} };
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].dist - pts[i - 1].dist;
    for (const k of ['waytype', 'surface', 'sac']) {
      const c = pts[i][k] || (k === 'sac' ? 'none' : 'unknown');
      breakdown[k][c] = (breakdown[k][c] || 0) + dx;
    }
  }
  const maxSac = Object.keys(breakdown.sac).filter((k) => k !== 'none' && breakdown.sac[k] > 30).sort().pop() || null;
  return { distance: total, up, down, max: isFinite(max) ? max : null, min: isFinite(min) ? min : null, time, breakdown, maxSac, difficulty: difficulty(total, up, maxSac, sport) };
}

/**
 * Dificultad física a pie. El desnivel manda: una subida de más de 300 m ya no es un paseo aunque sea corta,
 * y a partir de 800 m la salida es exigente.
 */
export function footLevel(km, up) {
  const effort = km + up / 100;
  if (effort >= 20 || up >= 800) return 'hard';
  return effort < 10 && up <= 300 ? 'easy' : 'moderate';
}

function difficulty(dist, up, maxSac, sport) {
  // "Kilómetros esfuerzo": km + desnivel/100 (a pie) | km/3 + desnivel/100 (bici)
  const effort = sport.foot ? dist / 1000 + up / 100 : dist / 3000 + up / 100;
  let level = effort < 10 ? 'easy' : effort < 22 ? 'moderate' : 'hard';
  if (sport.foot) level = footLevel(dist / 1000, up);
  if (maxSac === 'T3' && level === 'easy') level = 'moderate';
  if (maxSac && maxSac >= 'T4') level = 'expert';
  const labels = { easy: 'Fácil', moderate: 'Moderada', hard: 'Difícil', expert: 'Experto' };
  const texts = {
    easy: 'Apta para todos. Buen estado físico básico.',
    moderate: 'Requiere buena forma física. Calzado de montaña recomendado.',
    hard: 'Muy buena forma física necesaria. Planifica agua, comida y tiempo.',
    expert: 'Tramos alpinos: paso seguro, sin vértigo y experiencia en montaña.',
  };
  return { level, label: labels[level], text: texts[level], effort };
}

/** Parte de la traza (0-1) que pisa un camino ya andado, sin contar los alrededores del inicio. */
export function repeatedShare(pts, step = 40, near = 20) {
  const total = pts[pts.length - 1].dist;
  const s = [];
  for (const p of pts) if (!s.length || p.dist - s[s.length - 1].dist >= step) s.push(p);
  let rep = 0;
  for (const p of s) {
    if (s.some((q) => Math.abs(q.dist - p.dist) > 250 && Math.min(p.dist, q.dist) + total - Math.max(p.dist, q.dist) > 250
      && Math.abs(q.lat - p.lat) < 0.0005 && haversine([p.lat, p.lon], [q.lat, q.lon]) < near)) rep++;
  }
  return s.length ? rep / s.length : 0;
}

/** Busca el índice de la traza más cercano a un punto (lat, lon). */
export function nearestIndex(pts, lat, lon, from = 0, to = pts.length - 1) {
  let best = -1, bd = Infinity;
  for (let i = Math.max(0, from); i <= Math.min(pts.length - 1, to); i++) {
    const d = haversine([lat, lon], [pts[i].lat, pts[i].lon]);
    if (d < bd) { bd = d; best = i; }
  }
  return { index: best, dist: bd };
}

/** Índice del primer punto con distancia acumulada >= d (búsqueda binaria). */
export function indexAtDist(pts, d) {
  let lo = 0, hi = pts.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (pts[m].dist < d) lo = m + 1; else hi = m;
  }
  return lo;
}

/**
 * Tipo de recorrido:
 * - 'circular': empieza y acaba en el mismo sitio sin repetir camino
 * - 'idavuelta': vuelve al inicio por el mismo camino
 * - 'lineal': acaba en otro sitio (solo ida)
 */
export function routeShape(pts) {
  if (!pts || pts.length < 2) return null;
  const a = pts[0], z = pts[pts.length - 1];
  const total = z.dist;
  const gap = haversine([a.lat, a.lon], [z.lat, z.lon]);
  if (gap > Math.max(250, total * 0.05)) return { type: 'lineal', gap };
  // ¿Cuánto del primer medio recorrido se repite en el segundo?
  const half = indexAtDist(pts, total / 2);
  const second = pts.slice(half).filter((_, i) => i % 2 === 0);
  let shared = 0, n = 0, last = -Infinity;
  for (let i = 0; i < half; i++) {
    if (pts[i].dist - last < Math.max(40, total / 400)) continue;
    last = pts[i].dist;
    n++;
    if (second.some((q) => Math.abs(q.lat - pts[i].lat) < 0.0004 && Math.abs(q.lon - pts[i].lon) < 0.0005 && haversine([q.lat, q.lon], [pts[i].lat, pts[i].lon]) < 30)) shared++;
  }
  const overlap = n ? shared / n : 0;
  return { type: overlap > 0.6 ? 'idavuelta' : 'circular', gap, overlap };
}

export const SHAPES = {
  circular: { label: 'Circular', text: 'Empieza y termina en el mismo punto sin repetir camino.' },
  idavuelta: { label: 'Ida y vuelta', text: 'Se vuelve al inicio por el mismo camino.' },
  lineal: { label: 'Lineal (solo ida)', text: 'Termina en un sitio distinto del inicio: planifica la vuelta.' },
};
