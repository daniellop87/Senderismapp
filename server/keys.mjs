// Genera el par de claves de las licencias. Ejecútalo una vez: node server/keys.mjs
const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
console.log('PÚBLICA (pégala en js/config.js → pro.publicKey):');
console.log(JSON.stringify(await crypto.subtle.exportKey('jwk', k.publicKey)));
console.log('\nPRIVADA (solo como secreto SIGNING_KEY del Worker; no la guardes en git):');
console.log(JSON.stringify(await crypto.subtle.exportKey('jwk', k.privateKey)));
