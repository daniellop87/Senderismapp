// Senderal: planificador, navegador y grabador de rutas de senderismo
import { SPORTS, sportById, sportIcon, routeSegment, routeVia, seedSegment, WAYTYPES, SURFACES, SAC, fillElevation } from './router.js';
import { buildTrack, finalizeTrack, computeStats, nearestIndex, ascentDescent, repeatedShare, routeShape, SHAPES } from './track.js';
import { ElevationProfile, gradeColor } from './profile.js';
import { toGPX, parseGPX } from './gpx.js';
import * as store from './storage.js';
import { searchPlaces, reverseName, routeWeather, poisAlongRoute, dailyForecast, POI_TYPES, weatherAlerts, areaPhotos } from './services.js';
import * as photos from './photos.js';
import { driveRoute, currentPosition } from './access.js';
import { downloadTiles, tilesForBounds, cacheInfo, clearTiles } from './offline.js';
import { initUpdater, checkForUpdate, applyPending, currentVersion } from './update.js';
import { sunTimes } from './sun.js';
import { Recorder } from './recorder.js';
import { CATALOG, REGIONS, FEATURES, ACCESS, catalogWaypoints, catalogShape, carTarget } from './catalog.js';
import { CATALOG_TRACKS } from './catalog-tracks.js';
import { decode, encode, simplify } from './polyline.js';
import { turnsOf, nextTurn } from './turns.js';
import { createBackup, restoreBackup } from './backup.js';
import { isNative, PUBLIC_URL, publicBase, shareText, saveFile, canSpeak, say, isIOS } from './native.js';
import * as osm from './osmroutes.js';
import { mapThumb, loadRoutePhotos, routePhoto } from './thumbs.js';
import { CONFIG } from './config.js';
import { hasPro, proEnabled } from './license.js';
import { gate, initPro } from './pro.js';
import {
  icon, toast, loading, formatDist, formatDuration, formatElev, debounce, escapeHtml, downloadFile, slugify, projectOnSegment, haversine,
} from './utils.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// ======================================================================
// Mapa y capas
// ======================================================================
const DEFAULT_BASES = {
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
const BASES = CONFIG.providers.baseMaps || DEFAULT_BASES;
const DEFAULT_OVERLAYS = {
  trails: { name: 'Rutas señalizadas (senderismo)', url: 'https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png', attribution: '<a href="https://waymarkedtrails.org">Waymarked Trails</a>', opacity: 0.8 },
  mtb: { name: 'Rutas BTT señalizadas', url: 'https://tile.waymarkedtrails.org/mtb/{z}/{x}/{y}.png', attribution: '<a href="https://waymarkedtrails.org">Waymarked Trails</a>', opacity: 0.8 },
  hillshade: { name: 'Sombreado del relieve', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}', attribution: 'Relieve © Esri', opacity: 0.35 },
};
const OVERLAYS = CONFIG.providers.overlays || DEFAULT_OVERLAYS;

const prefs = store.getPrefs();
const map = L.map('map', { zoomControl: true, preferCanvas: true, maxZoom: 19, worldCopyJump: true });
map.zoomControl.setPosition('topright');
L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);
const CATALONIA = [[41.75, 1.75], 8];
map.setView(prefs.view?.center || CATALONIA[0], prefs.view?.zoom || CATALONIA[1]);
if (!prefs.view && !location.hash) {
  // Primera vez: si el permiso ya está dado, empezar donde estás; si no, no se pide nada
  navigator.permissions?.query({ name: 'geolocation' }).then(async (r) => {
    if (r.state !== 'granted') return;
    const p = await currentPosition();
    if (!state.waypoints.length && !state.track.length) map.setView([p.lat, p.lng], 12);
  }).catch(() => {});
}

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
    `<h4>Estilo</h4><label><input type="checkbox" id="chk-dim" ${document.body.classList.contains('dim-map') ? 'checked' : ''}> Atenuar mapa (modo noche)</label>` +
    `<label><input type="checkbox" id="chk-light" ${document.documentElement.dataset.theme === 'light' ? 'checked' : ''}> Tema claro (para pleno sol)</label>`;
  m.querySelectorAll('input[name=base]').forEach((i) => i.addEventListener('change', () => {
    map.removeLayer(baseLayers[currentBase]);
    currentBase = i.value;
    baseLayers[currentBase].addTo(map).bringToBack();
    store.setPrefs({ base: currentBase });
  }));
  m.querySelector('#chk-light').addEventListener('change', (e) => setTheme(e.target.checked ? 'light' : 'dark'));
  m.querySelector('#chk-dim').addEventListener('change', (e) => {
    document.body.classList.toggle('dim-map', e.target.checked);
    store.setPrefs({ dim: e.target.checked });
  });
  m.querySelectorAll('input[type=checkbox]:not(#chk-pois):not(#chk-dim):not(#chk-light)').forEach((i) => i.addEventListener('change', () => {
    if (i.checked) overlayLayers[i.value].addTo(map); else map.removeLayer(overlayLayers[i.value]);
    store.setPrefs({ overlays: Object.keys(overlayLayers).filter((k) => map.hasLayer(overlayLayers[k])) });
  }));
  m.querySelector('#chk-pois').addEventListener('change', (e) => (e.target.checked ? poiLayer.addTo(map) : map.removeLayer(poiLayer)));
}
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  $('meta[name=theme-color]').content = t === 'light' ? '#ffffff' : '#0e1a14';
  store.setPrefs({ theme: t });
  profile.draw();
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
      ${i < state.waypoints.length - 1 ? `<button class="btn" data-a="free">${state.segModes[i] === 'free' ? 'Seguir caminos' : `Tramo libre ${icon('i-arrow')}`}</button>` : ''}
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
  $('#wp-count').textContent = n;
  $('#wp-count').hidden = !n;
  $('#sec-points').open ||= n === 1;
  $('#wp-empty').hidden = n > 0 || state.mode === 'track';
  $('#tab-plan').classList.toggle('empty', !n && state.mode !== 'track');
  if (state.mode === 'track') {
    ol.innerHTML = `<li><span class="num start">${icon('i-route')}</span><span class="name">Traza fija (${escapeHtml(state.name || 'importada')})</span>
      <button class="btn" id="btn-to-plan" title="Convertir en ruta editable">Editar</button></li>`;
    $('#btn-to-plan').onclick = trackToPlan;
    return;
  }
  ol.innerHTML = state.waypoints.map((w, i) => {
    const cls = i === 0 ? 'start' : i === n - 1 ? 'end' : '';
    const label = i === 0 ? 'A' : i === n - 1 ? 'B' : i;
    const seg = i < n - 1 ? `<button class="seg-mode ${state.segModes[i] === 'free' ? 'free' : ''}" data-seg="${i}" title="Modo del tramo hasta el siguiente punto">${state.segModes[i] === 'free' ? 'Recta' : 'Senderos'}</button>` : '';
    return `<li draggable="${!isMobile()}" data-i="${i}"><span class="handle">${icon('i-grip')}</span><span class="num ${cls}">${label}</span>
      <span class="name" data-zoom="${i}" title="${escapeHtml(w.name || '')}">${escapeHtml(w.name || `${w.lat.toFixed(4)}, ${w.lng.toFixed(4)}`)}</span>
      ${seg}<button class="del" data-del="${i}" title="Eliminar">${icon('i-x')}</button></li>`;
  }).join('');
}

$('#waypoint-list').addEventListener('click', (e) => {
  const t = e.target;
  if (t.dataset.del != null) removeWaypoint(+t.dataset.del);
  else if (t.dataset.seg != null) toggleSegMode(+t.dataset.seg);
  else if (t.dataset.zoom != null) {
    const w = state.waypoints[+t.dataset.zoom];
    focusOn([w.lat, w.lng], Math.max(map.getZoom(), 15));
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
  const from = dragFrom, to = +li.dataset.i;
  dragFrom = null;
  if (to !== from) moveWaypoint(from, to);
});
function moveWaypoint(from, to) {
  pushHistory();
  const [w] = state.waypoints.splice(from, 1);
  state.waypoints.splice(to, 0, w);
  state.segModes = state.waypoints.slice(1).map(() => 'route');
  refreshAll();
}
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
  if (!$('#layers-menu').hidden) return; // el toque solo cierra el menú de capas
  if (pendingPlace) return placePendingPhoto(e.latlng);
  if (exploring) return showNear(e.latlng);
  if (nav.active) return;
  if (isMobile()) setSheet('peek'); // dejar el mapa a la vista mientras se añaden puntos
  addWaypoint(e.latlng);
});

