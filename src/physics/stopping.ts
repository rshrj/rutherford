/**
 * Electronic energy loss of alphas (continuous slowing down), from NIST ASTAR
 * tables, plus Bohr energy straggling and the Rutherford-backscattering
 * kinematic factor for recoil losses in close nuclear collisions.
 */

import { ASTAR, type AstarRow } from '../data/astar';
import { COULOMB_K, FM_PER_CM } from './constants';

/** Densities (g/cm³) for ASTAR materials not in the element table. */
export const AIR_DENSITY_15C = 1.225e-3; // dry air, 15 °C, 760 mm Hg

export class StoppingPower {
  private readonly logE: Float64Array;
  private readonly logS: Float64Array;
  private readonly logR: Float64Array;
  /** g/cm³ → converts mass stopping power to MeV/fm. */
  private readonly toPerFm: number;
  /** Fast lookup: dE/dx (MeV/fm) on a uniform ln-E grid. */
  private readonly fast: Float64Array;
  private static readonly FAST_LO = Math.log(0.02);
  private static readonly FAST_HI = Math.log(30);
  private static readonly FAST_N = 4096;

  constructor(
    readonly material: string,
    readonly density: number,
  ) {
    const rows: AstarRow[] | undefined = ASTAR[material];
    if (!rows) throw new Error(`no ASTAR data for ${material}`);
    this.logE = Float64Array.from(rows, (r) => Math.log(r[0]));
    this.logS = Float64Array.from(rows, (r) => Math.log(r[1])); // electronic only
    this.logR = Float64Array.from(rows, (r) => Math.log(r[3]));
    this.toPerFm = density / FM_PER_CM;
    const n = StoppingPower.FAST_N;
    this.fast = new Float64Array(n);
    const lo = StoppingPower.FAST_LO;
    const hi = StoppingPower.FAST_HI;
    for (let i = 0; i < n; i++) this.fast[i] = this.dEdxExact(Math.exp(lo + ((hi - lo) * i) / (n - 1)));
  }

  /** Electronic stopping −dE/dx in MeV/fm at kinetic energy E (MeV). */
  dEdx(E: number): number {
    const n = StoppingPower.FAST_N;
    const x = ((Math.log(E) - StoppingPower.FAST_LO) / (StoppingPower.FAST_HI - StoppingPower.FAST_LO)) * (n - 1);
    if (x <= 0) return this.fast[0];
    if (x >= n - 1) return this.fast[n - 1];
    const i = x | 0;
    const f = x - i;
    return this.fast[i] * (1 - f) + this.fast[i + 1] * f;
  }

  /** dE/dx from log–log interpolation of the ASTAR table itself. */
  dEdxExact(E: number): number {
    return Math.exp(interp(this.logE, this.logS, Math.log(E))) * this.toPerFm;
  }

  /** Mass stopping power in MeV cm²/g. */
  massStopping(E: number): number {
    return Math.exp(interp(this.logE, this.logS, Math.log(E)));
  }

  /** CSDA range in cm. */
  rangeCm(E: number): number {
    return Math.exp(interp(this.logE, this.logR, Math.log(E))) / this.density;
  }

  /** Inverse of rangeCm (bisection on the monotone table). */
  energyForRangeCm(rangeCm: number): number {
    let lo = Math.exp(this.logE[0]);
    let hi = Math.exp(this.logE[this.logE.length - 1]);
    for (let i = 0; i < 100; i++) {
      const mid = Math.sqrt(lo * hi);
      if (this.rangeCm(mid) < rangeCm) lo = mid;
      else hi = mid;
    }
    return Math.sqrt(lo * hi);
  }

  /** Energy after a straight path of `pathFm` (RK2 on dE/dx). */
  energyAfter(E: number, pathFm: number, steps = 200): number {
    const h = pathFm / steps;
    for (let i = 0; i < steps && E > 0.05; i++) {
      const k1 = this.dEdx(E);
      const k2 = this.dEdx(Math.max(0.05, E - 0.5 * h * k1));
      E -= h * k2;
    }
    return Math.max(E, 0);
  }

  /** Path length (fm) needed to slow from E to E·(1 − frac) ≈ frac·E / S(E). */
  pathForFractionalLoss(E: number, frac: number): number {
    return (frac * E) / this.dEdx(E);
  }
}

function interp(xs: Float64Array, ys: Float64Array, x: number): number {
  const n = xs.length;
  if (x <= xs[0]) return ys[0] + ((ys[1] - ys[0]) / (xs[1] - xs[0])) * (x - xs[0]);
  if (x >= xs[n - 1]) return ys[n - 1] + ((ys[n - 1] - ys[n - 2]) / (xs[n - 1] - xs[n - 2])) * (x - xs[n - 1]);
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  const t = (x - xs[lo]) / (xs[hi] - xs[lo]);
  return ys[lo] * (1 - t) + ys[hi] * t;
}

/**
 * Bohr straggling: variance of energy loss per unit path, MeV²/fm, for a
 * projectile of charge z in a medium with Z electrons per atom and atomic
 * number density n (fm⁻³). Ω² = 4π (k z e²)² Z n · x.
 */
export function bohrStragglingPerFm(z: number, Z: number, n: number): number {
  return 4 * Math.PI * (COULOMB_K * z) ** 2 * Z * n;
}

/**
 * Kinematic factor K = E'/E for elastic scattering of mass m off mass M
 * (initially at rest) into lab angle θ (m < M).
 */
export function kinematicFactor(massRatio: number, thetaLab: number): number {
  const r = massRatio;
  const s = Math.sin(thetaLab);
  const root = Math.sqrt(Math.max(0, 1 - r * r * s * s));
  return ((r * Math.cos(thetaLab) + root) / (1 + r)) ** 2;
}
