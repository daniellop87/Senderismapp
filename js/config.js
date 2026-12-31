// Configuración comercial. Con pro.enabled = false no se cobra nada y todo está abierto.
// Antes de activarlo, lee server/README.md: hacen falta servicios que permitan uso comercial.
export const CONFIG = {
  // Dirección pública de la web: la usan los enlaces compartidos desde la app de Android
  publicUrl: 'https://daniellop87.github.io/Senderismapp/',
  pro: {
    enabled: false,
    api: '/api', // servidor de licencias; en tu servidor Ubuntu es este mismo dominio
    publicKey: null, // clave pública (JWK) que genera server/keys.mjs
    buyUrl: 'comprar.html',
  },
  paddle: {
    environment: 'sandbox', // 'production' cuando esté verificado
    clientToken: '', // token público de Paddle (live_… o test_…)
    prices: { yearly: '', monthly: '', lifetime: '' },
  },
  plans: {
    yearly: { label: 'Anual', price: '19,99 €', note: 'al año · 7 días de prueba' },
    monthly: { label: 'Mensual', price: '3,49 €', note: 'al mes' },
    lifetime: { label: 'Para siempre', price: '49,99 €', note: 'un solo pago · oferta de lanzamiento' },
  },
  providers: {
    router: 'https://brouter.de/brouter',
    backupRouter: 'https://routing.openstreetmap.de',
    driving: 'https://router.project-osrm.org',
    weather: 'https://api.open-meteo.com/v1',
    geocoder: 'https://nominatim.openstreetmap.org',
    overpass: ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'],
    // null = los mapas de siempre. Para vender, define aquí los de tu proveedor (ver server/README.md)
    baseMaps: null,
    overlays: null,
  },
};

/** Funciones de pago. Lo que es seguridad (SOS, avisos, volver al inicio) y tus datos nunca se cobran. */
export const PRO_FEATURES = {
  offline: { title: 'Mapas y salidas sin cobertura', text: 'Prepara la salida: mapa, previsión y puntos de interés guardados en el móvil.' },
  turns: { title: 'Indicaciones de giro', text: 'En cada cruce, en pantalla y por voz.' },
  loops: { title: 'Tres vueltas para elegir', text: 'Compara distancia, desnivel y camino repetido.' },
  alternatives: { title: 'Rutas alternativas', text: 'Hasta cuatro caminos distintos entre tus puntos.' },
};
