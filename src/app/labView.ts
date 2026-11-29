/**
 * Lab view: a stylised Geiger–Marsden apparatus seen from above. Source and
 * collimator on the left, foil in the centre, a ring of zinc-sulphide screen
 * around it. Each displayed alpha flies in, scatters, and flashes where it
 * hits the screen; the ring also accumulates a persistent hit map.
 */
import type { ModelId } from '../physics/models';
import { FONT, palette, withAlpha } from './theme';

interface Flight {
  theta: number;
  side: 1 | -1;
  t: number; // seconds since spawn
  model: ModelId;
  absorbed: boolean;
}

interface Flash {
  angle: number; // screen angle, rad, 0 = straight through, + = counter-clockwise
  age: number;
  model: ModelId;
  strength: number;
}

const IN_TIME = 0.25;
const OUT_TIME = 0.35;
const FLASH_LIFE = 1.4;
const MAP_BINS = 180; // 1° per bin, 0..180 (folded)

export class LabView {
  private readonly ctx: CanvasRenderingContext2D;
  private flights: Flight[] = [];
  private flashes: Flash[] = [];
  private queue: { theta: number; model: ModelId }[] = [];
  private readonly hitMaps = new Map<ModelId, { bins: Float64Array }>();
  private w = 0;
  private h = 0;
  private dpr = 1;
  label = '';
  /** Drawn when nothing has been fired yet. */
  idleText = 'Press Run to fire α at the foil';
  foilIn = true;
  /** Flashes counted per model: [all shown, θ > 90°]. */
  readonly tally = new Map<ModelId, { shown: number; back: number }>();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  private resize() {
    this.dpr = window.devicePixelRatio || 1;
    const r = this.canvas.getBoundingClientRect();
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
  }

  reset() {
    this.flights = [];
    this.flashes = [];
    this.queue = [];
    this.hitMaps.clear();
    this.tally.clear();
  }

  addEvents(model: ModelId, thetas: Float32Array) {
    let map = this.hitMaps.get(model);
    if (!map) this.hitMaps.set(model, (map = { bins: new Float64Array(MAP_BINS) }));
    let t = this.tally.get(model);
    if (!t) this.tally.set(model, (t = { shown: 0, back: 0 }));
    for (const th of thetas) {
      if (th > (5 * Math.PI) / 180) t.shown++;
      if (th > Math.PI / 2) t.back++;
      if (th >= 0) map.bins[Math.min(MAP_BINS - 1, Math.floor((th * 180) / Math.PI))]++;
      if (this.queue.length < 1500) this.queue.push({ theta: th, model });
    }
  }

  /** Advance animation by dt seconds and draw. */
  frame(dt: number) {
    // release queued events at a steady pace so bursts from workers look continuous
    const release = Math.min(this.queue.length, Math.max(1, Math.ceil(this.queue.length * dt * 4)));
    for (let i = 0; i < release && this.flights.length < 900; i++) {
      const e = this.queue.shift()!;
      this.flights.push({ theta: Math.abs(e.theta), side: Math.random() < 0.5 ? 1 : -1, t: 0, model: e.model, absorbed: e.theta < 0 });
    }
    for (const f of this.flights) f.t += dt;
    for (const f of this.flashes) f.age += dt;
    const landed = this.flights.filter((f) => f.t >= IN_TIME + OUT_TIME);
    for (const f of landed)
      if (!f.absorbed) this.flashes.push({ angle: f.side * f.theta, age: 0, model: f.model, strength: 1 });
    this.flights = this.flights.filter((f) => f.t < IN_TIME + OUT_TIME && !(f.absorbed && f.t >= IN_TIME));
    this.flashes = this.flashes.filter((f) => f.age < FLASH_LIFE);
    if (this.flashes.length > 1500) this.flashes.splice(0, this.flashes.length - 1500);
    this.draw();
  }

