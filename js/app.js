// Senderismapp: planificador, navegador y grabador de rutas de senderismo
import { SPORTS, sportById, sportIcon, routeSegment, WAYTYPES, SURFACES, SAC, fillElevation } from './router.js';
import { buildTrack, finalizeTrack, computeStats, nearestIndex, ascentDescent, routeShape, SHAPES } from './track.js';
import { ElevationProfile, gradeColor } from './profile.js';
import { toGPX, parseGPX } from './gpx.js';
import * as store from './storage.js';
import { searchPlaces, reverseName, routeWeather, poisAlongRoute, dailyForecast, POI_TYPES } from './services.js';
import * as photos from './photos.js';
import { driveRoute, currentPosition } from './access.js';
import { downloadTiles, cacheInfo, clearTiles } from './offline.js';
import { Recorder } from './recorder.js';
import { CATALOG, REGIONS, FEATURES, ACCESS, catalogWaypoints, catalogShape, carTarget } from './catalog.js';
import { CATALOG_TRACKS } from './catalog-tracks.js';
import { decode } from './polyline.js';
import * as osm from './osmroutes.js';
import {
  toast, loading, formatDist, formatDuration, formatElev, debounce, escapeHtml, downloadFile, slugify, projectOnSegment, haversine,
} from './utils.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// ======================================================================
// Mapa y capas
// ======================================================================
const BASES = {
  dark: {
    name: 'Oscuro (CARTO)', url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', subdomains: 'abcd', maxNative: 19,
    attribution: '© <a href="https://carto.com/attributions">CARTO</a> · © OpenStreetMap',
  },
  topo: {
    name: 'Topográfico (OpenTopoMap)', url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', subdomains: 'abc', maxNative: 17,
    attribution: 'Mapa © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA) · © OpenStreetMap',
  },
  osm: {
    name: 'OpenStreetMap', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', subdomains: 'abc', maxNative: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
  cyclosm: {
    name: 'CyclOSM (senderos y pistas)', url: 'https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png', subdomains: 'abc', maxNative: 19,
    attribution: '<a href="https://www.cyclosm.org">CyclOSM</a> · © OpenStreetMap',
  },
  ign: {
    name: 'IGN España (MTN)', url: 'https://www.ign.es/wmts/mapa-raster?layer=MTN&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix={z}&TileCol={x}&TileRow={y}', subdomains: 'a', maxNative: 17,
    attribution: '© <a href="https://www.ign.es">Instituto Geográfico Nacional</a>',
  },
  pnoa: {
    name: 'Ortofoto PNOA (España)', url: 'https://www.ign.es/wmts/pnoa-ma?layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix={z}&TileCol={x}&TileRow={y}', subdomains: 'a', maxNative: 19,
    attribution: 'PNOA © <a href="https://www.ign.es">IGN</a>',
  },
  sat: {
    name: 'Satélite (Esri)', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', subdomains: 'a', maxNative: 18,
    attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics',
  },
};
const OVERLAYS = {
  trails: { name: 'Rutas señalizadas (senderismo)', url: 'https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png', attribution: '<a href="https://waymarkedtrails.org">Waymarked Trails</a>', opacity: 0.8 },
  mtb: { name: 'Rutas BTT señalizadas', url: 'https://tile.waymarkedtrails.org/mtb/{z}/{x}/{y}.png', attribution: '<a href="https://waymarkedtrails.org">Waymarked Trails</a>', opacity: 0.8 },
  hillshade: { name: 'Sombreado del relieve', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}', attribution: 'Relieve © Esri', opacity: 0.35 },
};

const prefs = store.getPrefs();
const map = L.map('map', { zoomControl: true, preferCanvas: true, maxZoom: 19, worldCopyJump: true });
map.zoomControl.setPosition('topright');
L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);
map.setView(prefs.view?.center || [40.8, -3.95], prefs.view?.zoom || 11);

const baseLayers = {};
for (const [k, b] of Object.entries(BASES)) {
  baseLayers[k] = L.tileLayer(b.url, { subdomains: b.subdomains, maxNativeZoom: b.maxNative, maxZoom: 19, attribution: b.attribution, crossOrigin: true });
}
const overlayLayers = {};
for (const [k, o] of Object.entries(OVERLAYS)) {
  overlayLayers[k] = L.tileLayer(o.url, { maxZoom: 19, maxNativeZoom: 17, attribution: o.attribution, opacity: o.opacity, crossOrigin: true });
}
let currentBase = BASES[prefs.base] ? prefs.base : 'topo';
if (prefs.dim) document.body.classList.add('dim-map');
baseLayers[currentBase].addTo(map);
for (const k of prefs.overlays || ['trails']) overlayLayers[k]?.addTo(map);

function renderLayersMenu() {
  const m = $('#layers-menu');
  m.innerHTML = '<h4>Mapa base</h4>' +
    Object.entries(BASES).map(([k, b]) => `<label><input type="radio" name="base" value="${k}" ${k === currentBase ? 'checked' : ''}> ${b.name}</label>`).join('') +
    '<h4>Capas</h4>' +
    Object.entries(OVERLAYS).map(([k, o]) => `<label><input type="checkbox" value="${k}" ${map.hasLayer(overlayLayers[k]) ? 'checked' : ''}> ${o.name}</label>`).join('') +
    `<label><input type="checkbox" id="chk-pois" ${poiLayer && map.hasLayer(poiLayer) ? 'checked' : ''}> Puntos de interés de la ruta</label>` +
    `<h4>Estilo</h4><label><input type="checkbox" id="chk-dim" ${document.body.classList.contains('dim-map') ? 'checked' : ''}> Atenuar mapa (modo noche)</label>`;
  m.querySelectorAll('input[name=base]').forEach((i) => i.addEventListener('change', () => {
    map.removeLayer(baseLayers[currentBase]);
    currentBase = i.value;
    baseLayers[currentBase].addTo(map).bringToBack();
    store.setPrefs({ base: currentBase });
  }));
  m.querySelector('#chk-dim').addEventListener('change', (e) => {
    document.body.classList.toggle('dim-map', e.target.checked);
    store.setPrefs({ dim: e.target.checked });
  });
  m.querySelectorAll('input[type=checkbox]:not(#chk-pois):not(#chk-dim)').forEach((i) => i.addEventListener('change', () => {
    if (i.checked) overlayLayers[i.value].addTo(map); else map.removeLayer(overlayLayers[i.value]);
    store.setPrefs({ overlays: Object.keys(overlayLayers).filter((k) => map.hasLayer(overlayLayers[k])) });
  }));
  m.querySelector('#chk-pois').addEventListener('change', (e) => (e.target.checked ? poiLayer.addTo(map) : map.removeLayer(poiLayer)));
}
$('#btn-layers').addEventListener('click', (e) => {
  e.stopPropagation();
  const m = $('#layers-menu');
  m.hidden = !m.hidden;
  if (!m.hidden) renderLayersMenu();
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#layers-menu')) $('#layers-menu').hidden = true;
  if (!e.target.closest('#search-form')) $('#search-results').hidden = true;
});
map.on('moveend', debounce(() => store.setPrefs({ view: { center: [map.getCenter().lat, map.getCenter().lng], zoom: map.getZoom() } }), 500));

// ======================================================================
// Estado
// ======================================================================
const state = {
  mode: 'plan', // 'plan' (puntos editables) | 'track' (traza fija importada/grabada)
  sport: sportById(prefs.sport).id,
  fitness: prefs.fitness || 1,
  alt: 0,
  waypoints: [], // {lat, lng, name}
  segModes: [], // 'route' | 'free' por cada tramo i -> i+1
  segments: [],
  track: [],
  stats: null,
  colorBy: 'plain',
  savedId: null,
  name: '',
  catalogId: null, // ruta del catálogo abierta (para el texto de acceso y el aparcamiento)
};
let history = [], future = [];
let exploring = false; // pestaña Explorar activa: el mapa muestra rutas en vez de la ruta planificada

const snapshot = () => JSON.stringify({ w: state.waypoints, m: state.segModes });
function pushHistory() {
  history.push(snapshot());
  if (history.length > 100) history.shift();
  future = [];
  updateUndo();
}
function restore(snap) {
  const { w, m } = JSON.parse(snap);
  state.waypoints = w;
  state.segModes = m;
  refreshAll();
}
function undo() {
  if (!history.length) return;
  future.push(snapshot());
  restore(history.pop());
  updateUndo();
}
function redo() {
  if (!future.length) return;
  history.push(snapshot());
  restore(future.pop());
  updateUndo();
}
function updateUndo() {
  $('#btn-undo').disabled = !history.length;
  $('#btn-redo').disabled = !future.length;
}

// ======================================================================
// Deporte / forma física
// ======================================================================
function renderSports() {
  $('#sport-grid').innerHTML = SPORTS.map((s) => `<button class="sport ${s.id === state.sport ? 'active' : ''}" data-sport="${s.id}">${sportIcon(s)}${s.name}</button>`).join('');
}
$('#sport-grid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-sport]');
  if (!b) return;
  state.sport = b.dataset.sport;
  store.setPrefs({ sport: state.sport });
  renderSports();
  if (state.mode === 'plan') recalc(); else recomputeStats();
});
$('#fitness').value = String(state.fitness);
$('#fitness').addEventListener('change', (e) => {
  state.fitness = +e.target.value;
  store.setPrefs({ fitness: state.fitness });
  recomputeStats();
});

// ======================================================================
// Marcadores de puntos de paso
// ======================================================================
const wpLayer = L.layerGroup().addTo(map);
let wpMarkers = [];

