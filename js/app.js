// Senderismapp: planificador, navegador y grabador de rutas de senderismo
import { SPORTS, sportById, sportIcon, routeSegment, WAYTYPES, SURFACES, SAC, fillElevation } from './router.js';
import { buildTrack, finalizeTrack, computeStats, nearestIndex, ascentDescent } from './track.js';
import { ElevationProfile, gradeColor } from './profile.js';
import { toGPX, parseGPX } from './gpx.js';
import * as store from './storage.js';
import { searchPlaces, reverseName, routeWeather, poisAlongRoute } from './services.js';
import { downloadTiles, cacheInfo, clearTiles } from './offline.js';
import { Recorder } from './recorder.js';
import { CATALOG, REGIONS, catalogWaypoints } from './catalog.js';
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
};
let history = [], future = [];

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
  Object.assign(state, { mode: 'plan', waypoints: [], segModes: [], segments: [], track: [], stats: null, savedId: null, name: '' });
  $('#route-name').value = '';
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
  const d = s.difficulty;
  $('#difficulty').className = `difficulty ${d.level}`;
  $('#difficulty').innerHTML = `<b>${d.label}</b><span>${d.text}</span>`;

  renderBreakdown('waytype', WAYTYPES, s.breakdown.waytype, s.distance);
  renderBreakdown('surface', SURFACES, s.breakdown.surface, s.distance);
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
    stats: { distance: s.distance, up: s.up, down: s.down, time: s.time, difficulty: s.difficulty.label },
    ...extra,
  };
  try {
    const saved = store.saveRoute(route);
    state.savedId = saved.id;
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
  }
  fitRoute();
  switchTab('plan');
}

function loadTrack(points, name) {
  history = []; future = [];
  Object.assign(state, { mode: 'track', waypoints: [], segModes: [], segments: [], name, savedId: null });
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
      <div class="m">${formatDist(r.stats?.distance)} · ↑${formatElev(r.stats?.up)} · ${r.recorded ? '⏱ ' + formatDuration((r.duration || 0) / 1000) : formatDuration(r.stats?.time)} · ${escapeHtml(r.stats?.difficulty || '')}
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
$('#btn-pois').onclick = async () => {
  if (state.track.length < 2) return;
  const ul = $('#poi-list');
  ul.innerHTML = '<li>Buscando fuentes, cimas, refugios…</li>';
  try {
    const pois = await poisAlongRoute(state.track);
    poiLayer.clearLayers();
    if (!pois.length) { ul.innerHTML = '<li>No se han encontrado puntos de interés junto a la ruta.</li>'; return; }
    pois.forEach((p) => {
      L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="poi-marker">${p.ico}</div>`, iconSize: [20, 20], iconAnchor: [10, 10] }) })
        .bindPopup(`<b>${p.ico} ${escapeHtml(p.name)}</b><br>${p.label}${p.ele ? ` · ${Math.round(p.ele)} m` : ''}<br><span class="small muted">km ${(p.along / 1000).toFixed(1)} de la ruta · a ${Math.round(p.off)} m</span>`)
        .addTo(poiLayer);
    });
    ul.innerHTML = pois.map((p, i) => `<li data-i="${i}">${p.ico} <span>${escapeHtml(p.name)}${p.ele ? ` (${Math.round(p.ele)} m)` : ''}</span><span class="d">km ${(p.along / 1000).toFixed(1)}</span></li>`).join('');
    ul.onclick = (e) => {
      const li = e.target.closest('li[data-i]');
      if (!li) return;
      const p = pois[+li.dataset.i];
      map.setView([p.lat, p.lon], Math.max(map.getZoom(), 15));
    };
  } catch {
    ul.innerHTML = '<li>No se pudieron cargar los puntos de interés (servidor ocupado). Inténtalo de nuevo.</li>';
  }
};

// ======================================================================
// Explorar: catálogo de rutas clásicas
// ======================================================================
let region = 'Todas';
function renderCatalog() {
  $('#region-chips').innerHTML = ['Todas', ...REGIONS].map((r) => `<button class="chip ${r === region ? 'active' : ''}" data-region="${r}">${r}</button>`).join('');
  const list = CATALOG.filter((r) => region === 'Todas' || r.region === region);
  $('#catalog-list').innerHTML = list.map((r) => `
    <li data-id="${r.id}">
      <div class="t">${escapeHtml(r.name)}</div>
      <div class="a">${escapeHtml(r.area)}</div>
      <p class="d">${escapeHtml(r.summary)}</p>
      <div class="m"><div>${String(r.km).replace('.', ',')} km</div><div>+${r.up.toLocaleString('es-ES')} m</div><div><span>${r.level}</span></div><div><span>${r.outback ? 'Ida y vuelta' : 'Solo ida'}</span></div></div>
    </li>`).join('');
}
$('#region-chips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-region]');
  if (!b) return;
  region = b.dataset.region;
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
  Object.assign(state, { mode: 'plan', sport: 'hike', alt: 0, savedId: null, name: r.name, segments: [], track: [] });
  state.waypoints = catalogWaypoints(r);
  state.segModes = state.waypoints.slice(1).map(() => 'route');
  $('#route-name').value = r.name;
  renderSports();
  map.fitBounds(L.latLngBounds(state.waypoints.map((w) => [w.lat, w.lng])), { padding: [80, 80], maxZoom: 14 });
  refreshAll();
  switchTab('plan');
}
renderCatalog();

// ======================================================================
// Pestañas, panel, atajos
// ======================================================================
function switchTab(name) {
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  $$('.tab-page').forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
  if (name === 'routes') renderSaved();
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
  if (e.key === 'Escape') { map.closePopup(); selLayer.clearLayers(); }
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

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
}

// Exponer para depuración
window.senderismapp = { state, map };
