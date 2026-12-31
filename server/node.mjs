// El servidor de licencias en tu propia máquina (mismo código que el Worker). Solo escucha en local.
import http from 'node:http';
import { webcrypto } from 'node:crypto';
import worker from './worker.js';

globalThis.crypto ??= webcrypto;
const env = process.env;

http.createServer(async (req, res) => {
  try {
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > 10000) { res.writeHead(413); return res.end(); }
      chunks.push(c);
    }
    const body = ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : Buffer.concat(chunks);
    const r = await worker.fetch(new Request(`http://localhost${req.url.replace(/^\/api/, '')}`, { method: req.method, headers: req.headers, body }), env);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    console.error(e);
    res.writeHead(500);
    res.end();
  }
}).listen(Number(env.PORT || 8787), '127.0.0.1', () => console.log('Licencias en 127.0.0.1:' + (env.PORT || 8787)));