function wpIcon(i, n) {
  const cls = i === 0 ? 'start' : i === n - 1 ? 'end' : '';
  const label = i === 0 ? 'A' : i === n - 1 && n > 1 ? 'B' : i;
  return L.divIcon({ className: '', html: `<div class="wp-marker ${cls}">${label}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
}

function renderMarkers() {
  wpLayer.clearLayers();
  const n = state.waypoints.length;
  wpMarkers = state.waypoints.map((w, i) => {
    const m = L.marker([w.lat, w.lng], { icon: wpIcon(i, n), draggable: true, autoPan: true, zIndexOffset: 1000 });
    m.on('dragstart', () => pushHistory());
    m.on('dragend', () => {
      const ll = m.getLatLng();
      Object.assign(state.waypoints[i], { lat: ll.lat, lng: ll.lng, name: null });
      nameWaypoint(i);
      refreshAll();
    });
    m.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      m.bindPopup(wpPopup(i), { offset: [0, -8] }).openPopup();
    });
    m.addTo(wpLayer);
    return m;
  });
}

function wpPopup(i) {
  const div = document.createElement('div');
  const w = state.waypoints[i];
  div.innerHTML = `<b>${escapeHtml(w.name || `Punto ${i + 1}`)}</b><br><span class="small muted">${w.lat.toFixed(5)}, ${w.lng.toFixed(5)}</span>
    <div class="toolbar" style="margin:8px 0 0">
      <button class="btn danger" data-a="del">Eliminar</button>
      ${i < state.waypoints.length - 1 ? `<button class="btn" data-a="free">${state.segModes[i] === 'free' ? 'Seguir caminos' : 'Tramo libre →'}</button>` : ''}
    </div>`;
  div.addEventListener('click', (e) => {
    const a = e.target.dataset.a;
    if (!a) return;
    map.closePopup();
    if (a === 'del') removeWaypoint(i);
    if (a === 'free') toggleSegMode(i);
  });
  return div;
}

async function nameWaypoint(i) {
  const w = state.waypoints[i];
  if (!w || w.name) return;
  const name = await reverseName(w.lat, w.lng);
  if (name && state.waypoints[i] === w) {
    w.name = name;
    renderWaypointList();
  }
}

// ======================================================================
// Lista de puntos
// ======================================================================
function renderWaypointList() {
  const ol = $('#waypoint-list');
  const n = state.waypoints.length;
  $('#wp-empty').hidden = n > 0 || state.mode === 'track';
  if (state.mode === 'track') {
    ol.innerHTML = `<li><span class="num start">⤳</span><span class="name">Traza fija (${escapeHtml(state.name || 'importada')})</span>
      <button class="btn" id="btn-to-plan" title="Convertir en ruta editable">Editar</button></li>`;
    $('#btn-to-plan').onclick = trackToPlan;
    return;
  }
  ol.innerHTML = state.waypoints.map((w, i) => {
    const cls = i === 0 ? 'start' : i === n - 1 ? 'end' : '';
    const label = i === 0 ? 'A' : i === n - 1 ? 'B' : i;
    const seg = i < n - 1 ? `<button class="seg-mode ${state.segModes[i] === 'free' ? 'free' : ''}" data-seg="${i}" title="Modo del tramo hasta el siguiente punto">${state.segModes[i] === 'free' ? '✎ libre' : '🥾 caminos'}</button>` : '';
    return `<li draggable="true" data-i="${i}"><span class="handle">⋮⋮</span><span class="num ${cls}">${label}</span>
      <span class="name" data-zoom="${i}" title="${escapeHtml(w.name || '')}">${escapeHtml(w.name || `${w.lat.toFixed(4)}, ${w.lng.toFixed(4)}`)}</span>
      ${seg}<button class="del" data-del="${i}" title="Eliminar">✕</button></li>`;
  }).join('');
}

$('#waypoint-list').addEventListener('click', (e) => {
  const t = e.target;
  if (t.dataset.del != null) removeWaypoint(+t.dataset.del);
  else if (t.dataset.seg != null) toggleSegMode(+t.dataset.seg);
  else if (t.dataset.zoom != null) {
    const w = state.waypoints[+t.dataset.zoom];
    map.setView([w.lat, w.lng], Math.max(map.getZoom(), 15));
  }
});

// Reordenar arrastrando
let dragFrom = null;
$('#waypoint-list').addEventListener('dragstart', (e) => {
  const li = e.target.closest('li[data-i]');
  if (!li) return;
  dragFrom = +li.dataset.i;
  li.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
});
$('#waypoint-list').addEventListener('dragover', (e) => e.preventDefault());
$('#waypoint-list').addEventListener('drop', (e) => {
  e.preventDefault();
  const li = e.target.closest('li[data-i]');
  if (!li || dragFrom == null) return;
  const to = +li.dataset.i;
  if (to !== dragFrom) {
    pushHistory();
    const [w] = state.waypoints.splice(dragFrom, 1);
    state.waypoints.splice(to, 0, w);
    state.segModes = state.waypoints.slice(1).map(() => 'route');
    refreshAll();
  }
  dragFrom = null;
});
$('#waypoint-list').addEventListener('dragend', () => { dragFrom = null; renderWaypointList(); });

// ======================================================================
// Edición de la ruta
// ======================================================================
function ensurePlanMode() {
  if (state.mode === 'track') {
    if (!confirm('Hay una traza fija cargada. ¿Empezar una ruta nueva?')) return false;
    clearRoute(false);
  }
  return true;
}

function addWaypoint(latlng, index = state.waypoints.length) {
  if (!ensurePlanMode()) return;
  pushHistory();
  state.waypoints.splice(index, 0, { lat: latlng.lat, lng: latlng.lng, name: null });
  if (state.waypoints.length > 1) {
    const prevMode = index > 0 ? state.segModes[index - 1] || 'route' : 'route';
    state.segModes.splice(Math.max(0, index - 1), 0, index > 0 && index < state.waypoints.length - 1 ? prevMode : 'route');
    state.segModes.length = state.waypoints.length - 1;
  }
  nameWaypoint(index);
  refreshAll();
}

function removeWaypoint(i) {
  pushHistory();
  state.waypoints.splice(i, 1);
  state.segModes.splice(Math.min(i, state.segModes.length - 1), 1);
  state.segModes.length = Math.max(0, state.waypoints.length - 1);
  refreshAll();
}

function toggleSegMode(i) {
  pushHistory();
  state.segModes[i] = state.segModes[i] === 'free' ? 'route' : 'free';
  refreshAll();
}

function clearRoute(withHistory = true) {
  if (withHistory && state.waypoints.length) pushHistory();
  Object.assign(state, { mode: 'plan', waypoints: [], segModes: [], segments: [], track: [], stats: null, savedId: null, name: '', catalogId: null, osmRoute: null });
  $('#route-name').value = '';
  clearAccess();
  photos.deletePhotosFor('draft').then(loadPhotos);
  poiLayer.clearLayers();
  $('#poi-list').innerHTML = '';
  refreshAll();
}

$('#btn-undo').onclick = undo;
$('#btn-redo').onclick = redo;
$('#btn-clear').onclick = () => clearRoute();
$('#btn-reverse').onclick = () => {
  if (state.mode === 'track') {
    state.track = finalizeTrack(state.track.reverse().map((p) => ({ ...p })));
    recomputeStats();
    return;
  }
  if (state.waypoints.length < 2) return;
  pushHistory();
  state.waypoints.reverse();
  state.segModes.reverse();
  refreshAll();
};
$('#btn-loop').onclick = () => {
  if (state.mode !== 'plan' || state.waypoints.length < 2) return toast('Añade al menos dos puntos');
  const a = state.waypoints[0];
  addWaypoint({ lat: a.lat, lng: a.lng });
};
$('#btn-outback').onclick = () => {
  if (state.mode !== 'plan' || state.waypoints.length < 2) return toast('Añade al menos dos puntos');
  pushHistory();
  const back = state.waypoints.slice(0, -1).reverse().map((w) => ({ ...w }));
  const backModes = state.segModes.slice().reverse();
  state.waypoints.push(...back);
  state.segModes.push(...backModes);
  refreshAll();
};

map.on('click', (e) => {
  if (pendingPlace) return placePendingPhoto(e.latlng);
  if (exploring) return showNear(e.latlng);
  if (nav.active) return;
  addWaypoint(e.latlng);
});

// ======================================================================
// Cálculo de la ruta (tramo a tramo, con caché: mover un punto solo recalcula sus tramos)
// ======================================================================
let calcCtrl = null;
async function recalc() {
  if (state.mode !== 'plan') return;
  calcCtrl?.abort();
  const ctrl = (calcCtrl = new AbortController());
  const wps = state.waypoints;
  if (wps.length < 2) {
    state.segments = [];
    state.track = [];
    state.stats = null;
    renderRoute();
    return;
  }
  const sport = sportById(state.sport);
  loading(true, 'Calculando ruta por senderos…');
  try {
    const jobs = wps.slice(1).map((b, i) => () => routeSegment(wps[i], b, { profile: sport.profile, alt: state.alt, mode: state.segModes[i] || 'route', signal: ctrl.signal }));
    const results = new Array(jobs.length);
    let next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        const k = next++;
        results[k] = await jobs[k]();
      }
    };
    await Promise.all([worker(), worker()]);
    if (ctrl.signal.aborted) return;
    const errs = results.filter((r) => r.error);
    const notes = results.filter((r) => r.note);
    if (errs.length) toast(errs[0].error, 5000);
    else if (notes.length) toast(notes[0].note, 6000);
    state.segments = results;
    state.track = buildTrack(results);
    recomputeStats();
  } catch (e) {
    if (!ctrl.signal.aborted) {
      console.error(e);
      toast('Error al calcular la ruta: ' + e.message);
    }
  } finally {
    loading(false);
  }
}

function recomputeStats() {
  state.stats = state.track.length > 1 ? computeStats(state.track, sportById(state.sport), state.fitness) : null;
  renderRoute();
  writeHash();
}

function refreshAll() {
  renderMarkers();
  renderWaypointList();
  updateUndo();
  recalc();
  writeHash();
}

// ======================================================================
// Dibujo de la ruta
// ======================================================================
const routeLayer = L.layerGroup().addTo(map);
const selLayer = L.layerGroup().addTo(map);
const hoverMarker = L.marker([0, 0], { icon: L.divIcon({ className: '', html: '<div class="hover-dot"></div>', iconSize: [14, 14], iconAnchor: [7, 7] }), interactive: false, zIndexOffset: 2000 });

const colorFns = {
  plain: () => '#1b4d34',
  waytype: (p) => WAYTYPES[p.waytype]?.color || '#999',
  surface: (p) => SURFACES[p.surface]?.color || '#999',
  sac: (p) => SAC[p.sac]?.color || '#ced4da',
  grade: null, // calculado aparte
};

function renderRoute(full = true) {
  routeLayer.clearLayers();
  selLayer.clearLayers();
  const pts = state.track;
  const has = pts.length > 1;
  if (full) {
    $('#route-summary').hidden = !has;
    $('#alt-box').hidden = !(has && state.mode === 'plan' && state.segModes.some((m) => m !== 'free'));
    $('#profile').hidden = !has;
    profile.setData(has ? pts : []);
  }
  if (!has) return;

  const latlngs = pts.map((p) => [p.lat, p.lon]);
  // Halo blanco y línea de captura de eventos (más ancha, invisible)
  L.polyline(latlngs, { color: state.colorBy === 'plain' ? '#ffffff' : '#0e1a14', weight: 9, opacity: 0.9, interactive: false }).addTo(routeLayer);

  if (state.colorBy === 'plain') {
    L.polyline(latlngs, { color: '#1b4d34', weight: 5, opacity: 1, interactive: false }).addTo(routeLayer);
    // tramos libres en discontinuo
    runs(pts, (p) => (p.waytype === 'free' ? 'free' : 'x')).filter((r) => r.key === 'free')
      .forEach((r) => L.polyline(r.ll, { color: '#fff', weight: 3, dashArray: '6 8', interactive: false }).addTo(routeLayer));
  } else {
    const fn = state.colorBy === 'grade' ? gradeKeyFn(pts) : (p) => colorFns[state.colorBy](p);
    runs(pts, fn).forEach((r) => L.polyline(r.ll, { color: r.key, weight: 5, opacity: 1, interactive: false }).addTo(routeLayer));
  }
  // Flechas de sentido cada ~1/12 de la ruta
  const total = pts[pts.length - 1].dist;
  const stepD = Math.max(300, total / 12);
  for (let d = stepD; d < total - stepD / 2; d += stepD) {
    const i = pts.findIndex((p) => p.dist >= d);
    if (i < 1) continue;
    const a = map.latLngToLayerPoint([pts[i - 1].lat, pts[i - 1].lon]);
    const b = map.latLngToLayerPoint([pts[Math.min(pts.length - 1, i + 1)].lat, pts[Math.min(pts.length - 1, i + 1)].lon]);
    const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    L.marker([pts[i].lat, pts[i].lon], {
      interactive: false,
      icon: L.divIcon({ className: '', html: `<div class="dir-arrow" style="transform:rotate(${ang}deg)">➤</div>`, iconSize: [12, 12], iconAnchor: [6, 6] }),
    }).addTo(routeLayer);
  }

  // Conectores discontinuos entre cada punto marcado y donde la ruta entra en el camino
  if (state.mode === 'plan') {
    state.segments.forEach((seg, i) => {
      if (!seg || seg.free) return;
      const a = state.waypoints[i], b = state.waypoints[i + 1], f = seg.points[0], l = seg.points[seg.points.length - 1];
      if (!a || !b) return;
      for (const [w, p] of [[a, f], [b, l]]) {
        if (haversine([w.lat, w.lng], [p.lat, p.lon]) > 8) {
          L.polyline([[w.lat, w.lng], [p.lat, p.lon]], { color: '#1b4d34', weight: 2, dashArray: '3 6', opacity: 0.9, interactive: false }).addTo(routeLayer);
        }
      }
    });
  }
  const hit = L.polyline(latlngs, { color: '#000', weight: 22, opacity: 0, className: 'route-hit' }).addTo(routeLayer);
  hit.on('mousemove', (e) => {
    const { index } = nearestIndex(pts, e.latlng.lat, e.latlng.lng);
    showHover(index);
    profile.setHover(index);
  });
  hit.on('mouseout', () => { hideHover(); profile.setHover(null); });
  hit.on('mousedown', (e) => startLineDrag(e));
  hit.on('click', (e) => {
    L.DomEvent.stopPropagation(e);
    if (state.mode !== 'plan' || nav.active) return;
    if (lineDragMoved) return;
    insertOnRoute(e.latlng);
  });

  if (full) renderSummary();
}

function gradeKeyFn(pts) {
  // pendiente media de ventanas de ~100 m
  const cols = new Array(pts.length);
  let j = 0;
  for (let i = 0; i < pts.length; i++) {
    while (j < pts.length - 1 && pts[j].dist < pts[i].dist + 100) j++;
    const a = Math.max(0, i - 1);
    cols[i] = gradeColor((pts[j].eleS - pts[a].eleS) / ((pts[j].dist - pts[a].dist) || 1));
  }
  return (p, i) => cols[i];
}

/** Agrupa puntos consecutivos con la misma clave en polilíneas. */
function runs(pts, keyFn) {
  const out = [];
  let cur = null;
  pts.forEach((p, i) => {
    const k = keyFn(p, i);
    if (!cur || cur.key !== k) {
      if (cur) cur.ll.push([p.lat, p.lon]);
      cur = { key: k, ll: [] };
      out.push(cur);
    }
    cur.ll.push([p.lat, p.lon]);
  });
  return out;
}

function insertOnRoute(latlng) {
  const { index } = nearestIndex(state.track, latlng.lat, latlng.lng);
  const seg = state.track[index]?.seg ?? state.waypoints.length - 2;
  addWaypoint(latlng, seg + 1);
}

// Arrastrar la línea para crear un punto intermedio (como en Komoot)
let lineDragMoved = false;
function startLineDrag(e) {
  if (state.mode !== 'plan' || nav.active || e.originalEvent.button !== 0) return;
  lineDragMoved = false;
  const startPt = e.containerPoint;
  const { index } = nearestIndex(state.track, e.latlng.lat, e.latlng.lng);
  const seg = state.track[index]?.seg ?? 0;
  let ghost = null;
  map.dragging.disable();
  const move = (ev) => {
    if (!lineDragMoved && ev.containerPoint.distanceTo(startPt) < 6) return;
    lineDragMoved = true;
    if (!ghost) ghost = L.marker(ev.latlng, { icon: wpIcon(1, 3), interactive: false }).addTo(map);
    ghost.setLatLng(ev.latlng);
  };
  const up = (ev) => {
    map.off('mousemove', move);
    map.off('mouseup', up);
    map.dragging.enable();
    if (ghost) {
      map.removeLayer(ghost);
      addWaypoint(ev.latlng, seg + 1);
    }
    setTimeout(() => (lineDragMoved = false), 50);
  };
  map.on('mousemove', move);
  map.on('mouseup', up);
}

function showHover(i) {
  const p = state.track[i];
  if (!p) return hideHover();
  hoverMarker.setLatLng([p.lat, p.lon]);
  if (!map.hasLayer(hoverMarker)) hoverMarker.addTo(map);
}
function hideHover() {
  if (map.hasLayer(hoverMarker)) map.removeLayer(hoverMarker);
}

map.on('zoomend', () => { if (state.track.length > 1) renderRoute(false); });

// ======================================================================
// Resumen
// ======================================================================
function renderSummary() {
  const s = state.stats;
  if (!s) return;
  $('#st-dist').textContent = formatDist(s.distance);
  $('#st-time').textContent = formatDuration(s.time);
  $('#st-up').textContent = formatElev(s.up);
  $('#st-down').textContent = formatElev(s.down);
  $('#st-max').textContent = formatElev(s.max);
  $('#st-min').textContent = formatElev(s.min);
  const shape = routeShape(state.track);
  state.shape = shape?.type || null;
  $('#shape').innerHTML = shape ? `<span class="shape-badge ${shape.type}">${shapeIcon(shape.type)}${SHAPES[shape.type].label}</span><span class="small muted">${SHAPES[shape.type].text}${shape.type === 'lineal' ? ` El final está a ${formatDist(shape.gap)} del inicio.` : ''}</span>` : '';
  renderAccessNote();
  renderPhotos();
  const d = s.difficulty;
  $('#difficulty').className = `difficulty ${d.level}`;
  $('#difficulty').innerHTML = `<b>${d.label}</b><span>${d.text}</span>`;

  renderBreakdown('waytype', WAYTYPES, s.breakdown.waytype, s.distance);
  renderBreakdown('surface', SURFACES, s.breakdown.surface, s.distance);
  // Trazas importadas o de OSM no traen tipo de vía: no mostrar un desglose vacío
  for (const k of ['waytype', 'surface']) $(`#bar-${k}`).closest('.breakdown').hidden = Object.keys(s.breakdown[k]).every((x) => x === 'unknown');
  const src = state.osmRoute;
  $('#route-source').hidden = !src;
  if (src) $('#route-source').innerHTML = `Ruta señalizada <b>${escapeHtml(src.ref || '')}</b> · ${escapeHtml(src.netLabel)} · datos de OpenStreetMap${src.from && src.to ? `<br>${escapeHtml(src.from)} → ${escapeHtml(src.to)}` : ''}`;
  const hasSac = Object.keys(s.breakdown.sac).some((k) => k !== 'none');
  $('#sac-box').hidden = !hasSac;
  if (hasSac) renderBreakdown('sac', SAC, s.breakdown.sac, s.distance);

  $$('.colorby-row .chip').forEach((c) => c.classList.toggle('active', c.dataset.colorby === state.colorBy));
  $$('#alt-box .chip').forEach((c) => c.classList.toggle('active', +c.dataset.alt === state.alt));
  $('#profile-info').textContent = '';
  if (!$('#weather-date').value) {
    const t = new Date();
    t.setDate(t.getDate() + (t.getHours() >= 15 ? 1 : 0));
    t.setHours(t.getHours() >= 15 ? 9 : Math.max(t.getHours() + 1, 8), 0, 0, 0);
    $('#weather-date').value = toLocalInput(t);
  }
  loadWeather();
}

function renderBreakdown(key, defs, data, total) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  $(`#bar-${key}`).innerHTML = entries.map(([k, v]) => `<span style="width:${(v / total) * 100}%;background:${defs[k]?.color || '#ccc'}" title="${defs[k]?.label || k}"></span>`).join('');
  $(`#legend-${key}`).innerHTML = entries.map(([k, v]) => `<li data-key="${key}" data-val="${k}"><span class="sw" style="background:${defs[k]?.color || '#ccc'}"></span>${defs[k]?.label || k}<span class="pct">${formatDist(v)}</span></li>`).join('');
}

// Resaltar una categoría en el perfil y el mapa al pasar por la leyenda
$('#route-summary').addEventListener('mouseover', (e) => {
  const li = e.target.closest('.legend li');
  if (!li) return;
  const defs = { waytype: WAYTYPES, surface: SURFACES, sac: SAC }[li.dataset.key];
  const color = defs[li.dataset.val]?.color || '#e8590c';
  profile.setHighlight({ key: li.dataset.key, value: li.dataset.val, color });
  selLayer.clearLayers();
  runs(state.track, (p) => (p[li.dataset.key] === li.dataset.val ? 'y' : 'n')).filter((r) => r.key === 'y')
    .forEach((r) => L.polyline(r.ll, { color: '#ffffff', weight: 12, opacity: 0.6, interactive: false }).addTo(selLayer));
});
$('#route-summary').addEventListener('mouseout', (e) => {
  if (!e.target.closest('.legend li')) return;
  profile.setHighlight(null);
  selLayer.clearLayers();
});
$('#route-summary').addEventListener('click', (e) => {
  const b = e.target.closest('[data-colorby]');
  if (b) {
    state.colorBy = b.dataset.colorby;
    renderRoute(false);
    $$('.colorby-row .chip').forEach((c) => c.classList.toggle('active', c.dataset.colorby === state.colorBy));
  }
});
$('#alt-box').addEventListener('click', (e) => {
  const b = e.target.closest('[data-alt]');
  if (!b) return;
  state.alt = +b.dataset.alt;
  recalc();
});

// ======================================================================
// Perfil de elevación
// ======================================================================
const profile = new ElevationProfile($('#profile-canvas'), $('#profile-info'), {
  onHover: (i) => (i == null ? hideHover() : showHover(i)),
  onSelect: (sel) => {
    selLayer.clearLayers();
    if (!sel) return;
    const ll = state.track.slice(sel.a, sel.b + 1).map((p) => [p.lat, p.lon]);
    const pl = L.polyline(ll, { color: '#3d8560', weight: 11, opacity: 0.45, interactive: false }).addTo(selLayer);
    map.fitBounds(pl.getBounds(), { padding: [60, 60], maxZoom: 16 });
  },
});
$('#btn-profile-toggle').onclick = () => {
  const p = $('#profile');
  p.classList.toggle('collapsed');
  $('#btn-profile-toggle').style.transform = p.classList.contains('collapsed') ? 'rotate(180deg)' : '';
  setTimeout(() => profile.draw(), 250);
};

// ======================================================================
// Búsqueda
// ======================================================================
let searchResults = [], searchSel = -1;
const doSearch = debounce(async (q) => {
  if (q.length < 3) { $('#search-results').hidden = true; return; }
  try {
    searchResults = await searchPlaces(q, map.getBounds());
    searchSel = -1;
    renderSearch();
  } catch {
    toast('No se pudo buscar el lugar');
  }
}, 450);
function renderSearch() {
  const ul = $('#search-results');
  ul.hidden = !searchResults.length;
  ul.innerHTML = searchResults.map((r, i) => `<li data-i="${i}" class="${i === searchSel ? 'sel' : ''}">${escapeHtml(r.name)}<small>${escapeHtml(r.detail)}</small></li>`).join('');
}
function pickSearch(i) {
  const r = searchResults[i];
  if (!r) return;
  $('#search-results').hidden = true;
  $('#search-input').blur();
  if (r.bbox) map.fitBounds([[r.bbox[0], r.bbox[2]], [r.bbox[1], r.bbox[3]]], { maxZoom: 15 });
  else map.setView([r.lat, r.lng], 15);
  const m = L.marker([r.lat, r.lng]).addTo(map);
  const div = document.createElement('div');
  div.innerHTML = `<b>${escapeHtml(r.name)}</b><div class="toolbar" style="margin:8px 0 0"><button class="btn primary">Añadir a la ruta</button></div>`;
  div.querySelector('button').onclick = () => {
    map.removeLayer(m);
    addWaypoint({ lat: r.lat, lng: r.lng });
    state.waypoints[state.waypoints.length - 1].name = r.name;
    renderWaypointList();
  };
  m.bindPopup(div).openPopup();
  m.on('popupclose', () => setTimeout(() => map.removeLayer(m), 100));
}
$('#search-input').addEventListener('input', (e) => doSearch(e.target.value.trim()));
$('#search-input').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { searchSel = Math.min(searchResults.length - 1, searchSel + 1); renderSearch(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { searchSel = Math.max(0, searchSel - 1); renderSearch(); e.preventDefault(); }
});
$('#search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  pickSearch(Math.max(0, searchSel));
});
$('#search-results').addEventListener('click', (e) => {
  const li = e.target.closest('li');
  if (li) pickSearch(+li.dataset.i);
});

