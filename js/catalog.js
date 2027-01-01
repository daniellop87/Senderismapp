// Catálogo de rutas clásicas de Cataluña.
// Textos propios; coordenadas de OpenStreetMap (Nominatim). El trazado no se guarda:
// la app lo calcula al abrir la ruta por los senderos de OSM con el perfil de senderismo.
// outback: true → ida y vuelta por el mismo camino.
// features: qué hay en la ruta · access: cómo se llega (coche, cremallera, taxi)
// km / up / level: valores calculados con el propio enrutador de la app (perfil Senderismo).

export const REGIONS = ['Pirineo', 'Prepirineo', 'Interior', 'Costa'];

// Qué se puede encontrar en la ruta (etiquetas propias de cada ruta del catálogo)
export const FEATURES = {
  cima: 'Cimas',
  lagos: 'Lagos',
  agua: 'Ríos y cascadas',
  refugio: 'Refugios',
  mirador: 'Miradores',
  bosque: 'Bosque',
  playa: 'Playas y calas',
  patrimonio: 'Patrimonio',
  alta: 'Alta montaña',
};

export const ACCESS = { car: 'En coche', train: 'Coche + cremallera', taxi: 'Coche + taxi 4x4' };

/** Tipo de recorrido según sus puntos: circular, ida y vuelta o lineal. */
export function catalogShape(r) {
  if (r.outback) return 'idavuelta';
  const a = r.waypoints[0], z = r.waypoints[r.waypoints.length - 1];
  return Math.abs(a.lat - z.lat) < 0.002 && Math.abs(a.lng - z.lng) < 0.002 ? 'circular' : 'lineal';
}

/** Punto al que se llega en coche: el aparcamiento indicado o el inicio de la ruta. */
export const carTarget = (r) => r.access?.parking || r.waypoints[0];

