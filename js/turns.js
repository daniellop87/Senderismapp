// Indicaciones de giro. BRouter marca los cruces reales de la red de caminos (voicehints): cada punto de la
// traza puede llevar «turn» con el código. Las trazas importadas o grabadas no tienen cruces.
const NAMES = {
  2: ['Gira a la izquierda', -90], 3: ['Gira un poco a la izquierda', -45], 4: ['Gira cerrado a la izquierda', -135],
  5: ['Gira a la derecha', 90], 6: ['Gira un poco a la derecha', 45], 7: ['Gira cerrado a la derecha', 135],
  8: ['Sigue por la izquierda', -25], 9: ['Sigue por la derecha', 25],
  10: ['Da la vuelta', 180], 11: ['Da la vuelta', 180], 15: ['Da la vuelta', 180],
};
export const isTurn = (cmd) => cmd in NAMES;

const bearing = (a, b) => {
  const k = Math.cos((a.lat * Math.PI) / 180);
  return (Math.atan2((b.lon - a.lon) * k, b.lat - a.lat) * 180) / Math.PI;
};
/** Giro (grados, positivo = derecha) en el punto i mirando unos 25 m antes y después. */
function angleAt(pts, i) {
  let a = i, b = i;
  while (a > 0 && pts[i].dist - pts[a].dist < 25) a--;
  while (b < pts.length - 1 && pts[b].dist - pts[i].dist < 25) b++;
  if (a === i || b === i) return 0;
  return ((bearing(pts[i], pts[b]) - bearing(pts[a], pts[i]) + 540) % 360) - 180;
}
const codeFor = (deg) => {
  const x = Math.abs(deg);
  if (x > 160) return 10;
  const base = x > 115 ? 4 : x > 65 ? 2 : 3;
  return deg < 0 ? base : base + 3;
};

export function turnsOf(pts) {
  const out = [];
  if (!pts.some((p) => p.turn)) return out;
  for (let i = 1; i < pts.length - 1; i++) {
    let cmd = pts[i].turn;
    // En los puntos de paso se unen dos tramos y el servidor no indica el giro: se calcula
    if (!cmd && pts[i + 1].seg !== pts[i].seg) {
      const deg = angleAt(pts, i);
      if (Math.abs(deg) > 45) cmd = codeFor(deg);
    }
    if (!isTurn(cmd)) continue;
    const last = out[out.length - 1];
    if (last && pts[i].dist - last.dist < 12) continue;
    out.push({ i, dist: pts[i].dist, text: NAMES[cmd][0], rot: NAMES[cmd][1] });
  }
  return out;
}
export const nextTurn = (turns, dist) => turns.find((t) => t.dist > dist + 5) || null;
