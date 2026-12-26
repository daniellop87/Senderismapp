import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => delete mem[k] };
const { buildTrack, computeStats, footLevel, repeatedShare, routeShape } = await import('../js/track.js');
const { turnsOf, nextTurn } = await import('../js/turns.js');
const { encode, decode, simplify } = await import('../js/polyline.js');
const { sunTimes } = await import('../js/sun.js');
const { weatherAlerts } = await import('../js/services.js');
const { sportById, splitAt } = await import('../js/router.js');
const { CATALOG } = await import('../js/catalog.js');
const { CATALOG_TRACKS } = await import('../js/catalog-tracks.js');
const store = await import('../js/storage.js');
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

const P = (n, e, ele = 500, x = {}) => ({ lat: 41.6 + n / 111195, lon: 2 + e / (111195 * Math.cos((41.6 * Math.PI) / 180)), ele, waytype: 'path', surface: 'natural', sac: 'none', ...x });
const line = (a, b, n = 20) => Array.from({ length: n + 1 }, (_, i) => P(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, (a[2] ?? 500) + (((b[2] ?? 500) - (a[2] ?? 500)) * i) / n));

test('distancia, desnivel y dificultad', () => {
  const s = computeStats(buildTrack([{ points: line([0, 0, 500], [4000, 0, 950], 200) }]), sportById('hike'), 1);
  assert.ok(Math.abs(s.distance - 4000) < 10);
  assert.ok(Math.abs(s.up - 450) < 15);
  assert.equal(s.difficulty.label, 'Moderada');
});
test('niveles a pie y catálogo coherente con ellos', () => {
  assert.equal(footLevel(6, 150), 'easy');
  assert.equal(footLevel(4.6, 448), 'moderate');
  assert.equal(footLevel(15.6, 1389), 'hard');
  const L = { easy: 'Fácil', moderate: 'Moderada', hard: 'Difícil' };
  for (const r of CATALOG) assert.equal(r.level, L[footLevel(r.km, r.up)], r.id);
});
test('giros del servidor y en las uniones de tramos', () => {
  const a = line([0, 0], [300, 0]); a[10].turn = 5;
  const t = turnsOf(buildTrack([{ points: a }, { points: line([300, 0], [300, -300]) }]));
  assert.deepEqual(t.map((x) => x.text), ['Gira a la derecha', 'Gira a la izquierda']);
  assert.equal(nextTurn(t, 200).text, 'Gira a la izquierda');
  assert.equal(nextTurn(t, 400), null);
  assert.deepEqual(turnsOf(buildTrack([{ points: line([0, 0], [300, 0]) }])), []);
});
test('parte repetida de una vuelta', () => {
  const sq = buildTrack([line([0, 0], [800, 0]), line([800, 0], [800, 800]), line([800, 800], [0, 800]), line([0, 800], [0, 0])].map((points) => ({ points })));
  assert.ok(repeatedShare(sq) < 0.05);
  assert.equal(routeShape(sq).type, 'circular');
  assert.ok(repeatedShare(buildTrack([{ points: line([0, 0], [2000, 0], 60) }, { points: line([2000, 0], [0, 0], 60) }])) > 0.6);
});
test('polilínea: ida y vuelta sin pérdidas', () => {
  const pts = [[41.6406, 2.0186], [41.65, -2.01], [-3.2, 100.12345]];
  assert.deepEqual(decode(encode(pts)), pts);
  const loop = decode(Object.values(CATALOG_TRACKS)[0]);
  assert.ok(simplify(loop, 0.0005).length < loop.length);
});
test('sol en Barcelona en el solsticio', () => {
  const s = sunTimes(new Date(2026, 11, 21), 41.39, 2.17);
  assert.equal(s.sunset.toISOString().slice(11, 14), '16:');
});
test('avisos de meteo', () => {
  const h = (x) => ({ at: new Date(), text: 'Despejado', gust: 10, rain: 0, feels: 15, ...x });
  assert.equal(weatherAlerts([h(), h()]).length, 0);
  const a = weatherAlerts([h({ text: 'Tormenta' }), h({ gust: 80 }), h({ feels: -9 })]);
  assert.deepEqual(a.map((x) => x.level), ['bad', 'bad', 'warn']);
});
test('restaurar rutas: añade, actualiza si es más nueva y descarta basura', () => {
  const r = { id: 'a1', name: 'Uno', updated: 100, track: [[41, 2, 5], [41.1, 2, 6]], stats: { distance: 5, shape: 'inventada' } };
  assert.deepEqual(store.importRoutes([r, { id: '"><img>', track: r.track }, null, { id: 'b', track: [] }]), { added: 1, updated: 0, skipped: 3 });
  assert.equal(store.getRoute('a1').stats.shape, null);
  assert.equal(store.importRoutes([{ ...r, updated: 50, name: 'Vieja' }]).skipped, 1);
  assert.equal(store.importRoutes([{ ...r, updated: 200, name: 'Nueva' }]).updated, 1);
  assert.equal(store.getRoute('a1').name, 'Nueva');
});
test('los giros se conservan al guardar', () => {
  const [a, b] = store.unpackPoints(store.packPoints([P(0, 0, 1, { turn: 5 }), P(1, 1)]));
  assert.equal(a.turn, 5);
  assert.equal(b.turn, undefined);
});
test('todos los ficheros de la app están en la caché sin conexión', () => {
  const sw = read('sw.js');
  for (const d of ['js', 'css']) for (const f of readdirSync(new URL(`../${d}`, import.meta.url))) assert.ok(sw.includes(`'${d}/${f}'`), `${d}/${f}`);
});
test('los identificadores que usa app.js existen en la página', () => {
  const app = read('js/app.js'), all = read('index.html') + app;
  for (const [, id] of app.matchAll(/\$\('#([\w-]+)/g)) assert.ok(all.includes(`id="${id}`), id);
});
test('partir una vuelta por sus puntos aunque el camino se cruce', () => {
  // El punto 1 está cerca del índice 1 y del 5; el 2 cerca del 3: el orden obliga a elegir 1 y 3
  assert.deepEqual(splitAt([[0, 9, 9, 9, 9, 9, 0], [9, 1, 9, 9, 9, 0.5, 9], [9, 9, 9, 0, 9, 9, 9], [0, 9, 9, 9, 9, 9, 0]], 7), [0, 1, 3, 6]);
});
