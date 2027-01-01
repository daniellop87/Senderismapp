// Perfil de elevación interactivo (canvas): hover sincronizado con el mapa y selección de tramos.
import { formatDist, formatElev, formatDuration } from './utils.js';
import { ascentDescent, indexAtDist } from './track.js';

export function gradeColor(g) {
  const a = Math.abs(g);
  if (a < 0.03) return '#2f5a43';
  if (a < 0.08) return '#3d8560';
  if (a < 0.14) return '#6fa584';
  if (a < 0.22) return '#a7c9b2';
  return '#e4ebe6';
}

export class ElevationProfile {
  constructor(canvas, infoEl, { onHover, onSelect } = {}) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.info = infoEl;
    this.onHover = onHover;
    this.onSelect = onSelect;
    this.pts = [];
    this.hoverIdx = null;
    this.sel = null; // {a, b} índices
    this.highlight = null; // {key, value}
    this.pad = { l: 44, r: 12, t: 8, b: 20 };

    new ResizeObserver(() => this.draw()).observe(canvas);
    const pos = (e) => {
      const r = canvas.getBoundingClientRect();
      const x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
      return this.xToIndex(x);
    };
    let dragStart = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.pts.length) return;
      canvas.setPointerCapture(e.pointerId);
      dragStart = pos(e);
      this.sel = null;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.pts.length) return;
      const i = pos(e);
      if (dragStart != null && Math.abs(i - dragStart) > 2) {
        this.sel = { a: Math.min(dragStart, i), b: Math.max(dragStart, i) };
      }
      this.setHover(i, true);
    });
    canvas.addEventListener('pointerup', () => {
      if (dragStart != null) {
        if (this.sel) this.onSelect?.(this.sel);
        else this.onSelect?.(null);
      }
      dragStart = null;
      this.draw();
    });
    canvas.addEventListener('pointerleave', () => {
      if (dragStart == null) this.setHover(null, true);
    });
  }

  setData(pts) {
    this.pts = pts || [];
    this.sel = null;
    this.hoverIdx = null;
    this.draw();
  }

  setHover(i, fromChart = false) {
    this.hoverIdx = i;
    this.draw();
    if (fromChart) this.onHover?.(i);
  }

  /** Marcas sobre el perfil (p.ej. fotos): [{ dist }] */
  setMarks(marks) {
    this.marks = marks || [];
    this.draw();
  }

  setHighlight(h) {
    this.highlight = h;
    this.draw();
  }

  xToIndex(x) {
    const w = this.c.clientWidth - this.pad.l - this.pad.r;
    const total = this.pts[this.pts.length - 1].dist;
    const d = Math.max(0, Math.min(total, ((x - this.pad.l) / w) * total));
    return indexAtDist(this.pts, d);
  }

  draw() {
    const c = this.c, ctx = this.ctx;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const css = getComputedStyle(document.documentElement);
    const [cText, cLine, cGrid] = ['--dim', '--fg', '--line'].map((v) => css.getPropertyValue(v).trim());
    const pts = this.pts;
    if (pts.length < 2) return;

    const { l, r, t, b } = this.pad;
    const w = W - l - r, h = H - t - b;
    const total = pts[pts.length - 1].dist;
    let min = Infinity, max = -Infinity;
    for (const p of pts) { min = Math.min(min, p.eleS); max = Math.max(max, p.eleS); }
    const span = Math.max(50, max - min);
    const step = niceStep(span / 4);
    const yMin = Math.floor((min - span * 0.08) / step) * step;
    const yMax = Math.ceil((max + span * 0.08) / step) * step;
    const X = (d) => l + (d / total) * w;
    const Y = (e) => t + h - ((e - yMin) / (yMax - yMin)) * h;

    // Rejilla
    ctx.font = '10px Inter, system-ui, sans-serif';
    ctx.fillStyle = cText;
    ctx.strokeStyle = cGrid;
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let e = yMin; e <= yMax + 0.1; e += step) {
      const y = Math.round(Y(e)) + 0.5;
      ctx.beginPath(); ctx.moveTo(l, y); ctx.lineTo(W - r, y); ctx.stroke();
      ctx.fillText(`${Math.round(e)} m`, l - 4, y);
    }
    const dstep = niceStep(total / 6, true);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let d = 0; d <= total; d += dstep) {
      const x = Math.round(X(d)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, t); ctx.lineTo(x, t + h); ctx.stroke();
      ctx.fillText(d >= 1000 ? `${(d / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} km` : `${d} m`, x, t + h + 4);
    }

    // Relleno coloreado por pendiente (bloques de ~1/200 del ancho)
    const binM = Math.max(total / 200, 20);
    let i0 = 0;
    for (let d = 0; d < total; d += binM) {
      const i1 = indexAtDist(pts, Math.min(total, d + binM));
      const g = (pts[i1].eleS - pts[i0].eleS) / ((pts[i1].dist - pts[i0].dist) || 1);
      let col = gradeColor(g);
      if (this.highlight) {
        const k = this.highlight.key;
        const match = pts.slice(i0 + 1, i1 + 1).some((p) => p[k] === this.highlight.value);
        col = match ? this.highlight.color : 'rgba(255,255,255,.06)';
      }
      if (col.startsWith('#')) {
        const grd = ctx.createLinearGradient(0, t, 0, t + h);
        grd.addColorStop(0, col);
        grd.addColorStop(1, col + '40');
        ctx.fillStyle = grd;
      } else ctx.fillStyle = col;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.moveTo(X(pts[i0].dist), t + h);
      for (let k = i0; k <= i1; k++) ctx.lineTo(X(pts[k].dist), Y(pts[k].eleS));
      ctx.lineTo(X(pts[i1].dist), t + h);
      ctx.closePath();
      ctx.fill();
      i0 = i1;
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = cLine;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    pts.forEach((p, k) => (k ? ctx.lineTo(X(p.dist), Y(p.eleS)) : ctx.moveTo(X(p.dist), Y(p.eleS))));
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Marcas (fotos)
    for (const m of this.marks || []) {
      if (m.dist == null || m.dist > total) continue;
      const x = Math.round(X(m.dist)) + 0.5;
      ctx.strokeStyle = 'rgba(228,235,230,.55)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, t + 9); ctx.lineTo(x, t + h); ctx.stroke();
      ctx.fillStyle = cLine;
      ctx.fillRect(x - 4, t, 8, 7);
      ctx.fillStyle = '#0e1a14';
      ctx.beginPath(); ctx.arc(x, t + 3.5, 2, 0, Math.PI * 2); ctx.fill();
    }

    // Selección
    if (this.sel) {
      const xa = X(pts[this.sel.a].dist), xb = X(pts[this.sel.b].dist);
      ctx.fillStyle = 'rgba(61,133,96,.22)';
      ctx.fillRect(xa, t, xb - xa, h);
      ctx.strokeStyle = '#3d8560';
      ctx.strokeRect(xa + 0.5, t + 0.5, xb - xa, h);
    }

    // Hover
    const hi = this.hoverIdx;
    let txt;
    if (hi != null && pts[hi]) {
      const p = pts[hi];
      const x = X(p.dist), y = Y(p.eleS);
      ctx.strokeStyle = 'rgba(228,235,230,.5)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, t); ctx.lineTo(x, t + h); ctx.stroke();
      ctx.fillStyle = cLine;
      ctx.strokeStyle = '#0e1a14';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const j = indexAtDist(pts, Math.min(total, p.dist + 50));
      const k = indexAtDist(pts, Math.max(0, p.dist - 50));
      const g = (pts[j].eleS - pts[k].eleS) / ((pts[j].dist - pts[k].dist) || 1);
      txt = `${formatDist(p.dist)} · ${formatElev(p.ele)} · ${(g * 100).toFixed(0)} %` + (p.time != null ? ` · ${formatDuration(p.time)}` : '');
    }
    if (this.sel) {
      const a = pts[this.sel.a], bb = pts[this.sel.b];
      const { up, down } = ascentDescent(pts, this.sel.a, this.sel.b);
      txt = `Tramo: ${formatDist(bb.dist - a.dist)} · subida ${formatElev(up)} · bajada ${formatElev(down)}` + (a.time != null ? ` · ${formatDuration(bb.time - a.time)}` : '');
    }
    this.info.textContent = txt || 'Desliza para explorar · arrastra para medir un tramo';
  }
}

function niceStep(raw, dist = false) {
  const bases = dist ? [100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000] : [10, 20, 25, 50, 100, 200, 250, 500, 1000];
  return bases.find((s) => s >= raw) || bases[bases.length - 1];
}