// ======================================================================
// Cálculo de la ruta (tramo a tramo, con caché: mover un punto solo recalcula sus tramos)
// ======================================================================
let calcCtrl = null;
async function recalc(keep = false) {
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
    if (keep && errs.length) return; // sin conexión: se conserva la traza guardada, no líneas rectas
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
  renderHead();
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
    onRouteChange(has);
    if (!has) renderHead();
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
      icon: L.divIcon({ className: '', html: `<div class="dir-arrow" style="transform:rotate(${ang}deg)"><svg viewBox="0 0 12 12" width="12" height="12"><path d="M2 1.5 11 6 2 10.5 4 6z" fill="currentColor"/></svg></div>`, iconSize: [12, 12], iconAnchor: [6, 6] }),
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
  if (!s) return renderHead();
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
  setTimeout(renderDaylight, 0);
  renderHead();
  const d = s.difficulty;
  $('#difficulty').className = `difficulty ${d.level}`;
  $('#difficulty').innerHTML = `<b>${d.label}</b><span>${d.text}</span>`;

  renderBreakdown('waytype', WAYTYPES, s.breakdown.waytype, s.distance);
  renderBreakdown('surface', SURFACES, s.breakdown.surface, s.distance);
  // Trazas importadas o de OSM no traen tipo de vía: no mostrar un desglose vacío
  for (const k of ['waytype', 'surface']) $(`#bar-${k}`).closest('.breakdown').hidden = Object.keys(s.breakdown[k]).every((x) => x === 'unknown');
  const src = state.osmRoute;
  const cat = !src && CATALOG.find((r) => r.id === state.catalogId);
  $('#route-source').hidden = !src && !cat;
  if (cat) $('#route-source').textContent = `${cat.summary} ${cat.access?.text || ''}`;
  if (src) $('#route-source').innerHTML = `Ruta señalizada <b>${escapeHtml(src.ref || '')}</b> · ${escapeHtml(src.netLabel)} · datos de OpenStreetMap${src.from && src.to ? `<br>${escapeHtml(src.from)} ${icon('i-arrow')} ${escapeHtml(src.to)}` : ''}`;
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
$('#tab-plan').addEventListener('mouseover', (e) => {
  const li = e.target.closest('.legend li');
  if (!li) return;
  const defs = { waytype: WAYTYPES, surface: SURFACES, sac: SAC }[li.dataset.key];
  const color = defs[li.dataset.val]?.color || '#e8590c';
  profile.setHighlight({ key: li.dataset.key, value: li.dataset.val, color });
  selLayer.clearLayers();
  runs(state.track, (p) => (p[li.dataset.key] === li.dataset.val ? 'y' : 'n')).filter((r) => r.key === 'y')
    .forEach((r) => L.polyline(r.ll, { color: '#ffffff', weight: 12, opacity: 0.6, interactive: false }).addTo(selLayer));
});
$('#tab-plan').addEventListener('mouseout', (e) => {
  if (!e.target.closest('.legend li')) return;
  profile.setHighlight(null);
  selLayer.clearLayers();
});
$('#tab-plan').addEventListener('click', (e) => {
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
  if (+b.dataset.alt > 0 && !gate('alternatives')) return;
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
let searchResults = [], searchSel = -1, searchSeq = 0, searchMarker = null;
const doSearch = debounce(async (q) => {
  if (q.length < 3) { $('#search-results').hidden = true; return; }
  const seq = ++searchSeq;
  try {
    const res = await searchPlaces(q, map.getBounds());
    if (seq !== searchSeq) return; // llegó tarde: ya se ha escrito otra cosa
    searchResults = res;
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
  searchMarker?.remove();
  if (exploring) return showNear(L.latLng(r.lat, r.lng));
  if (r.bbox) map.fitBounds([[r.bbox[0], r.bbox[2]], [r.bbox[1], r.bbox[3]]], { maxZoom: 15 });
  else focusOn([r.lat, r.lng], 15);
  const m = (searchMarker = L.marker([r.lat, r.lng]).addTo(map));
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
    if (locating) { focusOn([fix.lat, fix.lon], Math.max(map.getZoom(), 15)); locating = false; }
    if (nav.active) navUpdate(fix);
    $('#rec-alt').textContent = formatElev(fix.ele);
    $('#rec-acc').textContent = fix.accuracy ? `±${Math.round(fix.accuracy)} m` : '–';
  },
  onUpdate: (s) => renderRecording(s),
  onError: (msg) => toast(msg, 4000),
});

$('#btn-locate').onclick = () => {
  locating = true;
  if (lastFix) focusOn([lastFix.lat, lastFix.lon], Math.max(map.getZoom(), 15));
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
  document.body.classList.add('navigating', 'panel-hidden');
  if (isMobile()) { setSheet('peek'); placeLayout(); }
  setTimeout(() => { map.invalidateSize(); profile.draw(); }, 300);
  recorder.watch();
  recorder.lockScreen();
  if (recorder.state === 'idle') recorder.start(); // seguir una ruta también la graba
  $('#btn-locate').classList.add('active');
  $('#btn-nav-follow').textContent = 'Seguir: Sí';
  if (lastFix) navUpdate(lastFix); else toast('Buscando señal GPS…');
}
function stopNav() {
  nav.active = false;
  $('#nav-hud').hidden = true;
  $('#nav-turn').hidden = true;
  $('#map').classList.remove('nav-mode');
  document.body.classList.toggle('navigating', false);
  if (isMobile()) placeLayout();
  recorder.unwatch();
  if (recorder.state !== 'recording') recorder.releaseLock();
  renderLive();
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
    toast(`Te has salido de la ruta (${formatDist(off)})`, 5000);
  } else if (off < 30) nav.offAlerted = false;
  if (left < 30 && !nav.arrived) {
    nav.arrived = true;
    toast('¡Has llegado al destino!', 6000);
    navigator.vibrate?.([200, 100, 200, 100, 400]);
  }
  profile.setHover(i);
  if (nav.follow) map.setView([fix.lat, fix.lon], Math.max(map.getZoom(), 16), { animate: true });
}
$('#btn-navigate').onclick = startNav;
$('#btn-nav-follow').onclick = () => {
  nav.follow = !nav.follow;
  $('#btn-nav-follow').textContent = `Seguir: ${nav.follow ? 'Sí' : 'No'}`;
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

// Barra «ruta en marcha»: estado, tiempo y distancia, con pausa y fin siempre a mano
function renderLive(s = recorder.summary()) {
  const on = s.state !== 'idle', paused = s.state === 'paused';
  $('#live-bar').hidden = !on;
  document.body.classList.toggle('live', on);
  document.body.classList.toggle('live-paused', paused);
  if (!on) return;
  $('#live-state span').textContent = paused ? 'En pausa' : 'Ruta en marcha';
  // parpadeo al ritmo del reloj: una animación continua gasta batería y puede bloquear la app con la pantalla apagada
  $('.live-dot').classList.toggle('off', !paused && !document.hidden && Math.floor(s.duration / 1000) % 2 === 1);
  const gps = $('#live-gps');
  gps.dataset.s = s.signal;
  gps.textContent = { searching: 'Buscando GPS…', good: 'GPS bueno', weak: 'GPS débil', coarse: 'Ubicación aproximada', lost: 'Sin señal GPS' }[s.signal];
  $('#live-time').textContent = formatDuration(s.duration / 1000, true);
  $('#live-dist').textContent = formatDist(s.dist);
  $('#live-toggle span').textContent = paused ? 'Continuar' : 'Pausar';
  $('#live-toggle use').setAttribute('href', paused ? '#i-play' : '#i-pause');
}
// Avisos del GPS: solo con una ruta o navegación en marcha
const gpsAlert = (msg) => { navigator.vibrate?.([300, 150, 300]); toast(msg, 8000); };
recorder.onSignal = (signal) => {
  if (recorder.state !== 'recording' && !nav.active) return;
  if (signal === 'lost') gpsAlert('Sin señal GPS. Sal a un sitio despejado y comprueba que la ubicación está activada.');
  if (signal === 'coarse') gpsAlert(isIOS() ? 'Ubicación aproximada: activa «Ubicación exacta» en Ajustes, Privacidad, Localización.' : 'Ubicación aproximada: activa la ubicación precisa en los permisos.');
};
recorder.onGap = (ms) => gpsAlert(`La app estuvo en segundo plano ${Math.max(1, Math.round(ms / 60000))} min: ese tramo no se ha grabado.`);
// En el navegador (iPhone o Android) el GPS se para con la pantalla apagada; la app de Android no
$('#gps-hint').textContent = isNative() ? 'Puedes apagar la pantalla: se sigue grabando.'
  : isIOS() ? 'En iPhone, deja la app abierta y la pantalla encendida: apagada no se graba.'
  : 'Deja la pantalla encendida. Para grabar con ella apagada, instala la app de Android.';
$('#live-toggle').onclick = () => (recorder.state === 'recording' ? recorder.pause() : recorder.start());
$('#live-stop').onclick = () => finishRoute();

function renderRecording(s) {
  $('#rec-dist').textContent = formatDist(s.dist);
  $('#rec-time').textContent = formatDuration(s.duration / 1000, true);
  $('#rec-up').textContent = formatElev(s.up);
  const hours = s.duration / 3600000;
  $('#rec-speed').textContent = hours > 0.01 ? `${(s.dist / 1000 / hours).toFixed(1).replace('.', ',')} km/h` : '–';
  $('#btn-rec-start').disabled = s.state === 'recording';
  $('#btn-rec-start span').textContent = s.state === 'paused' ? 'Continuar' : 'Empezar ruta';
  $('#btn-rec-pause').disabled = s.state !== 'recording';
  $('#btn-rec-stop').disabled = s.state === 'idle';
  renderLive(s);
  $('#rec-status').textContent = { idle: '', recording: 'Grabando…', paused: 'En pausa' }[s.state];
  recLayer.setLatLngs(s.points.map((p) => [p.lat, p.lon]));
  renderHead();
}

$('#btn-rec-start').onclick = () => {
  recorder.start();
  toast(!isNative() && isIOS() ? 'Ruta en marcha. En iPhone, no apagues la pantalla.' : 'Ruta en marcha', 5000);
};
$('#btn-rec-pause').onclick = () => recorder.pause();
$('#btn-rec-stop').onclick = () => finishRoute();
function finishRoute() {
  if (!confirm('¿Terminar la ruta? Se guardará en Mis rutas.')) return;
  if (nav.active) stopNav();
  const r = recorder.stop();
  recLayer.setLatLngs([]);
  if (r.points.length < 2) return toast('Grabación demasiado corta, no se ha guardado');
  const name = `Grabación ${new Date(r.startedAt).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}`;
  loadTrack(r.points, name);
  saveCurrent(name, { recorded: true, duration: r.duration });
  if (state.savedId) photos.movePhotos('rec', state.savedId).then(loadPhotos);
  switchTab('routes');
}
renderRecording(recorder.summary());

// ======================================================================
// Guardar / cargar / compartir / GPX
// ======================================================================
function currentName() {
  return $('#route-name').value.trim() || state.name || defaultName();
}
function defaultName() {
  const a = state.waypoints[0]?.name, b = state.waypoints[state.waypoints.length - 1]?.name;
  if (a && b && a !== b) return `${a.split(',')[0]} – ${b.split(',')[0]}`;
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
    toast('Ruta guardada');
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
    if (navigator.onLine) recalc(true);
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
      <div class="card-img">${mapThumb(r.track.map((q) => [q[0], q[1]]), thumbLayer())}</div>
      <div class="t">${sportIcon(sp(r.sport))} ${escapeHtml(r.name)}</div>
      <div class="m">${formatDist(r.stats?.distance)} · ${icon('i-up')}${formatElev(r.stats?.up)} · ${r.recorded ? icon('i-rec') + formatDuration((r.duration || 0) / 1000) : formatDuration(r.stats?.time)} · ${escapeHtml(r.stats?.difficulty || '')}${r.stats?.shape ? ` · ${SHAPES[r.stats.shape].label}` : ''}
        <br>${new Date(r.updated).toLocaleDateString('es-ES')} ${r.recorded ? '· grabada' : r.mode === 'track' ? '· importada' : ''}</div>
      <div class="a">
        <button class="btn primary" data-act="open">Abrir</button>
        <details class="more"><summary class="btn" aria-label="Más opciones">${icon('i-more')}</summary>
          <button class="btn" data-act="gpx">GPX</button>
          <button class="btn" data-act="rename">Renombrar</button>
          <button class="btn danger" data-act="del">Borrar</button>
        </details>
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
const routeHash = (r) => `#r=${r.sport}~${r.alt || 0}~${r.waypoints.map((p, i) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}${r.segModes?.[i] === 'free' ? ',f' : ''}`).join(';')}`;
function writeHash() {
  if (state.mode !== 'plan' || !state.waypoints.length) {
    if (location.hash) history_replace('');
    return hideStaleLoops();
  }
  history_replace(routeHash(state));
  hideStaleLoops();
}
function hideStaleLoops() { if (state.rtHash && location.hash !== state.rtHash) { state.rtHash = null; $('#rt-options').hidden = true; } }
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
/** Las trazas grabadas o importadas también se comparten con un enlace: la línea va simplificada en la URL (#t=...). */
function trackLink() {
  let tol = 0.00005, line;
  do { line = simplify(state.track.map((p) => [p.lat, p.lon]), tol); tol *= 1.6; } while (line.length > 900);
  const code = btoa(encode(line)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `#t=${state.sport}~${encodeURIComponent(currentName())}~${code}`;
}
function readTrackHash() {
  const m = location.hash.match(/^#t=([a-z]+)~([^~]*)~([\w-]+)$/);
  if (!m) return false;
  try {
    const pts = decode(atob(m[3].replace(/-/g, '+').replace(/_/g, '/')))
      .filter(([lat, lon]) => Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
      .map(([lat, lon]) => ({ lat, lon, ele: null, waytype: 'unknown', surface: 'unknown', sac: 'none' }));
    if (pts.length < 2) return false;
    state.sport = sportById(m[1]).id;
    loadTrack(pts, decodeURIComponent(m[2]) || 'Ruta compartida');
    return true;
  } catch { return false; }
}
$('#btn-share').onclick = async () => {
  if (state.track.length < 2) return;
  const hash = state.mode === 'plan' ? location.hash : trackLink();
  const r = await shareText({ title: currentName(), text: 'Mira esta ruta', url: publicBase() + hash });
  if (r === 'copied') toast('Enlace copiado al portapapeles');
};

// ======================================================================
// Mapas sin conexión
// ======================================================================
let dlCtrl = null;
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
function renderWeather(w, savedAt) {
  $('#weather').innerHTML = w.map((h) => `<div class="w" title="${h.text} · sensación ${Math.round(h.feels)}° · ráfagas ${Math.round(h.gust)} km/h">
    <span class="small">${new Date(h.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>
    <span class="ic">${h.icon?.startsWith('<svg') ? h.icon : ''}</span><b>${Math.round(h.temp)}°</b>
    <span class="small">Lluvia ${h.pop ?? 0}%</span><span class="small">${Math.round(h.wind)} km/h</span>
    <span class="small muted">km ${(h.dist / 1000).toFixed(1)}</span></div>`).join('');
  const alerts = weatherAlerts(w);
  $('#wx-alerts').innerHTML = (savedAt ? `<li class="info">Sin conexión: previsión guardada el ${new Date(savedAt).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}, para salir el ${new Date(w[0].at).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.</li>` : '')
    + alerts.map((a) => `<li class="${a.level}">${a.text}</li>`).join('');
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
    renderWeather(await routeWeather(pts, start));
  } catch {
    const trip = store.getTrip(state.savedId);
    if (trip?.weather) renderWeather(trip.weather, trip.weatherAt);
    else { box.textContent = 'No se pudo cargar la previsión.'; $('#wx-alerts').innerHTML = ''; }
  }
}, 800);
$('#weather-date').addEventListener('change', loadWeather);

const poiLayer = L.layerGroup().addTo(map);
let pois = [], poiFilter = null, poisFor = null;
$('#btn-pois').onclick = async () => {
  if (state.track.length < 2) return;
  const ul = $('#poi-list');
  ul.innerHTML = '<li>Buscando fuentes, cimas, refugios…</li>';
  $('#poi-chips').innerHTML = '';
  try {
    pois = await poisAlongRoute(state.track);
    poisFor = state.track;
    poiFilter = null;
    renderPois();
  } catch {
    const trip = store.getTrip(state.savedId);
    if (trip?.pois) { pois = trip.pois; poiFilter = null; return renderPois(); }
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
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="poi-marker">${icon(POI_TYPES[p.type]?.ico)}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }) })
      .bindPopup(`<b>${escapeHtml(p.name)}</b><br>${p.label}${p.ele ? ` · ${Math.round(p.ele)} m` : ''}<br><span class="small muted">km ${(p.along / 1000).toFixed(1)} de la ruta · a ${Math.round(p.off)} m</span>`)
      .addTo(poiLayer);
  });
  ul.innerHTML = list.map((p) => `<li data-id="${p.id}">${icon(POI_TYPES[p.type]?.ico)} <span>${escapeHtml(p.name)}${p.ele ? ` (${Math.round(p.ele)} m)` : ''}</span><span class="d">km ${(p.along / 1000).toFixed(1)}</span></li>`).join('');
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
  if (p) focusOn([p.lat, p.lon], Math.max(map.getZoom(), 15));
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
$('#lb-map').onclick = () => { const p = photoList[lbIndex]; closeLightbox(); focusOn([p.lat, p.lon], Math.max(map.getZoom(), 16)); };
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