// ======================================================================
// Posición del usuario
// ======================================================================
const meMarker = L.marker([0, 0], { icon: L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, zIndexOffset: 3000 });
const meAcc = L.circle([0, 0], { radius: 1, color: '#3d8560', weight: 1, fillOpacity: 0.1, interactive: false });
let lastFix = null, locating = false;

const recorder = new Recorder({
  onPosition: (fix) => {
    lastFix = fix;
    meMarker.setLatLng([fix.lat, fix.lon]);
    meAcc.setLatLng([fix.lat, fix.lon]).setRadius(fix.accuracy || 1);
    if (!map.hasLayer(meMarker)) { meMarker.addTo(map); meAcc.addTo(map); }
    if (locating) { map.setView([fix.lat, fix.lon], Math.max(map.getZoom(), 15)); locating = false; }
    if (nav.active) navUpdate(fix);
    $('#rec-alt').textContent = formatElev(fix.ele);
    $('#rec-acc').textContent = fix.accuracy ? `±${Math.round(fix.accuracy)} m` : '–';
  },
  onUpdate: (s) => renderRecording(s),
  onError: (msg) => toast(msg, 4000),
});

$('#btn-locate').onclick = () => {
  locating = true;
  if (lastFix) map.setView([lastFix.lat, lastFix.lon], Math.max(map.getZoom(), 15));
  if (recorder.watchId == null) {
    recorder.watch();
    $('#btn-locate').classList.add('active');
  } else if (!lastFix) toast('Buscando señal GPS…');
};

