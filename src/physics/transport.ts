/**
 * Transport of projectiles through a foil (infinite slab 0 ≤ z ≤ t, beam
 * along +z), in full 3-D.
 *
 * Two algorithms:
 *  - 'brute': every atom encounter is simulated individually (impact
 *    parameter sampled uniformly over the atomic cell, positive charge +
 *    all Z electrons). Slow; the ground truth.
 *  - 'mixed': "class II condensed history" as used by Geant4/PENELOPE.
 *    Collisions with b < b_c (the only ones that can deflect by more than a
 *    small angle θc) are simulated one by one with the exact deflection
 *    function. The thousands of remaining soft collisions are summed using
 *    the central limit theorem: their net effect over a path step s is a 2-D
 *    Gaussian with ⟨θ²⟩ = s · Q_soft. Same physics, ~1000× faster.
 */

import type { Rng } from './rng';
import { Scatterer } from './scatterer';
import { bohrStragglingPerFm, kinematicFactor, type StoppingPower } from './stopping';

/** Discrete beam energy spectrum (MeV) with relative weights. */
export interface BeamSource {
  energies: number[];
  weights: number[];
}

export type TransportMode = 'brute' | 'mixed';

export interface FoilTransportOptions {
  thicknessFm: number;
  mode: TransportMode;
  /** Target mean number of hard collisions per traversal (mixed mode). */
  hardPerTraversal?: number;
  /** Soft-scattering steps per foil thickness (mixed mode). */
  stepsPerThickness?: number;
  /**
   * Importance sampling of close collisions (mixed mode), 0 ≤ ε < 1.
   * With probability ε a hard collision's impact parameter is drawn
   * log-uniformly (favouring head-on hits) instead of uniformly over the
   * disk; the outcome then carries a weight that keeps every histogram
   * unbiased. Ordinary collisions get weight ≤ 1/(1−ε), so keep ε small
   * (≈0.05) to stop weights compounding along long grazing paths, while
   * backscatter is still enhanced ~10⁴×. ε = 0 (default) is honest
   * one-alpha-one-count simulation.
   */
  importance?: number;
  /** Beam spectrum; default: monoenergetic at the scatterer's energy. */
  source?: BeamSource;
  /** Electronic stopping in the foil; omit for no energy loss. */
  stopping?: StoppingPower;
  /** Bohr energy straggling (default: on when stopping is given). */
  straggling?: boolean;
  /** Recoil energy loss in hard nuclear collisions (default true). */
  recoil?: boolean;
  /** Alphas slowing below this energy (MeV) are counted as stopped. Default 0.1. */
  cutoffEnergy?: number;
}

export interface ScatterOutcome {
  /** Polar angle of the final direction w.r.t. the beam (rad). */
  theta: number;
  /** Number of hard (or, in brute mode, all) collisions. */
  collisions: number;
  /** Largest single-collision deflection (rad). */
  maxSingle: number;
  /** Statistical weight (1 unless importance sampling is on). */
  weight: number;
  /** Beam energy at entry (MeV). */
  initialEnergy: number;
  /** Kinetic energy on exit (MeV); 0 if stopped. */
  energy: number;
  /** True if the alpha stopped inside the foil. */
  stopped: boolean;
}

export const newOutcome = (): ScatterOutcome => ({
  theta: 0,
  collisions: 0,
  maxSingle: 0,
  weight: 1,
  initialEnergy: 0,
  energy: 0,
  stopped: false,
});

