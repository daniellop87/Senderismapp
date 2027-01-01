// Pruebas de interfaz en Chromium con los servidores externos simulados.
// Uso: node tests/e2e.cjs [url] [carpeta de capturas]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium, devices } = require('playwright');
const root = path.join(__dirname, '..');
const SHOTS = process.argv[3];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

function brouter(u) {
  const ll = new URL(u).searchParams.get('lonlats').split('|').map((s) => s.split(',').map(Number));
  if (ll.length > 2) return { features: [{ geometry: { coordinates: ll.slice(1).flatMap((q, k) => brouter(`http://x/?lonlats=${ll[k]}|${q}`).features[0].geometry.coordinates.slice(k ? 1 : 0)) }, properties: { messages: [[]] } }] };
  const [a, b] = ll;
  const n = 40, coordinates = [];
  for (let i = 0; i <= n; i++) { const t = i / n; coordinates.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 500 + 200 * Math.sin(t * Math.PI)]); }
  const len = Math.hypot((b[0] - a[0]) * 83000, (b[1] - a[1]) * 111000);
  return { features: [{ geometry: { coordinates }, properties: { 'track-length': String(Math.round(len)), 'total-time': '100', messages: [[]], voicehints: [[8, 5, 0, 100, 90], [24, 2, 0, 100, -90]] } }] };
}
function meteo(u) {
  const q = new URL(u).searchParams, n = q.get('latitude').split(',').length;
  if (u.includes('/elevation')) return { elevation: Array(n).fill(600) };
  const time = Array.from({ length: 72 }, (_, i) => `${new Date(Date.parse(q.get('start_date') || '2026-01-01') + i * 3600e3).toISOString().slice(0, 13)}:00`);
  const f = (v) => time.map(() => v);
  const one = q.get('daily')
    ? { daily: { time: Array(7).fill('2026-01-01'), weather_code: Array(7).fill(1), temperature_2m_max: Array(7).fill(18), temperature_2m_min: Array(7).fill(7), precipitation_probability_max: Array(7).fill(5), wind_gusts_10m_max: Array(7).fill(20) } }
    : { hourly: { time, temperature_2m: f(12), apparent_temperature: f(10), precipitation_probability: f(70), precipitation: f(1), weather_code: f(95), wind_speed_10m: f(20), wind_gusts_10m: f(65) } };
  return Array(n).fill(one);
}

