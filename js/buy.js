// Página de compra: planes y pasarela de Paddle.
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

const { paddle } = CONFIG;
if (!CONFIG.pro.enabled || !paddle.clientToken) {
  el('msg').textContent = 'Pro todavía no está a la venta: ahora mismo la app completa es gratis.';
} else {
  const s = document.createElement('script');
  s.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
  s.onload = () => {
    if (paddle.environment === 'sandbox') window.Paddle.Environment.set('sandbox');
    window.Paddle.Initialize({
      token: paddle.clientToken,
      eventCallback: (e) => {
        if (e.name !== 'checkout.completed') return;
        const code = e.data.transaction_id;
        el('msg').textContent = `Gracias. Tu código de activación es ${code}: guárdalo para usarlo en otros dispositivos.`;
        const a = Object.assign(document.createElement('a'), { className: 'btn main', href: `./#activate=${code}`, textContent: 'Activar Pro en este dispositivo' });
        el('buy').replaceWith(a);
        window.Paddle.Checkout.close();
      },
    });
    el('buy').disabled = false;
    el('buy').onclick = () => window.Paddle.Checkout.open({ items: [{ priceId: paddle.prices[plan], quantity: 1 }] });
  };
  s.onerror = () => { el('msg').textContent = 'No se pudo cargar la pasarela de pago. Prueba más tarde.'; };
  document.head.append(s);
}