/** Rotate unit vector u (in place) by polar angle θ about a random azimuth φ. */
export function rotate(u: Float64Array, theta: number, phi: number): void {
  const ct = Math.cos(theta);
  const st = Math.sin(theta);
  const cp = Math.cos(phi);
  const sp = Math.sin(phi);
  const [ux, uy, uz] = u;
  const s2 = 1 - uz * uz;
  if (s2 < 1e-20) {
    const sign = uz >= 0 ? 1 : -1;
    u[0] = st * cp;
    u[1] = st * sp;
    u[2] = sign * ct;
    return;
  }
  const s = Math.sqrt(s2);
  u[0] = (st * (ux * uz * cp - uy * sp)) / s + ux * ct;
  u[1] = (st * (uy * uz * cp + ux * sp)) / s + uy * ct;
  u[2] = -st * cp * s + uz * ct;
  const norm = 1 / Math.hypot(u[0], u[1], u[2]);
  u[0] *= norm;
  u[1] *= norm;
  u[2] *= norm;
}

export class FoilTransport {
  readonly bc: number;
  readonly hardRate: number;
  readonly softPower: number;
  private readonly sMax: number;
  private readonly eps: number;
  private readonly bMinBias: number;
  private readonly logRange: number;
  private readonly srcE: number[];
  private readonly srcCdf: number[];
  private readonly straggle: number;
  private readonly kick = new Float64Array(2);
  private readonly dir = new Float64Array(3);

  constructor(
    readonly scatterer: Scatterer,
    readonly opts: FoilTransportOptions,
  ) {
    const t = opts.thicknessFm;
    if (!(t > 0)) {
      // no foil: the beam goes straight through untouched
      this.bc = 0;
      this.hardRate = 0;
      this.softPower = 0;
    } else if (opts.mode === 'mixed') {
      this.bc = scatterer.chooseHardCut(t, opts.hardPerTraversal ?? 10);
      this.hardRate = scatterer.density * Math.PI * this.bc * this.bc;
      this.softPower = scatterer.softPowerPerLength(this.bc);
    } else {
      this.bc = scatterer.cellRadius;
      this.hardRate = scatterer.encounterRate;
      this.softPower = 0;
    }
    this.sMax = t / (opts.stepsPerThickness ?? 16);
    this.eps = opts.mode === 'mixed' && this.bc > 0 ? (opts.importance ?? 0) : 0;
    this.bMinBias = Math.min(1e-3 * scatterer.deflection.d, 1e-3 * this.bc);
    this.logRange = Math.log(this.bc / this.bMinBias);
    const src = opts.source ?? { energies: [scatterer.energy], weights: [1] };
    this.srcE = src.energies;
    const wsum = src.weights.reduce((a, b) => a + b, 0);
    let acc = 0;
    this.srcCdf = src.weights.map((w) => (acc += w / wsum));
    const el = scatterer.config.element;
    this.straggle =
      opts.stopping && opts.straggling !== false
        ? bohrStragglingPerFm(scatterer.config.projectile.z, el.Z, scatterer.density)
        : 0;
  }

  /** ln Q on the scatterer's ln-E grid, cached in a flat array for the hot loop. */
  private readonly lnQ: number[] = [];

  private softPowerAt(E: number): number {
    const x = Math.log(this.scatterer.energy / E) / Scatterer.softGridStep;
    const i = x > 0 ? Math.floor(x) : 0;
    const f = x - i;
    const a = this.lnQ[i] ?? this.fillQ(i);
    const b = this.lnQ[i + 1] ?? this.fillQ(i + 1);
    return Math.exp(a + (b - a) * f);
  }

  private fillQ(i: number): number {
    const v = Math.log(this.scatterer.softGridValue(this.bc, i));
    this.lnQ[i] = v;
    return v;
  }

  private sampleSourceEnergy(rng: Rng): number {
    if (this.srcE.length === 1) return this.srcE[0];
    const u = rng.uniform();
    for (let i = 0; i < this.srcCdf.length; i++) if (u <= this.srcCdf[i]) return this.srcE[i];
    return this.srcE[this.srcE.length - 1];
  }

