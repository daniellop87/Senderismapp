import { CONFIG } from './config.js';
// Puente con la app Android (Capacitor). En la web todo cae a las APIs del navegador.
const cap = () => window.Capacitor;
export const isNative = () => !!cap()?.isNativePlatform?.();
// El iPad moderno se presenta como Mac: se distingue porque es táctil
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const plugins = {};
const plugin = (n) => (plugins[n] ??= cap().registerPlugin(n));

/** Dirección pública de la app: dentro de Android location.href es interna y no sirve para compartir. */
export const PUBLIC_URL = CONFIG.publicUrl;
export const publicBase = () => (isNative() ? PUBLIC_URL : location.origin + location.pathname);

/** Comparte un texto o enlace. Devuelve 'shared', 'copied' o 'cancelled'. */
export async function shareText({ title, text, url }) {
  try {
    if (isNative()) { await plugin('Share').share({ title, text, url }); return 'shared'; }
    if (navigator.share) { await navigator.share({ title, text, url }); return 'shared'; }
  } catch { return 'cancelled'; }
  await navigator.clipboard.writeText([text, url].filter(Boolean).join(' '));
  return 'copied';
}

/** Entrega un fichero: menú de compartir en Android, descarga en la web. */
export async function saveFile(name, blob) {
  if (isNative()) {
    const b64 = await new Promise((ok, ko) => {
      const r = new FileReader();
      r.onload = () => ok(r.result.split(',')[1]);
      r.onerror = () => ko(r.error);
      r.readAsDataURL(blob);
    });
    const { uri } = await plugin('Filesystem').writeFile({ path: name, data: b64, directory: 'CACHE' });
    try { await plugin('Share').share({ title: name, files: [uri] }); } catch { return false; } // cancelado
    return true;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  return true;
}

export const canSpeak = () => isNative() || 'speechSynthesis' in window;
export function say(text) {
  if (isNative()) {
    plugin('TextToSpeech').speak({ text, lang: 'es-ES' }).catch(() => {});
    return;
  }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'es-ES';
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

/**
 * Seguimiento de posición. En Android sigue funcionando con la pantalla apagada (servicio en primer plano
 * con notificación); en la web, solo con la página a la vista. Devuelve una función para detenerlo.
 */
export function watchPosition(onPos, onErr) {
  if (isNative()) {
    const bg = plugin('BackgroundGeolocation');
    let stopped = false;
    // Android 13+: sin este permiso el seguimiento funciona, pero sin aviso visible
    const ready = plugin('LocalNotifications').requestPermissions().catch(() => {});
    const id = ready.then(() => bg.addWatcher({
      backgroundTitle: 'Senderal', backgroundMessage: 'Siguiendo tu posición en la ruta',
      requestPermissions: true, stale: false, distanceFilter: 0, // también parado: así se sabe que hay señal
    }, (l, err) => {
      if (stopped) return;
      if (err) return onErr(err.code === 'NOT_AUTHORIZED' ? 'Permiso de ubicación denegado' : 'No se puede obtener la ubicación');
      if (l) onPos({ timestamp: l.time, coords: { latitude: l.latitude, longitude: l.longitude, altitude: l.altitude, accuracy: l.accuracy, speed: l.speed, heading: l.bearing } });
    }));
    id.catch(() => onErr('No se puede activar el GPS'));
    return () => { stopped = true; id.then((i) => bg.removeWatcher({ id: i })).catch(() => {}); };
  }
  if (!('geolocation' in navigator)) { onErr('Este dispositivo no tiene GPS / geolocalización'); return null; }
  const id = navigator.geolocation.watchPosition(onPos,
    (err) => onErr(err.code === 1 ? 'Permiso de ubicación denegado' : 'No se puede obtener la ubicación'),
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  return () => navigator.geolocation.clearWatch(id);
}
