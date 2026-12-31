// Prueba en un emulador: la app arranca, usa los módulos nativos y sigue grabando con la pantalla apagada.
const { execSync, spawn } = require('child_process');
const fs = require('fs');
const LOG = `${__dirname}/logcat.txt`;
const sh = (c) => execSync(c, { encoding: 'utf8' }).trim();
const adb = (c) => sh(`adb ${c}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PKG = 'io.github.daniellop87.senderismapp';
(async () => {
  // Un emulador recién arrancado reinicia los servicios de Google, y Android cierra las apps que dependen
  // de ellos (entre otras, cualquiera con WebView). Se espera a que lleven un rato sin reiniciarse.
  const gms = () => sh('adb shell pidof com.google.android.gms.persistent || true');
  for (let last = gms(), since = Date.now(), t0 = since; ; await sleep(5000)) {
    const now = gms();
    if (now !== last) { last = now; since = Date.now(); }
    const up = Number(adb('shell cat /proc/uptime').split(' ')[0]);
    if (now && up > 240 && Date.now() - since > 90000) break;
    if (Date.now() - t0 > 420000) { console.log('los servicios de Google no se estabilizan; se prueba igualmente'); break; }
  }
  // Registro completo desde el principio: si Android cierra la app, aquí queda el motivo
  adb('logcat -c');
  spawn('adb', ['logcat', '-v', 'time'], { stdio: ['ignore', fs.openSync(LOG, 'w'), 'ignore'] }).unref();
  console.log(`memoria del emulador: ${adb('shell grep MemTotal /proc/meminfo')}`);
  adb(`install -r -g ${__dirname}/senderal.apk`);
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
  const js = async (expression, ms = 15000) => {
    const r = await new Promise((ok, ko) => { const k = ++id; wait.set(k, ok); setTimeout(() => ko(new Error(`sin respuesta: ${expression}`)), ms); ws.send(JSON.stringify({ id: k, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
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
  let pid = '';
  const why = () => {
    console.log(`--- arranques y cierres de la app\n${sh(`grep -E "Killing [0-9]+:${PKG}|Process ${PKG} .*died|Kill '${PKG}'|Start proc [0-9]+:${PKG}" ${LOG} || true`)}`);
    console.log(`--- errores graves\n${sh(`grep -E "Fatal signal|FATAL EXCEPTION|>>> .* <<<|signal [0-9]+ \\(SIG|Abort message|WIN DEATH.*senderismapp|WATCHDOG|system_server.*crash|Zygote.*exited" ${LOG} | tail -30 || true`)}`);
    console.log(`--- servicios de Google caídos\n${sh(`grep -E "Process com.google.android.gms(.persistent)? .*died|depends on provider" ${LOG} | head -20 || true`)}`);
    if (pid) console.log(`--- últimas líneas sobre el proceso ${pid}\n${sh(`grep -E "(\\( *${pid}\\)|[ :]${pid}[ :,)])" ${LOG} | grep -vE "AppsFilter|ProcessStats|ImeTracker" | tail -40 || true`)}`);
  };
  // Estado del proceso cuando la app deja de contestar con la pantalla apagada
  const diagnose = () => {
    why();
    const run = (title, cmd) => { try { console.log(`--- ${title}\n${sh(cmd)}`); } catch (e) { console.log(`--- ${title}: ${e.message.split('\n')[0]}`); } };
    run('procesos', `adb shell "ps -A -o PID,PPID,STAT,WCHAN,%CPU,NAME | grep -iE 'senderismapp|webview|sandboxed|PID'"`);
    run('hilos ocupados', `adb shell "top -H -b -n 1 | head -25"`);
    run('prioridad y congelado', `adb shell "dumpsys activity processes | grep -iE -A28 'ProcessRecord.*(senderismapp|sandboxed)' | grep -iE 'ProcessRecord|oom|adj|procState|froz|freez|cached' | head -40"`);
    run('servicio en primer plano', `adb shell "dumpsys activity services ${PKG} | grep -iE 'ServiceRecord|isForeground|foreground' | head"`);
    run('registro', `adb shell "logcat -d -t 4000 | grep -iE 'freez|ANR in|not responding|senderismapp|chromium|cr_|sandboxed|lowmemory|Kill' | tail -60"`);
  };
  const cycles = Number(process.env.CYCLES || 1);
  for (let n = 1; n <= cycles; n++) {
    const a = await points();
    adb('shell input keyevent KEYCODE_SLEEP'); await sleep(3000);
    check(`pantalla apagada (${n})`, /mWakefulness=(Asleep|Dozing)/.test(adb('shell dumpsys power')));
    const off = Date.now();
    pid = sh(`adb shell pidof ${PKG} || true`);
    console.log('servicio en primer plano:', /isForeground=true/.test(adb(`shell dumpsys activity services ${PKG}`)), '| pid', sh(`adb shell pidof ${PKG} || echo ninguno`));
    await walk(25);
    const c = await points().catch((e) => { console.log(e.message); return null; });
    if (c == null) {
      diagnose();
      const t = Date.now();
      const late = await js('1 + 1', 60000).then(() => `contesta a los ${Math.round((Date.now() - t) / 1000)} s`, () => 'no contesta en 60 s');
      console.log(`con la pantalla apagada: ${late}`);
    }
    adb('shell input keyevent KEYCODE_WAKEUP'); adb('shell wm dismiss-keyguard'); await sleep(3000);
    if (c == null) {
      const after = await js(`(() => { const p = (JSON.parse(localStorage.getItem('senderismapp.recording.v1') || '{}').points || []); return { n: p.length, ts: p.map((q) => q.ts) }; })()`, 60000).catch((e) => { console.log(e.message); return null; });
      console.log('al encender:', after ? `${after.n} puntos; segundos respecto al apagado: ${after.ts.map((x) => Math.round((x - off) / 1000)).join(' ')}` : 'sigue sin contestar');
    }
    check(`graba con la pantalla apagada (${n})`, c != null && c > a + 8, `${a} -> ${c}`);
  }
  const deaths = () => sh(`grep -E "Killing [0-9]+:${PKG}|Process ${PKG} .*died|Kill '${PKG}'|Start proc [0-9]+:${PKG}|FATAL EXCEPTION" ${LOG} || true`);
  console.log(`--- arranques y cierres de la app\n${deaths()}`);
  console.log(`reinicios de servicios de Google: ${sh(`grep -cE "Process com.google.android.gms.persistent .*died" ${LOG} || true`)}`);
  if (failed) throw new Error(`${failed} fallos`);
  process.exit(0);
})().catch((e) => { console.error(e.message); try { console.log(adb(`logcat -d -t 3000`).split('\n').filter((l) => /chromium|Capacitor|senderismapp|ANR|cr_|BackgroundGeo/i.test(l)).slice(-120).join('\n')); } catch { /* */ } process.exit(1); });
