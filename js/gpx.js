// Exportación e importación de GPX
import { escapeHtml } from './utils.js';

export function toGPX({ name, points, waypoints = [], description = '' }) {
  const wpts = waypoints
    .map((w, i) => `  <wpt lat="${w.lat.toFixed(6)}" lon="${w.lng.toFixed(6)}"><name>${escapeHtml(w.name || `Punto ${i + 1}`)}</name></wpt>`)
    .join('\n');
  const trkpts = points
    .map((p) => {
      const ele = p.ele != null ? `<ele>${p.ele.toFixed(1)}</ele>` : '';
      const time = p.ts ? `<time>${new Date(p.ts).toISOString()}</time>` : '';
      return `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}">${ele}${time}</trkpt>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Senderismapp" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${escapeHtml(name)}</name><desc>${escapeHtml(description)}</desc><time>${new Date().toISOString()}</time></metadata>
${wpts}
  <trk>
    <name>${escapeHtml(name)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;
}

export function parseGPX(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('El archivo GPX no es válido');
  const name = doc.querySelector('metadata > name, trk > name, rte > name')?.textContent?.trim() || 'Ruta importada';
  let nodes = [...doc.getElementsByTagName('trkpt')];
  if (!nodes.length) nodes = [...doc.getElementsByTagName('rtept')];
  const points = nodes.map((n) => {
    const ele = n.getElementsByTagName('ele')[0]?.textContent;
    const time = n.getElementsByTagName('time')[0]?.textContent;
    return {
      lat: +n.getAttribute('lat'),
      lon: +n.getAttribute('lon'),
      ele: ele != null && ele !== '' ? +ele : null,
      ts: time ? Date.parse(time) : null,
      waytype: 'unknown', surface: 'unknown', sac: 'none',
    };
  }).filter((p) => isFinite(p.lat) && isFinite(p.lon));
  const waypoints = [...doc.getElementsByTagName('wpt')].map((n) => ({
    lat: +n.getAttribute('lat'),
    lng: +n.getAttribute('lon'),
    name: n.getElementsByTagName('name')[0]?.textContent || '',
  }));
  if (points.length < 2 && waypoints.length < 2) throw new Error('El GPX no contiene una traza');
  return { name, points, waypoints };
}
