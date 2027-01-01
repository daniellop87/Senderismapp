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

const { CONFIG } = await import('../js/config.js');
const { verifyToken } = await import('../js/license.js');
const worker = (await import('../server/worker.js')).default;

test('no se puede publicar de pago con servicios no aptos para vender', () => {
  if (!CONFIG.pro.enabled) return;
  const p = CONFIG.providers;
  const used = JSON.stringify(p);
  for (const host of ['api.open-meteo.com', 'brouter.de', 'nominatim.openstreetmap.org', 'overpass-api.de', 'overpass.kumi.systems', 'maps.mail.ru', 'router.project-osrm.org', 'routing.openstreetmap.de']) assert.ok(!used.includes(host), host);
  assert.ok(p.baseMaps?.topo, 'faltan mapas propios');
  assert.ok(p.overlays, 'faltan capas propias');
  assert.ok(CONFIG.pro.api && CONFIG.pro.publicKey);
  assert.ok(!read('legal.html').includes('class="todo"'), 'legal.html sin completar');
});

test('Stripe: pagar, activar, renovar, dar de baja y rechazar', async () => {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = await crypto.subtle.exportKey('jwk', k.publicKey);
  const env = { STRIPE_SECRET_KEY: 'sk_test_x', ALLOWED_ORIGIN: 'https://app.test', APP_URL: 'https://app.test/', PRICE_YEARLY: 'price_y', PRICE_LIFETIME: 'price_l', SIGNING_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', k.privateKey)) };
  const end = Math.floor(Date.now() / 1000) + 30 * 86400;
  const db = { status: 'active', charge: { refunded: false }, app: 'senderal' };
  const sent = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    const path = new URL(u).pathname.replace('/v1', '');
    const out = (x) => new Response(JSON.stringify(x));
    if (path === '/checkout/sessions') { sent.push(new URLSearchParams(o.body)); return out({ url: 'https://checkout.stripe.test/x' }); }
    if (path === '/billing_portal/sessions') return out({ url: 'https://billing.stripe.test/p' });
    if (path.startsWith('/checkout/sessions/')) {
      const life = path.includes('life');
      return out({ status: 'complete', payment_status: life ? 'paid' : 'no_payment_required', metadata: { app: db.app, plan: life ? 'lifetime' : 'yearly' }, subscription: life ? null : 'sub_1', payment_intent: life ? { latest_charge: db.charge } : null });
    }
    return out({ status: db.status, customer: 'cus_1', items: { data: [{ current_period_end: end }] } });
  };
  const post = async (path, body) => { const r = await worker.fetch(new Request(`https://api.test${path}`, { method: 'POST', body: JSON.stringify(body) }), env); return [r.status, await r.json()]; };
  const SUB = 'cs_test_0123456789abc', LIFE = 'cs_test_life123456789';
  try {
    assert.equal((await post('/checkout', { plan: 'yearly' }))[1].url, 'https://checkout.stripe.test/x');
    assert.equal(sent[0].get('mode'), 'subscription');
    assert.equal(sent[0].get('managed_payments[enabled]'), 'true');
    assert.equal(sent[0].get('subscription_data[trial_period_days]'), '7');
    assert.equal(sent[0].get('success_url'), 'https://app.test/#activate={CHECKOUT_SESSION_ID}');
    await post('/checkout', { plan: 'lifetime' });
    assert.equal(sent[1].get('mode'), 'payment');
    assert.equal((await post('/checkout', { plan: 'gratis' }))[0], 400);
    const [code, { token }] = await post('/activate', { code: SUB });
    assert.equal(code, 200);
    assert.equal((await verifyToken(token, pub)).sub, 'sub_1');
    assert.equal((await verifyToken(token, pub, Date.now() + 60 * 86400000)).expired, true);
    const [body, sig] = token.split('.');
    assert.equal(await verifyToken(`${body}x.${sig}`, pub), null);
    assert.equal((await post('/refresh', { token }))[0], 200);
    assert.equal((await post('/refresh', { token: `${body}x.${sig}` }))[0], 400);
    assert.equal((await post('/portal', { token }))[1].url, 'https://billing.stripe.test/p');
    db.status = 'past_due';
    const late = await verifyToken((await post('/refresh', { token }))[1].token, pub);
    assert.ok(late.exp < end);
    db.status = 'canceled';
    assert.equal((await post('/refresh', { token }))[0], 402);
    assert.equal((await post('/activate', { code: LIFE }))[0], 200);
    db.charge = { refunded: true };
    assert.equal((await post('/activate', { code: LIFE }))[0], 402);
    db.charge = { refunded: false }; db.app = 'otra';
    assert.equal((await post('/activate', { code: LIFE }))[0], 402);
    assert.equal((await post('/activate', { code: '../x' }))[0], 400);
  } finally {
    globalThis.fetch = real;
  }
});

test('la app de Android lleva todo lo que su caché sin conexión espera', () => {
  const files = [...read('sw.js').match(/APP_FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const copied = read('android-app/build.sh').match(/^cp -r (.*) www\/$/m)[1].split(' ').map((f) => f.replace('../', ''));
  for (const f of files) if (f !== './') assert.ok(copied.includes(f.split('/')[0]), f);
});

test('la interfaz usa iconos vectoriales, no emoticonos', () => {
  const files = ['index.html', 'comprar.html', 'legal.html', ...['js', 'css'].flatMap((d) => readdirSync(new URL(`../${d}`, import.meta.url)).map((f) => `${d}/${f}`))];
  for (const f of files) {
    const code = read(f).split('\n').filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n');
    assert.deepEqual(code.match(/[\p{Extended_Pictographic}\u2190-\u21ff\u2300-\u2bff\u2039\u203a\u22ee\u22ef\ufe0f]/gu)?.filter((c) => c !== '©') ?? [], [], f);
  }
});

test('GPS: reinicia si se calla, avisa sin señal, descarta saltos y avisa de cortes', async () => {
  let watches = 0, cleared = 0, send;
  const store = new Map();
  Object.assign(globalThis, {
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    window: {}, document: { addEventListener: () => {}, visibilityState: 'visible' },
  });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { geolocation: { watchPosition: (ok) => { send = ok; return ++watches; }, clearWatch: () => { cleared++; } } } });
  const { Recorder } = await import('../js/recorder.js');
  const gaps = [];
  const r = new Recorder({});
  r.onGap = (ms) => gaps.push(ms);
  const at = (lat, ts, accuracy = 8) => send({ coords: { latitude: lat, longitude: 2, altitude: 100, accuracy }, timestamp: ts });
  r.start();
  at(41, 1000); assert.equal(r.signal, 'good');
  at(41.0001, 11000); assert.equal(r.points.length, 2);
  at(41.02, 12000); assert.equal(r.points.length, 2, 'salto de 2 km en un segundo');
  at(41.0002, 21000); assert.equal(r.points.length, 3);
  at(41.0003, 31000, 900); assert.equal(r.signal, 'coarse'); assert.equal(r.points.length, 3);
  r.check(Date.now() + 40000); assert.equal(watches, 2); assert.equal(cleared, 1);
  r.check(Date.now() + 100000); assert.equal(r.signal, 'lost');
  r.resume(Date.now() + 120000); assert.equal(gaps.length, 1);
  r.pause(); r.start();
  const dist = r.dist;
  at(41.01, 900000); assert.equal(r.dist, dist, 'lo recorrido en pausa no suma');
  r.stop(); assert.equal(watches, cleared);
});