// ======================================================================
// Navegación siguiendo la ruta
// ======================================================================
const nav = { active: false, follow: true, lastIdx: 0, offAlerted: false };

function startNav() {
  if (state.track.length < 2) return toast('Primero crea o carga una ruta');
  nav.active = true;
  nav.lastIdx = 0;
  nav.follow = true;
  nav.arrived = false;
  nav.offAlerted = false;
  $('#nav-hud').hidden = false;
  $('#map').classList.add('nav-mode');
  document.body.classList.add('panel-hidden');
  setTimeout(() => { map.invalidateSize(); profile.draw(); }, 300);
  recorder.watch();
  recorder.lockScreen();
  $('#btn-locate').classList.add('active');
  $('#btn-nav-follow').textContent = 'Seguir: Sí';
  if (lastFix) navUpdate(lastFix); else toast('Buscando señal GPS…');
}
function stopNav() {
  nav.active = false;
  $('#nav-hud').hidden = true;
  $('#map').classList.remove('nav-mode');
  recorder.unwatch();
  if (recorder.state !== 'recording') recorder.releaseLock();
}
function navUpdate(fix) {
  const pts = state.track;
  // Buscar cerca del último índice (rápido) y, si estamos lejos, en toda la ruta
  let r = nearestIndex(pts, fix.lat, fix.lon, nav.lastIdx - 50, nav.lastIdx + 400);
  if (r.dist > 80) r = nearestIndex(pts, fix.lat, fix.lon);
  let i = r.index, off = r.dist;
  // Proyección precisa sobre el segmento
  if (i < pts.length - 1) {
    const pr = projectOnSegment([fix.lat, fix.lon], [pts[i].lat, pts[i].lon], [pts[i + 1].lat, pts[i + 1].lon]);
    if (pr.dist < off) off = pr.dist;
  }
  nav.lastIdx = i;
  const last = pts[pts.length - 1];
  const left = last.dist - pts[i].dist;
  const tLeft = (last.time ?? 0) - (pts[i].time ?? 0);
  const { up } = ascentDescent(pts, i, pts.length - 1);
  $('#nav-left').textContent = formatDist(left);
  $('#nav-eta').textContent = new Date(Date.now() + tLeft * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  $('#nav-upleft').textContent = formatElev(up);
  $('#nav-off').textContent = off > 25 ? formatDist(off) : 'En ruta';
  $('#nav-off').classList.toggle('warn', off > 50);
  if (off > 50 && !nav.offAlerted) {
    nav.offAlerted = true;
    navigator.vibrate?.([300, 150, 300]);
    toast(`⚠ Te has salido de la ruta (${formatDist(off)})`, 5000);
  } else if (off < 30) nav.offAlerted = false;
  if (left < 30 && !nav.arrived) {
    nav.arrived = true;
    toast('🏁 ¡Has llegado al destino!', 6000);
    navigator.vibrate?.([200, 100, 200, 100, 400]);
  }
  profile.setHover(i);
  if (nav.follow) map.setView([fix.lat, fix.lon], Math.max(map.getZoom(), 16), { animate: true });
}
$('#btn-navigate').onclick = startNav;
$('#btn-nav-stop').onclick = stopNav;
$('#btn-nav-follow').onclick = () => {
  nav.follow = !nav.follow;
  $('#btn-nav-follow').textContent = `Seguir: ${nav.follow ? 'Sí' : 'No'}`;
};
$('#btn-nav-rec').onclick = () => {
  if (recorder.state === 'recording') { recorder.pause(); } else recorder.start();
};
map.on('dragstart', () => {
  if (nav.active && nav.follow) {
    nav.follow = false;
    $('#btn-nav-follow').textContent = 'Seguir: No';
  }
});

// ======================================================================
// Grabación
// ======================================================================
const recLayer = L.polyline([], { color: '#3d8560', weight: 5, opacity: 0.95, interactive: false }).addTo(map);

function renderRecording(s) {
  $('#rec-dist').textContent = formatDist(s.dist);
  $('#rec-time').textContent = formatDuration(s.duration / 1000, true);
  $('#rec-up').textContent = formatElev(s.up);
  const hours = s.duration / 3600000;
  $('#rec-speed').textContent = hours > 0.01 ? `${(s.dist / 1000 / hours).toFixed(1).replace('.', ',')} km/h` : '–';
  $('#btn-rec-start').disabled = s.state === 'recording';
  $('#btn-rec-start span').textContent = s.state === 'paused' ? 'Continuar' : 'Iniciar grabación';
  $('#btn-rec-pause').disabled = s.state !== 'recording';
  $('#btn-rec-stop').disabled = s.state === 'idle';
  $('#btn-nav-rec span').textContent = s.state === 'recording' ? 'Pausar' : 'Grabar';
  $('#rec-status').textContent = { idle: '', recording: '● Grabando…', paused: 'En pausa' }[s.state];
  recLayer.setLatLngs(s.points.map((p) => [p.lat, p.lon]));
}

$('#btn-rec-start').onclick = () => {
  recorder.start();
  toast('Grabación iniciada');
};
$('#btn-rec-pause').onclick = () => recorder.pause();
$('#btn-rec-stop').onclick = () => {
  if (!confirm('¿Terminar la grabación?')) return;
  const r = recorder.stop();
  recLayer.setLatLngs([]);
  if (r.points.length < 2) return toast('Grabación demasiado corta, no se ha guardado');
  const name = `Grabación ${new Date(r.startedAt).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}`;
  loadTrack(r.points, name);
  saveCurrent(name, { recorded: true, duration: r.duration });
  if (state.savedId) photos.movePhotos('rec', state.savedId).then(loadPhotos);
  switchTab('routes');
};
renderRecording(recorder.summary());

// ======================================================================
// Guardar / cargar / compartir / GPX
// ======================================================================
function currentName() {
  return $('#route-name').value.trim() || state.name || defaultName();
}
function defaultName() {
  const a = state.waypoints[0]?.name, b = state.waypoints[state.waypoints.length - 1]?.name;
  if (a && b && a !== b) return `${a.split(',')[0]} → ${b.split(',')[0]}`;
  if (a) return `Ruta circular desde ${a.split(',')[0]}`;
  return `Ruta del ${new Date().toLocaleDateString('es-ES')}`;
}

function saveCurrent(name = currentName(), extra = {}) {
  if (state.track.length < 2) return toast('No hay ruta que guardar');
  const s = state.stats;
  const route = {
    id: state.savedId || undefined,
    name,
    sport: state.sport,
    mode: state.mode,
    waypoints: state.mode === 'plan' ? state.waypoints : [],
    segModes: state.segModes,
    alt: state.alt,
    track: store.packPoints(state.track),
    stats: { distance: s.distance, up: s.up, down: s.down, time: s.time, difficulty: s.difficulty.label, shape: state.shape },
    catalogId: state.catalogId,
    osmRoute: state.osmRoute || null,
    ...extra,
  };
  try {
    const prevKey = photoKey();
    const saved = store.saveRoute(route);
    state.savedId = saved.id;
    if (prevKey === 'draft') photos.movePhotos('draft', saved.id).then(loadPhotos);
    state.name = name;
    $('#route-name').value = name;
    toast('Ruta guardada ✓');
    renderSaved();
  } catch (e) {
    toast(e.message, 5000);
  }
}

function openSaved(id) {
  const r = store.getRoute(id);
  if (!r) return;
  history = []; future = [];
  clearAccess();
  state.catalogId = r.catalogId || null;
  state.sport = r.sport || state.sport;
  state.savedId = r.id;
  state.name = r.name;
  state.alt = r.alt || 0;
  $('#route-name').value = r.name;
  renderSports();
  if (r.mode === 'plan' && r.waypoints?.length > 1) {
    state.mode = 'plan';
    state.waypoints = r.waypoints;
    state.segModes = r.segModes || r.waypoints.slice(1).map(() => 'route');
    // usar la traza guardada mientras se recalcula (funciona también sin conexión)
    state.track = finalizeTrack(store.unpackPoints(r.track));
    recomputeStats();
    renderMarkers();
    renderWaypointList();
    recalc();
  } else {
    loadTrack(store.unpackPoints(r.track), r.name);
    state.savedId = r.id;
    state.osmRoute = r.osmRoute || null;
    recomputeStats();
  }
  loadPhotos();
  fitRoute();
  switchTab('plan');
}

function loadTrack(points, name) {
  history = []; future = [];
  Object.assign(state, { mode: 'track', waypoints: [], segModes: [], segments: [], name, savedId: null, catalogId: null, osmRoute: null });
  clearAccess();
  $('#route-name').value = name;
  state.track = finalizeTrack(points.map((p) => ({ ...p })));
  renderMarkers();
  renderWaypointList();
  recomputeStats();
  fitRoute();
  if (state.track.some((p) => p.ele == null)) {
    fillElevation(state.track).then(() => { state.track = finalizeTrack(state.track); recomputeStats(); }).catch(() => {});
  }
}

/** Convierte una traza fija en una ruta editable: puntos de paso cada ~2 km, enrutados por caminos. */
function trackToPlan() {
  const pts = state.track;
  const total = pts[pts.length - 1].dist;
  const step = Math.max(500, Math.min(3000, total / 12));
  const wps = [pts[0]];
  for (let d = step; d < total - step / 3; d += step) wps.push(pts.find((p) => p.dist >= d));
  wps.push(pts[pts.length - 1]);
  history = []; future = [];
  state.mode = 'plan';
  state.waypoints = wps.map((p) => ({ lat: p.lat, lng: p.lon, name: null }));
  state.segModes = wps.slice(1).map(() => 'route');
  state.waypoints.forEach((_, i) => nameWaypoint(i));
  toast('Ruta convertida: revisa que sigue el trazado original');
  refreshAll();
}

function fitRoute() {
  if (state.track.length > 1) {
    const b = L.latLngBounds(state.track.map((p) => [p.lat, p.lon]));
    map.fitBounds(b, { paddingTopLeft: [20, 70], paddingBottomRight: [70, window.innerWidth > 760 ? 200 : 160] });
  }
}

function renderSaved() {
  const list = store.listRoutes();
  $('#saved-empty').hidden = list.length > 0;
  const sp = (id) => sportById(id);
  $('#saved-list').innerHTML = list.map((r) => `
    <li data-id="${r.id}">
      <div class="t">${sportIcon(sp(r.sport))} ${escapeHtml(r.name)}</div>
      <div class="m">${formatDist(r.stats?.distance)} · ↑${formatElev(r.stats?.up)} · ${r.recorded ? '⏱ ' + formatDuration((r.duration || 0) / 1000) : formatDuration(r.stats?.time)} · ${escapeHtml(r.stats?.difficulty || '')}${r.stats?.shape ? ` · ${SHAPES[r.stats.shape].label}` : ''}
        <br>${new Date(r.updated).toLocaleDateString('es-ES')} ${r.recorded ? '· grabada' : r.mode === 'track' ? '· importada' : ''}</div>
      <div class="a">
        <button class="btn primary" data-act="open">Abrir</button>
        <button class="btn" data-act="gpx">GPX</button>
        <button class="btn" data-act="rename">Renombrar</button>
        <button class="btn danger" data-act="del">Borrar</button>
      </div>
    </li>`).join('');
  updateOfflineInfo();
}
$('#saved-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const id = b.closest('li').dataset.id;
  const r = store.getRoute(id);
  if (b.dataset.act === 'open') openSaved(id);
  if (b.dataset.act === 'gpx') {
    downloadFile(`${slugify(r.name)}.gpx`, toGPX({ name: r.name, points: store.unpackPoints(r.track), waypoints: r.waypoints || [] }), 'application/gpx+xml');
  }
  if (b.dataset.act === 'rename') {
    const n = prompt('Nuevo nombre', r.name);
    if (n) { r.name = n.trim(); store.saveRoute(r); renderSaved(); }
  }
  if (b.dataset.act === 'del' && confirm(`¿Borrar "${r.name}"?`)) {
    store.deleteRoute(id);
    if (state.savedId === id) state.savedId = null;
    renderSaved();
  }
});

