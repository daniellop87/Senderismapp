// Grabación de tracks con GPS y seguimiento de posición
import { haversine } from './utils.js';
import { watchPosition, isNative } from './native.js';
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
    this.fixAt = 0; // cuándo llegó la última posición
    this.accuracy = null;
    this.signal = 'searching'; // searching | good | weak | coarse | lost
    this.jumps = 0;

    const saved = getRecording();
    if (saved?.points?.length) {
      Object.assign(this, saved, { state: 'paused', resumedAt: null });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (this.state === 'recording') this.lockScreen();
      this.resume();
    });
  }

  /** Activa el GPS (para navegación o grabación). Se puede llamar varias veces. */
  watch() {
    this.watchers++;
    if (this.watchId != null) return;
    this.fixAt = Date.now();
    this.signal = 'searching';
    this.listen();
    this.health = setInterval(() => this.check(), 5000);
  }

  // watchId guarda la función que detiene el seguimiento (en la app de Android sigue con la pantalla apagada)
  listen() {
    this.listenAt = Date.now();
    this.watchId = watchPosition((pos) => this.handle(pos), (msg) => this.onError?.(msg));
  }

  /** Vuelve a pedir el GPS: algunos móviles dejan de avisar sin dar ningún error. */
  restart() {
    if (this.watchId == null) return;
    this.watchId();
    this.listen();
  }

  /** Vigila que sigan llegando posiciones. */
  check(now = Date.now()) {
    if (this.watchId == null) return;
    const silent = now - this.fixAt;
    // En la app de Android no se reinicia en segundo plano: el sistema no deja arrancar el servicio desde ahí
    if (silent > 30000 && now - this.listenAt > 30000 && !(isNative() && document.visibilityState === 'hidden')) this.restart();
    if (silent > 90000) this.setSignal('lost');
  }

  /** Al volver a la app: en iPhone y en el navegador el GPS se para con la pantalla apagada. */
  resume(now = Date.now()) {
    if (this.watchId == null || isNative()) return;
    const gap = now - this.fixAt;
    if (gap < 15000) return;
    this.restart();
    if (gap > 60000 && this.state === 'recording') this.onGap?.(gap);
  }

  setSignal(signal) {
    if (signal === this.signal) return;
    this.signal = signal;
    this.onSignal?.(signal);
    this.onUpdate?.(this.summary());
  }

  unwatch(force = false) {
    this.watchers = force ? 0 : Math.max(0, this.watchers - 1);
    if (this.watchers === 0 && this.watchId != null && this.state !== 'recording') {
      this.watchId();
      this.watchId = null;
      clearInterval(this.health);
    }
  }

  handle(pos) {
    const { latitude: lat, longitude: lon, altitude, accuracy, speed, heading } = pos.coords;
    const fix = { lat, lon, ele: altitude, accuracy, speed, heading, ts: pos.timestamp };
    this.fixAt = Date.now();
    this.accuracy = accuracy;
    // Más de 500 m de error: casi siempre es que el móvil solo comparte la ubicación aproximada
    this.setSignal(accuracy > 500 ? 'coarse' : accuracy > 25 ? 'weak' : 'good');
    this.onPosition?.(fix);
    if (this.state !== 'recording') return;
    if (accuracy > 40) return; // descartar posiciones poco precisas
    if (this.last) {
      const d = haversine([this.last.lat, this.last.lon], [lat, lon]);
      if (d < Math.max(4, accuracy / 3)) return; // filtro de ruido parado
      // Saltos imposibles (rebotes en paredes y bosque). Si insiste, es que de verdad está allí
      const secs = (pos.timestamp - this.last.ts) / 1000;
      if (d > 100 && secs > 0 && d / secs > 45 && ++this.jumps < 3) return;
      this.jumps = 0;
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
    if (this.state === 'paused') this.last = null; // lo recorrido en pausa no cuenta
    this.state = 'recording';
    this.resumedAt = Date.now();
    this.watch();
    this.lockScreen();
    this.tick = setInterval(() => this.onUpdate?.(this.summary()), 1000);
    this.persist();
    this.onUpdate?.(this.summary()); // que la pantalla cambie al instante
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
    return { state: this.state, dist: this.dist, up: this.up, duration: this.duration(), fix, points: this.points, signal: this.signal, accuracy: this.accuracy };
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