const QUICK = [['level', 'Fácil', 'i-check'], ['shape', 'circular', 'i-loop'], ['feature', 'lagos', 'i-drop'], ['feature', 'cima', 'i-peak'], ['feature', 'playa', 'i-beach'], ['feature', 'bosque', 'i-tree']]
  .map(([attr, val, id]) => [attr, val, `${icon(id)} ${attr === 'level' ? val : attr === 'shape' ? 'Circular' : { lagos: 'Lagos', cima: 'Cimas', playa: 'Playa', bosque: 'Bosque' }[val]}`]);
const thumbLayer = () => BASES.sat || BASES.topo || Object.values(BASES)[0];
function renderCatalog() {
  $('#quick-chips').innerHTML = QUICK.map(([attr, val, label]) => chip(attr, val, label, attr === 'feature' ? flt.features.has(val) : attr === 'level' ? flt.levels.has(val) : flt.shape === val)
    .replace(`data-${attr}="${val}"`, attr === 'shape' && flt.shape === val ? 'data-shape=""' : `data-${attr}="${val}"`)).join('');
  $('#region-chips').innerHTML = chip('region', '', 'Todas', !flt.region) + REGIONS.map((r) => chip('region', r, r, flt.region === r)).join('');
  $('#feature-chips').innerHTML = Object.entries(FEATURES).map(([k, l]) => chip('feature', k, l, flt.features.has(k))).join('');
  $('#shape-chips').innerHTML = chip('shape', '', 'Todos', !flt.shape) + Object.entries(SHAPES).map(([k, v]) => chip('shape', k, v.label, flt.shape === k)).join('');
  $('#level-chips').innerHTML = LEVELS.map((l) => chip('level', l, l, flt.levels.has(l))).join('');
  $('#day-chips').innerHTML = [0, 1, 2, 3, 4, 5, 6].map((i) => chip('day', i, fmtDay(i), flt.day === i)).join('');
  $('#good-weather').checked = flt.good;

  const active = flt.features.size + flt.levels.size + (flt.shape ? 1 : 0) + (flt.good ? 1 : 0) + (flt.region ? 1 : 0);
  $('#filter-count').hidden = !active;
  $('#filter-count').textContent = active;

  const pills = [
    flt.region && ['data-region=""', flt.region],
    ...[...flt.levels].map((v) => [`data-level="${v}"`, v]),
    flt.shape && ['data-shape=""', SHAPES[flt.shape].label],
    ...[...flt.features].map((v) => [`data-feature="${v}"`, FEATURES[v]]),
    flt.good && ['data-good="0"', `Buen tiempo ${fmtDay(flt.day).toLowerCase()}`],
  ].filter(Boolean);
  $('#active-chips').hidden = !pills.length;
  $('#active-chips').innerHTML = pills.map(([attr, label]) => `<button class="chip pill" ${attr}>${escapeHtml(label)} ${icon('i-x')}</button>`).join('')
    + '<button class="link-btn" data-clear>Quitar filtros</button>';

  const items = CATALOG.map((r, i) => ({ r, w: forecast?.[i]?.[flt.day], shape: catalogShape(r) }));
  const list = items.filter(({ r, w, shape }) =>
    (!flt.region || r.region === flt.region) &&
    [...flt.features].every((f) => r.features?.includes(f)) &&
    (!flt.shape || shape === flt.shape) &&
    (!flt.levels.size || flt.levels.has(r.level)) &&
    (!flt.good || (w && w.good)));
  $('#btn-apply-filters').textContent = list.length === 1 ? 'Ver 1 ruta' : `Ver ${list.length} rutas`;
  $('#catalog-count').textContent = `${list.length} de ${CATALOG.length} rutas` + (flt.good && !forecast ? ' · cargando previsión…' : '');
  $('#catalog-list').innerHTML = list.map(({ r, w, shape }) => {
    const photo = routePhoto(r.id);
    const hours = r.km / 4.5 + r.up / 600;
    const map = mapThumb(decode(CATALOG_TRACKS[r.id] || ''), thumbLayer());
    return `
    <li data-id="${r.id}">
      <div class="card-img ${photo ? 'has-photo' : ''}">
        ${photo ? `<img class="photo" src="${escapeHtml(photo.src)}" alt="${escapeHtml(r.name)}" loading="lazy">` : ''}
        ${map}
        <span class="badge lvl ${LEVELS.indexOf(r.level) === 0 ? 'l1' : LEVELS.indexOf(r.level) === 1 ? 'l2' : 'l3'}">${r.level}</span>
        ${w ? `<span class="badge wxb ${w.good ? '' : 'bad'}">${w.icon} ${Math.round(w.tmax)}°${w.good ? '' : ' · mal día'}</span>` : ''}
      </div>
      ${photo ? `<a class="credit" href="${escapeHtml(photo.page)}" target="_blank" rel="noopener">Foto: ${escapeHtml(photo.credit)}</a>` : ''}
      <div class="t">${escapeHtml(r.name)}</div>
      <div class="a">${escapeHtml(r.area)}</div>
      <div class="card-stats">
        <div><b>${String(r.km).replace('.', ',')}</b><span>km</span></div>
        <div><b>${r.up.toLocaleString('es-ES')}</b><span>m subida</span></div>
        <div><b>${Math.floor(hours)} h ${String(Math.round((hours % 1) * 4) * 15 % 60).padStart(2, '0')}</b><span>aprox.</span></div>
        <div class="shape-mini ${shape}">${shapeIcon(shape)}<span>${SHAPES[shape].label}</span></div>
      </div>
    </li>`;
  }).join('') || '<li class="empty">Ninguna ruta cumple todos los filtros. Quita alguno.</li>';
  $$('#catalog-list img').forEach((i) => { i.onerror = () => { i.closest('.card-img')?.classList.remove('has-photo'); i.remove(); }; });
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

$('#btn-apply-filters').onclick = () => { $('#more-filters').open = false; $('#tab-explore').scrollTop = 0; };
$('#tab-explore').addEventListener('click', (e) => {
  if (e.target.closest('[data-clear]')) {
    Object.assign(flt, { region: null, shape: null, good: false });
    flt.features.clear(); flt.levels.clear();
    $('#good-weather').checked = false;
    return renderCatalog();
  }
  const b = e.target.closest('button.chip');
  if (!b) return;
  const d = b.dataset;
  if (d.good !== undefined) { flt.good = false; $('#good-weather').checked = false; }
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
  if (e.target.closest('a')) return; // crédito de la foto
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
const exploreLayer = L.layerGroup(); // rutas destacadas
const nearLayer = L.layerGroup(); // resultados «En el mapa»
let exploreMode = 'featured';
const catLines = Object.fromEntries(Object.entries(CATALOG_TRACKS).map(([id, enc]) => [id, decode(enc)]));
const LEVEL_COLOR = { Fácil: '#5b8f6e', Moderada: '#2f6b4a', Difícil: '#123524' };
const hiddenWhileExploring = [routeLayer, wpLayer, photoLayer, accessLayer, poiLayer, selLayer];
let exploredOnce = false, osmCtrl = null;
let found = [], foundSel = null;
const osmGeomCache = new Map();

function enterExplore() {
  loadRoutePhotos().then((p) => p && renderCatalog());
  if (exploring) return;
  exploring = true;
  document.body.classList.add('exploring');
  hiddenWhileExploring.forEach((l) => map.removeLayer(l));
  hideHover();
  showExploreLayers();
  renderCatalog();
  if (!exploredOnce && !state.track.length) {
    exploredOnce = true;
    map.fitBounds(L.latLngBounds(Object.values(catLines).flat()), { padding: [40, 40] });
  }
}
// Cada modo dibuja solo lo suyo, para no mezclar líneas en el mapa
function showExploreLayers() {
  const onMap = exploreMode === 'map';
  map.removeLayer(onMap ? exploreLayer : nearLayer);
  (onMap ? nearLayer : exploreLayer).addTo(map);
  $('#explore-bar').hidden = !onMap;
}
function setExploreMode(mode) {
  exploreMode = mode;
  $('#mode-map').hidden = mode !== 'map';
  $('#mode-featured').hidden = mode !== 'featured';
  $$('#explore-mode button').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  $('#tab-explore').scrollTop = 0;
  if (exploring) showExploreLayers();
  renderHead();
}
$('#explore-mode').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mode]');
  if (!b) return;
  setExploreMode(b.dataset.mode);
  if (isMobile()) setSheet(exploreMode === 'map' ? 'mid' : 'full');
});
function exitExplore() {
  if (!exploring) return;
  exploring = false;
  document.body.classList.remove('exploring');
  [exploreLayer, nearLayer].forEach((l) => map.removeLayer(l));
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
let hoverLine = null;
$('#catalog-list').addEventListener('mouseover', (e) => {
  const li = e.target.closest('li[data-id]');
  if (!li || !exploring) return;
  if (hoverLine) exploreLayer.removeLayer(hoverLine);
  const line = catLines[li.dataset.id];
  if (line) hoverLine = L.polyline(line, { color: '#e4ebe6', weight: 12, opacity: 0.55, interactive: false }).addTo(exploreLayer).bringToBack();
});

// ---------- «En el mapa»: cada ruta encontrada con su color y su número, igual en el mapa y en la lista ----------
const NEAR_RADIUS = 3000;
const ROUTE_COLORS = ['#c0392b', '#1f6fb2', '#7b4fa8', '#c96f12', '#0f7a63', '#8a5a2b', '#b8336a', '#3d4f9e'];
const km = (v) => `${String(v).replace('.', ',')} km`;

const catFound = (r, extra) => ({
  key: `c${r.id}`, name: r.name, sub: `${km(r.km)} · ${r.level}${extra}`, lines: [catLines[r.id] || []], open: () => openCatalog(r.id),
});
const osmFound = (r) => ({
  key: `o${r.id}`, name: r.ref ? `${r.ref} · ${r.name}` : r.name,
  sub: [r.netLabel, r.km && km(r.km), r.roundtrip && 'circular'].filter(Boolean).join(' · '), lines: r.lines, open: () => openOsm(r.id),
});

function drawFound(from) {
  found.forEach((f) => {
    f.group?.remove();
    const pts = f.lines.flat();
    if (!pts.length) return;
    const sel = f.key === foundSel, dim = foundSel && !sel;
    const group = (f.group = L.featureGroup().addTo(nearLayer));
    L.polyline(f.lines, { color: '#fff', weight: sel ? 11 : 7, opacity: dim ? 0.35 : 0.95, interactive: false }).addTo(group);
    L.polyline(f.lines, { color: f.color, weight: sel ? 6 : 4, opacity: dim ? 0.35 : 1, interactive: false }).addTo(group);
    L.polyline(f.lines, { color: '#000', weight: 20, opacity: 0 }).addTo(group).on('click', (e) => { L.DomEvent.stopPropagation(e); selectFound(f.key); });
    // el número va en el tramo más cercano al punto tocado
    if (from) f.anchor = pts.reduce((a, b) => (haversine([from.lat, from.lng], b) < haversine([from.lat, from.lng], a) ? b : a));
    f.anchor ||= pts[Math.floor(pts.length / 2)];
    L.marker(f.anchor, { icon: L.divIcon({ className: '', html: `<div class="num-marker ${sel ? 'sel' : ''}" style="background:${f.color}">${f.n}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }), zIndexOffset: sel ? 1000 : 0 })
      .on('click', (e) => { L.DomEvent.stopPropagation(e); selectFound(f.key); }).addTo(group);
    if (sel) group.bringToFront?.();
  });
}

function listFound() {
  $('#near-list').innerHTML = found.map((f) => `<li data-key="${f.key}" class="${f.key === foundSel ? 'sel' : ''}">
    <span class="num-dot" style="background:${f.color}">${f.n}</span>
    <div class="txt"><div class="n">${escapeHtml(f.name)}</div><div class="s">${escapeHtml(f.sub)}</div></div>
    ${f.key === foundSel ? '<button class="btn primary" data-go>Abrir ruta</button>' : ''}</li>`).join('');
}

function showFound(items, title, from) {
  found.forEach((f) => f.group?.remove());
  found = items.map((f, i) => ({ ...f, n: i + 1, color: ROUTE_COLORS[i % ROUTE_COLORS.length] }));
  foundSel = null;
  $('#near-help').hidden = found.length > 0;
  $('#near-box').hidden = false;
  $('#near-title').textContent = title;
  drawFound(from);
  listFound();
}

function selectFound(key) {
  foundSel = key;
  const f = found.find((x) => x.key === key);
  if (!f) return;
  drawFound();
  listFound();
  if (isMobile()) setSheet('mid');
  else if (document.body.classList.contains('panel-hidden')) togglePanel();
  const pts = f.lines.flat();
  if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [50, 50] });
  $(`#near-list li[data-key="${key}"]`)?.scrollIntoView({ block: 'nearest' });
}
$('#near-list').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-key]');
  if (!li) return;
  if (e.target.closest('[data-go]')) return found.find((f) => f.key === li.dataset.key)?.open();
  selectFound(li.dataset.key);
});

async function showNear(latlng) {
  osmCtrl?.abort();
  const ctrl = (osmCtrl = new AbortController());
  setExploreMode('map');
  nearLayer.clearLayers();
  L.circle(latlng, { radius: NEAR_RADIUS, color: '#1b4d34', weight: 2, dashArray: '6 6', fillColor: '#1b4d34', fillOpacity: 0.06, interactive: false }).addTo(nearLayer);
  L.circleMarker(latlng, { radius: 5, color: '#fff', weight: 2, fillColor: '#1b4d34', fillOpacity: 1, interactive: false }).addTo(nearLayer);
  if (isMobile()) setSheet('mid');
  else if (document.body.classList.contains('panel-hidden')) togglePanel();
  map.fitBounds(latlng.toBounds(NEAR_RADIUS * 2), { padding: [10, 10] });

  // 1) Rutas destacadas que pasan cerca (al instante, sin conexión)
  const cat = CATALOG.map((r) => ({ r, d: osm.distanceToLines(latlng.lat, latlng.lng, [catLines[r.id] || []]) }))
    .filter((x) => x.d < NEAR_RADIUS * 1.7).sort((a, b) => a.d - b.d).map(({ r, d }) => catFound(r, ` · a ${formatDist(d)}`));
  showFound(cat, 'Buscando rutas señalizadas…', latlng);
  $('#near-help').hidden = true;
  // 2) Rutas señalizadas de OpenStreetMap
  try {
    const list = await osm.routesInBounds(latlng.toBounds(NEAR_RADIUS * 2), ctrl.signal);
    if (ctrl.signal.aborted) return;
    const all = [...cat, ...list.filter((r) => r.lines.length).sort((a, b) => (a.km ?? 999) - (b.km ?? 999)).map(osmFound)];
    showFound(all, all.length ? `${all.length} ${all.length === 1 ? 'ruta' : 'rutas'} cerca: toca una` : 'No hay rutas cerca de este punto', latlng);
  } catch {
    if (!ctrl.signal.aborted) $('#near-title').textContent = 'No se pudo buscar (servidor ocupado). Vuelve a tocar el mapa.';
  }
}

async function getOsmGeometry(id) {
  if (!osmGeomCache.has(id)) {
    loading(true, 'Cargando ruta de OpenStreetMap…');
    try { osmGeomCache.set(id, await osm.routeGeometry(id)); } finally { loading(false); }
  }
  return osmGeomCache.get(id);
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

// ---------- Rutas señalizadas de toda la zona visible ----------
async function osmInView() {
  setExploreMode('map');
  if (map.getZoom() < 11) return toast('Acércate un poco más al mapa para buscar las rutas de la zona');
  osmCtrl?.abort();
  const ctrl = (osmCtrl = new AbortController());
  loading(true, 'Buscando rutas señalizadas en la zona…');
  try {
    const list = await osm.routesInBounds(map.getBounds(), ctrl.signal);
    if (ctrl.signal.aborted) return;
    nearLayer.clearLayers();
    const all = list.filter((r) => r.lines.length).sort((a, b) => a.name.localeCompare(b.name, 'es')).map(osmFound);
    showFound(all, all.length ? `${all.length} ${all.length === 1 ? 'ruta' : 'rutas'} en la zona: toca una` : 'No hay rutas señalizadas en esta zona');
    if (isMobile()) setSheet('mid');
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
function switchTab(name, open = true) {
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  $$('.tab-page').forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
  if (name === 'routes') renderSaved();
  if (name === 'explore') { loadForecast(); enterExplore(); } else exitExplore();
  renderHead();
  if (open && document.body.classList.contains('panel-hidden')) togglePanel();
  if (open && isMobile() && (name === 'explore' || name === 'routes')) setSheet(name === 'explore' && exploreMode === 'map' ? 'mid' : 'full'); // son listas visuales: a pantalla completa
  if (open && isMobile() && name === 'record') setSheet('mid'); // el botón de empezar, a la vista
}
$$('.tab').forEach((t) => t.addEventListener('click', () => {
  // En el móvil, tocar la pestaña activa pliega o despliega el panel
  if (isMobile() && t.classList.contains('active')) return togglePanel();
  switchTab(t.dataset.tab);
}));
function togglePanel() {
  const hide = !document.body.classList.contains('panel-hidden');
  if (isMobile()) return setSheet(hide ? 'peek' : 'mid');
  document.body.classList.toggle('panel-hidden', hide);
  setTimeout(() => { map.invalidateSize(); profile.draw(); }, 280);
}
$('#btn-panel').onclick = togglePanel;

// ---------- Móvil: cabecera del panel, secciones de la ruta y panel deslizante ----------
function isMobile() { return window.innerWidth <= 760; }

/** Cabecera del panel: lo esencial y la acción principal de cada pestaña, visible también con el panel plegado. */
function renderHead() {
  const tab = $('.tab.active')?.dataset.tab || 'plan';
  const rec = recorder.summary();
  const s = state.stats;
  const n = state.waypoints.length;
  let title, sub, act, icon;
  if (tab === 'explore') {
    [title, sub, act, icon] = exploreMode === 'map' ? ['Explorar', 'Toca el mapa', 'Buscar aquí', 'search'] : ['Explorar', 'Rutas de Cataluña', 'Mapa', 'compass'];
  } else if (tab === 'routes') {
    const c = store.listRoutes().length;
    [title, sub, act, icon] = ['Mis rutas', c ? `${c} ${c === 1 ? 'guardada' : 'guardadas'}` : 'Aún no hay ninguna', 'Importar', 'upload'];
  } else if (tab === 'record') {
    if (rec.state === 'idle') [title, sub, act, icon] = ['Grabar salida', 'Registra tu recorrido con el GPS', 'Empezar', 'rec'];
    else {
      title = `${formatDist(rec.dist)} · ${formatDuration(rec.duration / 1000, true)}`;
      sub = `${rec.state === 'recording' ? 'Grabando' : 'En pausa'} · +${formatElev(rec.up)}`;
      [act, icon] = rec.state === 'recording' ? ['Pausar', 'pause'] : ['Continuar', 'rec'];
    }
  } else if (s && state.track.length > 1) {
    title = `${formatDist(s.distance)} · ${formatDuration(s.time)}`;
    sub = [`+${formatElev(s.up)}`, s.difficulty.label, state.shape && SHAPES[state.shape].label.replace(/ \(.*/, '')].filter(Boolean).join(' · ');
    [act, icon] = ['Navegar', 'nav'];
  } else {
    [title, sub, act, icon] = ['Nueva ruta', n ? 'Toca el mapa para poner el destino' : 'Toca el mapa para empezar', 'Circular', 'loop'];
  }
  $('#sh-title').textContent = title;
  $('#sh-sub').textContent = sub;
  $('#sh-act span').textContent = act;
  $('#sh-act use').setAttribute('href', `#i-${icon}`);
  $('.tab[data-tab=record]').classList.toggle('recording', rec.state === 'recording');
  document.body.classList.toggle('rec-on', rec.state === 'recording');
  $('#sh-act').hidden = tab === 'record' && rec.state !== 'idle'; // pausa y fin ya están en la barra de arriba
  document.body.classList.toggle('has-points', state.mode === 'plan' && n > 0);
  $('#fab-undo').hidden = $('#btn-undo').disabled;
}
$('#sh-act').onclick = () => {
  const tab = $('.tab.active').dataset.tab;
  if (tab === 'explore' && exploreMode === 'map') $('#btn-osm-area').click();
  else if (tab === 'explore') { setExploreMode('map'); setSheet('mid'); }
  else if (tab === 'routes') $('#gpx-file').click();
  else if (tab === 'record') $(recorder.state === 'recording' ? '#btn-rec-pause' : '#btn-rec-start').click();
  else if (state.track.length > 1) $('#btn-navigate').click();
  else {
    $('#roundtrip').open = true;
    setSheet('mid');
    $('#roundtrip').scrollIntoView({ block: 'center' });
  }
};
$('#fab-undo').onclick = () => $('#btn-undo').click();

let areaFor = null;
function onRouteChange(has) {
  if (areaFor !== state.track) { areaFor = state.track; $('#area-photos').innerHTML = ''; }
  const had = document.body.classList.contains('has-route');
  document.body.classList.toggle('has-route', has);
  // Con la ruta hecha, los puntos se pliegan para dejar sitio a lo importante
  if (has !== had) $('#sec-points').open = !has;
  $('#route-more').hidden = !has;
}

/** Coloca cada pieza donde toca según el ancho: barra inferior, perfil dentro del panel y pie en «Mis rutas». */
function placeLayout() {
  const m = isMobile();
  const panel = $('#panel');
  if (m) $('#app').append($('.tabs')); else $('#sheet-head').after($('.tabs'));
  (m ? $('#tab-routes') : panel).append($('.panel-foot'));
  if (m && !nav.active) $('#route-summary').prepend($('#profile')); else $('#nav-hud').before($('#profile'));
  profile.draw();
}

const sheet = { snap: 'peek' };
function sheetHeights() {
  const free = window.innerHeight - $('.tabs').offsetHeight;
  return { peek: 84, mid: Math.round(free * 0.52), full: Math.round(free - $('#topbar').getBoundingClientRect().bottom - 10) };
}
const applySheetHeight = (h) => document.documentElement.style.setProperty('--sheet-h', `${h}px`);
function setSheet(snap) {
  sheet.snap = snap;
  if (!isMobile()) return;
  applySheetHeight(sheetHeights()[snap]);
  document.body.classList.toggle('sheet-peek', snap === 'peek');
  document.body.classList.toggle('sheet-full', snap === 'full');
  document.body.classList.toggle('panel-hidden', snap === 'peek');
  setTimeout(() => profile.draw(), 320);
}

// En el móvil el mapa se encuadra en la parte que queda libre entre el buscador y el panel
const coveredBottom = () => (nav.active ? 280 : $('.tabs').offsetHeight + sheetHeights()[sheet.snap === 'peek' ? 'peek' : 'mid']);
const fitBoundsBase = map.fitBounds.bind(map);
map.fitBounds = (b, o = {}) => (isMobile()
  ? fitBoundsBase(b, { maxZoom: o.maxZoom, paddingTopLeft: [28, 84], paddingBottomRight: [72, coveredBottom() + 24] })
  : fitBoundsBase(b, o));
function focusOn(latlng, zoom) {
  if (!isMobile()) return map.setView(latlng, zoom);
  const shift = (coveredBottom() - 70) / 2;
  return map.setView(map.unproject(map.project(latlng, zoom).add([0, shift]), zoom), zoom);
}

(function initSheet() {
  const panel = $('#panel');
  const head = $('#sheet-head');
  let drag = null; let justDragged = false;
  const start = (y, page) => {
    if (!isMobile()) return;
    drag = { y0: y, h0: panel.getBoundingClientRect().height, moved: false, page, samples: [[performance.now(), y]] };
  };
  const move = (y, ev) => {
    if (!drag) return;
    const dy = y - drag.y0;
    if (!drag.moved) {
      if (Math.abs(dy) < 7) return;
      // Desde el contenido solo se arrastra hacia abajo y estando arriba del todo
      if (drag.page && (dy < 0 || drag.page.scrollTop > 0)) { drag = null; return; }
      drag.moved = true;
      document.body.classList.add('sheet-dragging');
      document.body.classList.toggle('sheet-peek', false);
    }
    if (ev && ev.cancelable) ev.preventDefault();
    const H = sheetHeights();
    applySheetHeight(Math.max(H.peek, Math.min(H.full, drag.h0 - dy)));
    drag.samples.push([performance.now(), y]);
    if (drag.samples.length > 5) drag.samples.shift();
  };
  const end = () => {
    if (!drag) return;
    const d = drag; drag = null;
    if (!d.moved) return;
    document.body.classList.toggle('sheet-dragging', false);
    justDragged = true; setTimeout(() => { justDragged = false; }, 60);
    const h = panel.getBoundingClientRect().height;
    const [t0, y0] = d.samples[0]; const [t1, y1] = d.samples[d.samples.length - 1];
    const v = (y1 - y0) / Math.max(1, t1 - t0); // px/ms, positivo = hacia abajo
    const H = sheetHeights();
    const order = ['peek', 'mid', 'full'];
    let target;
    // Gesto rápido: siguiente posición, desde donde se suelta, en la dirección del gesto
    if (v > 0.5) target = [...order].reverse().find((k) => H[k] <= h + 20) || 'peek';
    else if (v < -0.5) target = order.find((k) => H[k] >= h - 20) || 'full';
    else target = order.reduce((a, b) => (Math.abs(H[b] - h) < Math.abs(H[a] - h) ? b : a));
    setSheet(target);
  };

  for (const el of [$('#sheet-grip'), head]) {
    el.addEventListener('pointerdown', (e) => { if (e.button === 0) start(e.clientY, null); });
    el.addEventListener('click', (e) => {
      if (justDragged) { e.stopPropagation(); e.preventDefault(); return; }
      if (e.target.closest('#sh-act')) return;
      setSheet(sheet.snap === 'mid' ? (el === head ? 'peek' : 'full') : 'mid');
    }, true);
  }
  window.addEventListener('pointermove', (e) => { if (drag && !drag.page) move(e.clientY, e); });
  window.addEventListener('pointerup', () => { if (drag && !drag.page) end(); });
  window.addEventListener('pointercancel', () => { if (drag && !drag.page) end(); });

  // Contenido: deslizar hacia abajo estando arriba del todo baja el panel
  $$('.tab-page').forEach((page) => {
    page.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1 && !e.target.closest('.handle, input[type=range]')) start(e.touches[0].clientY, page);
    }, { passive: true });
    page.addEventListener('touchmove', (e) => { if (drag && drag.page === page) move(e.touches[0].clientY, e); }, { passive: false });
    page.addEventListener('touchend', () => { if (drag && drag.page) end(); });
    page.addEventListener('touchcancel', () => { if (drag && drag.page) end(); });
  });

  let wasMobile = isMobile();
  window.addEventListener('resize', debounce(() => {
    if (isMobile() !== wasMobile) { wasMobile = isMobile(); placeLayout(); }
    if (wasMobile) setSheet(sheet.snap);
    else document.body.classList.toggle('sheet-peek', false);
  }, 150));
  placeLayout();
  setSheet('peek');
  renderHead();
})();

// Reordenar puntos con el dedo (el arrastre nativo del navegador no funciona en pantallas táctiles)
(function touchReorder() {
  const ol = $('#waypoint-list');
  let from = null, over = null;
  const clear = () => ol.querySelectorAll('.drop, .dragging').forEach((l) => l.classList.toggle('drop', false) || l.classList.toggle('dragging', false));
  ol.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !e.target.closest('.handle')) return;
    e.preventDefault();
    const li = e.target.closest('li[data-i]');
    from = +li.dataset.i; over = from;
    li.classList.add('dragging');
    navigator.vibrate?.(10);
  });
  window.addEventListener('pointermove', (e) => {
    if (from == null) return;
    const li = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#waypoint-list li[data-i]');
    if (!li) return;
    over = +li.dataset.i;
    ol.querySelectorAll('li').forEach((l) => l.classList.toggle('drop', l === li && over !== from));
  });
  window.addEventListener('pointerup', () => {
    if (from == null) return;
    const a = from, b = over; from = null;
    clear();
    if (a !== b) moveWaypoint(a, b);
  });
  window.addEventListener('pointercancel', () => { if (from != null) { from = null; clear(); } });
})();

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
// Si el enlace es una ruta guardada se abre esa copia: así funciona también sin conexión
const savedMatch = location.hash.startsWith('#r=') && store.listRoutes().find((r) => r.mode === 'plan' && r.waypoints?.length > 1 && routeHash(r) === location.hash);
if (savedMatch) openSaved(savedMatch.id);
else if (readTrackHash()) renderSports();
else if (readHash()) {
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

// ======================================================================
// Actualización automática desde git (ver js/update.js y .github/workflows/deploy.yml)
// ======================================================================
const updateSafe = () => !nav.active && recorder.state !== 'recording' && !dlCtrl && !rtBusy && $('#lightbox').hidden !== false && !$('#sos').open
  && !document.activeElement?.matches?.('input:not([type=range]), textarea');
$('#app-version').textContent = currentVersion();
if (!isNative()) initUpdater({
  isSafe: updateSafe,
  beforeReload: () => {
    // Al recargar se conserva lo que estabas viendo: el plan va en la URL; la ruta abierta y la pestaña, aquí
    sessionStorage.setItem('restore', JSON.stringify({ savedId: state.mode === 'track' ? state.savedId : null, tab: $('.tab.active')?.dataset.tab, panelHidden: document.body.classList.contains('panel-hidden'), snap: sheet.snap }));
  },
  onStatus: (st, v) => {
    if (st === 'updating') {
      $('#update-bar').hidden = true;
      toast(`Actualizando a la versión ${v.version}${v.message ? ` · ${v.message}` : ''}…`, 2500);
    } else if (st === 'available') {
      $('#update-text').textContent = `Nueva versión ${v.version}${v.message ? ` · ${v.message}` : ''}`;
      $('#update-bar').hidden = false;
    }
  },
});
$('#btn-update-now').onclick = () => { $('#update-bar').hidden = true; applyPending(); };
$('#btn-update-later').onclick = () => { $('#update-bar').hidden = true; };
$('#btn-check-update').onclick = async () => {
  const b = $('#btn-check-update');
  b.textContent = 'Buscando…';
  const r = await checkForUpdate({ manual: true });
  b.textContent = 'Buscar actualizaciones';
  if (r.text) toast(r.text, r.state === 'deploying' ? 7000 : 3500);
};
(function restoreAfterUpdate() {
  const raw = sessionStorage.getItem('restore');
  if (!raw) return;
  sessionStorage.removeItem('restore');
  try {
    const r = JSON.parse(raw);
    if (r.savedId && !location.hash && store.getRoute(r.savedId)) openSaved(r.savedId);
    if (r.tab) switchTab(r.tab);
    if (r.snap && isMobile()) setSheet(r.snap);
    if (!isMobile()) document.body.classList.toggle('panel-hidden', !!r.panelHidden);
    toast(`App actualizada a la versión ${currentVersion()}`, 3000);
  } catch { /* nada que restaurar */ }
})();

// ======================================================================
// Instalar como app (PWA)
// ======================================================================
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#btn-install').hidden = false; });
window.addEventListener('appinstalled', () => { $('#btn-install').hidden = true; toast('App instalada'); });
$('#btn-install').onclick = async () => {
  if (!installEvt) return;
  installEvt.prompt();
  await installEvt.userChoice.catch(() => null);
  installEvt = null;
  $('#btn-install').hidden = true;
};

// ======================================================================
// Ruta circular automática: una vuelta de la distancia elegida que empieza y acaba en el mismo punto
// ======================================================================
let rtBusy = false, rtSeed = 0;
const offsetLL = (p, distM, bearingDeg) => {
  const R = 6371000, br = (bearingDeg * Math.PI) / 180, la = (p.lat * Math.PI) / 180, lo = (p.lng * Math.PI) / 180, d = distM / R;
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(br));
  const lo2 = lo + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return { lat: (la2 * 180) / Math.PI, lng: (lo2 * 180) / Math.PI };
};
const segLength = (seg) => seg.points.reduce((a, p, i, arr) => (i ? a + haversine([arr[i - 1].lat, arr[i - 1].lon], [p.lat, p.lon]) : 0), 0);
function spurAt(inSeg, outSeg) {
  const a = inSeg.points.slice(-400), b = outSeg.points;
  let k = 0, len = 0;
  while (k < b.length - 1 && k < 400) {
    const q = b[k + 1];
    let near = Infinity;
    for (const p of a) { const d = haversine([p.lat, p.lon], [q.lat, q.lon]); if (d < near) near = d; if (near < 12) break; }
    if (near >= 12) break;
    len += haversine([b[k].lat, b[k].lon], [q.lat, q.lon]);
    k++;
  }
  return len > 40 ? { point: { lat: b[k].lat, lng: b[k].lon }, len } : null;
}
$('#rt-km').oninput = () => { $('#rt-km-v').textContent = `${$('#rt-km').value} km`; };
async function roundTripStart() {
  if ($('#rt-from').value === 'gps') {
    if (lastFix) return { lat: lastFix.lat, lng: lastFix.lon };
    toast('Buscando tu posición…');
    const p = await currentPosition();
    return { lat: p.lat, lng: p.lon ?? p.lng };
  }
  if (state.mode === 'plan' && state.waypoints.length) return { ...state.waypoints[0] };
  const c = map.getCenter();
  return { lat: c.lat, lng: c.lng };
}
/** Una vuelta en la dirección dada: ajusta el tamaño, quita los culs-de-sac y mide el resultado real. */
async function buildLoop(start, target, bearing, sport, until, signal) {
  const route = (wps) => routeVia(wps, { profile: sport.profile, signal });
  let radius = target / (2 * Math.PI) / 1.3; // los senderos dan más vueltas que un círculo
  let best = null;
  for (let attempt = 0; attempt < 3 && !(best && Date.now() > until); attempt++) {
    const center = offsetLL(start, radius, bearing);
    const n = target > 15000 ? 4 : 3;
    const ring = Array.from({ length: n }, (_, k) => offsetLL(center, radius, bearing + 180 + (360 / (n + 1)) * (k + 1)));
    const wps = [start, ...ring, start];
    let segs = await route(wps);
    // Si se llega a un punto y se vuelve por el mismo camino, el punto se lleva a donde se separan
    let moved = false;
    for (let i = 1; i < wps.length - 1; i++) {
      const sp = spurAt(segs[i - 1], segs[i]);
      if (sp) { wps[i] = sp.point; moved = true; }
    }
    if (moved) segs = await route(wps);
    const pts = buildTrack(segs);
    const total = pts[pts.length - 1].dist, repeat = repeatedShare(pts);
    const opt = { wps, segs, total, up: ascentDescent(pts).up, repeat, score: Math.abs(total - target) / target + repeat };
    if (!best || opt.score < best.score) best = opt;
    if (Math.abs(total - target) / target < 0.15) break;
    radius *= Math.max(0.5, Math.min(1.8, target / total));
  }
  return best;
}
let rtOptions = [];
async function generateRoundTrip(again = false) {
  if (rtBusy) return;
  if (!ensurePlanMode()) return;
  rtBusy = true;
  const btn = $('#btn-rt');
  btn.disabled = true;
  loading(true, 'Buscando vueltas por senderos…');
  try {
    const start = await roundTripStart();
    rtSeed = again ? rtSeed + 1 : 0;
    const target = +$('#rt-km').value * 1000;
    const sport = sportById(state.sport);
    rtOptions = [];
    pushHistory();
    // Cada vuelta se enseña en cuanto está: el servidor tarda varios segundos en cada una
    await Promise.all((hasPro() ? [0, 120, 240] : [0]).map(async (b) => {
      try {
        const o = await buildLoop(start, target, b + rtSeed * 47, sport, Date.now() + 12000);
        if (!o) return;
        o.segs.forEach((g, i) => seedSegment(o.wps[i], o.wps[i + 1], sport.profile, g.points));
        rtOptions.push(o);
        if (rtOptions.length === 1) { applyRoundTrip(0); loading(true, 'Buscando otras opciones…'); } else if (state.rtHash) renderLoopChips();
      } catch (e) { console.error(e); }
    }));
    if (!rtOptions.length) throw new Error('no hay caminos suficientes aquí o el servidor no responde. Prueba de nuevo o desde otro punto');
    $('#btn-rt-again').hidden = false;
    if (state.rtHash) toast(rtOptions.length > 1 ? `${rtOptions.length} vueltas encontradas: elige la que más te guste` : `Vuelta de ${formatDist(rtOptions[0].total)}${hasPro() ? '' : ' · con Pro eliges entre tres'}`, 4000);
  } catch (e) {
    toast(`No se pudo generar la vuelta: ${e.message}`, 5000);
  } finally {
    loading(false);
    rtBusy = false;
    btn.disabled = false;
  }
}
let rtSel = 0;
function renderLoopChips() {
  $('#rt-options').innerHTML = rtOptions.map((x, i) => `<button class="chip ${i === rtSel ? 'active' : ''}" data-k="${i}"><b>${formatDist(x.total)}</b> +${formatElev(x.up)}${x.repeat > 0.08 ? ` · ${Math.round(x.repeat * 100)} % repetido` : ''}</button>`).join('');
  $('#rt-options').hidden = rtOptions.length < 2;
}
function applyRoundTrip(k) {
  const o = rtOptions[k];
  Object.assign(state, { mode: 'plan', savedId: null, catalogId: null, osmRoute: null, alt: 0 });
  state.waypoints = o.wps.map((w, i) => ({ lat: w.lat, lng: w.lng, name: i === 0 || i === o.wps.length - 1 ? w.name || null : null }));
  state.segModes = o.wps.slice(1).map(() => 'route');
  nameWaypoint(0);
  refreshAll();
  state.rtHash = routeHash(state);
  rtSel = k;
  renderLoopChips();
  map.fitBounds(L.latLngBounds(o.wps.map((w) => [w.lat, w.lng])).pad(0.3));
}
$('#rt-options').onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) { pushHistory(); applyRoundTrip(+b.dataset.k); } };
$('#start-explore').onclick = () => switchTab('explore');
$('#start-search').onclick = () => $('#search-input').focus();
$('#btn-rt').onclick = () => generateRoundTrip(false);
$('#btn-rt-again').onclick = () => generateRoundTrip(true);

