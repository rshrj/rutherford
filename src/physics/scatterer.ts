/**
 * Everything needed to scatter one projectile species off one atom model:
 * deflection function, electron kicks, and the soft/hard split used by the
 * fast transport. Built at a reference energy E0 (the highest beam energy);
 * lower energies (after slowing down in the foil) are handled exactly for a
 * point nucleus, by a lazily-built energy grid of deflection tables for
 * extended charges, and by the 1/E² scaling of the soft-collision power.
 */

import { COULOMB_K, MASS_ELECTRON, type Projectile } from './constants';
import { chiPointCoulomb, DeflectionFunction, labAngle, type Collision } from './deflection';
import {
  electronKick,
  electronKickParams,
  electronMoments,
  sampleProjectedBallRadius,
  type ElectronKick,
} from './electrons';
import { nuclearMass, numberDensity, wignerSeitzRadius, type Element } from './materials';
import { buildModel, type AtomModel, type ModelId } from './models';
import type { Rng } from './rng';
import { integrate } from './quadrature';

export interface ScattererConfig {
  projectile: Projectile;
  element: Element;
  /** Projectile kinetic energy in the lab (MeV). */
  energy: number;
  model: ModelId;
}

/** Per-b profile of the mean squared kick used to build the soft variance. */
interface SoftProfile {
  logB: Float64Array;
  /** cumulative[i] = n ∫_{b_i}^{R_cell} ⟨|θ|²⟩(b) 2πb db  (per fm of path) */
  cumulative: Float64Array;
}

export class Scatterer {
  readonly model: AtomModel;
  readonly collision: Collision;
  readonly deflection: DeflectionFunction;
  readonly electrons: ElectronKick;
  readonly nElectrons: number;
  /** Atoms per fm³. */
  readonly density: number;
  /** Wigner–Seitz cell radius (fm). */
  readonly cellRadius: number;
  /** Atom encounters (b < cellRadius) per fm of path. */
  readonly encounterRate: number;
  private readonly soft = new Map<number, SoftProfile>();
  private readonly softGrid = new Map<number, Map<number, number>>();
  /** Deflection tables on a log energy grid (extended charges only), built on demand. */
  private readonly tables = new Map<number, DeflectionFunction>();
  private static readonly GRID_PER_E_FOLD = 12;

  constructor(readonly config: ScattererConfig) {
    const { projectile, element, energy } = config;
    this.cellRadius = wignerSeitzRadius(element);
    this.density = numberDensity(element);
    this.model = buildModel(config.model, element, this.cellRadius);
    this.collision = {
      kappa: COULOMB_K * projectile.z * element.Z,
      energyLab: energy,
      massRatio: projectile.mass / nuclearMass(element),
    };
    this.deflection = new DeflectionFunction(this.model.positive, this.collision, this.cellRadius);
    this.electrons = electronKickParams(projectile.z, projectile.mass, MASS_ELECTRON, energy, COULOMB_K);
    this.nElectrons = this.model.electrons === 'none' ? 0 : element.Z;
    this.encounterRate = this.density * Math.PI * this.cellRadius ** 2;
  }

  /** Reference energy (MeV) the scatterer was built at. */
  get energy(): number {
    return this.collision.energyLab;
  }

  /**
   * Lab deflection for impact parameter b at lab energy E (MeV). Exact for a
   * point nucleus; for extended charges, interpolates between deflection
   * tables on a log-energy grid.
   */
  thetaLabAt(b: number, E: number): number {
    if (E === this.collision.energyLab) return this.deflection.thetaLab(b);
    if (this.model.positive.kind === 'point') {
      const d = (this.collision.kappa * (1 + this.collision.massRatio)) / E; // κ / E_cm
      return labAngle(chiPointCoulomb(b, d), this.collision.massRatio);
    }
    const x = Math.log(E / this.collision.energyLab) * Scatterer.GRID_PER_E_FOLD;
    const i = Math.floor(x);
    const t = x - i;
    const lo = this.tableAt(i).thetaLab(b);
    return t === 0 ? lo : lo * (1 - t) + this.tableAt(i + 1).thetaLab(b) * t;
  }

  private tableAt(i: number): DeflectionFunction {
    let tab = this.tables.get(i);
    if (!tab) {
      const E = this.collision.energyLab * Math.exp(i / Scatterer.GRID_PER_E_FOLD);
      tab =
        i === 0
          ? this.deflection
          : new DeflectionFunction(this.model.positive, { ...this.collision, energyLab: E }, this.cellRadius);
      this.tables.set(i, tab);
    }
    return tab;
  }

  /**
   * Brute force: total transverse kick (rad) from one atom encounter, as a 2-D
   * vector in a frame where the atom centre is at −x relative to the alpha.
   * Returns [θx, θy]. Includes the positive charge and every electron.
   * At E ≠ E0 the electron kicks are scaled by E0/E (impulse approximation).
   */
  sampleAtomKick(rng: Rng, out: Float64Array, E = this.collision.energyLab): void {
    const Rc = this.cellRadius;
    const b = Rc * Math.sqrt(rng.uniform());
    const eScale = this.collision.energyLab / E;
    let kx = this.thetaLabAt(b, E);
    let ky = 0;
    const Re = this.model.cloudRadius;
    const p = this.electrons;
    const mode = this.model.electrons;
    for (let i = 0; i < this.nElectrons; i++) {
      const re = sampleProjectedBallRadius(Re, rng.uniform());
      const pe = 2 * Math.PI * rng.uniform();
      let rx = re * Math.cos(pe);
      let ry = re * Math.sin(pe);
      if (mode === 'correlated') {
        rx -= b; // electron relative to the alpha line
      } else {
        // independent: electron belongs to an unrelated atom at its own random offset
        const bi = Rc * Math.sqrt(rng.uniform());
        const pi = 2 * Math.PI * rng.uniform();
        rx -= bi * Math.cos(pi);
        ry -= bi * Math.sin(pi);
      }
      const rho = Math.hypot(rx, ry);
      if (rho === 0) continue;
      const k = (eScale * electronKick(p, rho)) / rho;
      kx += k * rx;
      ky += k * ry;
    }
    out[0] = kx;
    out[1] = ky;
  }

