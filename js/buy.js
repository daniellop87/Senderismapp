// Página de compra: planes y pago con Stripe.
import { CONFIG, PRO_FEATURES } from './config.js';

const el = (id) => document.getElementById(id);
let plan = 'yearly';

el('features').replaceChildren(...['Todo lo de Gratis', ...Object.values(PRO_FEATURES).map((f) => f.title)]
  .map((t) => Object.assign(document.createElement('li'), { textContent: t })));

function render() {
  el('price').textContent = CONFIG.plans[plan].price;
  el('note').textContent = CONFIG.plans[plan].note;
  [...el('choose').children].forEach((b) => b.setAttribute('aria-pressed', b.dataset.plan === plan));
}
el('choose').replaceChildren(...Object.entries(CONFIG.plans).map(([id, p]) => {
  const b = Object.assign(document.createElement('button'), { className: 'btn', textContent: p.label, onclick: () => { plan = id; render(); } });
  b.dataset.plan = id;
  return b;
}));
render();

if (!CONFIG.pro.enabled) {
  el('msg').textContent = 'Pro todavía no está a la venta: ahora mismo la app completa es gratis.';
} else {
  el('buy').disabled = false;
  el('buy').onclick = async () => {
    el('buy').disabled = true;
    el('msg').textContent = 'Abriendo el pago seguro de Stripe…';
    try {
      const res = await fetch(`${CONFIG.pro.api}/checkout`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plan }) });
      const data = await res.json();
      if (!res.ok || !data.url) throw new Error(data.error);
      location.href = data.url;
    } catch (e) {
      el('msg').textContent = e.message || 'No se pudo abrir el pago. Prueba más tarde.';
      el('buy').disabled = false;
    }
  };
}