// ======================================================================
// Luz del día: ¿llegas antes de que anochezca?
// ======================================================================
const hhmm = (d) => d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
function renderDaylight() {
  const box = $('#daylight');
  const pts = state.track, s = state.stats;
  const start = new Date($('#weather-date').value);
  if (!s || pts.length < 2 || isNaN(start)) { box.hidden = true; return; }
  const sun = sunTimes(start, pts[0].lat, pts[0].lon);
  if (!sun.sunset) { box.hidden = true; return; }
  const dur = (s.time || 0) * 1000;
  const arrive = new Date(start.getTime() + dur);
  const margin = (sun.sunset - arrive) / 60000;
  const latest = new Date(sun.sunset.getTime() - dur - 30 * 60000);
  let cls = 'ok', msg;
  if (start < sun.sunrise) { cls = 'warn'; msg = `Sales antes del amanecer (${hhmm(sun.sunrise)}): lleva frontal.`; }
  else if (margin < 0) { cls = 'bad'; msg = `Llegarías ${formatDuration(-margin * 60)} después de la puesta de sol. Sal antes de las ${hhmm(latest)}.`; }
  else if (margin < 45) { cls = 'warn'; msg = `Margen justo: llegas ${Math.round(margin)} min antes de que anochezca.`; }
  else msg = `Llegas con luz, ${formatDuration(margin * 60)} antes de la puesta de sol.`;
  box.className = `daylight small ${cls}`;
  box.innerHTML = `<div class="dl-row"><svg><use href="#i-sun"/></svg><span>Amanecer <b>${hhmm(sun.sunrise)}</b></span><span>Ocaso <b>${hhmm(sun.sunset)}</b></span><span>Llegada <b>${hhmm(arrive)}</b></span></div>
    <div class="dl-msg">${msg}${cls !== 'bad' && latest > start ? ` <span class="muted">Hora límite para salir: ${hhmm(latest)}.</span>` : ''}</div>`;
  box.hidden = false;
}
$('#weather-date').addEventListener('change', renderDaylight);

