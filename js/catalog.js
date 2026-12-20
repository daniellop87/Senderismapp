// Catálogo de rutas clásicas de Cataluña.
// Textos propios; coordenadas de OpenStreetMap (Nominatim). El trazado no se guarda:
// la app lo calcula al abrir la ruta por los senderos de OSM con el perfil de senderismo.
// outback: true → ida y vuelta por el mismo camino.
// km / up / level: valores calculados con el propio enrutador de la app (perfil Senderismo).

export const REGIONS = ['Pirineo', 'Prepirineo', 'Interior', 'Costa'];

export const CATALOG = [
  {
    id: 'pica-estats', km: 15.6, up: 1389, level: 'Difícil', name: "Pica d'Estats desde el Pla de Boet", region: 'Pirineo', area: 'Vall Ferrera · Pallars Sobirà',
    summary: 'El techo de Cataluña (3.143 m). Larga subida por la Vall Ferrera pasando por el refugio y los lagos de Sotllo. Alta montaña: solo con buen tiempo y en verano.',
    outback: true,
    waypoints: [
      { lat: 42.61739, lng: 1.38976, name: 'Pla de Boet' },
      { lat: 42.62512, lng: 1.38794, name: 'Refugi de Vallferrera' },
      { lat: 42.66695, lng: 1.3979, name: "Pica d'Estats" },
    ],
  },
  {
    id: 'pedraforca', km: 6.2, up: 823, level: 'Moderada', name: 'Pedraforca: Pollegó Superior', region: 'Prepirineo', area: 'Saldes · Berguedà',
    summary: 'La montaña más emblemática de Cataluña. Desde el refugio Lluís Estasen hasta la cima norte (2.506 m). Tramo final con trepadas fáciles y patio: no apto si hay vértigo.',
    outback: true,
    waypoints: [
      { lat: 42.2453, lng: 1.71622, name: 'Refugi Lluís Estasen' },
      { lat: 42.23994, lng: 1.70293, name: 'Pollegó Superior' },
    ],
  },
  {
    id: 'montserrat-sant-jeroni', km: 8.3, up: 545, level: 'Moderada', name: 'Montserrat: Sant Jeroni desde el monasterio', region: 'Interior', area: 'Bages',
    summary: 'Subida al punto más alto de Montserrat (1.236 m) entre agujas de conglomerado. Mirador de 360° que llega hasta el Pirineo en días claros.',
    outback: true,
    waypoints: [
      { lat: 41.59336, lng: 1.83748, name: 'Monestir de Montserrat' },
      { lat: 41.60537, lng: 1.8115, name: 'Sant Jeroni' },
    ],
  },
  {
    id: 'puigmal-nuria', km: 9.0, up: 941, level: 'Moderada', name: 'Puigmal desde Núria', region: 'Pirineo', area: 'Vall de Núria · Ripollès',
    summary: 'Cima de 2.913 m sobre la frontera. Subida constante por prados alpinos desde el santuario, al que se llega en cremallera.',
    outback: true,
    waypoints: [
      { lat: 42.39738, lng: 2.15253, name: 'Santuari de Núria' },
      { lat: 42.38327, lng: 2.11679, name: 'Puigmal' },
    ],
  },
  {
    id: 'cami-vell-nuria', km: 7.2, up: 795, level: 'Moderada', name: 'Camino viejo de Queralbs a Núria', region: 'Pirineo', area: 'Gorges del Freser · Ripollès',
    summary: 'Sendero histórico por las gargantas del río Núria, con cascadas y puentes. Se puede volver en el cremallera.',
    outback: false,
    waypoints: [
      { lat: 42.3496, lng: 2.1625, name: 'Queralbs' },
      { lat: 42.39738, lng: 2.15253, name: 'Santuari de Núria' },
    ],
  },
  {
    id: 'turo-home', km: 7.9, up: 567, level: 'Moderada', name: "Turó de l'Home desde Santa Fe", region: 'Interior', area: 'Montseny',
    summary: 'El techo del Montseny (1.706 m), entre hayedos y abetos. Una de las excursiones con más ambiente de montaña cerca de Barcelona.',
    outback: true,
    waypoints: [
      { lat: 41.77304, lng: 2.46351, name: 'Santa Fe del Montseny' },
      { lat: 41.77649, lng: 2.43482, name: "Turó de l'Home" },
    ],
  },
  {
    id: 'matagalls', km: 7.6, up: 543, level: 'Moderada', name: 'Matagalls desde Collformic', region: 'Interior', area: 'Montseny · Osona',
    summary: 'Cresta herbosa y muy panorámica hasta la cruz del Matagalls (1.697 m). Sencilla y perfecta para iniciarse.',
    outback: true,
    waypoints: [
      { lat: 41.80111, lng: 2.34754, name: 'Collformic' },
      { lat: 41.8088, lng: 2.38272, name: 'Matagalls' },
    ],
  },
  {
    id: 'la-mola', km: 3.7, up: 444, level: 'Fácil', name: 'La Mola desde Can Robert', region: 'Interior', area: 'Sant Llorenç del Munt · Vallès',
    summary: 'Clásico del Vallès hasta el monasterio románico de Sant Llorenç (1.104 m), entre roquedos y la Canal del Llor.',
    outback: true,
    waypoints: [
      { lat: 41.63334, lng: 2.00456, name: 'Can Robert' },
      { lat: 41.64129, lng: 2.01792, name: 'La Mola' },
    ],
  },
  {
    id: 'mont-rebei', km: 5.9, up: 154, level: 'Fácil', name: 'Congost de Mont-rebei', region: 'Prepirineo', area: 'Montsec · Pallars Jussà',
    summary: 'Desfiladero espectacular del Noguera Ribagorçana, con un camino excavado en la pared y pasarelas colgantes. Hay que reservar aparcamiento en temporada alta.',
    outback: true,
    waypoints: [
      { lat: 42.09653, lng: 0.69714, name: 'La Masieta' },
      { lat: 42.07977, lng: 0.6821, name: 'Congost de Mont-rebei' },
    ],
  },
  {
    id: 'cami-ronda-palafrugell', km: 6.2, up: 218, level: 'Fácil', name: 'Camí de Ronda: Calella – Llafranc – Tamariu', region: 'Costa', area: 'Costa Brava · Baix Empordà',
    summary: 'Sendero litoral entre calas, pinos y el faro de Sant Sebastià. Fácil y con sitios para bañarse.',
    outback: false,
    waypoints: [
      { lat: 41.88972, lng: 3.18059, name: 'Calella de Palafrugell' },
      { lat: 41.89705, lng: 3.19376, name: 'Llafranc' },
      { lat: 41.92037, lng: 3.20685, name: 'Tamariu' },
    ],
  },
  {
    id: 'sant-maurici-amitges', km: 7.1, up: 421, level: 'Moderada', name: 'Estany de Sant Maurici – Refugi d\'Amitges', region: 'Pirineo', area: "Aigüestortes i Estany de Sant Maurici",
    summary: 'Ruta de lagos en el corazón del Parque Nacional, a los pies de los Encantats, pasando por el estany de Ratera.',
    outback: true,
    waypoints: [
      { lat: 42.58213, lng: 1.0028, name: 'Estany de Sant Maurici' },
      { lat: 42.58956, lng: 0.99318, name: 'Estany de Ratera' },
      { lat: 42.59668, lng: 0.9846, name: "Refugi d'Amitges" },
    ],
  },
  {
    id: 'roca-corbatera', km: 13.3, up: 565, level: 'Moderada', name: 'Roca Corbatera desde La Morera de Montsant', region: 'Interior', area: 'Serra del Montsant · Priorat',
    summary: 'Subida por el Grau de la Grallera a la cima del Montsant (1.163 m), con vistas al Priorat y al mar.',
    outback: true,
    waypoints: [
      { lat: 41.26507, lng: 0.84199, name: 'La Morera de Montsant' },
      { lat: 41.28858, lng: 0.89124, name: 'Roca Corbatera' },
    ],
  },
  {
    id: 'mont-caro', km: 2.7, up: 347, level: 'Fácil', name: 'Mont Caro desde el Refugi Caro', region: 'Interior', area: 'Els Ports · Baix Ebre',
    summary: 'La cima más alta de Els Ports (1.441 m): paisaje kárstico, pinares y vistas al delta del Ebro.',
    outback: true,
    waypoints: [
      { lat: 40.81022, lng: 0.33776, name: 'Refugi Caro' },
      { lat: 40.80313, lng: 0.34311, name: 'Mont Caro' },
    ],
  },
  {
    id: 'sant-pere-rodes', km: 11.2, up: 713, level: 'Moderada', name: 'Sant Pere de Rodes desde El Port de la Selva', region: 'Costa', area: "Cap de Creus · Alt Empordà",
    summary: 'Antiguo camino de peregrinos hasta el monasterio benedictino y el castillo de Sant Salvador de Verdera, sobre el golfo de Roses.',
    outback: true,
    waypoints: [
      { lat: 42.34004, lng: 3.20212, name: 'El Port de la Selva' },
      { lat: 42.32335, lng: 3.16633, name: 'Monestir de Sant Pere de Rodes' },
      { lat: 42.3199, lng: 3.168, name: 'Sant Salvador de Verdera' },
    ],
  },
  {
    id: 'taga', km: 3.3, up: 392, level: 'Fácil', name: 'El Taga desde el Coll de Jou', region: 'Pirineo', area: 'Ogassa · Ripollès',
    summary: 'Cima herbosa de 2.040 m, muy aérea y con vistas a Núria, el Puigmal y el Canigó. Corta y agradecida.',
    outback: true,
    waypoints: [
      { lat: 42.2698, lng: 2.20798, name: 'Coll de Jou' },
      { lat: 42.28058, lng: 2.21021, name: 'Creu del Taga' },
    ],
  },
];

/** Puntos de paso completos (añade el regreso si es ida y vuelta). */
export function catalogWaypoints(r) {
  const w = r.waypoints.map((p) => ({ ...p }));
  if (r.outback) w.push(...r.waypoints.slice(0, -1).reverse().map((p) => ({ ...p })));
  return w;
}