export const CATALOG = [
  {
    id: 'pica-estats', features: ['cima', 'lagos', 'refugio', 'alta'], access: { mode: 'car', text: 'En coche hasta el Pla de Boet por la pista de la Vall Ferrera desde Àreu (últimos km sin asfaltar).' }, km: 15.6, up: 1389, level: 'Difícil', name: "Pica d'Estats desde el Pla de Boet", region: 'Pirineo', area: 'Vall Ferrera · Pallars Sobirà',
    summary: 'El techo de Cataluña (3.143 m). Larga subida por la Vall Ferrera pasando por el refugio y los lagos de Sotllo. Alta montaña: solo con buen tiempo y en verano.',
    outback: true,
    waypoints: [
      { lat: 42.61739, lng: 1.38976, name: 'Pla de Boet' },
      { lat: 42.62512, lng: 1.38794, name: 'Refugi de Vallferrera' },
      { lat: 42.66695, lng: 1.3979, name: "Pica d'Estats" },
    ],
  },
  {
    id: 'pedraforca', features: ['cima', 'refugio', 'mirador', 'bosque', 'alta'], access: { mode: 'car', text: 'En coche desde Saldes por la pista asfaltada del Mirador de Gresolet hasta el refugio. En verano puede haber restricciones de acceso.' }, km: 6.2, up: 823, level: 'Difícil', name: 'Pedraforca: Pollegó Superior', region: 'Prepirineo', area: 'Saldes · Berguedà',
    summary: 'La montaña más emblemática de Cataluña. Desde el refugio Lluís Estasen hasta la cima norte (2.506 m). Tramo final con trepadas fáciles y patio: no apto si hay vértigo.',
    outback: true,
    waypoints: [
      { lat: 42.2453, lng: 1.71622, name: 'Refugi Lluís Estasen' },
      { lat: 42.23994, lng: 1.70293, name: 'Pollegó Superior' },
    ],
  },
  {
    id: 'montserrat-sant-jeroni', features: ['cima', 'mirador', 'patrimonio'], access: { mode: 'car', text: 'En coche hasta los aparcamientos del monasterio (de pago). También se llega en cremallera desde Monistrol o en el aeri.', parking: { lat: 41.59502, lng: 1.83952, name: 'Aparcamiento del monasterio' } }, km: 8.3, up: 545, level: 'Moderada', name: 'Montserrat: Sant Jeroni desde el monasterio', region: 'Interior', area: 'Bages',
    summary: 'Subida al punto más alto de Montserrat (1.236 m) entre agujas de conglomerado. Mirador de 360° que llega hasta el Pirineo en días claros.',
    outback: true,
    waypoints: [
      { lat: 41.59336, lng: 1.83748, name: 'Monestir de Montserrat' },
      { lat: 41.60537, lng: 1.8115, name: 'Sant Jeroni' },
    ],
  },
  {
    id: 'puigmal-nuria', features: ['cima', 'mirador', 'alta'], access: { mode: 'train', text: 'En coche hasta Queralbs (o Ribes de Freser) y desde allí cremallera hasta Núria: a Núria no se puede subir en coche.', parking: { lat: 42.35137, lng: 2.16566, name: 'Estación del cremallera de Queralbs' } }, km: 9.0, up: 941, level: 'Difícil', name: 'Puigmal desde Núria', region: 'Pirineo', area: 'Vall de Núria · Ripollès',
    summary: 'Cima de 2.913 m sobre la frontera. Subida constante por prados alpinos desde el santuario, al que se llega en cremallera.',
    outback: true,
    waypoints: [
      { lat: 42.39738, lng: 2.15253, name: 'Santuari de Núria' },
      { lat: 42.38327, lng: 2.11679, name: 'Puigmal' },
    ],
  },
  {
    id: 'cami-vell-nuria', features: ['agua', 'patrimonio', 'bosque'], access: { mode: 'car', text: 'En coche hasta Queralbs (aparcamiento junto a la estación). Se puede volver en el cremallera.', parking: { lat: 42.35137, lng: 2.16566, name: 'Aparcamiento de la estación de Queralbs' } }, km: 7.2, up: 795, level: 'Moderada', name: 'Camino viejo de Queralbs a Núria', region: 'Pirineo', area: 'Gorges del Freser · Ripollès',
    summary: 'Sendero histórico por las gargantas del río Núria, con cascadas y puentes. Se puede volver en el cremallera.',
    outback: false,
    waypoints: [
      { lat: 42.3496, lng: 2.1625, name: 'Queralbs' },
      { lat: 42.39738, lng: 2.15253, name: 'Santuari de Núria' },
    ],
  },
  {
    id: 'turo-home', features: ['cima', 'bosque', 'mirador', 'lagos'], access: { mode: 'car', text: 'En coche hasta Santa Fe del Montseny por la BV-5114. Aparcamiento limitado en fines de semana.' }, km: 7.9, up: 567, level: 'Moderada', name: "Turó de l'Home desde Santa Fe", region: 'Interior', area: 'Montseny',
    summary: 'El techo del Montseny (1.706 m), entre hayedos y abetos. Una de las excursiones con más ambiente de montaña cerca de Barcelona.',
    outback: true,
    waypoints: [
      { lat: 41.77304, lng: 2.46351, name: 'Santa Fe del Montseny' },
      { lat: 41.77649, lng: 2.43482, name: "Turó de l'Home" },
    ],
  },
  {
    id: 'matagalls', features: ['cima', 'mirador'], access: { mode: 'car', text: 'En coche hasta el Coll Formic por la BV-5301 (El Brull – Seva – Montseny).' }, km: 7.6, up: 543, level: 'Moderada', name: 'Matagalls desde Collformic', region: 'Interior', area: 'Montseny · Osona',
    summary: 'Cresta herbosa y muy panorámica hasta la cruz del Matagalls (1.697 m). Sencilla y perfecta para iniciarse.',
    outback: true,
    waypoints: [
      { lat: 41.80111, lng: 2.34754, name: 'Collformic' },
      { lat: 41.8088, lng: 2.38272, name: 'Matagalls' },
    ],
  },
  {
    id: 'la-mola', features: ['cima', 'patrimonio', 'mirador'], access: { mode: 'car', text: 'En coche hasta el aparcamiento de Can Robert, en la carretera de Matadepera a Talamanca.' }, km: 3.7, up: 444, level: 'Moderada', name: 'La Mola desde Can Robert', region: 'Interior', area: 'Sant Llorenç del Munt · Vallès',
    summary: 'Clásico del Vallès hasta el monasterio románico de Sant Llorenç (1.104 m), entre roquedos y la Canal del Llor.',
    outback: true,
    waypoints: [
      { lat: 41.63334, lng: 2.00456, name: 'Can Robert' },
      { lat: 41.64129, lng: 2.01792, name: 'La Mola' },
    ],
  },
  {
    id: 'mont-rebei', features: ['agua', 'mirador'], access: { mode: 'car', text: 'En coche hasta el aparcamiento de La Masieta (Pallars Jussà). En temporada alta hay que reservar plaza.' }, km: 5.9, up: 154, level: 'Fácil', name: 'Congost de Mont-rebei', region: 'Prepirineo', area: 'Montsec · Pallars Jussà',
    summary: 'Desfiladero espectacular del Noguera Ribagorçana, con un camino excavado en la pared y pasarelas colgantes. Hay que reservar aparcamiento en temporada alta.',
    outback: true,
    waypoints: [
      { lat: 42.09653, lng: 0.69714, name: 'La Masieta' },
      { lat: 42.07977, lng: 0.6821, name: 'Congost de Mont-rebei' },
    ],
  },
  {
    id: 'cami-ronda-palafrugell', features: ['playa', 'mirador', 'patrimonio'], access: { mode: 'car', text: 'En coche hasta Calella de Palafrugell (zona azul en verano). Vuelta a pie por el mismo camino o en taxi.' }, km: 6.2, up: 218, level: 'Fácil', name: 'Camí de Ronda: Calella – Llafranc – Tamariu', region: 'Costa', area: 'Costa Brava · Baix Empordà',
    summary: 'Sendero litoral entre calas, pinos y el faro de Sant Sebastià. Fácil y con sitios para bañarse.',
    outback: false,
    waypoints: [
      { lat: 41.88972, lng: 3.18059, name: 'Calella de Palafrugell' },
      { lat: 41.89705, lng: 3.19376, name: 'Llafranc' },
      { lat: 41.92037, lng: 3.20685, name: 'Tamariu' },
    ],
  },
  {
    id: 'sant-maurici-amitges', features: ['lagos', 'refugio', 'bosque', 'alta'], access: { mode: 'taxi', text: 'En coche hasta el aparcamiento de Prat de Pierró (Espot); de ahí al lago, taxi 4x4 o 1 h a pie. Dentro del Parque no se puede circular en coche.', parking: { lat: 42.58454, lng: 1.04798, name: 'Aparcamiento de Prat de Pierró' } }, km: 7.1, up: 421, level: 'Moderada', name: 'Estany de Sant Maurici – Refugi d\'Amitges', region: 'Pirineo', area: "Aigüestortes i Estany de Sant Maurici",
    summary: 'Ruta de lagos en el corazón del Parque Nacional, a los pies de los Encantats, pasando por el estany de Ratera.',
    outback: true,
    waypoints: [
      { lat: 42.58213, lng: 1.0028, name: 'Estany de Sant Maurici' },
      { lat: 42.58956, lng: 0.99318, name: 'Estany de Ratera' },
      { lat: 42.59668, lng: 0.9846, name: "Refugi d'Amitges" },
    ],
  },
  {
    id: 'roca-corbatera', features: ['cima', 'mirador'], access: { mode: 'car', text: 'En coche hasta La Morera de Montsant (aparcamiento a la entrada del pueblo).' }, km: 13.3, up: 565, level: 'Moderada', name: 'Roca Corbatera desde La Morera de Montsant', region: 'Interior', area: 'Serra del Montsant · Priorat',
    summary: 'Subida por el Grau de la Grallera a la cima del Montsant (1.163 m), con vistas al Priorat y al mar.',
    outback: true,
    waypoints: [
      { lat: 41.26507, lng: 0.84199, name: 'La Morera de Montsant' },
      { lat: 41.28858, lng: 0.89124, name: 'Roca Corbatera' },
    ],
  },
  {
    id: 'mont-caro', features: ['cima', 'mirador', 'refugio', 'bosque'], access: { mode: 'car', text: 'En coche desde Roquetes por la carretera de Els Ports hasta el Refugi Caro.' }, km: 2.7, up: 347, level: 'Moderada', name: 'Mont Caro desde el Refugi Caro', region: 'Interior', area: 'Els Ports · Baix Ebre',
    summary: 'La cima más alta de Els Ports (1.441 m): paisaje kárstico, pinares y vistas al delta del Ebro.',
    outback: true,
    waypoints: [
      { lat: 40.81022, lng: 0.33776, name: 'Refugi Caro' },
      { lat: 40.80313, lng: 0.34311, name: 'Mont Caro' },
    ],
  },
  {
    id: 'sant-pere-rodes', features: ['patrimonio', 'mirador', 'playa'], access: { mode: 'car', text: 'En coche hasta El Port de la Selva. También se puede subir en coche al monasterio y hacer solo la parte alta.' }, km: 11.2, up: 713, level: 'Moderada', name: 'Sant Pere de Rodes desde El Port de la Selva', region: 'Costa', area: "Cap de Creus · Alt Empordà",
    summary: 'Antiguo camino de peregrinos hasta el monasterio benedictino y el castillo de Sant Salvador de Verdera, sobre el golfo de Roses.',
    outback: true,
    waypoints: [
      { lat: 42.34004, lng: 3.20212, name: 'El Port de la Selva' },
      { lat: 42.32335, lng: 3.16633, name: 'Monestir de Sant Pere de Rodes' },
      { lat: 42.3199, lng: 3.168, name: 'Sant Salvador de Verdera' },
    ],
  },
  {
    id: 'taga', features: ['cima', 'mirador'], access: { mode: 'car', text: 'En coche hasta el Coll de Jou por la pista desde Ogassa.' }, km: 3.3, up: 392, level: 'Moderada', name: 'El Taga desde el Coll de Jou', region: 'Pirineo', area: 'Ogassa · Ripollès',
    summary: 'Cima herbosa de 2.040 m, muy aérea y con vistas a Núria, el Puigmal y el Canigó. Corta y agradecida.',
    outback: true,
    waypoints: [
      { lat: 42.2698, lng: 2.20798, name: 'Coll de Jou' },
      { lat: 42.28058, lng: 2.21021, name: 'Creu del Taga' },
    ],
  },
  {
    id: 'la-mola-circular', km: 4.6, up: 448, level: 'Moderada', features: ['cima', 'patrimonio', 'mirador'],
    access: { mode: 'car', text: 'En coche hasta el aparcamiento de Can Robert, en la carretera de Matadepera a Talamanca.' },
    name: 'La Mola y el Morral del Drac (circular)', region: 'Interior', area: 'Sant Llorenç del Munt · Vallès',
    summary: 'Variante circular de La Mola: subida al monasterio y vuelta por el Morral del Drac, una de las formas rocosas más curiosas del parque.',
    outback: false,
    waypoints: [
      { lat: 41.63334, lng: 2.00456, name: 'Can Robert' },
      { lat: 41.64129, lng: 2.01792, name: 'La Mola' },
      { lat: 41.64576, lng: 2.01509, name: 'Morral del Drac' },
      { lat: 41.63334, lng: 2.00456, name: 'Can Robert' },
    ],
  },
  {
    id: 'montseny-circular', km: 9.7, up: 650, level: 'Moderada', features: ['cima', 'bosque', 'mirador', 'lagos'],
    access: { mode: 'car', text: 'En coche hasta Santa Fe del Montseny por la BV-5114. Aparcamiento limitado en fines de semana.' },
    name: "Turó de l'Home y Les Agudes (circular)", region: 'Interior', area: 'Montseny',
    summary: 'Las dos cimas más altas del Montseny en una vuelta circular desde Santa Fe, entre hayedos, abetos y la cresta que las une.',
    outback: false,
    waypoints: [
      { lat: 41.77304, lng: 2.46351, name: 'Santa Fe del Montseny' },
      { lat: 41.77649, lng: 2.43482, name: "Turó de l'Home" },
      { lat: 41.78932, lng: 2.44395, name: 'Les Agudes' },
      { lat: 41.77304, lng: 2.46351, name: 'Santa Fe del Montseny' },
    ],
  },
  {
    id: 'cap-creus-circular', km: 13.9, up: 401, level: 'Moderada', features: ['playa', 'mirador', 'patrimonio'],
    access: { mode: 'car', text: 'En coche hasta Cadaqués (aparcamientos de pago a la entrada del pueblo).' },
    name: 'Cadaqués – Cap de Creus – Portlligat (circular)', region: 'Costa', area: 'Cap de Creus · Alt Empordà',
    summary: 'Paisaje mineral junto al mar hasta el faro del punto más oriental de la península, pasando por Portlligat.',
    outback: false,
    waypoints: [
      { lat: 42.28935, lng: 3.27522, name: 'Cadaqués' },
      { lat: 42.29405, lng: 3.28636, name: 'Portlligat' },
      { lat: 42.31891, lng: 3.31592, name: 'Far del Cap de Creus' },
      { lat: 42.28935, lng: 3.27522, name: 'Cadaqués' },
    ],
  },
];

/** Puntos de paso completos (añade el regreso si es ida y vuelta). */
export function catalogWaypoints(r) {
  const w = r.waypoints.map((p) => ({ ...p }));
  if (r.outback) w.push(...r.waypoints.slice(0, -1).reverse().map((p) => ({ ...p })));
  return w;
}
