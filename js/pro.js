// Ventana de Pro y activación.
import { CONFIG, PRO_FEATURES } from './config.js';
import { activate, hasPro, initLicence, licence, proEnabled } from './license.js';
import { isNative, PUBLIC_URL } from './native.js';

const el = (id) => document.getElementById(id);

export function showPro(feature) {
  const f = PRO_FEATURES[feature];
  el('pro-reason').textContent = f ? `${f.title} es una función Pro.` : '';
  el('pro-list').replaceChildren(...Object.values(PRO_FEATURES).map((x) => {
    const li = document.createElement('li');
    li.append(Object.assign(document.createElement('b'), { textContent: x.title }), ` ${x.text}`);
    return li;
  }));
  const active = licence() && !licence().expired;
  el('pro-buy').hidden = el('pro-form').hidden = !!active;
  el('pro-status').textContent = active ? 'Tienes Pro activado en este dispositivo.' : '';
  // En la app de Android no se enlaza la compra: las normas de Google Play lo restringen
  if (isNative()) el('pro-buy').hidden = true;
  el('pro').showModal();
}

/** Devuelve true si se puede usar la función; si no, explica Pro. */
export function gate(feature) {
  if (hasPro()) return true;
  showPro(feature);
  return false;
}

export async function initPro(toast, onChange) {
  if (!proEnabled()) return;
  el('btn-pro').hidden = false;
  el('btn-pro').onclick = () => showPro();
  el('pro-buy').href = isNative() ? PUBLIC_URL : CONFIG.pro.buyUrl;
  el('pro-close').onclick = () => el('pro').close();
  const redeem = async (code) => {
    el('pro-status').textContent = 'Comprobando…';
    try {
      await activate(code);
      el('pro').close();
      toast('Pro activado. ¡Gracias!', 4000);
      onChange?.();
    } catch (e) { el('pro-status').textContent = e.message; }
  };
  el('pro-form').onsubmit = (e) => { e.preventDefault(); redeem(el('pro-code').value); };
  await initLicence();
  onChange?.();
  // Vuelta desde la página de compra
  const m = location.hash.match(/^#activate=(txn_\w+)$/);
  if (m) { history.replaceState(null, '', location.pathname); showPro(); await redeem(m[1]); }
}
