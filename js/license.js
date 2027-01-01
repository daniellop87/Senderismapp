// Licencias Pro: un token firmado por tu servidor que la app comprueba sin conexión.
import { CONFIG } from './config.js';

const KEY = 'senderismapp.license.v1';
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function verifyToken(token, jwk, now = Date.now()) {
  try {
    const [body, sig] = String(token).split('.');
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    if (!(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(sig), new TextEncoder().encode(body)))) return null;
    const data = JSON.parse(new TextDecoder().decode(bytes(body)));
    return data.p === 'pro' ? { ...data, expired: data.exp * 1000 < now } : null;
  } catch {
    return null;
  }
}

let current = null;
export const licence = () => current;
export const proEnabled = () => CONFIG.pro.enabled;
/** true si la función está disponible: porque no se cobra o porque hay licencia vigente. */
export const hasPro = () => !CONFIG.pro.enabled || !!(current && !current.expired);

async function call(path, payload) {
  const res = await fetch(CONFIG.pro.api + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'El servidor de licencias no responde'), { status: res.status });
  return data;
}

async function store(token) {
  const data = await verifyToken(token, CONFIG.pro.publicKey);
  if (!data) throw new Error('La licencia recibida no es válida');
  localStorage.setItem(KEY, token);
  current = data;
}

/** Canjea el código de compra (la sesión de pago de Stripe) y lo guarda para enseñarlo luego. */
export async function activate(code) {
  await store((await call('/activate', { code: code.trim() })).token);
  localStorage.setItem(`${KEY}.code`, code.trim());
}
export const purchaseCode = () => localStorage.getItem(`${KEY}.code`) || '';
/** Dirección del portal de Stripe para gestionar o cancelar la suscripción. */
export const portalUrl = async () => (await call('/portal', { token: localStorage.getItem(KEY) })).url;

/** Carga la licencia guardada y la renueva si caduca en menos de una semana. */
export async function initLicence() {
  if (!CONFIG.pro.enabled) return;
  const token = localStorage.getItem(KEY);
  if (!token) return;
  current = await verifyToken(token, CONFIG.pro.publicKey);
  if (!current || current.exp * 1000 - Date.now() > 7 * 86400000 || !navigator.onLine) return;
  try {
    await store((await call('/refresh', { token })).token);
  } catch (e) {
    if (e.status === 402) { localStorage.removeItem(KEY); current = null; } // cancelada o reembolsada
  }
}
