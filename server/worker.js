// Servidor de licencias (Cloudflare Worker). No guarda datos: la verdad está en Paddle.
// Secretos: PADDLE_API_KEY, SIGNING_KEY (JWK privada), OPEN_METEO_KEY. Variables: PADDLE_API, ALLOWED_ORIGIN.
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

async function paddle(env, path) {
  const res = await fetch(`${env.PADDLE_API}${path}`, { headers: { authorization: `Bearer ${env.PADDLE_API_KEY}` } });
  if (res.status === 404) throw new Deny('No encontramos esa compra', 404);
  if (!res.ok) throw new Deny('El sistema de pagos no responde. Prueba más tarde.', 502);
  return (await res.json()).data;
}

/** Hasta cuándo da derecho una compra. Lanza Deny si ya no da derecho. */
async function entitlement(env, id, now) {
  let sub = id;
  if (id.startsWith('txn_')) {
    const t = await paddle(env, `/transactions/${id}`);
    if (!['completed', 'paid'].includes(t.status)) throw new Deny('El pago no está completado');
    const adj = await paddle(env, `/adjustments?transaction_id=${id}`);
    if (adj.some((a) => ['refund', 'chargeback'].includes(a.action) && a.status === 'approved')) throw new Deny('Esa compra se reembolsó');
    if (!t.subscription_id) {
      // Pago único: se vuelve a comprobar cada seis meses por si hay devolución
      if (!(t.items || []).some((i) => i.price?.id === env.PRICE_LIFETIME)) throw new Deny('Esa compra no incluye Pro');
      return { sub: id, exp: now + 180 * DAY };
    }
    sub = t.subscription_id;
  }
  const s = await paddle(env, `/subscriptions/${sub}`);
  const end = Date.parse(s.current_billing_period?.ends_at || '') / 1000;
  if (!['active', 'trialing', 'past_due'].includes(s.status) || !end) throw new Deny('La suscripción no está activa');
  return { sub, exp: Math.floor(end) + 7 * DAY }; // margen para quien esté sin cobertura al renovar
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
      const key = JSON.parse(env.SIGNING_KEY);
      let id;
      if (url.pathname === '/activate') id = /^txn_[a-z0-9]{10,40}$/.test(input.code) ? input.code : null;
      else if (url.pathname === '/refresh') id = (await readToken(input.token, key))?.sub;
      else return json({ error: 'No existe' }, 404);
      if (!id) return json({ error: 'Código no válido' }, 400);
      const now = Math.floor(Date.now() / 1000);
      return json({ token: await signToken({ p: 'pro', ...(await entitlement(env, id, now)) }, key) });
    } catch (e) {
      if (e instanceof Deny) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Error interno' }, 500);
    }
  },
};