// ======================================================================
// Avisos por voz durante la navegación y vuelta al inicio
// ======================================================================
const voice = { on: !!store.getPrefs().voice, lastKm: 0 };
function speak(text) {
  if (voice.on && canSpeak()) say(text);
}
function renderVoiceBtn() {
  $('#btn-nav-voice').classList.toggle('active', voice.on);
  $('#btn-nav-voice span').textContent = voice.on ? 'Voz: Sí' : 'Voz: No';
}
renderVoiceBtn();
$('#btn-nav-voice').onclick = () => {
  voice.on = !voice.on;
  store.setPrefs({ voice: voice.on });
  renderVoiceBtn();
  speak('Avisos por voz activados');
};
// Anuncios: salir/volver a la ruta, cada kilómetro y llegada (se engancha a la actualización de la navegación)
const navUpdateBase = navUpdate;
navUpdate = function (fix) {
  const wasOff = nav.offAlerted, wasArrived = nav.arrived;
  navUpdateBase(fix);
  updateTurn();
  if (!voice.on) return;
  const pts = state.track;
  const done = pts[nav.lastIdx]?.dist || 0;
  const left = pts[pts.length - 1].dist - done;
  if (nav.offAlerted && !wasOff) speak(`Te has salido de la ruta. Estás a ${Math.round(nearestIndex(pts, fix.lat, fix.lon).dist)} metros.`);
  else if (!nav.offAlerted && wasOff) speak('Has vuelto a la ruta.');
  if (nav.arrived && !wasArrived) speak('Has llegado al destino.');
  const km = Math.floor(done / 1000);
  if (km > voice.lastKm && left > 300) {
    voice.lastKm = km;
    const { up } = ascentDescent(pts, nav.lastIdx, pts.length - 1);
    speak(`${km} kilómetro${km > 1 ? 's' : ''}. Quedan ${(left / 1000).toFixed(1).replace('.', ',')} kilómetros${up > 30 ? ` y ${Math.round(up)} metros de subida` : ''}.`);
  }
};
const startNavBase = startNav;
$('#btn-navigate').onclick = () => { voice.lastKm = 0; startNavBase(); if (nav.active) speak('Navegación iniciada.'); };

