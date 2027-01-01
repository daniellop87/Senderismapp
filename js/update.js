// Actualización automática.
// Cada push a main despliega la app y escribe en version.json el commit de git. La app compara ese fichero
// con su propia versión (js/version.js) al abrirse, cada pocos minutos y al volver a primer plano.
// Si hay una versión nueva, actualiza el service worker y recarga sola cuando es seguro hacerlo
// (no se recarga en mitad de una navegación o una grabación: entonces avisa y espera).
import { BUILD } from './version.js';

const REPO = 'daniellop87/Senderismapp';
const CHECK_EVERY = 5 * 60 * 1000;

let reg = null;
let pending = null;
let lastCheck = 0;
let opts = {};

export const currentVersion = () => BUILD;

async function remoteVersion() {
  const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Último commit de la rama main en GitHub (para saber si hay cambios que aún se están publicando). */
async function gitHead() {
  const res = await fetch(`https://api.github.com/repos/${REPO}/commits/main`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const c = await res.json();
  return { version: c.sha.slice(0, 7), message: (c.commit?.message || '').split('\n')[0], date: c.commit?.committer?.date };
}

// Evitar bucles si la CDN aún sirve ficheros antiguos: un intento automático por versión cada 10 minutos
const recentlyTried = (v) => Date.now() - (+sessionStorage.getItem(`upd-tried-${v.version}`) || 0) < 10 * 60 * 1000;

function reloadNow(v) {
  if (recentlyTried(v)) return false;
  sessionStorage.setItem(`upd-tried-${v.version}`, String(Date.now()));
  opts.beforeReload?.();
  location.reload();
  return true;
}

function apply(v, { manual = false } = {}) {
  pending = v;
  if ((opts.isSafe() || manual) && !recentlyTried(v)) {
    opts.onStatus?.('updating', v);
    setTimeout(() => { if (!reloadNow(v)) opts.onStatus?.('available', v); }, manual ? 300 : 1800);
  } else {
    opts.onStatus?.('available', v);
  }
}

/** Comprueba si hay una versión nueva. Devuelve un texto de estado para mostrarlo al buscar a mano. */
export async function checkForUpdate({ manual = false } = {}) {
  lastCheck = Date.now();
  let remote;
  try {
    remote = await remoteVersion();
  } catch {
    return { state: 'offline', text: 'Sin conexión: no se pueden buscar actualizaciones.' };
  }
  if (remote.version && remote.version !== BUILD) {
    try { await reg?.update(); } catch { /* sin red */ }
    apply(remote, { manual });
    return { state: 'updating', text: `Actualizando a la versión ${remote.version}…`, remote };
  }
  if (!manual) return { state: 'current', remote };
  // Búsqueda manual: mirar también git, por si hay un commit que todavía se está publicando
  try {
    const head = await gitHead();
    if (BUILD !== 'dev' && head.version !== BUILD) {
      return { state: 'deploying', text: `En git hay cambios nuevos (${head.version}: «${head.message}»). Se están publicando: la app se actualizará sola en unos minutos.`, head };
    }
  } catch { /* la API de GitHub tiene límite de peticiones: no es grave */ }
  return { state: 'current', text: `Tienes la última versión (${BUILD}).`, remote };
}

export function applyPending() {
  if (pending) {
    sessionStorage.removeItem(`upd-tried-${pending.version}`);
    apply(pending, { manual: true });
  }
}

export async function initUpdater(options) {
  opts = options;
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    try {
      reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    } catch (e) {
      console.warn('SW', e);
    }
  }
  const maybeCheck = () => { if (Date.now() - lastCheck > 60 * 1000) checkForUpdate(); };
  setTimeout(maybeCheck, 4000);
  setInterval(maybeCheck, CHECK_EVERY);
  window.addEventListener('online', maybeCheck);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') maybeCheck();
    // Con la app en segundo plano y sin nada en curso, aplicar la actualización pendiente sin molestar
    else if (pending && opts.isSafe()) reloadNow(pending);
  });
}
