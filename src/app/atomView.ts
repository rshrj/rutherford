/**
 * Atom view: one atom, drawn to scale, with alphas fired through it on orbits
 * computed by direct integration of Newton's equations. A log zoom spans
 * from the whole atom (~3 Å) down to the nucleus (~100 fm), and an
 * impact-parameter probe draws one highlighted orbit.
 */
import { DEG } from '../physics/constants';
import { cmEnergy, type ChargeShape, type Collision } from '../physics/deflection';
import { Rng } from '../physics/rng';
import { integrateOrbit, type Orbit } from '../physics/trajectory';
import { FONT, palette, withAlpha } from './theme';

export interface AtomScene {
  label: string;
  /** Positive charge shape (point / uniform sphere). */
  shape: ChargeShape;
  collision: Collision;
  /** Atomic (cell) radius, fm. */
  cellRadius: number;
  /** Real nuclear radius for drawing a point nucleus, fm. */
  nuclearRadius: number;
  nElectrons: number;
  color: string;
}

interface Shot {
  orbit: Orbit;
  sign: 1 | -1;
  t: number;
  probe: boolean;
}

const CROSS_SECONDS = 1.1; // time for an orbit-time unit (start distance / speed)

export class AtomView {
  private readonly ctx: CanvasRenderingContext2D;
  private scene: AtomScene | null = null;
  private electrons: Float64Array = new Float64Array(0);
  private shots: Shot[] = [];
  private spawnAcc = 0;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private readonly rng = new Rng(12345);
  /** Half-width of the view, fm. */
  halfWidth = 1;
  streamRate = 5; // alphas per second
  probeB: number | null = null;
  private probeOrbit: Orbit | null = null;
  onProbe: (info: { b: number; thetaDeg: number; rMin: number } | null) => void = () => {};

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

  setScene(scene: AtomScene) {
    this.scene = scene;
    // electrons uniformly in the ball, projected onto the view plane
    const n = scene.nElectrons;
    this.electrons = new Float64Array(2 * n);
    for (let i = 0; i < n; i++) {
      let x: number, y: number, z: number;
      do {
        x = 2 * this.rng.uniform() - 1;
        y = 2 * this.rng.uniform() - 1;
        z = 2 * this.rng.uniform() - 1;
      } while (x * x + y * y + z * z > 1);
      this.electrons[2 * i] = x * scene.cellRadius;
      this.electrons[2 * i + 1] = y * scene.cellRadius;
    }
    this.shots = [];
    this.setProbe(this.probeB);
  }

  /** Zoom from 0 (whole atom) to 1 (a few closest-approach distances). */
  setZoom(z: number) {
    if (!this.scene) return;
    const far = 1.25 * this.scene.cellRadius;
    const near = 2.5 * (this.scene.collision.kappa / cmEnergy(this.scene.collision));
    this.halfWidth = Math.exp(Math.log(far) + (Math.log(near) - Math.log(far)) * z);
    this.shots = this.shots.filter((s) => s.probe);
    this.setProbe(this.probeB);
  }

  zoomFor(b: number): number {
    if (!this.scene) return 0;
    const far = 1.25 * this.scene.cellRadius;
    const d = this.scene.collision.kappa / cmEnergy(this.scene.collision);
    const near = 2.5 * d;
    const want = Math.min(far, Math.max(near, 3 * Math.max(b, d)));
    return (Math.log(want) - Math.log(far)) / (Math.log(near) - Math.log(far));
  }

  setProbe(b: number | null) {
    this.probeB = b;
    this.shots = this.shots.filter((s) => !s.probe);
    if (b === null || !this.scene) {
      this.probeOrbit = null;
      this.onProbe(null);
      return;
    }
    this.probeOrbit = this.computeOrbit(b, 3 * this.halfWidth);
    const lab = Math.atan2(Math.sin(this.probeOrbit.chi), Math.cos(this.probeOrbit.chi) + this.scene.collision.massRatio);
    this.onProbe({ b, thetaDeg: lab / DEG, rMin: this.probeOrbit.rMin });
  }

  fireProbe() {
    if (this.probeOrbit) this.shots.push({ orbit: this.probeOrbit, sign: 1, t: 0, probe: true });
  }

  private computeOrbit(b: number, startDistance: number): Orbit {
    const s = this.scene!;
    return integrateOrbit(s.shape, s.collision, b, {
      startDistance: Math.max(startDistance, 4 * b),
      eta: 0.01,
      recordSpacing: this.halfWidth / 300,
      maxPoints: 3000,
    });
  }

  frame(dt: number) {
    if (!this.scene) return;
    this.spawnAcc += dt * this.streamRate;
    while (this.spawnAcc >= 1) {
      this.spawnAcc -= 1;
      const b = this.halfWidth * this.rng.uniform();
      this.shots.push({ orbit: this.computeOrbit(b, 1.3 * this.halfWidth), sign: this.rng.uniform() < 0.5 ? 1 : -1, t: 0, probe: false });
    }
    for (const s of this.shots) s.t += dt;
    this.shots = this.shots.filter((s) => s.t / CROSS_SECONDS < s.orbit.times[s.orbit.times.length - 1] + 0.6);
    this.draw();
  }