function goBackSameWay(points) {
  if (points.length < 2) return toast('Sin conexión y sin recorrido grabado: no se puede calcular la vuelta', 5000);
  loadTrack(points, 'Vuelta al inicio');
  startNavBase();
  toast('Sin conexión: te guío de vuelta por el mismo camino', 5000);
}
async function routeHome() {
  const target = recorder.points.length ? { lat: recorder.points[0].lat, lng: recorder.points[0].lon }
    : state.track.length ? { lat: state.track[0].lat, lng: state.track[0].lon } : null;
  if (!target) return toast('No hay un punto de inicio: graba o abre una ruta primero');
  let here = lastFix ? { lat: lastFix.lat, lng: lastFix.lon } : null;
  try {
    if (!here) { toast('Buscando tu posición…'); const p = await currentPosition(); here = { lat: p.lat, lng: p.lon ?? p.lng }; }
  } catch (e) { return toast(`Sin posición GPS: ${e.message}`, 4000); }
  if (haversine([here.lat, here.lng], [target.lat, target.lng]) < 40) return toast('Ya estás en el punto de inicio');
  // Lo ya andado, por si no hay conexión para buscar un camino
  const done = recorder.points.length > 1 ? recorder.points : state.track.slice(0, Math.max(2, nav.lastIdx + 1));
  const walkedBack = done.map((p) => ({ ...p, ts: null, turn: undefined, seg: undefined })).reverse();
  if (nav.active) stopNav();
  if (!navigator.onLine) return goBackSameWay(walkedBack);
  // La grabación sigue en marcha: solo se planifica el camino de vuelta y se navega por él
  Object.assign(state, { mode: 'plan', track: [], stats: null, savedId: null, catalogId: null, osmRoute: null, name: '' });
  clearAccess();
  pushHistory();
  state.waypoints = [{ ...here, name: 'Aquí' }, { ...target, name: 'Inicio' }];
  state.segModes = ['route'];
  refreshAll();
  toast('Calculando el camino de vuelta…');
  const wait = () => new Promise((r) => setTimeout(r, 300));
  for (let i = 0; i < 60 && (!state.stats || state.track.length < 2); i++) await wait();
  if (state.track.length < 2 || state.segments.some((x) => x?.error)) return goBackSameWay(walkedBack);
  if (state.track.length > 1) {
    startNavBase();
    speak(`Camino de vuelta al inicio: ${(state.stats.distance / 1000).toFixed(1).replace('.', ',')} kilómetros.`);
  }
}
$('#btn-nav-home').onclick = routeHome;
$('#btn-rec-home').onclick = routeHome;

