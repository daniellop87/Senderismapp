// Prueba en un emulador: la app arranca, usa los módulos nativos y sigue grabando con la pantalla apagada.
const { execSync } = require('child_process');
const sh = (c) => execSync(c, { encoding: 'utf8' }).trim();
const adb = (c) => sh(`adb ${c}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PKG = 'io.github.daniellop87.senderismapp';
(async () => {
  adb(`install -r -g ${__dirname}/senderismapp.apk`);
  adb('shell settings put global stay_on_while_plugged_in 0');
  adb(`shell am start -n ${PKG}/.MainActivity`);
  let page;
  for (let i = 0; i < 30 && !page; i++) {
    await sleep(2000);
    try {
      const pid = adb(`shell pidof ${PKG}`);
      adb(`forward tcp:9333 localabstract:webview_devtools_remote_${pid}`);
      const target = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => t.url.startsWith('https://localhost'));
      if (target) page = target;
    } catch (e) { if (i === 29) throw e; }
  }
  if (!page) throw new Error('La app no arranca');
  // Protocolo directo: el WebView no admite la conexión normal de Playwright
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = () => ko(new Error('sin conexión al WebView')); });
  let id = 0; const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d); wait.delete(d.id); };
  const js = async (expression) => {
    const r = await new Promise((ok, ko) => { const k = ++id; wait.set(k, ok); setTimeout(() => ko(new Error(`sin respuesta: ${expression}`)), 15000); ws.send(JSON.stringify({ id: k, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'error de JavaScript');
    return r.result.result.value;
  };
  const check = (n, c, x = '') => { console.log(c ? 'OK   ' : 'FALLO', n, x); if (!c) failed++; };
  let failed = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 90000 && !(await js('!!window.senderismapp').catch((e) => { console.log(e.message); return false; }))) await sleep(1000);
  console.log(`arranque: ${Math.round((Date.now() - t0) / 1000)} s`);
  check('la app carga', await js('!!window.senderismapp'));
  check('modo nativo', await js('Capacitor.isNativePlatform()'));
  check('caché sin conexión', await js(`Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((r) => setTimeout(() => r(false), 12000))])`));
  check('mapas en la caché', await js(`(async () => {
    const u = 'https://a.tile.opentopomap.org/10/517/381.png';
    for (let i = 0; i < 8 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 1000));
    const res = await fetch(u, { mode: 'no-cors' });
    for (let i = 0; i < 5; i++) {
      for (const k of await caches.keys()) if (await (await caches.open(k)).match(u)) return true;
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error('controlador: ' + !!navigator.serviceWorker.controller + ', respuesta: ' + res.type + ' ' + res.status); })()`).catch((e) => { console.log(e.message); return false; }));
  let k = 0;
  const walk = async (n) => { for (let i = 0; i < n; i++) { adb(`emu geo fix 2.0186 ${(41.6406 + 0.0002 * k++).toFixed(5)} 500`); await sleep(1500); } };
  const points = () => js(`(JSON.parse(localStorage.getItem('senderismapp.recording.v1') || '{}').points || []).length`);
  await js(`document.querySelector('.tab[data-tab=record]').click(); document.querySelector('#btn-rec-start').click()`);
  await walk(10);
  const a = await points(); check('graba con la pantalla encendida', a > 2, a);
  adb('shell input keyevent KEYCODE_SLEEP'); await sleep(3000);
  check('pantalla apagada', /mWakefulness=(Asleep|Dozing)/.test(adb('shell dumpsys power')));
  await walk(25);
  const c = await points(); check('graba con la pantalla apagada', c > a + 8, `${a} -> ${c}`);
  adb('shell input keyevent KEYCODE_WAKEUP');
  if (failed) throw new Error(`${failed} fallos`);
  process.exit(0);
})().catch((e) => { console.error(e.message); try { console.log(adb(`logcat -d -t 3000`).split('\n').filter((l) => /chromium|Capacitor|senderismapp|ANR|cr_|BackgroundGeo/i.test(l)).slice(-120).join('\n')); } catch { /* */ } process.exit(1); });
