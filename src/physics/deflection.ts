/**
 * Classical two-body deflection in a central potential.
 *
 * For a projectile of lab energy E on a target at rest, the relative motion is
 * a one-body problem with reduced mass and CM energy E_cm = E · M/(m+M). The
 * CM deflection angle for impact parameter b is the classical orbit integral
 *
 *   χ(b) = π − 2b ∫_{r0}^{∞} dr / ( r² √(1 − V(r)/E_cm − b²/r²) )
 *
 * which we evaluate by quadrature after removing the turning-point
 * singularity. For a point Coulomb charge this reduces to the Rutherford
 * hyperbola tan(χ/2) = d/(2b), d = κ/E_cm (distance of closest approach).
 */

import { integrate } from './quadrature';

export type ChargeShape =
  | { kind: 'point' }
  /** Uniformly charged ball (Thomson's positive sphere, or a finite nucleus). */
  | { kind: 'uniformSphere'; radius: number };

export interface Collision {
  /** Coulomb strength κ = k·z·Z (MeV fm); positive = repulsive. */
  kappa: number;
  /** Projectile lab kinetic energy (MeV). */
  energyLab: number;
  /** Projectile mass / target mass. */
  massRatio: number;
}

export function cmEnergy(c: Collision): number {
  return c.energyLab / (1 + c.massRatio);
}

/** Distance of closest approach for a head-on collision with a point charge (fm). */
export function closestApproach(c: Collision): number {
  return c.kappa / cmEnergy(c);
}

/** Potential energy (MeV) at separation r (fm). */
export function potential(shape: ChargeShape, kappa: number, r: number): number {
  if (shape.kind === 'point') return kappa / r;
  const R = shape.radius;
  if (r >= R) return kappa / r;
  return (kappa / (2 * R)) * (3 - (r * r) / (R * R));
}

/** CM → lab angle for a projectile scattering off a target initially at rest. */
export function labAngle(chi: number, massRatio: number): number {
  return Math.atan2(Math.sin(chi), Math.cos(chi) + massRatio);
}

/** CM deflection angle χ(b) for a point Coulomb charge (exact). */
export function chiPointCoulomb(b: number, d: number): number {
  return 2 * Math.atan2(d, 2 * b);
}

/** Outermost turning point r0 where r²(1 − V/E) = b². */
function turningPoint(shape: ChargeShape, kappa: number, E: number, b: number): number {
  if (shape.kind === 'point') {
    const d = kappa / E;
    return d / 2 + Math.sqrt((d * d) / 4 + b * b);
  }
  const H = (r: number) => r * r * (1 - potential(shape, kappa, r) / E) - b * b;
  let hi = Math.max(b, kappa / E, 1e-6);
  while (H(hi) <= 0) hi *= 2;
  let lo = 0;
  for (let i = 0; i < 200 && hi - lo > 1e-15 * hi; i++) {
    const mid = 0.5 * (lo + hi);
    if (H(mid) > 0) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * CM deflection χ(b) for an arbitrary (repulsive, V ≥ 0) charge shape,
 * by numerical quadrature of the classical orbit integral.
 */
export function chiNumerical(shape: ChargeShape, kappa: number, E: number, b: number): number {
  if (b === 0) return potential(shape, kappa, 0) >= E || shape.kind === 'point' ? Math.PI : 0;
  const r0 = turningPoint(shape, kappa, E, b);
  const u0 = 1 / r0;
  // u = 1/r = u0 (1 − w²), w ∈ [0, 1]; integrand finite at w → 0.
  const G = (u: number) => 1 - (u === 0 ? 0 : potential(shape, kappa, 1 / u)) / E - b * b * u * u;
  const f = (w: number) => {
    const u = u0 * (1 - w * w);
    const g = G(u);
    return g > 0 ? (2 * u0 * w) / Math.sqrt(g) : 0;
  };
  // Split at the kink of the potential (r = R) so each piece is smooth.
  const breaks: number[] = [0];
  if (shape.kind === 'uniformSphere' && 1 / shape.radius < u0) {
    breaks.push(Math.sqrt(1 - 1 / shape.radius / u0));
  }
  breaks.push(1);
  let I = 0;
  for (let i = 0; i + 1 < breaks.length; i++) I += integrate(f, breaks[i], breaks[i + 1], 16);
  return Math.PI - 2 * b * I;
}

/**
 * θ_lab(b) for a given shape: analytic for a point charge, otherwise a
 * table of the numerical orbit integral on a log-spaced b grid.
 */
export class DeflectionFunction {
  readonly d: number;
  private readonly E: number;
  private readonly logB0: number;
  private readonly dLogB: number;
  private readonly table: Float64Array | null;
  /** envelope[i] = max θ over b ≥ b_i (used to pick the hard/soft cut). */
  private readonly envelope: Float64Array;
  private readonly grid: Float64Array;

  constructor(
    readonly shape: ChargeShape,
    readonly collision: Collision,
    readonly bMax: number,
    bMin = 1e-3,
    n = 3000,
  ) {
    this.E = cmEnergy(collision);
    this.d = collision.kappa / this.E;
    this.logB0 = Math.log(bMin);
    this.dLogB = (Math.log(bMax) - this.logB0) / (n - 1);
    this.grid = new Float64Array(n);
    for (let i = 0; i < n; i++) this.grid[i] = Math.exp(this.logB0 + i * this.dLogB);
    if (shape.kind === 'point') {
      this.table = null;
    } else {
      this.table = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const chi = chiNumerical(shape, collision.kappa, this.E, this.grid[i]);
        this.table[i] = labAngle(chi, collision.massRatio);
      }
    }
    this.envelope = new Float64Array(n);
    let m = 0;
    for (let i = n - 1; i >= 0; i--) {
      m = Math.max(m, this.thetaLab(this.grid[i]));
      this.envelope[i] = m;
    }
  }

  thetaLab(b: number): number {
    if (this.table === null) {
      return labAngle(chiPointCoulomb(b, this.d), this.collision.massRatio);
    }
    const x = (Math.log(b) - this.logB0) / this.dLogB;
    if (x <= 0) return this.table[0];
    const n = this.table.length;
    if (x >= n - 1) return this.table[n - 1];
    const i = Math.floor(x);
    const t = x - i;
    return this.table[i] * (1 - t) + this.table[i + 1] * t;
  }

  /** Largest deflection produced by any impact parameter ≥ b. */
  maxThetaAbove(b: number): number {
    if (this.table === null) return this.thetaLab(b);
    const x = Math.ceil((Math.log(b) - this.logB0) / this.dLogB);
    const i = Math.min(Math.max(x, 0), this.envelope.length - 1);
    return Math.max(this.envelope[i], this.thetaLab(b));
  }

  /**
   * Smallest b_c such that every collision with b ≥ b_c deflects by ≤ θc.
   * Returns 0 if no impact parameter ever exceeds θc.
   */
  hardCut(thetaC: number): number {
    if (this.envelope[0] <= thetaC) return 0;
    if (this.table === null) {
      // θ_lab(b) is monotone: invert lab → CM (valid for massRatio < 1), then the hyperbola.
      const chi = thetaC + Math.asin(this.collision.massRatio * Math.sin(thetaC));
      return this.d / (2 * Math.tan(chi / 2));
    }
    for (let i = this.envelope.length - 1; i >= 0; i--) {
      if (this.envelope[i] > thetaC) return this.grid[Math.min(i + 1, this.grid.length - 1)];
    }
    return this.grid[0];
  }
}
