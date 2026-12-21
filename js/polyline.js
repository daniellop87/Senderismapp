// Codificación de polilíneas (algoritmo de Google, precisión 1e-5): trazados compactos.
export function encode(points) {
  let out = '', plat = 0, plon = 0;
  const enc = (v) => {
    v = v < 0 ? ~(v << 1) : v << 1;
    let s = '';
    while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; }
    return s + String.fromCharCode(v + 63);
  };
  for (const [lat, lon] of points) {
    const a = Math.round(lat * 1e5), b = Math.round(lon * 1e5);
    out += enc(a - plat) + enc(b - plon);
    plat = a; plon = b;
  }
  return out;
}

export function decode(str) {
  const pts = [];
  let i = 0, lat = 0, lon = 0;
  const next = () => {
    let r = 0, s = 0, b;
    do { b = str.charCodeAt(i++) - 63; r |= (b & 0x1f) << s; s += 5; } while (b >= 0x20);
    return r & 1 ? ~(r >> 1) : r >> 1;
  };
  while (i < str.length) {
    lat += next(); lon += next();
    pts.push([lat / 1e5, lon / 1e5]);
  }
  return pts;
}

/** Simplificación Douglas-Peucker (tolerancia en grados aprox.). */
export function simplify(pts, tol = 0.00012) {
  if (pts.length < 3) return pts;
  // Rutas cerradas (circulares): el inicio y el final coinciden, así que se parte por el punto más lejano
  const [f, l] = [pts[0], pts[pts.length - 1]];
  if (Math.abs(f[0] - l[0]) < 1e-6 && Math.abs(f[1] - l[1]) < 1e-6 && pts.length > 3) {
    let far = 1, fd = 0;
    pts.forEach((p, i) => { const d = (p[0] - f[0]) ** 2 + (p[1] - f[1]) ** 2; if (d > fd) { fd = d; far = i; } });
    return [...simplify(pts.slice(0, far + 1), tol), ...simplify(pts.slice(far), tol).slice(1)];
  }
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0, idx = -1;
    const [ax, ay] = [pts[a][1], pts[a][0]], [bx, by] = [pts[b][1], pts[b][0]];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1e-12;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][1] - dx * pts[i][0] + bx * ay - by * ax) / len;
      if (d > max) { max = d; idx = i; }
    }
    if (max > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
