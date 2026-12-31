// Servidor de pagos y licencias. No guarda datos: la verdad está en Stripe.
// Secretos: STRIPE_SECRET_KEY, SIGNING_KEY (JWK privada), OPEN_METEO_KEY.
// Variables: PRICE_YEARLY, PRICE_MONTHLY, PRICE_LIFETIME, APP_URL (acaba en /), ALLOWED_ORIGIN, STRIPE_MANAGED.
const DAY = 86400;
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const ALG = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', hash: 'SHA-256' };

export async function signToken(data, privateJwk) {
  const body = b64(enc.encode(JSON.stringify(data)));
  const key = await crypto.subtle.importKey('jwk', privateJwk, ALG, false, ['sign']);
  return `${body}.${b64(await crypto.subtle.sign(SIGN, key, enc.encode(body)))}`;
}
async function readToken(token, privateJwk) {
  const [body, sig] = String(token).split('.');
  const { d, key_ops, ...pub } = privateJwk;
  const key = await crypto.subtle.importKey('jwk', pub, ALG, false, ['verify']);
  if (!body || !sig || !(await crypto.subtle.verify(SIGN, key, unb64(sig), enc.encode(body)))) return null;
  return JSON.parse(new TextDecoder().decode(unb64(body)));
}

class Deny extends Error {
  constructor(message, status = 402) { super(message); this.status = status; }
}

/** Llamada a la API de Stripe: con params es un POST. */
async function stripe(env, path, params) {
  const res = await fetch(`${env.STRIPE_API || 'https://api.stripe.com'}/v1${path}`, {
    method: params ? 'POST' : 'GET',
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'stripe-version': env.STRIPE_VERSION || '2025-03-31.basil',
      ...(params && { 'content-type': 'application/x-www-form-urlencoded' }),
    },
    body: params && new URLSearchParams(params).toString(),
  });
  if (res.status === 404) throw new Deny('No encontramos esa compra', 404);
  if (!res.ok) {
    console.error(res.status, await res.text());
    throw new Deny('El sistema de pagos no responde. Prueba más tarde.', 502);
  }
  return res.json();
}

/** Crea la página de pago de Stripe para un plan. */
async function checkout(env, plan) {
  const price = { yearly: env.PRICE_YEARLY, monthly: env.PRICE_MONTHLY, lifetime: env.PRICE_LIFETIME }[plan];
  if (!price) throw new Deny('Ese plan no está disponible', 400);
  const session = await stripe(env, '/checkout/sessions', {
    mode: plan === 'lifetime' ? 'payment' : 'subscription',
    'line_items[0][price]': price,
    'line_items[0][quantity]': '1',
    'metadata[app]': 'senderal',
    'metadata[plan]': plan,
    success_url: `${env.APP_URL}#activate={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.APP_URL}comprar.html`,
    ...(plan === 'yearly' && { 'subscription_data[trial_period_days]': '7' }),
    // Stripe como vendedor: calcula, cobra y declara el IVA
    ...(env.STRIPE_MANAGED !== 'false' && { 'managed_payments[enabled]': 'true' }),
  });
  return session.url;
}

/** Hasta cuándo da derecho una compra. Lanza Deny si ya no da derecho. */
async function entitlement(env, id, now) {
  let sub = id;
  if (id.startsWith('cs_')) {
    const c = await stripe(env, `/checkout/sessions/${id}?expand[]=payment_intent.latest_charge`);
    // La marca la pone nuestro servidor: otros productos de la misma cuenta de Stripe no dan Pro
    if (c.metadata?.app !== 'senderal') throw new Deny('Esa compra no incluye Pro');
    if (c.status !== 'complete' || !['paid', 'no_payment_required'].includes(c.payment_status)) throw new Deny('El pago no está completado');
    if (!c.subscription) {
      const charge = c.payment_intent?.latest_charge;
      if (c.metadata.plan !== 'lifetime') throw new Deny('Esa compra no incluye Pro');
      if (charge?.refunded || charge?.disputed) throw new Deny('Esa compra se reembolsó');
      return { sub: id, exp: now + 180 * DAY }; // se vuelve a comprobar por si hay devolución
    }
    sub = c.subscription;
  }
  const s = await stripe(env, `/subscriptions/${sub}`);
  const end = s.items?.data?.[0]?.current_period_end || s.current_period_end;
  // Con un cobro fallido el periodo nuevo aún no está pagado: solo se da una semana
  if (s.status === 'past_due') return { sub, exp: now + 7 * DAY };
  if (!['active', 'trialing'].includes(s.status) || !end) throw new Deny('La suscripción no está activa');
  return { sub, exp: end + 7 * DAY }; // margen para quien esté sin cobertura al renovar
}

/** Portal de Stripe para cambiar la tarjeta o darse de baja. */
async function portal(env, sub) {
  if (!sub.startsWith('sub_')) throw new Deny('El pago único no tiene suscripción que gestionar', 400);
  const { customer } = await stripe(env, `/subscriptions/${sub}`);
  return (await stripe(env, '/billing_portal/sessions', { customer, return_url: env.APP_URL })).url;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const cors = { 'access-control-allow-origin': env.ALLOWED_ORIGIN, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
    const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...cors } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    try {
      // Intermediario del tiempo: la clave de pago no sale del servidor
      if (req.method === 'GET' && ['/meteo/forecast', '/meteo/elevation'].includes(url.pathname)) {
        if (req.headers.get('origin') !== env.ALLOWED_ORIGIN && req.headers.get('sec-fetch-site') !== 'same-origin') return json({ error: 'Origen no permitido' }, 403);
        const q = new URLSearchParams(url.search);
        q.set('apikey', env.OPEN_METEO_KEY);
        const res = await fetch(`https://customer-api.open-meteo.com/v1/${url.pathname.split('/')[2]}?${q}`);
        return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json', ...cors } });
      }
      if (req.method !== 'POST') return json({ error: 'No existe' }, 404);
      const input = await req.json().catch(() => ({}));
      if (url.pathname === '/checkout') return json({ url: await checkout(env, input.plan) });
      const key = JSON.parse(env.SIGNING_KEY);
      let id;
      if (url.pathname === '/activate') id = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(input.code) ? input.code : null;
      else if (['/refresh', '/portal'].includes(url.pathname)) id = (await readToken(input.token, key))?.sub;
      else return json({ error: 'No existe' }, 404);
      if (!id) return json({ error: 'Código no válido' }, 400);
      if (url.pathname === '/portal') return json({ url: await portal(env, id) });
      const now = Math.floor(Date.now() / 1000);
      return json({ token: await signToken({ p: 'pro', ...(await entitlement(env, id, now)) }, key) });
    } catch (e) {
      if (e instanceof Deny) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Error interno' }, 500);
    }
  },
};