(async () => {
  let base = process.argv[2], server;
  if (!base || base === '-') {
    server = http.createServer((q, r) => {
      const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
      if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
    });
    await new Promise((ok) => server.listen(0, ok));
    base = `http://localhost:${server.address().port}/`;
  }
  const b = await chromium.launch();
  let bad = 0; const errs = [];
  const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? 'OK   ' : 'FALLO', n, c ? '' : x); };
  async function open(w, h, hash = '', prefs = {}, mobile = true, noBrouter = false, paid = false) {
    const ctx = await b.newContext({ ...(mobile ? devices['iPhone 13'] : {}), viewport: { width: w, height: h }, deviceScaleFactor: 1, geolocation: { latitude: 41.6406, longitude: 2.0186 }, permissions: ['geolocation'], acceptDownloads: true, serviceWorkers: 'block' });
    ctx.down = false; ctx.noBrouter = noBrouter;
    await ctx.route((u) => !u.href.startsWith(base), (r) => {
      const u = r.request().url(), json = (o) => r.fulfill({ json: o, headers: { 'access-control-allow-origin': '*' } });
      if (/^(blob|data):/.test(u)) return r.continue();
      if (ctx.down) return r.abort();
      if (u.includes('brouter')) return ctx.noBrouter ? r.fulfill({ status: 503, body: 'busy', headers: { 'access-control-allow-origin': '*' } }) : json(brouter(u));
      if (u.includes('routed-foot')) { const [a, b] = u.match(/foot\/([^?]+)/)[1].split('/').pop().split(';').map((x) => x.split(',').map(Number)); return json({ routes: [{ geometry: { coordinates: [a, [(a[0] + b[0]) / 2, a[1]], b] } }] }); }
      if (u.includes('open-meteo')) return json(meteo(u));
      if (u.includes('overpass') || u.includes('interpreter')) return json({ elements: [{ type: 'node', id: 1, lat: 41.642, lon: 2.017, tags: { natural: 'spring', name: 'Font de prova' } }] });
      if (u.includes('commons.wikimedia') && u.includes('titles=')) return json({ query: { pages: { 1: { title: 'File:Pica Estats.jpg', imageinfo: [{ thumburl: 'https://upload.wikimedia.org/p.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Pica_Estats.jpg', extmetadata: { Artist: { value: 'Joan' } } }] } }, normalized: [{ from: 'File:Pica_Estats.jpg', to: 'File:Pica Estats.jpg' }] } });
      if (u.includes('commons.wikimedia')) return json({ query: { pages: { 1: { pageid: 1, title: 'File:Cim.jpg', imageinfo: [{ thumburl: 'https://upload.wikimedia.org/x.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Cim.jpg', mime: 'image/jpeg', extmetadata: { Artist: { value: '<a href="#">Anna</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] } } } });
      if (u.includes('nominatim')) return json({ display_name: 'La Mola', name: 'La Mola', address: {} });
      return r.fulfill({ body: PNG, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } });
    });
    if (paid) await ctx.route(`${base}js/config.js`, (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(root, 'js/config.js'), 'utf8').replace('enabled: false', 'enabled: true') }));
    await ctx.addInitScript((p) => { if (location.protocol !== 'about:' && !localStorage.getItem('senderismapp.prefs.v1')) localStorage.setItem('senderismapp.prefs.v1', JSON.stringify(p)); }, { onboarded: true, ...prefs });
    const p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
    await p.goto(base + hash); await p.waitForFunction(() => window.senderismapp);
    p.shot = async (n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${n}.png`) }); };
    p.route1 = () => p.waitForFunction(() => window.senderismapp.state.stats, null, { timeout: 15000 });
    p.tab = async (t) => { if (!(await p.locator(`.tab[data-tab=${t}].active`).count())) await p.click(`.tab[data-tab=${t}]`); else if (await p.evaluate(() => document.body.classList.contains('panel-hidden'))) await p.click(`.tab[data-tab=${t}]`); await p.waitForTimeout(400); };
    return p;
  }
  const R = '#r=hike~0~41.64060,2.01860;41.65230,2.00740;41.65000,2.01500';
  const jobs = {
    async 'panel y edición'() {
      const p = await open(390, 844, R); await p.route1(); await p.waitForTimeout(600);
      const cdp = await p.context().newCDPSession(p);
      const swipe = async (x, y0, y1, n = 12, ms = 15) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
        for (let i = 1; i <= n; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / n }] }); await p.waitForTimeout(ms); }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(450);
      };
      const h = () => p.evaluate(() => document.querySelector('#panel').offsetHeight);
      ok('arranca plegado', (await h()) === 84);
      const v = await p.evaluate(() => { const m = senderismapp.map, y = senderismapp.state.track.map((q) => m.latLngToContainerPoint([q.lat, q.lon]).y); return [Math.min(...y), Math.max(...y), document.querySelector('#panel').getBoundingClientRect().top]; });
      ok('la ruta cabe en la parte visible', v[0] > 60 && v[1] < v[2], v);
      await swipe(120, 730, 500, 12, 25); const mid = await h(); ok('deslizar despliega', mid > 350 && mid < 450, mid);
      await swipe(120, 430, 90); const full = await h(); ok('pantalla completa', full > 650, full); await p.shot('resumen');
      ok('sin desborde lateral', await p.evaluate(() => { const t = document.querySelector('#tab-plan'); return t.scrollWidth <= t.clientWidth; }));
      await p.tap('#sec-points > summary');
      const hs = await p.locator('#waypoint-list .handle').all(), a = await hs[0].boundingBox(), c = await hs[2].boundingBox();
      await swipe(a.x + 12, a.y + 20, c.y + 20, 10, 20);
      ok('reordenar con el dedo', Math.abs((await p.evaluate(() => senderismapp.state.waypoints[2].lat)) - 41.6406) < 1e-6);
      await p.tap('.tab.active'); await p.waitForTimeout(400);
      await p.touchscreen.tap(100, 300); await p.waitForTimeout(300); ok('tocar el mapa añade un punto', (await p.evaluate(() => senderismapp.state.waypoints.length)) === 4);
      await p.tap('#fab-undo'); ok('deshacer', (await p.evaluate(() => senderismapp.state.waypoints.length)) === 3);
    },
    async 'preparar salida y uso sin conexión'() {
      const p = await open(390, 844, R); await p.route1(); await p.tab('plan');
      await p.tap('#btn-offline'); await p.waitForSelector('#trip-steps [data-k=end]', { timeout: 40000 });
      ok('salida preparada', (await p.locator('#trip-steps .done').count()) === 1, await p.textContent('#trip-steps')); await p.locator('#trip-steps').scrollIntoViewIfNeeded(); await p.shot('preparar');
      await p.tap('#sec-weather > summary'); await p.waitForTimeout(1200);
      ok('avisos de meteo', (await p.locator('#wx-alerts li').count()) === 2, await p.textContent('#wx-alerts')); await p.locator('#wx-alerts').scrollIntoViewIfNeeded(); await p.shot('salida');
      const len = await p.evaluate(() => senderismapp.state.track.length);
      p.context().down = true;
      await p.reload(); await p.waitForFunction(() => window.senderismapp?.state.stats); await p.waitForTimeout(2500);
      const s = await p.evaluate(() => ({ n: senderismapp.state.track.length, id: !!senderismapp.state.savedId, free: senderismapp.state.track.some((q) => q.waytype === 'free') }));
      ok('sin conexión se conserva la traza', s.n === len && s.id && !s.free, JSON.stringify([len, s]));
      await p.waitForFunction(() => /previsión guardada/.test(document.querySelector('#wx-alerts').textContent), null, { timeout: 20000 }).then(() => ok('previsión guardada', true), () => ok('previsión guardada', false));
    },
    async 'explorar en el mapa'() {
      const p = await open(390, 844); await p.tab('explore');
      await p.route(/overpass/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ elements: [1, 2].map((i) => ({ id: i, tags: { ref: `GR ${i}`, name: 'Sender', network: 'nwn', distance: '12' }, members: [{ type: 'way', geometry: [{ lat: 41.6 + i / 100, lon: 2.3 }, { lat: 41.62 + i / 100, lon: 2.32 }] }] })) }) }));
      await p.tap('#quick-chips [data-feature=lagos]'); ok('filtro visible y quitable', await p.isVisible('#active-chips .pill'));
      await p.tap('#active-chips [data-clear]'); ok('quitar filtros', !(await p.isVisible('#active-chips')) && (await p.locator('#catalog-list li[data-id]').count()) === 18);
      await p.tap('#explore-mode [data-mode=map]'); await p.waitForTimeout(500);
      await p.evaluate(() => { document.querySelector('#panel').style.transition = 'none'; senderismapp.map.setView([41.62, 2.31], 13, { animate: false }); });
      await p.touchscreen.tap(195, 240); await p.waitForSelector('#near-list li[data-key]');
      ok('resultados numerados en lista y mapa', (await p.locator('#near-list li[data-key^=o]').count()) === 2 && (await p.locator('.num-marker').count()) >= 2); await p.shot('mapa');
      await p.tap('#near-list li[data-key=o2]'); await p.waitForTimeout(500); ok('elegir una ruta la destaca', await p.isVisible('#near-list li.sel [data-go]') && (await p.locator('.num-marker.sel').count()) === 1); await p.shot('elegida');
    },
    async 'navegación, giros y emergencia'() {
      const p = await open(390, 844, '#r=hike~0~41.64060,2.01860;41.65230,2.00740'); await p.route1(); await p.waitForTimeout(500);
      await p.tap('#sh-act'); await p.waitForTimeout(1500);
      ok('giro en pantalla', /Gira a la derecha/.test(await p.textContent('#nt-text')) && await p.isVisible('#nav-turn')); await p.shot('navegar');
      const g = await p.evaluate(() => { const q = senderismapp.state.track[8]; return { latitude: q.lat, longitude: q.lon }; });
      await p.context().setGeolocation(g); await p.waitForTimeout(1500);
      ok('pasa al siguiente giro', /izquierda/.test(await p.textContent('#nt-text')));
      await p.tap('#fab-sos'); await p.waitForTimeout(500);
      ok('emergencia con coordenadas', /^41\.6\d+, 2\.0\d+$/.test(await p.textContent('#sos-coords')) && (await p.getAttribute('.sos-call', 'href')) === 'tel:112'); await p.shot('sos');
      ok('SMS con la posición', decodeURIComponent(await p.getAttribute('#sos-sms', 'href')).includes('Necesito ayuda'));
      await p.tap('#sos-close'); ok('ruta en marcha visible', await p.isVisible('#live-bar') && /en marcha/.test(await p.textContent('#live-state'))); await p.shot('marcha');
      await p.tap('#live-toggle'); ok('pausar', /pausa/i.test(await p.textContent('#live-state'))); await p.shot('pausa'); await p.tap('#live-toggle'); ok('continuar', /en marcha/.test(await p.textContent('#live-state')));
      await p.tap('#live-stop'); ok('terminar la ruta', await p.isVisible('.tabs') && !(await p.isVisible('#live-bar')));
    },
    async 'vueltas circulares y compartir'() {
      const p = await open(360, 640); ok('mapa inicial', await p.evaluate(() => { const c = senderismapp.map.getCenter(); return c.lat > 41 && c.lng > 1; }));
      await p.evaluate(() => senderismapp.map.setView([41.64, 2.01], 13)); await p.tap('#sh-act'); await p.waitForTimeout(400); await p.tap('#btn-rt');
      await p.waitForSelector('#rt-options .chip', { timeout: 15000 }).catch(async (e) => { throw new Error(`${await p.textContent('#toast')} ${e.message}`); }); await p.route1(); await p.waitForTimeout(400); await p.shot('vueltas');
      await p.waitForFunction(() => document.querySelectorAll('#rt-options .chip').length === 3).catch(() => {}); ok('tres vueltas', (await p.locator('#rt-options .chip').count()) === 3);
      const km = await p.evaluate(() => senderismapp.state.stats.distance / 1000); ok('cerca de 10 km', km > 8 && km < 12, km);
      const h0 = await p.evaluate(() => location.hash); await p.tap('#rt-options .chip:nth-child(2)'); await p.waitForTimeout(500); ok('cambiar de vuelta', h0 !== await p.evaluate(() => location.hash));
      const code = await p.evaluate(async () => { const { encode } = await import('./js/polyline.js'); return btoa(encode([[41.64, 2.01], [41.65, 2.02], [41.66, 2.02]])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); });
      const q = await open(390, 844, `#t=hike~Mi%20salida~${code}`); await q.route1();
      ok('enlace de traza', (await q.evaluate(() => senderismapp.state.name)) === 'Mi salida');
      await q.evaluate(() => { navigator.share = undefined; window.copied = ''; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.copied = t; } } }); });
      await q.tab('plan'); await q.tap('#route-more-actions > summary'); await q.tap('#btn-share'); await q.waitForTimeout(300); ok('compartir traza', (await q.evaluate(() => window.copied)).includes(`#t=hike~Mi%20salida~${code}`), await q.evaluate(() => window.copied));
      await q.tap('#sec-photos > summary'); await q.tap('#btn-area'); await q.waitForSelector('#area-photos a'); ok('fotos con autor y licencia', (await q.textContent('#area-photos a')).includes('Anna · CC BY-SA 4.0'));
    },
    async 'copia de seguridad y catálogo'() {
      const p = await open(390, 844); await p.tab('plan'); ok('inicio sencillo', await p.isVisible('#start-explore') && !(await p.isVisible('#sport-grid'))); await p.shot('inicio'); await p.tap('#start-explore'); await p.waitForTimeout(700);
      ok('tarjetas con imagen y foto acreditada', (await p.locator('#catalog-list .thumb polyline.line').count()) === 18 && /Joan/.test(await p.textContent('#catalog-list li .credit')));
      const n = () => p.locator('#catalog-list li[data-id]').count(); await p.tap('#quick-chips [data-feature=lagos]'); ok('filtro rápido', (await n()) < 18); await p.tap('#quick-chips [data-feature=lagos]');
      await p.evaluate(() => { document.querySelector('#panel').style.transition = 'none'; }); await p.shot('explorar'); await p.tap('#catalog-list li .t'); await p.route1(); await p.waitForTimeout(500); await p.tap('#btn-save');
      await p.tab('routes'); await p.waitForTimeout(300); await p.shot('rutas');
      await p.tap('#sec-backup > summary'); const [d] = await Promise.all([p.waitForEvent('download'), p.tap('#btn-backup')]); const f = await d.path(); const j = JSON.parse(fs.readFileSync(f)); ok('copia creada', j.routes.length === 1 && d.suggestedFilename().endsWith('.json'));
      j.photos = [{ id: 'f1', route: j.routes[0].id, ts: 1, lat: 41, lon: 2, full: `data:image/png;base64,${PNG.toString('base64')}`, thumb: `data:image/png;base64,${PNG.toString('base64')}` }];
      const q = await open(390, 844); await q.tab('routes'); await q.setInputFiles('#backup-file', { name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(j)) });
      await q.waitForSelector('#saved-list li'); ok('copia restaurada con fotos', /1 rutas nuevas.*1 fotos/.test(await q.textContent('#toast')), await q.textContent('#toast'));
      await q.tap('#sec-backup > summary'); const [d2] = await Promise.all([q.waitForEvent('download'), q.tap('#btn-backup')]); ok('las fotos vuelven a salir en la copia', JSON.parse(fs.readFileSync(await d2.path())).photos.length === 1);
      await q.tab('record'); await q.tap('#sh-act'); await q.waitForTimeout(1300); ok('grabar', (await q.textContent('#sh-sub')).startsWith('Grabando') && await q.isVisible('#fab-sos'));
    },
    async 'servidor de reserva'() {
      const p = await open(390, 844, '#r=hike~0~41.64060,2.01860;41.65230,2.00740', {}, true, true);
      await p.waitForFunction(() => window.senderismapp.state.stats, null, { timeout: 30000 });
      ok('ruta con el servidor de reserva', await p.evaluate(() => { const t = senderismapp.state.track; return t.length === 3 && t.every((q) => q.waytype === 'unknown' && q.ele === 600); }));
    },
    async 'versión de pago'() {
      const p = await open(390, 844, '', {}, true, false, true); await p.tab('plan');
      await p.evaluate(() => document.querySelector('#btn-pro').click()); ok('ventana Pro', await p.isVisible('#pro') && await p.isVisible('#pro-buy')); await p.shot('pro');
      await p.tap('#pro-close');
      await p.evaluate(() => document.querySelector('#btn-offline-area').click()); ok('descarga bloqueada sin licencia', await p.isVisible('#pro'));
      await p.goto(`${base}comprar.html`); await p.waitForSelector('#choose button'); ok('página de compra', /19,99/.test(await p.textContent('#price'))); await p.shot('comprar');
      await p.route(`${base}api/checkout`, (r) => r.fulfill({ json: { url: `${base}legal.html` } }));
      await p.tap('#buy'); await p.waitForURL(/legal\.html/); ok('comprar lleva al pago', true);
    },
    async 'tema claro y ordenador'() {
      const m = await open(390, 844, R, { theme: 'light' }); await m.route1(); await m.tab('plan'); await m.shot('claro'); ok('tema claro', (await m.evaluate(() => getComputedStyle(document.querySelector('#panel')).backgroundColor)) === 'rgb(255, 255, 255)');
      const p = await open(1280, 800, R, {}, false); await p.route1(); await p.waitForTimeout(400); await p.shot('pc');
      await p.click('#btn-layers'); await p.click('#chk-light'); await p.waitForTimeout(300); await p.shot('pc_claro'); ok('cambiar tema', (await p.evaluate(() => document.documentElement.dataset.theme)) === 'light');
      await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(500); await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(500);
      ok('cambiar de tamaño', await p.evaluate(() => !!document.querySelector('#panel .tabs')));
    },
  };
  await Promise.all(Object.entries(jobs).filter(([n]) => n.includes(process.env.SOLO || '')).map(([n, f]) => f().catch((e) => ok(n, false, e.message.slice(0, 400)))));
  ok('sin errores de JavaScript', !errs.length, errs);
  await b.close(); server?.close();
  console.log(bad ? `${bad} fallos` : 'Todo correcto'); process.exit(bad ? 1 : 0);
})();
