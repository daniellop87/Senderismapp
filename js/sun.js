// Salida y puesta de sol (ecuación del amanecer; precisión de ±1-2 minutos, suficiente para planificar).
const rad = Math.PI / 180;

export function sunTimes(date, lat, lng) {
  const noonUtc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  const n = Math.round(noonUtc / 86400000 + 2440587.5 - 2451545.0 + 0.0008);
  const jStar = n - lng / 360;
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const jTransit = 2451545.0 + jStar + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * lambda * rad);
  const decl = Math.asin(Math.sin(lambda * rad) * Math.sin(23.44 * rad));
  const cosW = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(decl)) / (Math.cos(lat * rad) * Math.cos(decl));
  const toDate = (j) => new Date((j - 2440587.5) * 86400000);
  if (cosW > 1) return { polarNight: true };
  if (cosW < -1) return { midnightSun: true };
  const w = Math.acos(cosW) / rad;
  return { sunrise: toDate(jTransit - w / 360), sunset: toDate(jTransit + w / 360), noon: toDate(jTransit) };
}