  /** Mean-square kick profile vs b, cached. */
  private softProfile(E: number): SoftProfile {
    const cached = this.soft.get(E);
    if (cached) return cached;
    const Rc = this.cellRadius;
    const bLo = Math.min(1e-4 * Rc, (0.1 * this.deflection.d * this.energy) / E);
    const kick =
      E === this.energy
        ? this.electrons
        : electronKickParams(this.config.projectile.z, this.config.projectile.mass, MASS_ELECTRON, E, COULOMB_K);
    const n = 72;
    const logB = new Float64Array(n);
    const v = new Float64Array(n);
    const Ne = this.nElectrons;
    const mode = this.model.electrons;

    // For independent electrons, the per-electron ⟨k²⟩ averaged over a random offset.
    let indepMeanSq = 0;
    if (mode === 'independent') {
      // ⟨k²⟩ averaged over b uniform on the disk of radius Rc
      indepMeanSq =
        integrate(
          (s) => {
            const bb = Math.exp(s);
            return electronMoments(kick, this.model.cloudRadius, bb).meanSq * 2 * bb * bb;
          },
          Math.log(1e-3 * Rc),
          Math.log(Rc),
          6,
        ) /
        (Rc * Rc);
    }

    for (let i = 0; i < n; i++) {
      logB[i] = Math.log(bLo) + (i / (n - 1)) * (Math.log(Rc) - Math.log(bLo));
      const b = Math.exp(logB[i]);
      const tn = this.thetaLabAt(b, E);
      if (mode === 'correlated') {
        const m = electronMoments(kick, this.model.cloudRadius, b);
        // ⟨|θ|²⟩ = (θ_n + N⟨k⟩)² + N(⟨k²⟩ − ⟨k⟩²)   [mean field + graininess]
        v[i] = (tn + Ne * m.mean) ** 2 + Ne * (m.meanSq - m.mean ** 2);
      } else if (mode === 'independent') {
        v[i] = tn * tn + Ne * indepMeanSq;
      } else {
        v[i] = tn * tn;
      }
    }
    // cumulative from the top: ∫ v(b) 2π b² d(ln b)  (trapezoid in ln b)
    const cumulative = new Float64Array(n);
    for (let i = n - 2; i >= 0; i--) {
      const f0 = v[i] * 2 * Math.PI * Math.exp(2 * logB[i]);
      const f1 = v[i + 1] * 2 * Math.PI * Math.exp(2 * logB[i + 1]);
      cumulative[i] = cumulative[i + 1] + 0.5 * (f0 + f1) * (logB[i + 1] - logB[i]) * this.density;
    }
    const profile = { logB, cumulative };
    this.soft.set(E, profile);
    return profile;
  }

  /** ⟨θx² + θy²⟩ per fm of path from all collisions with b ≥ bc. */
  softPowerPerLength(bc: number, E = this.energy): number {
    const { logB, cumulative } = this.softProfile(E);
    const x = Math.log(Math.max(bc, Math.exp(logB[0])));
    const n = logB.length;
    const t = ((x - logB[0]) / (logB[n - 1] - logB[0])) * (n - 1);
    if (t >= n - 1) return 0;
    const i = Math.floor(t);
    const f = t - i;
    return cumulative[i] * (1 - f) + cumulative[i + 1] * f;
  }

  /**
   * Soft-collision power at any energy E: exact profiles on a ln-E grid
   * (built lazily), log–log interpolated in between.
   */
  softPowerAt(bc: number, E: number): number {
    if (E === this.energy) return this.softGridValue(bc, 0);
    const x = Math.log(this.energy / E) / Scatterer.softGridStep;
    const i = Math.floor(x);
    const f = x - i;
    const a = this.softGridValue(bc, i);
    if (f === 0) return a;
    const b = this.softGridValue(bc, i + 1);
    return Math.exp(Math.log(a) * (1 - f) + Math.log(b) * f);
  }

  /** Grid value ln Q at node i (E_i = E0·e^{−i·step}); cached per b_c. */
  softGridValue(bc: number, i: number): number {
    let grid = this.softGrid.get(bc);
    if (!grid) {
      grid = new Map();
      this.softGrid.set(bc, grid);
    }
    let q = grid.get(i);
    if (q === undefined) {
      q = this.softPowerPerLength(bc, this.energy * Math.exp(-i * Scatterer.softGridStep));
      grid.set(i, q);
    }
    return q;
  }

  static readonly softGridStep = 0.15;

  /**
   * Choose the hard/soft cut so that on average `hardPerTraversal` hard
   * collisions happen in a foil of the given thickness. Returns b_c
   * (0 if this model never produces a deflection that large).
   */
  chooseHardCut(thicknessFm: number, hardPerTraversal = 10): number {
    const bH = Math.min(this.cellRadius, Math.sqrt(hardPerTraversal / (this.density * Math.PI * thicknessFm)));
    // largest deflection any b ≥ bH can produce
    const thetaC = this.deflection.maxThetaAbove(bH);
    return this.deflection.hardCut(thetaC);
  }
}
