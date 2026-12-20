// Grabación de tracks con GPS y seguimiento de posición
import { haversine } from './utils.js';
import { getRecording, setRecording } from './storage.js';

export class Recorder {
  constructor({ onUpdate, onPosition, onError }) {
    this.onUpdate = onUpdate;
    this.onPosition = onPosition;
    this.onError = onError;
    this.watchId = null;
    this.state = 'idle'; // idle | recording | paused
    this.points = [];
    this.startedAt = null;
    this.elapsed = 0; // ms acumulados en pausas anteriores
    this.resumedAt = null;
    this.dist = 0;
    this.up = 0;
    this.eleRef = null;
    this.last = null;
    this.wakeLock = null;
    this.watchers = 0;

    const saved = getRecording();
    if (saved?.points?.length) {
      Object.assign(this, saved, { state: 'paused', resumedAt: null });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.state === 'recording') this.lockScreen();
    });
  }

  /** Activa el GPS (para navegación o grabación). Se puede llamar varias veces. */
  watch() {
    this.watchers++;
    if (this.watchId != null) return;
    if (!('geolocation' in navigator)) {
      this.onError?.('Este dispositivo no tiene GPS / geolocalización');
      return;
    }
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => this.handle(pos),
      (err) => this.onError?.(err.code === 1 ? 'Permiso de ubicación denegado' : 'No se puede obtener la ubicación'),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
  }

  unwatch(force = false) {
    this.watchers = force ? 0 : Math.max(0, this.watchers - 1);
    if (this.watchers === 0 && this.watchId != null && this.state !== 'recording') {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  }

  handle(pos) {
    const { latitude: lat, longitude: lon, altitude, accuracy, speed, heading } = pos.coords;
    const fix = { lat, lon, ele: altitude, accuracy, speed, heading, ts: pos.timestamp };
    this.onPosition?.(fix);
    if (this.state !== 'recording') return;
    if (accuracy > 40) return; // descartar posiciones poco precisas
    if (this.last) {
      const d = haversine([this.last.lat, this.last.lon], [lat, lon]);
      if (d < Math.max(4, accuracy / 3)) return; // filtro de ruido parado
      this.dist += d;
    }
    if (altitude != null) {
      if (this.eleRef == null) this.eleRef = altitude;
      else if (altitude - this.eleRef > 6) { this.up += altitude - this.eleRef; this.eleRef = altitude; }
      else if (altitude - this.eleRef < -6) this.eleRef = altitude;
    }
    const p = { lat, lon, ele: altitude, ts: pos.timestamp, waytype: 'unknown', surface: 'unknown', sac: 'none' };
    this.points.push(p);
    this.last = p;
    if (this.points.length % 5 === 0) this.persist();
    this.onUpdate?.(this.summary(fix));
  }

  start() {
    if (this.state === 'idle') {
      this.points = [];
      this.dist = 0;
      this.up = 0;
      this.eleRef = null;
      this.last = null;
      this.elapsed = 0;
      this.startedAt = Date.now();
    }
    this.state = 'recording';
    this.resumedAt = Date.now();
    this.watch();
    this.lockScreen();
    this.tick = setInterval(() => this.onUpdate?.(this.summary()), 1000);
    this.persist();
  }

  pause() {
    if (this.state !== 'recording') return;
    this.elapsed += Date.now() - this.resumedAt;
    this.resumedAt = null;
    this.state = 'paused';
    clearInterval(this.tick);
    this.persist();
    this.releaseLock();
    this.onUpdate?.(this.summary());
  }

  stop() {
    if (this.state === 'recording') this.pause();
    const result = { points: this.points, startedAt: this.startedAt, duration: this.elapsed, dist: this.dist, up: this.up };
    this.state = 'idle';
    this.points = [];
    setRecording(null);
    this.unwatch(true);
    this.releaseLock();
    this.onUpdate?.(this.summary());
    return result;
  }

  duration() {
    return this.elapsed + (this.resumedAt ? Date.now() - this.resumedAt : 0);
  }

  summary(fix) {
    return { state: this.state, dist: this.dist, up: this.up, duration: this.duration(), fix, points: this.points };
  }

  persist() {
    const { points, startedAt, dist, up, eleRef, last } = this;
    setRecording({ points, startedAt, elapsed: this.duration(), dist, up, eleRef, last });
  }

  async lockScreen() {
    try {
      if ('wakeLock' in navigator && !this.wakeLock) {
        this.wakeLock = await navigator.wakeLock.request('screen');
        this.wakeLock.addEventListener('release', () => (this.wakeLock = null));
      }
    } catch { /* no soportado */ }
  }

  releaseLock() {
    this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
  }
}