$('#btn-save').onclick = () => saveCurrent();
$('#btn-gpx').onclick = () => {
  if (state.track.length < 2) return;
  const name = currentName();
  downloadFile(`${slugify(name)}.gpx`, toGPX({
    name, points: state.track, waypoints: state.mode === 'plan' ? state.waypoints : [],
    description: `${formatDist(state.stats.distance)} · +${Math.round(state.stats.up)} m · ${formatDuration(state.stats.time)}`,
  }), 'application/gpx+xml');
};
$('#gpx-file').addEventListener('change', async (e) => {
  for (const f of e.target.files) {
    try {
      const g = parseGPX(await f.text());
      if (g.points.length >= 2) {
        loadTrack(g.points, g.name);
        saveCurrent(g.name);
      } else {
        // GPX con solo puntos de paso: se enruta por caminos
        clearRoute(false);
        state.waypoints = g.waypoints.map((w) => ({ ...w }));
        state.segModes = g.waypoints.slice(1).map(() => 'route');
        state.name = g.name;
        $('#route-name').value = g.name;
        refreshAll();
      }
      toast(`"${g.name}" importada`);
    } catch (err) {
      toast(`${f.name}: ${err.message}`, 5000);
    }
  }
  e.target.value = '';
  switchTab('plan');
});

// Enlace para compartir: los puntos de paso van en la URL (#r=...)
function writeHash() {
  if (state.mode !== 'plan' || !state.waypoints.length) {
    if (location.hash) history_replace('');
    return;
  }
  const w = state.waypoints.map((p, i) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}${state.segModes[i] === 'free' ? ',f' : ''}`).join(';');
  history_replace(`#r=${state.sport}~${state.alt}~${w}`);
}
function history_replace(h) {
  window.history.replaceState(null, '', location.pathname + location.search + h);
}
function readHash() {
  const m = location.hash.match(/^#r=([a-z]+)~(\d)~(.+)$/);
  if (!m) return false;
  state.sport = sportById(m[1]).id;
  state.alt = +m[2];
  const parts = m[3].split(';').map((s) => s.split(','));
  state.waypoints = parts.map(([lat, lng]) => ({ lat: +lat, lng: +lng, name: null })).filter((w) => isFinite(w.lat) && isFinite(w.lng));
  state.segModes = parts.slice(0, -1).map((p) => (p[2] === 'f' ? 'free' : 'route'));
  return state.waypoints.length > 0;
}
$('#btn-share').onclick = async () => {
  if (state.mode !== 'plan') {
    $('#btn-gpx').click();
    return toast('Las trazas fijas se comparten como GPX');
  }
  const url = location.href;
  try {
    if (navigator.share) await navigator.share({ title: currentName(), text: 'Mira esta ruta', url });
    else { await navigator.clipboard.writeText(url); toast('Enlace copiado al portapapeles'); }
  } catch { /* cancelado */ }
};

// ======================================================================
// Mapas sin conexión
// ======================================================================
let dlCtrl = null;
$('#btn-offline').onclick = async () => {
  if (state.track.length < 2) return;
  if (dlCtrl) { dlCtrl.abort(); return; }
  if (!('caches' in window)) return toast('Este navegador no permite mapas sin conexión');
  const layers = [BASES[currentBase]];
  if (map.hasLayer(overlayLayers.trails)) layers.push({ ...OVERLAYS.trails, subdomains: 'a', maxNative: 17 });
  dlCtrl = new AbortController();
  const btn = $('#btn-offline span');
  try {
    const r = await downloadTiles(layers, state.track, (d, t) => (btn.textContent = `${Math.round((d / t) * 100)} % · cancelar`), dlCtrl.signal);
    toast(dlCtrl.signal.aborted ? 'Descarga cancelada' : `Mapa descargado (${r.total} teselas${r.failed ? `, ${r.failed} fallidas` : ''}) ✓`, 4000);
  } catch (e) {
    toast(e.message, 5000);
  } finally {
    dlCtrl = null;
    btn.textContent = 'Offline';
    updateOfflineInfo();
  }
};
async function updateOfflineInfo() {
  const i = await cacheInfo().catch(() => ({ count: 0 }));
  $('#offline-info').textContent = `${i.count} teselas guardadas${i.usage ? ` · ${(i.usage / 1048576).toFixed(1)} MB usados` : ''}. Abre una ruta y pulsa «Offline» para descargar el mapa de la zona.`;
}
$('#btn-clear-tiles').onclick = async () => {
  if (!confirm('¿Borrar todos los mapas descargados?')) return;
  await clearTiles();
  updateOfflineInfo();
  toast('Mapas borrados');
};

// ======================================================================
// Tiempo y puntos de interés
// ======================================================================
function toLocalInput(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const loadWeather = debounce(async () => {
  const box = $('#weather');
  const pts = state.track;
  if (pts.length < 2) return;
  const start = new Date($('#weather-date').value);
  const days = (start - Date.now()) / 86400000;
  if (isNaN(start) || days > 15 || days < -1) {
    box.innerHTML = 'Previsión disponible solo para los próximos 15 días.';
    return;
  }
  box.textContent = 'Cargando previsión…';
  try {
    const w = await routeWeather(pts, start);
    box.innerHTML = w.map((h) => `<div class="w" title="${h.text} · sensación ${Math.round(h.feels)}° · ráfagas ${Math.round(h.gust)} km/h">
      <span class="small">${h.at.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>
      <span class="ic">${h.icon}</span><b>${Math.round(h.temp)}°</b>
      <span class="small">💧${h.pop ?? 0}% · 💨${Math.round(h.wind)}</span>
      <span class="small muted">km ${(h.dist / 1000).toFixed(1)}</span></div>`).join('');
  } catch {
    box.textContent = 'No se pudo cargar la previsión.';
  }
}, 800);
$('#weather-date').addEventListener('change', loadWeather);

const poiLayer = L.layerGroup().addTo(map);
let pois = [], poiFilter = null;
$('#btn-pois').onclick = async () => {
  if (state.track.length < 2) return;
  const ul = $('#poi-list');
  ul.innerHTML = '<li>Buscando fuentes, cimas, refugios…</li>';
  $('#poi-chips').innerHTML = '';
  try {
    pois = await poisAlongRoute(state.track);
    poiFilter = null;
    renderPois();
  } catch {
    ul.innerHTML = '<li>No se pudieron cargar los puntos de interés (servidor ocupado). Inténtalo de nuevo.</li>';
  }
};
function renderPois() {
  const ul = $('#poi-list');
  poiLayer.clearLayers();
  if (!pois.length) { ul.innerHTML = '<li>No se han encontrado puntos de interés junto a la ruta.</li>'; $('#poi-chips').innerHTML = ''; return; }
  // Filtro por lo que hay en la ruta: un chip por cada tipo encontrado
  const counts = {};
  pois.forEach((p) => (counts[p.type] = (counts[p.type] || 0) + 1));
  $('#poi-chips').innerHTML = `<button class="chip ${!poiFilter ? 'active' : ''}" data-poi="">Todo (${pois.length})</button>` +
    Object.entries(counts).map(([t, n]) => `<button class="chip ${poiFilter === t ? 'active' : ''}" data-poi="${t}">${POI_TYPES[t]?.label || t} (${n})</button>`).join('');
  const list = pois.filter((p) => !poiFilter || p.type === poiFilter);
  list.forEach((p) => {
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="poi-marker">${p.ico}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }) })
      .bindPopup(`<b>${escapeHtml(p.name)}</b><br>${p.label}${p.ele ? ` · ${Math.round(p.ele)} m` : ''}<br><span class="small muted">km ${(p.along / 1000).toFixed(1)} de la ruta · a ${Math.round(p.off)} m</span>`)
      .addTo(poiLayer);
  });
  ul.innerHTML = list.map((p) => `<li data-id="${p.id}">${p.ico} <span>${escapeHtml(p.name)}${p.ele ? ` (${Math.round(p.ele)} m)` : ''}</span><span class="d">km ${(p.along / 1000).toFixed(1)}</span></li>`).join('');
}
$('#poi-chips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-poi]');
  if (!b) return;
  poiFilter = b.dataset.poi || null;
  renderPois();
});
$('#poi-list').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-id]');
  const p = li && pois.find((x) => String(x.id) === li.dataset.id);
  if (p) map.setView([p.lat, p.lon], Math.max(map.getZoom(), 15));
});