// ======================================================================
// Mis estadísticas
// ======================================================================
function renderMyStats() {
  const list = store.listRoutes();
  const box = $('#my-stats');
  if (!list.length) { box.hidden = true; return; }
  const sum = (f) => list.reduce((a, r) => a + (f(r) || 0), 0);
  const rec = list.filter((r) => r.recorded);
  const km = sum((r) => r.stats?.distance) / 1000, up = sum((r) => r.stats?.up);
  // Últimos 6 meses por fecha de la ruta (km)
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 5 + i, 1));
  const perMonth = months.map((m) => list.filter((r) => { const d = new Date(r.recordedAt || r.updated); return d.getFullYear() === m.getFullYear() && d.getMonth() === m.getMonth(); })
    .reduce((a, r) => a + (r.stats?.distance || 0) / 1000, 0));
  const max = Math.max(1, ...perMonth);
  const longest = list.reduce((a, r) => ((r.stats?.distance || 0) > (a?.stats?.distance || 0) ? r : a), null);
  box.innerHTML = `
    <div class="ms-grid">
      <div><b>${list.length}</b><span>rutas</span></div>
      <div><b>${km.toFixed(km < 100 ? 1 : 0).replace('.', ',')}</b><span>km</span></div>
      <div><b>${Math.round(up).toLocaleString('es-ES')}</b><span>m de desnivel</span></div>
      <div><b>${rec.length}</b><span>grabadas</span></div>
    </div>
    <div class="ms-bars" aria-label="Kilómetros por mes">
      ${perMonth.map((v, i) => `<div class="bar" title="${v.toFixed(1)} km"><i style="height:${Math.max(2, (v / max) * 100)}%"></i><span>${months[i].toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')}</span></div>`).join('')}
    </div>
    ${longest ? `<p class="small muted">La más larga: <b>${escapeHtml(longest.name)}</b> · ${formatDist(longest.stats?.distance)} · ${icon('i-up')}${formatElev(longest.stats?.up)}</p>` : ''}`;
  box.hidden = false;
}
const renderSavedBase = renderSaved;
renderSaved = function () { renderSavedBase(); renderMyStats(); renderHead(); renderBackupInfo(); };

// ======================================================================
// Mapa sin conexión de la zona visible
// ======================================================================
$('#btn-offline-area').onclick = async () => {
  if (dlCtrl) { dlCtrl.abort(); return; }
  if (!gate('offline')) return;
  if (!('caches' in window)) return toast('Este navegador no permite mapas sin conexión');
  const b = map.getBounds();
  const z = map.getZoom();
  if (z < 10) return toast('Acerca más el mapa (zona demasiado grande)');
  const tiles = tilesForBounds({ west: b.getWest(), east: b.getEast(), north: b.getNorth(), south: b.getSouth() }, { minZoom: Math.max(8, z - 3), maxZoom: Math.min(16, Math.max(15, z + 2)) });
  const layers = [BASES[currentBase]];
  if (map.hasLayer(overlayLayers.trails)) layers.push({ ...OVERLAYS.trails, subdomains: 'a', maxNative: 17 });
  dlCtrl = new AbortController();
  const span = $('#btn-offline-area span');
  try {
    const r = await downloadTiles(layers, null, (d, t) => (span.textContent = `${Math.round((d / t) * 100)} % · cancelar`), dlCtrl.signal, tiles);
    toast(dlCtrl.signal.aborted ? 'Descarga cancelada' : `Zona descargada (${r.total} teselas${r.failed ? `, ${r.failed} fallidas` : ''})`, 4000);
  } catch (e) {
    toast(e.message, 5000);
  } finally {
    dlCtrl = null;
    span.textContent = 'Descargar zona visible';
    updateOfflineInfo();
  }
};

// ======================================================================
// Menú del mapa (pulsación larga en el móvil, clic derecho en el ordenador)
// ======================================================================
const ctxMenu = L.popup({ className: 'ctx-popup', closeButton: false, offset: [0, -4], autoPanPadding: [20, 80] });
map.on('contextmenu', (e) => {
  if (nav.active) return;
  const ll = e.latlng;
  const items = [
    ['start', 'Empezar la ruta aquí'],
    ['add', state.waypoints.length ? 'Añadir punto aquí' : 'Poner el inicio aquí'],
    ['loop', 'Ruta circular desde aquí'],
    ['near', 'Rutas de senderismo cercanas'],
    ['copy', `Copiar ${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`],
    ['gmaps', 'Cómo llegar en coche'],
  ];
  ctxMenu.setLatLng(ll).setContent(`<div class="ctx-menu">${items.map(([k, t]) => `<button data-k="${k}">${t}</button>`).join('')}</div>`).openOn(map);
  navigator.vibrate?.(15);
  ctxMenu.getElement().querySelector('.ctx-menu').onclick = async (ev) => {
    const k = ev.target.closest('button')?.dataset.k;
    if (!k) return;
    map.closePopup(ctxMenu);
    if (k === 'start') {
      if (!ensurePlanMode()) return;
      if (exploring) switchTab('plan');
      if (state.waypoints.length) { pushHistory(); state.waypoints[0] = { lat: ll.lat, lng: ll.lng, name: null }; nameWaypoint(0); refreshAll(); }
      else addWaypoint(ll);
    } else if (k === 'add') {
      if (exploring) switchTab('plan');
      addWaypoint(ll);
    } else if (k === 'loop') {
      if (exploring) switchTab('plan');
      if (!ensurePlanMode()) return;
      pushHistory();
      state.waypoints = [{ lat: ll.lat, lng: ll.lng, name: null }];
      state.segModes = [];
      refreshAll();
      $('#roundtrip').open = true;
      $('#rt-from').value = 'auto';
      if (document.body.classList.contains('panel-hidden')) togglePanel();
      generateRoundTrip(false);
    } else if (k === 'near') {
      if (!exploring) switchTab('explore');
      showNear(ll);
    } else if (k === 'copy') {
      try { await navigator.clipboard.writeText(`${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`); toast('Coordenadas copiadas'); } catch { toast(`${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`, 6000); }
    } else if (k === 'gmaps') {
      window.open(`https://www.google.com/maps/dir/?api=1&destination=${ll.lat.toFixed(5)},${ll.lng.toFixed(5)}&travelmode=driving`, '_blank', 'noopener');
    }
  };
});

// ======================================================================
// Giros durante la navegación
// ======================================================================
let turns = [], turnsFor = null;
const spoken = new Set();
function updateTurn() {
  const pts = state.track;
  if (turnsFor !== pts) { turnsFor = pts; turns = turnsOf(pts); spoken.clear(); }
  const box = $('#nav-turn');
  const here = pts[nav.lastIdx]?.dist || 0;
  const t = nav.offAlerted ? null : nextTurn(turns, here);
  box.hidden = !t || !hasPro();
  if (!t || !hasPro()) return;
  const left = t.dist - here;
  $('#nt-arrow').style.transform = `rotate(${t.rot}deg)`;
  $('#nt-text').textContent = t.text;
  $('#nt-dist').textContent = left < 15 ? 'Ahora' : `En ${formatDist(left)}`;
  box.classList.toggle('near', left < 60);
  // Dos avisos por cruce: al acercarse y justo antes
  for (const [lim, label] of [[25, 'now'], [90, 'soon']]) {
    if (left > lim || spoken.has(`${t.i}${label}`)) continue;
    spoken.add(`${t.i}${label}`);
    if (label === 'now') { spoken.add(`${t.i}soon`); navigator.vibrate?.(120); }
    speak(label === 'now' ? `${t.text}.` : `En ${Math.max(10, Math.round(left / 10) * 10)} metros, ${t.text[0].toLowerCase()}${t.text.slice(1)}.`);
    break;
  }
}