  private draw() {
    const { ctx, w, h } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const P = palette;
    ctx.fillStyle = P.canvas;
    ctx.fillRect(0, 0, w, h);
    const cx = w * 0.52;
    const cy = h * 0.5;
    const R = Math.min(w * 0.4, h * 0.42);
    const gap = 0.09; // rad gap in the ring where the beam enters (θ = 180°)

    // persistent hit map: one band per model, log-scaled, outside the ring
    let band = 0;
    for (const [model, { bins }] of this.hitMaps) {
      const color = P.models[model];
      let max = 0;
      for (const v of bins) max = Math.max(max, v);
      const r0 = R + 6 + band * 7;
      for (let i = 0; i < MAP_BINS; i++) {
        if (!bins[i]) continue;
        const a = Math.log1p(bins[i]) / Math.log1p(max);
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.15 + 0.85 * a;
        ctx.lineWidth = 5;
        for (const s of [1, -1]) {
          const a0 = (s * i * Math.PI) / 180;
          const a1 = (s * (i + 1) * Math.PI) / 180;
          ctx.beginPath();
          ctx.arc(cx, cy, r0, -Math.max(a0, a1), -Math.min(a0, a1));
          ctx.stroke();
        }
      }
      band++;
    }
    ctx.globalAlpha = 1;

    // screen ring
    ctx.strokeStyle = P.canvasRule;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, R, -Math.PI + gap, Math.PI - gap);
    ctx.stroke();
    // angle ticks
    ctx.fillStyle = P.text2;
    ctx.font = `12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let d = 0; d <= 150; d += 30) {
      for (const s of d === 0 ? [1] : [1, -1]) {
        const a = (s * d * Math.PI) / 180;
        const x1 = cx + Math.cos(a) * (R - 4);
        const y1 = cy - Math.sin(a) * (R - 4);
        const x2 = cx + Math.cos(a) * (R - 11);
        const y2 = cy - Math.sin(a) * (R - 11);
        ctx.strokeStyle = P.canvasRule;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        if (s === 1) ctx.fillText(`${d}°`, cx + Math.cos(a) * (R - 24), cy - Math.sin(a) * (R - 24));
      }
    }

    // source + collimator + beam line
    const sx = cx - R - 34;
    ctx.fillStyle = withAlpha(P.foil, 0.18);
    ctx.strokeStyle = P.foil;
    ctx.lineWidth = 1.5;
    ctx.fillRect(sx - 22, cy - 13, 22, 26);
    ctx.strokeRect(sx - 22, cy - 13, 22, 26);
    ctx.fillStyle = P.foil;
    ctx.beginPath();
    ctx.arc(sx - 11, cy, 4, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = P.muted;
    ctx.fillRect(sx + 10, cy - 12, 6, 9);
    ctx.fillRect(sx + 10, cy + 3, 6, 9);
    ctx.strokeStyle = withAlpha(P.foil, 0.2);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx, cy);
    ctx.lineTo(cx, cy);
    ctx.stroke();
    // foil (or its empty holder)
    if (this.foilIn) {
      ctx.fillStyle = P.foil;
      ctx.fillRect(cx - 1.5, cy - 26, 3, 52);
    } else {
      ctx.strokeStyle = P.muted;
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - 2, cy - 26, 4, 52);
      ctx.setLineDash([]);
    }

    // flights
    ctx.globalCompositeOperation = P.dark ? 'lighter' : 'source-over';
    for (const f of this.flights) {
      let x: number;
      let y: number;
      if (f.t < IN_TIME) {
        const u = f.t / IN_TIME;
        x = sx + (cx - sx) * u;
        y = cy;
      } else {
        const u = (f.t - IN_TIME) / OUT_TIME;
        const a = f.side * f.theta;
        x = cx + Math.cos(a) * R * u;
        y = cy - Math.sin(a) * R * u;
      }
      ctx.fillStyle = P.models[f.model];
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, 2 * Math.PI);
      ctx.fill();
    }
    // flashes on the screen
    for (const fl of this.flashes) {
      const life = 1 - fl.age / FLASH_LIFE;
      const x = cx + Math.cos(fl.angle) * R;
      const y = cy - Math.sin(fl.angle) * R;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 9);
      g.addColorStop(0, P.models[fl.model]);
      g.addColorStop(1, withAlpha(P.models[fl.model], 0));
      ctx.globalAlpha = life * life;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    ctx.fillStyle = P.text2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `13px ${FONT}`;
    ctx.fillText('Source', sx - 11, cy + 32);
    ctx.fillText(this.foilIn ? 'Foil' : 'No foil', cx, cy + 44);
    ctx.textAlign = 'left';
    ctx.font = `600 14px ${FONT}`;
    ctx.fillStyle = P.text;
    ctx.fillText(this.label, 14, 24);
    if (this.idleText && this.hitMaps.size === 0 && this.flights.length === 0) {
      ctx.textAlign = 'center';
      ctx.font = `15px ${FONT}`;
      ctx.fillStyle = P.text;
      ctx.fillText(this.idleText, cx, Math.max(cy + R * 0.62, cy + 74));
    }
  }
}