  private draw() {
    const { ctx, w, h } = this;
    const s = this.scene;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const P = palette;
    ctx.fillStyle = P.canvas;
    ctx.fillRect(0, 0, w, h);
    if (!s) return;
    const cx = w / 2;
    const cy = h / 2;
    const scale = Math.min(w, h) / 2 / this.halfWidth; // px per fm
    const X = (x: number) => cx + x * scale;
    const Y = (y: number) => cy - y * scale;

    // atom outline / positive sphere
    const Rpx = s.cellRadius * scale;
    if (s.shape.kind === 'uniformSphere' && s.shape.radius > s.cellRadius * 0.5) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Rpx);
      g.addColorStop(0, withAlpha(P.positive, 0.24));
      g.addColorStop(1, withAlpha(P.positive, 0.1));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, Rpx, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      ctx.strokeStyle = withAlpha(P.electron, 0.35);
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, Rpx, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // electrons
    ctx.fillStyle = P.electron;
    for (let i = 0; i < this.electrons.length; i += 2) {
      const ex = X(this.electrons[i]);
      const ey = Y(this.electrons[i + 1]);
      if (ex < -5 || ex > w + 5 || ey < -5 || ey > h + 5) continue;
      ctx.beginPath();
      ctx.arc(ex, ey, 1.8, 0, 2 * Math.PI);
      ctx.fill();
    }
    // nucleus
    let note = '';
    if (s.shape.kind === 'point' || s.shape.radius < s.cellRadius * 0.5) {
      const rTrue = (s.shape.kind === 'uniformSphere' ? s.shape.radius : s.nuclearRadius) * scale;
      const rDraw = Math.max(rTrue, 2.5);
      if (rTrue < 2.5) note = `nucleus drawn ${Math.round(rDraw / rTrue).toLocaleString()}× too big`;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rDraw * 2.5);
      g.addColorStop(0, withAlpha(P.positive, 1));
      g.addColorStop(0.4, withAlpha(P.positive, 0.6));
      g.addColorStop(1, withAlpha(P.positive, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rDraw * 2.5, 0, 2 * Math.PI);
      ctx.fill();
    }

    // alphas
    for (const shot of this.shots) {
      const o = shot.orbit;
      const tNow = shot.t / CROSS_SECONDS;
      const pts = o.points;
      const ts = o.times;
      let k = 0;
      while (k < ts.length - 1 && ts[k + 1] < tNow) k++;
      ctx.strokeStyle = shot.probe ? P.probe : s.color;
      ctx.lineWidth = shot.probe ? 2 : 1.2;
      ctx.globalAlpha = shot.probe ? 0.95 : 0.55;
      ctx.beginPath();
      for (let i = 0; i <= k; i++) {
        const px = X(pts[2 * i]);
        const py = Y(shot.sign * pts[2 * i + 1]);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      // interpolate the head
      let hx = pts[2 * k];
      let hy = pts[2 * k + 1];
      if (k < ts.length - 1) {
        const f = Math.min(1, Math.max(0, (tNow - ts[k]) / (ts[k + 1] - ts[k])));
        hx += (pts[2 * k + 2] - hx) * f;
        hy += (pts[2 * k + 3] - hy) * f;
      }
      ctx.lineTo(X(hx), Y(shot.sign * hy));
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = shot.probe ? P.probe : P.text;
      ctx.beginPath();
      ctx.arc(X(hx), Y(shot.sign * hy), shot.probe ? 3 : 2, 0, 2 * Math.PI);
      ctx.fill();
    }

    // static probe orbit
    if (this.probeOrbit) {
      const pts = this.probeOrbit.points;
      ctx.strokeStyle = withAlpha(P.probe, 0.5);
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        if (i === 0) ctx.moveTo(X(pts[i]), Y(pts[i + 1]));
        else ctx.lineTo(X(pts[i]), Y(pts[i + 1]));
      }
      ctx.stroke();
      ctx.setLineDash([]);
      // impact-parameter marker
      const b = this.probeB!;
      ctx.strokeStyle = withAlpha(P.probe, 0.7);
      ctx.beginPath();
      ctx.moveTo(X(-this.halfWidth * 0.92), Y(0));
      ctx.lineTo(X(-this.halfWidth * 0.92), Y(b));
      ctx.stroke();
      ctx.fillStyle = P.probe;
      ctx.font = `italic 15px ${FONT}`;
      ctx.fillText('b', X(-this.halfWidth * 0.92) + 5, Y(b / 2));
    }

    // scale bar + labels
    const bar = niceLength(this.halfWidth * 0.5);
    const barPx = bar.fm * scale;
    ctx.strokeStyle = P.text;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w - 16 - barPx, h - 18);
    ctx.lineTo(w - 16, h - 18);
    ctx.stroke();
    ctx.fillStyle = P.text;
    ctx.font = `13px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(bar.label, w - 16, h - 26);
    ctx.textAlign = 'left';
    ctx.font = `600 14px ${FONT}`;
    ctx.fillText(s.label, 14, 24);
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = P.text2;
    if (note) ctx.fillText(cap(note), 14, h - 14);
  }
}

function niceLength(fm: number): { fm: number; label: string } {
  const p = Math.pow(10, Math.floor(Math.log10(fm)));
  const m = [5, 2, 1].find((k) => k * p <= fm) ?? 1;
  const v = m * p;
  if (v >= 1e4) return { fm: v, label: `${+(v / 1e5).toPrecision(3)} Å` };
  return { fm: v, label: `${+v.toPrecision(3)} fm` };
}

function cap(t: string): string {
  return t[0].toUpperCase() + t.slice(1);
}