  /** Impact parameter for a hard collision, plus its importance weight. */
  private sampleHardB(rng: Rng): [number, number] {
    const bc = this.bc;
    if (this.eps === 0) return [bc * Math.sqrt(rng.uniform()), 1];
    const b =
      rng.uniform() < this.eps
        ? this.bMinBias * Math.exp(rng.uniform() * this.logRange)
        : bc * Math.sqrt(rng.uniform());
    const pTrue = (2 * b) / (bc * bc);
    const pBias = b >= this.bMinBias ? 1 / (b * this.logRange) : 0;
    return [b, pTrue / ((1 - this.eps) * pTrue + this.eps * pBias)];
  }

  /** Expected ⟨θ²⟩ (2-D, rad²) from soft collisions over the nominal thickness. */
  softWidthSq(): number {
    return this.softPower * this.opts.thicknessFm;
  }

  run(rng: Rng, out: ScatterOutcome): void {
    const t = this.opts.thicknessFm;
    const u = this.dir;
    u[0] = 0;
    u[1] = 0;
    u[2] = 1;
    let z = 0;
    let collisions = 0;
    let maxSingle = 0;
    let weight = 1;
    let stopped = false;
    const brute = this.opts.mode === 'brute';
    const meanFree = this.hardRate > 0 ? 1 / this.hardRate : Infinity;
    const stopping = this.opts.stopping;
    const recoil = this.opts.recoil !== false;
    const cutoff = this.opts.cutoffEnergy ?? 0.1;
    const E0 = this.scatterer.energy;
    const massRatio = this.scatterer.collision.massRatio;
    const E_in = this.sampleSourceEnergy(rng);
    let E = E_in;
    if (!(t > 0)) {
      Object.assign(out, { theta: 0, collisions: 0, maxSingle: 0, weight: 1, initialEnergy: E_in, energy: E_in, stopped: false });
      return;
    }

    for (let guard = 0; guard < 10_000_000; guard++) {
      const sHard = meanFree === Infinity ? Infinity : rng.exponential(meanFree);
      // keep fractional energy loss per step ≲ 3 %
      const sE = stopping ? stopping.pathForFractionalLoss(E, 0.03) : Infinity;
      const s = Math.min(sHard, sE, brute ? Infinity : this.sMax);
      const uz = u[2];
      const toBoundary = uz > 0 ? (t - z) / uz : uz < 0 ? -z / uz : Infinity;
      const step = Math.min(s, toBoundary);

      if (!brute && this.softPower > 0 && step > 0) {
        // Rayleigh-distributed net soft deflection with ⟨θ²⟩ = Q(E)·step
        const q = E === E0 ? this.softPower : this.softPowerAt(E);
        const th = Math.sqrt(-q * step * Math.log(rng.uniform()));
        rotate(u, th, 2 * Math.PI * rng.uniform());
      }
      if (stopping && step > 0) {
        const half = E - 0.5 * step * stopping.dEdx(E);
        E -= step * stopping.dEdx(Math.max(half, cutoff));
        if (this.straggle > 0) {
          const g = Math.sqrt(-2 * Math.log(rng.uniform())) * Math.cos(2 * Math.PI * rng.uniform());
          E += Math.sqrt(this.straggle * step) * g;
        }
        if (E < cutoff) {
          stopped = true;
          break;
        }
      }
      if (step >= toBoundary) break; // exits the foil
      z += step * uz;

      if (s === sHard) {
        collisions++;
        let th: number;
        if (brute) {
          this.scatterer.sampleAtomKick(rng, this.kick, E);
          th = Math.hypot(this.kick[0], this.kick[1]);
        } else {
          const [b, w] = this.sampleHardB(rng);
          weight *= w;
          th = this.scatterer.thetaLabAt(b, E);
        }
        if (th > maxSingle) maxSingle = th;
        if (recoil) E *= kinematicFactor(massRatio, th);
        rotate(u, th, 2 * Math.PI * rng.uniform());
      }
    }
    out.theta = Math.acos(Math.max(-1, Math.min(1, u[2])));
    out.collisions = collisions;
    out.maxSingle = maxSingle;
    out.weight = weight;
    out.initialEnergy = E_in;
    out.energy = stopped ? 0 : E;
    out.stopped = stopped;
  }
}