// ======================================================================
// Tipo de recorrido
// ======================================================================
function shapeIcon(type) {
  const paths = {
    circular: '<circle cx="12" cy="12" r="7"/><path d="M12 5l2-2M12 5l2 2"/>',
    idavuelta: '<path d="M4 9h15l-4-4M20 15H5l4 4"/>',
    lineal: '<circle cx="5" cy="12" r="2"/><path d="M7 12h12M16 9l3 3-3 3"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[type]}</svg>`;
}

// ======================================================================
// Cómo llegar: tramo en coche + tramo a pie
// ======================================================================
const accessLayer = L.layerGroup().addTo(map);
let accessCtrl = null, accessData = null;
const carIcon = (label, cls = '') => L.divIcon({ className: '', html: `<div class="car-marker ${cls}">${label}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });

function catalogRoute() {
  return state.catalogId ? CATALOG.find((r) => r.id === state.catalogId) : null;
}
function renderAccessNote() {
  const r = catalogRoute();
  const el = $('#access-note');
  el.hidden = !r?.access;
  if (r?.access) el.innerHTML = `<b>${ACCESS[r.access.mode] || 'En coche'}.</b> ${escapeHtml(r.access.text)}`;
}
function clearAccess() {
  accessCtrl?.abort();
  accessData = null;
  accessLayer.clearLayers();
  $('#access-result').innerHTML = '';
}

async function calcAccess(origin) {
  if (state.track.length < 2) return;
  accessCtrl?.abort();
  const ctrl = (accessCtrl = new AbortController());
  const r = catalogRoute();
  const start = { lat: state.track[0].lat, lng: state.track[0].lon };
  const parking = r?.access?.parking || null;
  const target = parking || start;
  $('#access-result').innerHTML = '<p class="small muted">Calculando ruta en coche…</p>';
  try {
    const car = await driveRoute(origin, target, ctrl.signal);
    // Tramo a pie desde donde se deja el coche hasta el inicio de la ruta
    const end = { lat: car.end[0], lng: car.end[1] };
    let walk = null;
    if (haversine(car.end, [start.lat, start.lng]) > 60) {
      walk = await routeSegment(end, start, { profile: 'hiking-mountain', signal: ctrl.signal });
      walk.distance = walk.points.reduce((d, p, i, a) => (i ? d + haversine([a[i - 1].lat, a[i - 1].lon], [p.lat, p.lon]) : 0), 0);
    }
    if (ctrl.signal.aborted) return;
    accessData = { origin, car, walk, parking, end };
    drawAccess();
  } catch (e) {
    if (!ctrl.signal.aborted) $('#access-result').innerHTML = `<p class="small muted">No se pudo calcular la ruta en coche (${escapeHtml(e.message.slice(0, 80))}).</p>`;
  }
}

function drawAccess() {
  const a = accessData;
  accessLayer.clearLayers();
  if (!a) return;
  // Coche: línea clara discontinua con borde oscuro (distinta de la ruta a pie)
  L.polyline(a.car.coords, { color: '#0e1a14', weight: 8, opacity: 0.7, interactive: false }).addTo(accessLayer);
  L.polyline(a.car.coords, { color: '#e4ebe6', weight: 4, dashArray: '10 7', interactive: false }).addTo(accessLayer);
  if (a.walk) L.polyline(a.walk.points.map((p) => [p.lat, p.lon]), { color: '#1b4d34', weight: 4, dashArray: '2 7', interactive: false }).addTo(accessLayer);
  L.marker([a.origin.lat, a.origin.lng], { icon: carIcon('<svg><use href="#i-car"/></svg>', 'origin'), interactive: false }).addTo(accessLayer);
  L.marker(a.car.end, { icon: carIcon('P'), zIndexOffset: 900 })
    .bindPopup(`<b>${escapeHtml(a.parking?.name || 'Aquí se deja el coche')}</b><br><span class="small muted">Fin del tramo en coche${a.walk ? ` · ${formatDist(a.walk.distance)} a pie hasta el inicio` : ''}</span>`)
    .addTo(accessLayer);
  const r = catalogRoute();
  const gmaps = `https://www.google.com/maps/dir/?api=1&destination=${a.car.end[0].toFixed(5)},${a.car.end[1].toFixed(5)}&travelmode=driving`;
  $('#access-result').innerHTML = `
    <ol class="legs">
      <li><span class="leg car"></span><div><b>En coche</b> · ${formatDist(a.car.distance)} · ${formatDuration(a.car.duration)}<br><span class="muted">Hasta ${escapeHtml(a.parking?.name || 'el aparcamiento más cercano al inicio')} (P)</span></div></li>
      ${r?.access?.mode === 'train' ? '<li><span class="leg train"></span><div><b>Cremallera</b><br><span class="muted">Desde la estación hasta el inicio de la ruta</span></div></li>' : ''}
      ${r?.access?.mode === 'taxi' ? '<li><span class="leg train"></span><div><b>Taxi 4x4 o a pie</b><br><span class="muted">Zona sin acceso para coches particulares</span></div></li>' : ''}
      ${a.walk && r?.access?.mode !== 'train' ? `<li><span class="leg walk"></span><div><b>A pie hasta el inicio</b> · ${formatDist(a.walk.distance)}<br><span class="muted">Desde donde se deja el coche</span></div></li>` : ''}
      <li><span class="leg route"></span><div><b>Ruta a pie</b> · ${formatDist(state.stats?.distance)} · ${formatDuration(state.stats?.time)}<br><span class="muted">${SHAPES[state.shape]?.label || ''}</span></div></li>
    </ol>
    <div class="toolbar tight">
      <a class="btn" href="${gmaps}" target="_blank" rel="noopener"><svg><use href="#i-nav"/></svg> Abrir en el navegador del coche</a>
      <button class="btn" id="btn-access-fit">Ver todo</button>
      <button class="btn danger" id="btn-access-clear">Quitar</button>
    </div>`;
  $('#btn-access-clear').onclick = clearAccess;
  $('#btn-access-fit').onclick = () => map.fitBounds(L.latLngBounds([...a.car.coords, ...state.track.map((p) => [p.lat, p.lon])]), { padding: [60, 60] });
  $('#btn-access-fit').click();
}

$('#btn-access-me').onclick = async () => {
  try {
    const pos = lastFix ? { lat: lastFix.lat, lng: lastFix.lon } : await currentPosition();
    $('#access-from').value = 'Mi ubicación';
    calcAccess(pos);
  } catch (e) {
    toast(e.message);
  }
};
async function accessFromInput() {
  const q = $('#access-from').value.trim();
  if (!q || q === 'Mi ubicación') return $('#btn-access-me').click();
  try {
    const res = await searchPlaces(q);
    if (!res.length) return toast('No encuentro ese lugar');
    calcAccess({ lat: res[0].lat, lng: res[0].lng });
  } catch {
    toast('No se pudo buscar el lugar');
  }
}
$('#btn-access-go').onclick = accessFromInput;
$('#access-from').addEventListener('keydown', (e) => { if (e.key === 'Enter') accessFromInput(); });

// ======================================================================
// Fotos del camino
// ======================================================================
const photoLayer = L.layerGroup().addTo(map);
let photoList = [], photoUrls = [], pendingPlace = null, lbIndex = 0;

/** Las fotos van con la ruta guardada; si no está guardada, a un borrador; si se graba, a la grabación. */
function photoKey() {
  if (recorder.state === 'recording' && !nav.active && !state.savedId) return 'rec';
  return state.savedId || 'draft';
}

async function loadPhotos() {
  try {
    photoList = await photos.photosFor(photoKey());
    if (photoKey() !== 'rec' && recorder.state !== 'idle') photoList.push(...(await photos.photosFor('rec')));
  } catch {
    photoList = [];
  }
  renderPhotos();
}

/** Sitúa cada foto sobre la ruta actual (km y altitud del punto más cercano). */
function snapPhotos() {
  const pts = state.track.length > 1 ? state.track : null;
  for (const p of photoList) {
    if (!pts) { p.dist = null; p.off = null; continue; }
    const { index, dist } = nearestIndex(pts, p.lat, p.lon);
    p.dist = pts[index].dist;
    p.off = dist;
    p.idx = index;
    p.routeEle = pts[index].ele;
  }
  photoList.sort((a, b) => (a.dist ?? 1e12) - (b.dist ?? 1e12) || a.ts - b.ts);
}

function renderPhotos() {
  photoUrls.forEach((u) => URL.revokeObjectURL(u));
  photoUrls = [];
  photoLayer.clearLayers();
  snapPhotos();
  const url = (b) => { const u = URL.createObjectURL(b); photoUrls.push(u); return u; };
  $('#photo-count').textContent = photoList.length ? `${photoList.length} foto${photoList.length > 1 ? 's' : ''}` : '';
  $('#photo-hint').hidden = photoList.length > 0;
  $('#photo-grid').innerHTML = photoList.map((p, i) => {
    p.thumbUrl = url(p.thumb);
    return `<button class="photo" data-i="${i}" style="background-image:url(${p.thumbUrl})"><span>${p.dist != null ? `km ${(p.dist / 1000).toFixed(1).replace('.', ',')}` : 'sin ubicar'}</span></button>`;
  }).join('');
  photoList.forEach((p, i) => {
    if (p.off != null && p.off > 25) L.polyline([[p.lat, p.lon], [state.track[p.idx].lat, state.track[p.idx].lon]], { color: '#e4ebe6', weight: 1.5, dashArray: '2 4', interactive: false }).addTo(photoLayer);
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="photo-marker" style="background-image:url(${p.thumbUrl})"></div>`, iconSize: [34, 34], iconAnchor: [17, 17] }), zIndexOffset: 1500 })
      .on('click', (e) => { L.DomEvent.stopPropagation(e); openLightbox(i); })
      .addTo(photoLayer);
  });
  profile.setMarks(photoList.filter((p) => p.dist != null));
}

$('#photo-grid').addEventListener('click', (e) => {
  const b = e.target.closest('.photo');
  if (b) openLightbox(+b.dataset.i);
});
$('#photo-grid').addEventListener('mouseover', (e) => {
  const b = e.target.closest('.photo');
  const p = b && photoList[+b.dataset.i];
  if (p?.idx != null) { showHover(p.idx); profile.setHover(p.idx); }
});

async function addPhotos(files, fromCamera) {
  for (const file of files) {
    try {
      const exif = await photos.readExif(file);
      const [full, thumb] = await Promise.all([photos.resize(file, 1600), photos.resize(file, 240)]);
      const ts = exif.ts || (fromCamera ? Date.now() : file.lastModified || Date.now());
      const rec = { id: crypto.randomUUID?.() || String(Date.now() + Math.random()), route: photoKey(), ts, full, thumb, lat: null, lon: null };
      const fresh = lastFix && Date.now() - lastFix.ts < 120000;
      if (exif.lat != null) Object.assign(rec, { lat: exif.lat, lon: exif.lon, source: 'exif' });
      else if (fromCamera && fresh) Object.assign(rec, { lat: lastFix.lat, lon: lastFix.lon, source: 'gps' });
      else if (exif.ts && state.track.some((p) => p.ts)) {
        // Traza grabada con horas: se coloca en el punto por el que se pasaba a esa hora
        let best = null, bd = Infinity;
        for (const p of state.track) if (p.ts && Math.abs(p.ts - exif.ts) < bd) { bd = Math.abs(p.ts - exif.ts); best = p; }
        if (best && bd < 3600000) Object.assign(rec, { lat: best.lat, lon: best.lon, source: 'time' });
      } else if (fresh) Object.assign(rec, { lat: lastFix.lat, lon: lastFix.lon, source: 'gps' });

      if (rec.lat == null) {
        if (!fromCamera && !lastFix) {
          // Pedir posición una vez (por si la foto se acaba de hacer)
          try { const pos = await currentPosition(8000); Object.assign(rec, { lat: pos.lat, lon: pos.lng, source: 'gps' }); } catch { /* sin GPS */ }
        }
      }
      if (rec.lat == null) {
        pendingPlace = rec;
        $('#map').classList.add('placing');
        toast('Esta foto no tiene ubicación: toca el mapa (o la ruta) donde la hiciste', 6000);
        if (document.body.classList.contains('panel-hidden') === false && window.innerWidth <= 760) togglePanel();
        return; // el resto de fotos se procesa después de colocar esta
      }
      await photos.putPhoto(rec);
      toast(rec.source === 'exif' ? 'Foto añadida en el punto donde se hizo' : rec.source === 'time' ? 'Foto colocada según la hora en que se hizo' : 'Foto añadida en tu posición actual');
    } catch (e) {
      console.error(e);
      toast('No se pudo procesar la foto');
    }
  }
  loadPhotos();
}

async function placePendingPhoto(latlng) {
  const rec = pendingPlace;
  pendingPlace = null;
  $('#map').classList.remove('placing');
  // Si se toca cerca de la ruta, se ajusta a ella
  let { lat, lng } = latlng;
  if (state.track.length > 1) {
    const n = nearestIndex(state.track, lat, lng);
    if (n.dist < 150) { lat = state.track[n.index].lat; lng = state.track[n.index].lon; }
  }
  Object.assign(rec, { lat, lon: lng, source: 'manual' });
  await photos.putPhoto(rec);
  toast('Foto colocada');
  loadPhotos();
}

$('#photo-camera').addEventListener('change', (e) => { addPhotos([...e.target.files], true); e.target.value = ''; });
$('#photo-files').addEventListener('change', (e) => { addPhotos([...e.target.files], false); e.target.value = ''; });

let lbUrl = null;
function openLightbox(i) {
  const p = photoList[i];
  if (!p) return;
  lbIndex = i;
  if (lbUrl) URL.revokeObjectURL(lbUrl);
  lbUrl = URL.createObjectURL(p.full);
  $('#lb-img').src = lbUrl;
  const when = new Date(p.ts).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
  const where = p.dist != null
    ? `km ${(p.dist / 1000).toFixed(2).replace('.', ',')} de ${formatDist(state.stats?.distance)}${p.routeEle != null ? ` · ${formatElev(p.routeEle)}` : ''}${p.off > 25 ? ` · a ${formatDist(p.off)} de la ruta` : ''}`
    : 'Fuera de la ruta';
  const src = { exif: 'ubicación de la foto', gps: 'GPS del móvil', time: 'hora de la foto', manual: 'colocada a mano' }[p.source] || '';
  $('#lb-info').innerHTML = `<b>${where}</b><span>${when}${src ? ` · ${src}` : ''}</span>`;
  $('#lightbox').hidden = false;
  if (p.idx != null) { showHover(p.idx); profile.setHover(p.idx); }
}
const closeLightbox = () => { $('#lightbox').hidden = true; };
$('#lb-close').onclick = closeLightbox;
$('#lb-prev').onclick = () => openLightbox((lbIndex - 1 + photoList.length) % photoList.length);
$('#lb-next').onclick = () => openLightbox((lbIndex + 1) % photoList.length);
$('#lb-map').onclick = () => { const p = photoList[lbIndex]; closeLightbox(); map.setView([p.lat, p.lon], Math.max(map.getZoom(), 16)); };
$('#lb-move').onclick = () => {
  pendingPlace = { ...photoList[lbIndex] };
  closeLightbox();
  $('#map').classList.add('placing');
  toast('Toca el mapa donde hiciste la foto');
};
$('#lb-del').onclick = async () => {
  if (!confirm('¿Borrar esta foto?')) return;
  await photos.deletePhoto(photoList[lbIndex].id);
  closeLightbox();
  loadPhotos();
};
$('#lightbox').addEventListener('click', (e) => { if (e.target.id === 'lightbox') closeLightbox(); });

// ======================================================================
// Explorar: catálogo de rutas clásicas con filtros y previsión del tiempo
// ======================================================================
const LEVELS = ['Fácil', 'Moderada', 'Difícil'];
const flt = { region: null, features: new Set(), shape: null, levels: new Set(), day: 0, good: false };
let forecast = null; // [[día0..día6] por ruta]
const fmtDay = (i) => {
  if (i === 0) return 'Hoy';
  if (i === 1) return 'Mañana';
  const d = new Date();
  d.setDate(d.getDate() + i);
  return d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' });
};
const chip = (attr, val, label, on) => `<button class="chip ${on ? 'active' : ''}" data-${attr}="${val}">${label}</button>`;

function renderCatalog() {
  $('#region-chips').innerHTML = chip('region', '', 'Todas', !flt.region) + REGIONS.map((r) => chip('region', r, r, flt.region === r)).join('');
  $('#feature-chips').innerHTML = Object.entries(FEATURES).map(([k, l]) => chip('feature', k, l, flt.features.has(k))).join('');
  $('#shape-chips').innerHTML = chip('shape', '', 'Todos', !flt.shape) + Object.entries(SHAPES).map(([k, v]) => chip('shape', k, v.label, flt.shape === k)).join('');
  $('#level-chips').innerHTML = LEVELS.map((l) => chip('level', l, l, flt.levels.has(l))).join('');
  $('#day-chips').innerHTML = [0, 1, 2, 3, 4, 5, 6].map((i) => chip('day', i, fmtDay(i), flt.day === i)).join('');
  $('#good-weather').checked = flt.good;

  const items = CATALOG.map((r, i) => ({ r, w: forecast?.[i]?.[flt.day], shape: catalogShape(r) }));
  const list = items.filter(({ r, w, shape }) =>
    (!flt.region || r.region === flt.region) &&
    [...flt.features].every((f) => r.features?.includes(f)) &&
    (!flt.shape || shape === flt.shape) &&
    (!flt.levels.size || flt.levels.has(r.level)) &&
    (!flt.good || (w && w.good)));
  $('#catalog-count').textContent = `${list.length} de ${CATALOG.length} rutas` + (flt.good && !forecast ? ' · cargando previsión…' : '');
  $('#catalog-list').innerHTML = list.map(({ r, w, shape }) => `
    <li data-id="${r.id}">
      <div class="t">${escapeHtml(r.name)}</div>
      <div class="a">${escapeHtml(r.area)}</div>
      <p class="d">${escapeHtml(r.summary)}</p>
      <div class="m">
        <div>${String(r.km).replace('.', ',')} km</div><div>+${r.up.toLocaleString('es-ES')} m</div>
        <div><span>${r.level}</span></div>
        <div class="shape-mini ${shape}">${shapeIcon(shape)}${SHAPES[shape].label}</div>
      </div>
      <div class="tags">${(r.features || []).map((f) => `<span>${FEATURES[f]}</span>`).join('')}<span class="acc"><svg><use href="#i-car"/></svg>${ACCESS[r.access?.mode] || 'En coche'}</span></div>
      ${w ? `<div class="wx ${w.good ? 'good' : 'bad'}"><span class="ic">${w.icon}</span>${fmtDay(flt.day)}: ${w.text.toLowerCase()} · ${Math.round(w.tmin)}° / ${Math.round(w.tmax)}° · lluvia ${w.pop}% · viento ${Math.round(w.gust)} km/h${w.good ? '' : ' · <b>mal día</b>'}</div>` : forecast === false ? '' : '<div class="wx muted">Previsión…</div>'}
    </li>`).join('') || '<li class="empty">Ninguna ruta cumple todos los filtros.</li>';
  if (exploring) drawCatalogOnMap(list.map((x) => x.r));
}

async function loadForecast() {
  if (forecast) return;
  try {
    forecast = await dailyForecast(CATALOG.map((r) => r.waypoints[0]));
  } catch {
    forecast = false;
    toast('No se pudo cargar la previsión del tiempo');
  }
  renderCatalog();
}

$('#tab-explore').addEventListener('click', (e) => {
  const b = e.target.closest('button.chip');
  if (!b) return;
  const d = b.dataset;
  if (d.region !== undefined) flt.region = d.region || null;
  if (d.feature) flt.features.has(d.feature) ? flt.features.delete(d.feature) : flt.features.add(d.feature);
  if (d.shape !== undefined) flt.shape = d.shape || null;
  if (d.level) flt.levels.has(d.level) ? flt.levels.delete(d.level) : flt.levels.add(d.level);
  if (d.day !== undefined) flt.day = +d.day;
  renderCatalog();
});
$('#good-weather').addEventListener('change', (e) => {
  flt.good = e.target.checked;
  loadForecast();
  renderCatalog();
});
$('#catalog-list').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-id]');
  if (li) openCatalog(li.dataset.id);
});
function openCatalog(id) {
  const r = CATALOG.find((x) => x.id === id);
  if (!r) return;
  if (state.waypoints.length && state.mode === 'plan' && !state.savedId && !confirm('¿Sustituir la ruta actual?')) return;
  history = []; future = [];
  clearAccess();
  Object.assign(state, { mode: 'plan', sport: 'hike', alt: 0, savedId: null, name: r.name, segments: [], track: [], catalogId: r.id, osmRoute: null });
  state.waypoints = catalogWaypoints(r);
  state.segModes = state.waypoints.slice(1).map(() => 'route');
  $('#route-name').value = r.name;
  // Fecha del tiempo en ruta = día elegido en Explorar
  const d = new Date();
  d.setDate(d.getDate() + flt.day);
  d.setHours(flt.day === 0 ? Math.max(d.getHours() + 1, 8) : 9, 0, 0, 0);
  $('#weather-date').value = toLocalInput(d);
  renderSports();
  map.fitBounds(L.latLngBounds(state.waypoints.map((w) => [w.lat, w.lng])), { padding: [80, 80], maxZoom: 14 });
  photos.deletePhotosFor('draft').then(loadPhotos);
  refreshAll();
  switchTab('plan');
}
renderCatalog();

// ======================================================================
// Explorador en el mapa: rutas del catálogo + rutas señalizadas de OpenStreetMap
// ======================================================================
const exploreLayer = L.layerGroup();
const osmLayer = L.layerGroup();
const nearLayer = L.layerGroup();
const catLines = Object.fromEntries(Object.entries(CATALOG_TRACKS).map(([id, enc]) => [id, decode(enc)]));
const LEVEL_COLOR = { Fácil: '#5b8f6e', Moderada: '#2f6b4a', Difícil: '#123524' };
const hiddenWhileExploring = [routeLayer, wpLayer, photoLayer, accessLayer, poiLayer, selLayer];
let exploredOnce = false, osmCtrl = null;
const osmGeomCache = new Map();

function enterExplore() {
  if (exploring) return;
  exploring = true;
  document.body.classList.add('exploring');
  hiddenWhileExploring.forEach((l) => map.removeLayer(l));
  hideHover();
  [exploreLayer, osmLayer, nearLayer].forEach((l) => l.addTo(map));
  $('#explore-bar').hidden = false;
  renderCatalog();
  if (!exploredOnce && !state.track.length) {
    exploredOnce = true;
    map.fitBounds(L.latLngBounds(Object.values(catLines).flat()), { padding: [40, 40] });
  }
}
function exitExplore() {
  if (!exploring) return;
  exploring = false;
  document.body.classList.remove('exploring');
  [exploreLayer, osmLayer, nearLayer].forEach((l) => map.removeLayer(l));
  hiddenWhileExploring.forEach((l) => l.addTo(map));
  $('#explore-bar').hidden = true;
  setTimeout(() => profile.draw(), 50);
}

function catalogCard(r) {
  const shape = catalogShape(r);
  const w = forecast?.[CATALOG.indexOf(r)]?.[flt.day];
  const div = document.createElement('div');
  div.className = 'map-card';
  div.innerHTML = `<div class="t">${escapeHtml(r.name)}</div><div class="a">${escapeHtml(r.area)}</div>
    <div class="m"><div>${String(r.km).replace('.', ',')} km</div><div>+${r.up} m</div><div><span>${r.level}</span></div><div><span>${SHAPES[shape].label}</span></div>
    ${w ? `<div><span>${fmtDay(flt.day)}: ${w.icon} ${Math.round(w.tmax)}° · lluvia ${w.pop}%</span></div>` : ''}</div>
    <button class="btn primary">Abrir ruta</button>`;
  div.querySelector('button').onclick = () => { map.closePopup(); openCatalog(r.id); };
  return div;
}

function drawCatalogOnMap(list) {
  exploreLayer.clearLayers();
  for (const r of list) {
    const line = catLines[r.id];
    if (!line) continue;
    const color = LEVEL_COLOR[r.level] || '#2f6b4a';
    L.polyline(line, { color: '#fff', weight: 8, opacity: 0.9, interactive: false }).addTo(exploreLayer);
    const pl = L.polyline(line, { color, weight: 4.5, opacity: 1 }).addTo(exploreLayer);
    const hit = L.polyline(line, { color: '#000', weight: 18, opacity: 0 }).addTo(exploreLayer);
    hit.bindTooltip(escapeHtml(r.name), { sticky: true, className: 'osm-tip' });
    hit.on('click', (e) => { L.DomEvent.stopPropagation(e); L.popup().setLatLng(e.latlng).setContent(catalogCard(r)).openOn(map); });
    hit.on('mouseover', () => pl.setStyle({ weight: 7 }));
    hit.on('mouseout', () => pl.setStyle({ weight: 4.5 }));
    L.marker(line[0], { icon: L.divIcon({ className: '', html: `<div class="cat-marker ${catalogShape(r)}"></div>`, iconSize: [14, 14], iconAnchor: [7, 7] }) })
      .on('click', (e) => { L.DomEvent.stopPropagation(e); L.popup({ offset: [0, -4] }).setLatLng(line[0]).setContent(catalogCard(r)).openOn(map); })
      .addTo(exploreLayer);
  }
}

// Resaltar en el mapa la ruta del catálogo sobre la que está el ratón en la lista
$('#catalog-list').addEventListener('mouseover', (e) => {
  const li = e.target.closest('li[data-id]');
  if (!li || !exploring) return;
  nearLayer.eachLayer((l) => l.options.hl && nearLayer.removeLayer(l));
  const line = catLines[li.dataset.id];
  if (line) L.polyline(line, { color: '#e4ebe6', weight: 12, opacity: 0.55, interactive: false, hl: true }).addTo(nearLayer).bringToBack();
});

// ---------- Tocar el mapa: rutas cerca de un punto ----------
const NEAR_RADIUS = 3000;
async function showNear(latlng) {
  osmCtrl?.abort();
  const ctrl = (osmCtrl = new AbortController());
  nearLayer.clearLayers();
  L.circle(latlng, { radius: NEAR_RADIUS, color: '#1b4d34', weight: 2, dashArray: '6 6', fillColor: '#1b4d34', fillOpacity: 0.06, interactive: false }).addTo(nearLayer);
  L.circleMarker(latlng, { radius: 5, color: '#fff', weight: 2, fillColor: '#1b4d34', fillOpacity: 1, interactive: false }).addTo(nearLayer);
  if (document.body.classList.contains('panel-hidden')) togglePanel();
  $('#near-box').hidden = false;
  $('#near-title').textContent = 'Rutas cerca del punto';
  $('#tab-explore').scrollTop = 0;

  // 1) Rutas del catálogo que pasan cerca (al instante, sin conexión)
  const cat = CATALOG.map((r) => ({ r, d: osm.distanceToLines(latlng.lat, latlng.lng, [catLines[r.id] || []]) }))
    .filter((x) => x.d < NEAR_RADIUS * 1.7).sort((a, b) => a.d - b.d);
  const catHtml = cat.map(({ r, d }) => `<li data-cat="${r.id}"><span class="ref cat">${SHAPES[catalogShape(r)].label.split(' ')[0]}</span>
    <div class="txt"><div class="n">${escapeHtml(r.name)}</div><div class="s">${String(r.km).replace('.', ',')} km · ${r.level} · a ${formatDist(d)}</div></div>
    <div class="acts"><button class="btn primary" data-open-cat="${r.id}">Abrir</button></div></li>`).join('');
  $('#near-list').innerHTML = catHtml + '<li class="msg">Buscando rutas señalizadas (GR, PR, SL…) en OpenStreetMap…</li>';
  // 2) Rutas señalizadas de OpenStreetMap
  try {
    const list = await osm.routesNear(latlng.lat, latlng.lng, NEAR_RADIUS, ctrl.signal);
    if (ctrl.signal.aborted) return;
    list.sort((a, b) => (a.km ?? 999) - (b.km ?? 999));
    nearOsm = list;
    $('#near-list').innerHTML = catHtml + (list.length ? list.map(osmItem).join('') : '<li class="msg">No hay rutas señalizadas en OpenStreetMap cerca de este punto.</li>');
    $('#near-title').textContent = `Rutas cerca del punto (${cat.length + list.length})`;
  } catch (e) {
    if (!ctrl.signal.aborted) $('#near-list').innerHTML = catHtml + '<li class="msg">No se pudieron cargar las rutas señalizadas (servidor ocupado). Vuelve a tocar el mapa.</li>';
  }
}
let nearOsm = [];
const osmItem = (r) => `<li data-osm="${r.id}"><span class="ref ${r.network}">${escapeHtml(r.ref || NETWORKS_SHORT(r))}</span>
  <div class="txt"><div class="n" title="${escapeHtml(r.name)}">${escapeHtml(r.name)}</div><div class="s">${escapeHtml(r.netLabel)}${r.km ? ` · ${String(r.km).replace('.', ',')} km` : ''}${r.roundtrip ? ' · circular' : ''}</div></div>
  <div class="acts"><button class="btn" data-see="${r.id}">Ver</button><button class="btn primary" data-open-osm="${r.id}">Abrir</button></div></li>`;
const NETWORKS_SHORT = (r) => osm.NETWORKS[r.network]?.short || 'Ruta';

async function getOsmGeometry(id) {
  if (!osmGeomCache.has(id)) {
    loading(true, 'Cargando ruta de OpenStreetMap…');
    try { osmGeomCache.set(id, await osm.routeGeometry(id)); } finally { loading(false); }
  }
  return osmGeomCache.get(id);
}

async function seeOsm(id) {
  try {
    const g = await getOsmGeometry(id);
    if (!g.lines.length) return toast(g.stages ? 'Es una ruta por etapas: ábrela desde cada etapa.' : 'Esta ruta no tiene trazado en OpenStreetMap');
    nearLayer.eachLayer((l) => l.options.osmSel && nearLayer.removeLayer(l));
    L.polyline(g.lines, { color: '#fff', weight: 9, opacity: 0.9, osmSel: true, interactive: false }).addTo(nearLayer);
    const pl = L.polyline(g.lines, { color: '#1b4d34', weight: 5, osmSel: true }).addTo(nearLayer);
    pl.bindPopup(osmCard(g)).openPopup(pl.getCenter());
    map.fitBounds(pl.getBounds(), { padding: [60, 60] });
    if (window.innerWidth <= 760 && !document.body.classList.contains('panel-hidden')) togglePanel();
  } catch {
    toast('No se pudo cargar la ruta');
  }
}

function osmCard(r) {
  const div = document.createElement('div');
  div.className = 'map-card';
  div.innerHTML = `<div class="t">${escapeHtml(r.ref ? `${r.ref} · ` : '')}${escapeHtml(r.name)}</div>
    <div class="a">${escapeHtml(r.netLabel)} · OpenStreetMap</div>
    <div class="m">${r.km ? `<div>${String(r.km).replace('.', ',')} km</div>` : ''}${r.from && r.to ? `<div><span>${escapeHtml(r.from)} → ${escapeHtml(r.to)}</span></div>` : ''}${r.roundtrip ? '<div><span>Circular</span></div>' : ''}</div>
    <button class="btn primary">Abrir ruta</button>`;
  div.querySelector('button').onclick = () => { map.closePopup(); openOsm(r.id); };
  return div;
}

async function openOsm(id) {
  try {
    const g = await getOsmGeometry(id);
    if (!g.lines.length) return toast('Esta ruta no tiene trazado en OpenStreetMap');
    const line = osm.stitch(g.lines);
    // Aligerar la traza (un punto cada ~15 m) para calcular la elevación rápido
    const pts = [];
    let last = null;
    for (const [lat, lon] of line) {
      if (last && haversine(last, [lat, lon]) < 15) continue;
      pts.push({ lat, lon, ele: null, waytype: 'unknown', surface: 'unknown', sac: 'none' });
      last = [lat, lon];
    }
    if (last !== line[line.length - 1]) { const [lat, lon] = line[line.length - 1]; pts.push({ lat, lon, ele: null, waytype: 'unknown', surface: 'unknown', sac: 'none' }); }
    if (state.waypoints.length && state.mode === 'plan' && !state.savedId && !confirm('¿Sustituir la ruta actual?')) return;
    const name = `${g.ref ? g.ref + ' · ' : ''}${g.name}`;
    loadTrack(pts, name);
    state.osmRoute = { id: g.id, ref: g.ref, name: g.name, netLabel: g.netLabel, from: g.from, to: g.to };
    recomputeStats();
    switchTab('plan');
    fitRoute();
    toast('Ruta señalizada cargada. Calculando la elevación…');
  } catch {
    toast('No se pudo abrir la ruta');
  }
}

$('#near-list').addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.openCat) openCatalog(t.dataset.openCat);
  if (t.dataset.see) seeOsm(+t.dataset.see);
  if (t.dataset.openOsm) openOsm(+t.dataset.openOsm);
});
$('#near-list').addEventListener('mouseover', (e) => {
  const li = e.target.closest('li[data-cat]');
  nearLayer.eachLayer((l) => l.options.hl && nearLayer.removeLayer(l));
  if (li && catLines[li.dataset.cat]) L.polyline(catLines[li.dataset.cat], { color: '#e4ebe6', weight: 12, opacity: 0.55, interactive: false, hl: true }).addTo(nearLayer);
});
$('#near-close').onclick = () => { osmCtrl?.abort(); nearLayer.clearLayers(); $('#near-box').hidden = true; };

// ---------- Rutas señalizadas de toda la zona visible ----------
async function osmInView() {
  if (map.getZoom() < 11) return toast('Acércate un poco más al mapa para buscar las rutas de la zona');
  osmCtrl?.abort();
  const ctrl = (osmCtrl = new AbortController());
  loading(true, 'Buscando rutas señalizadas en la zona…');
  try {
    const list = await osm.routesInBounds(map.getBounds(), ctrl.signal);
    if (ctrl.signal.aborted) return;
    osmLayer.clearLayers();
    for (const r of list) {
      if (!r.lines.length) continue;
      L.polyline(r.lines, { color: '#0e1a14', weight: 6, opacity: 0.55, interactive: false }).addTo(osmLayer);
      const pl = L.polyline(r.lines, { color: r.color, weight: 3.5, opacity: 1 }).addTo(osmLayer);
      const hit = L.polyline(r.lines, { color: '#000', weight: 16, opacity: 0 }).addTo(osmLayer);
      hit.bindTooltip(`${escapeHtml(r.ref ? r.ref + ' · ' : '')}${escapeHtml(r.name)}`, { sticky: true, className: 'osm-tip' });
      hit.on('mouseover', () => pl.setStyle({ weight: 6 }));
      hit.on('mouseout', () => pl.setStyle({ weight: 3.5 }));
      hit.on('click', (e) => { L.DomEvent.stopPropagation(e); L.popup().setLatLng(e.latlng).setContent(osmCard(r)).openOn(map); });
    }
    nearOsm = list;
    $('#near-box').hidden = false;
    $('#near-title').textContent = `Rutas señalizadas en la zona (${list.length})`;
    $('#near-list').innerHTML = list.length ? list.sort((a, b) => a.name.localeCompare(b.name, 'es')).map(osmItem).join('') : '<li class="msg">No hay rutas señalizadas en esta zona.</li>';
    toast(list.length ? `${list.length} rutas señalizadas en la zona` : 'No hay rutas señalizadas en esta zona');
  } catch {
    if (!ctrl.signal.aborted) toast('No se pudieron cargar las rutas (servidor ocupado). Inténtalo de nuevo.');
  } finally {
    loading(false);
  }
}
$('#btn-osm-area').onclick = osmInView;
$('#btn-osm-area-map').onclick = osmInView;

// ======================================================================
// Pestañas, panel, atajos
// ======================================================================
function switchTab(name) {
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  $$('.tab-page').forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
  if (name === 'routes') renderSaved();
  if (name === 'explore') { loadForecast(); enterExplore(); } else exitExplore();
  if (document.body.classList.contains('panel-hidden')) togglePanel();
}
$$('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));
function togglePanel() {
  document.body.classList.toggle('panel-hidden');
  setTimeout(() => { map.invalidateSize(); profile.draw(); }, 280);
}
$('#btn-panel').onclick = togglePanel;
if (window.innerWidth <= 760) document.body.classList.add('panel-hidden');

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
  if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
  if (e.key === 'Escape') { map.closePopup(); selLayer.clearLayers(); closeLightbox(); if (pendingPlace) { pendingPlace = null; $('#map').classList.remove('placing'); loadPhotos(); } }
  if (!$('#lightbox').hidden && e.key === 'ArrowRight') $('#lb-next').click();
  if (!$('#lightbox').hidden && e.key === 'ArrowLeft') $('#lb-prev').click();
});

// ======================================================================
// Inicio
// ======================================================================
renderSports();
updateUndo();
if (readHash()) {
  renderSports();
  refreshAll();
  state.waypoints.forEach((_, i) => nameWaypoint(i));
  setTimeout(() => {
    const b = L.latLngBounds(state.waypoints.map((w) => [w.lat, w.lng]));
    map.fitBounds(b, { padding: [80, 80], maxZoom: 15 });
  }, 0);
} else {
  renderWaypointList();
  renderRoute();
}
if (recorder.state === 'paused' && recorder.points.length) {
  toast('Hay una grabación en pausa. Ve a “Grabar” para continuar o terminarla.', 6000);
}

loadPhotos();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
}

// Exponer para depuración
window.senderismapp = { state, map };