// ======================================================================
// Emergencia: tu posición y el 112
// ======================================================================
const dms = (v, pos, neg) => {
  const total = Math.round(Math.abs(v) * 36000) / 10;
  return `${Math.floor(total / 3600)}° ${Math.floor((total % 3600) / 60)}′ ${(total % 60).toFixed(1)}″ ${v >= 0 ? pos : neg}`;
};
let sosPos = null;
function renderSos(status) {
  const p = sosPos;
  $('#sos-coords').textContent = p ? `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}` : status || 'Buscando tu posición…';
  $('#sos-detail').textContent = p
    ? [`${dms(p.lat, 'N', 'S')} · ${dms(p.lon, 'E', 'O')}`, p.ele != null && `altitud ${formatElev(p.ele)}`, p.accuracy && `precisión ±${Math.round(p.accuracy)} m`, p.ts && `tomada hace ${Math.max(0, Math.round((Date.now() - p.ts) / 60000))} min`].filter(Boolean).join(' · ')
    : 'Puedes llamar igualmente al 112 y describir dónde estás.';
  const msg = p ? sosMessage() : '';
  $('#sos-sms').href = `sms:?&body=${encodeURIComponent(msg)}`;
  for (const b of ['#sos-share', '#sos-copy', '#sos-sms']) $(b).classList.toggle('off', !p);
}
const sosMessage = () => `Necesito ayuda. Estoy en ${sosPos.lat.toFixed(5)}, ${sosPos.lon.toFixed(5)}${sosPos.ele != null ? ` (altitud ${Math.round(sosPos.ele)} m)` : ''}. https://www.google.com/maps?q=${sosPos.lat.toFixed(5)},${sosPos.lon.toFixed(5)}`;
async function openSos() {
  sosPos = lastFix ? { ...lastFix } : null;
  renderSos();
  $('#sos').showModal();
  if (sosPos && Date.now() - sosPos.ts < 60000) return;
  try {
    const p = await currentPosition(20000);
    sosPos = { lat: p.lat, lon: p.lng, ts: p.ts, accuracy: p.accuracy, ele: p.ele };
    renderSos();
  } catch (e) { if (!sosPos) renderSos(e.message); }
}
$$('.sos-open').forEach((b) => { b.onclick = openSos; });
$('#sos-share').onclick = async () => { if (sosPos) { const r = await shareText({ title: 'Mi posición', text: sosMessage() }); if (r === 'copied') toast('Mensaje copiado'); } };
$('#sos-copy').onclick = async () => { if (sosPos) { await navigator.clipboard.writeText(sosMessage()); $('#sos-copy').textContent = 'Copiado'; setTimeout(() => { $('#sos-copy').textContent = 'Copiar'; }, 1500); } };
$('#sos-close').onclick = () => $('#sos').close();

// ======================================================================
// Preparar salida: todo lo necesario para ir sin cobertura
// ======================================================================
async function prepareTrip() {
  if (state.track.length < 2) return;
  if (dlCtrl) { dlCtrl.abort(); return; }
  const list = $('#trip-steps'), span = $('#btn-offline span');
  const step = (k, st, txt) => {
    let li = list.querySelector(`[data-k=${k}]`);
    if (!li) { li = document.createElement('li'); li.dataset.k = k; list.append(li); }
    li.className = st; li.textContent = txt;
  };
  list.innerHTML = ''; list.hidden = false;
  dlCtrl = new AbortController();
  const signal = dlCtrl.signal;
  let fails = 0;
  try {
    saveCurrent();
    const id = state.savedId;
    if (!id) throw new Error('No se pudo guardar la ruta');
    navigator.storage?.persist?.().catch(() => {});
    step('route', 'ok', 'Ruta guardada en Mis rutas');
    const trip = { ...(store.getTrip(id) || {}), at: Date.now() };

    step('map', 'run', 'Descargando mapa…');
    try {
      const layers = [BASES[currentBase]];
      if (map.hasLayer(overlayLayers.trails)) layers.push({ ...OVERLAYS.trails, subdomains: 'a', maxNative: 17 });
      const pts = state.track;
      const r = await downloadTiles(layers, pts, (d, t) => { const pc = Math.round((d / t) * 100); span.textContent = `${pc} % · cancelar`; step('map', 'run', `Descargando mapa… ${pc} %`); }, signal);
      if (signal.aborted) throw new Error('cancelado');
      const bad = r.failed / r.total > 0.05;
      if (bad) fails++;
      step('map', bad ? 'bad' : 'ok', bad ? `Mapa incompleto: faltan ${r.failed} de ${r.total} trozos` : 'Mapa de la ruta descargado');
    } catch (e) { fails++; step('map', 'bad', `Mapa no descargado: ${e.message}`); }

    if (!signal.aborted) {
      step('wx', 'run', 'Guardando previsión…');
      const start = new Date($('#weather-date').value);
      try { trip.weather = await routeWeather(state.track, start); trip.weatherAt = Date.now(); step('wx', 'ok', `Previsión guardada (salida ${start.toLocaleString('es-ES', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })})`); }
      catch { fails++; step('wx', 'bad', 'Previsión no disponible ahora'); }

      step('poi', 'run', 'Guardando fuentes, refugios y cimas…');
      try { trip.pois = pois.length && poisFor === state.track ? pois : await poisAlongRoute(state.track); pois = trip.pois; poisFor = state.track; renderPois(); step('poi', 'ok', `Puntos de interés guardados: ${trip.pois.length}`); }
      catch { fails++; step('poi', 'bad', 'Puntos de interés no disponibles ahora'); }
    }
    store.setTrip(id, trip);
    step('end', fails ? 'bad' : 'done', signal.aborted ? 'Preparación cancelada' : fails ? 'Falta algo: vuelve a pulsar cuando tengas mejor conexión' : 'Lista para usar sin cobertura');
  } catch (e) {
    step('end', 'bad', e.message);
  } finally {
    dlCtrl = null;
    span.textContent = 'Preparar salida';
    updateOfflineInfo();
  }
}
$('#btn-offline').onclick = () => { if (dlCtrl || gate('offline')) prepareTrip(); };

// ======================================================================
// Copia de seguridad
// ======================================================================
function renderBackupInfo() {
  const p = store.getPrefs(), n = store.listRoutes().length;
  const days = p.lastBackup ? Math.floor((Date.now() - p.lastBackup) / 86400000) : null;
  const due = n > 0 && (days == null || days >= 30);
  $('#backup-info').textContent = days == null
    ? 'Tus rutas y fotos solo están en este dispositivo. Guarda una copia para no perderlas o para pasarlas a otro.'
    : `Última copia: ${days === 0 ? 'hoy' : `hace ${days} ${days === 1 ? 'día' : 'días'}`}.${due ? ' Conviene hacer una nueva.' : ''}`;
  $('#btn-backup').classList.toggle('primary', due);
}
$('#btn-backup').onclick = async () => {
  const b = $('#btn-backup');
  b.disabled = true;
  try {
    const r = await createBackup();
    const ok = await saveFile(`senderal-copia-${new Date().toISOString().slice(0, 10)}.json`, r.blob);
    if (!ok) return;
    store.setPrefs({ lastBackup: Date.now() });
    toast(`Copia creada: ${r.routes} rutas y ${r.photos} fotos`, 4000);
  } catch (e) { toast(`No se pudo crear la copia: ${e.message}`, 5000); } finally { b.disabled = false; renderBackupInfo(); }
};
$('#backup-file').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const r = await restoreBackup(await f.text());
    toast(`Copia restaurada: ${r.added} rutas nuevas, ${r.updated} actualizadas y ${r.photos} fotos`, 5000);
    renderSaved();
    loadPhotos();
  } catch (err) { toast(err.message, 5000); }
};
renderBackupInfo();

// ======================================================================
// Fotos libres de la zona
// ======================================================================
$('#btn-area').onclick = async () => {
  const pts = state.track, box = $('#area-photos'), b = $('#btn-area');
  if (pts.length < 2) return;
  b.textContent = 'Buscando…';
  try {
    const top = pts.reduce((a, p) => ((p.ele ?? -1) > (a.ele ?? -1) ? p : a), pts[0]);
    const list = await areaPhotos([top, pts[Math.floor(pts.length / 2)], pts[0]]);
    if (pts !== state.track) return;
    box.innerHTML = list.map((f) => `<a href="${escapeHtml(f.page)}" target="_blank" rel="noopener"><img src="${escapeHtml(f.thumb)}" alt="${escapeHtml(f.title)}" loading="lazy"><span>${escapeHtml(f.author)} · ${escapeHtml(f.license)}</span></a>`).join('')
      || '<p class="small muted">No hay fotos libres cerca de esta ruta.</p>';
    box.querySelectorAll('img').forEach((i) => { i.onerror = () => i.closest('a').remove(); });
  } catch { box.innerHTML = '<p class="small muted">No se pudieron cargar las fotos. Prueba más tarde.</p>'; } finally { b.textContent = 'Ver fotos'; }
};

// ======================================================================
// App Android: aviso de versión nueva (la web se actualiza sola)
// ======================================================================
if (isNative()) {
  // En la web lo registra update.js; aquí hace falta igual, porque guarda los mapas descargados
  navigator.serviceWorker?.register('sw.js').catch((e) => console.error(e));
  $('#btn-check-update').onclick = async () => {
    try {
      const v = await (await fetch(`${PUBLIC_URL}version.json?t=${Date.now()}`, { cache: 'no-store' })).json();
      if (v.version === currentVersion()) return toast(`Tienes la última versión (${v.version})`);
      if (confirm('Hay una versión nueva. ¿Descargarla?')) window.open('https://github.com/daniellop87/Senderismapp/releases/tag/android', '_blank');
    } catch { toast('Sin conexión: no se pueden buscar actualizaciones'); }
  };
}

// ======================================================================
// Primeros pasos (solo la primera vez)
// ======================================================================
if (!store.getPrefs().onboarded && !location.hash && !isMobile()) {
  const tips = [
    'Toca el mapa para poner el inicio y el destino: la ruta se ajusta sola a los senderos.',
    'Mantén pulsado el mapa para más opciones, como generar una ruta circular desde ese punto.',
    'En «Explorar» toca el mapa para ver las rutas señalizadas de la zona.',
  ];
  tips.forEach((t, i) => setTimeout(() => toast(t, 5200), 1500 + i * 5600));
  store.setPrefs({ onboarded: true });
}


// Exponer para depuración
window.senderismapp = { state, map };

// Versión de pago (apagada salvo que js/config.js la active)
if (proEnabled()) initPro(toast);
