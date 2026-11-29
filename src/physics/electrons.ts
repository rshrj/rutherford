/**
 * Alpha–electron collisions.
 *
 * The alpha passes an atom in ~1e-17 s, much faster than any electron
 * moves, so each electron is effectively a free particle at rest. The
 * alpha–electron collision is then an exact two-body Coulomb problem
 * (attractive, but the deflection magnitude is identical). The alpha's
 * transverse momentum change is μ v sin χ, with tan(χ/2) = a/ρ and
 * a = κ_e / (μ v²). As a fraction of the alpha momentum m v:
 *
 *   θ_e(ρ) = (μ/m) · 2aρ / (ρ² + a²)
 *
 * which → κ_e/(E ρ) for distant electrons (impulse approximation) and is
 * capped at μ/m ≈ m_e/m_α ≈ 1/7300 rad for close ones.
 */

import { gaussLegendre, integrate } from './quadrature';

const GL = gaussLegendre(20);

export interface ElectronKick {
  /** Length scale a (fm) where the kick peaks. */
  a: number;
  /** Peak kick angle μ/m (rad). */
  peak: number;
}

export function electronKickParams(
  zProj: number,
  mProj: number,
  mElectron: number,
  energyLab: number,
  coulombK: number,
): ElectronKick {
  const mu = (mProj * mElectron) / (mProj + mElectron);
  const v2 = (2 * energyLab) / mProj;
  const a = (coulombK * Math.abs(zProj)) / (mu * v2);
  return { a, peak: mu / mProj };
}

/** Transverse kick angle (rad) from one electron at transverse distance ρ (fm). */
export function electronKick(p: ElectronKick, rho: number): number {
  return (p.peak * 2 * p.a * rho) / (rho * rho + p.a * p.a);
}

/**
 * Radial distance of an electron projected on the transverse plane, for an
 * electron uniformly distributed in a ball of radius R.
 * CDF of the projection: 1 − (1 − ρ²/R²)^{3/2}.
 */
export function sampleProjectedBallRadius(R: number, u: number): number {
  return R * Math.sqrt(1 - Math.pow(1 - u, 2 / 3));
}

/**
 * Moments of the kick from ONE electron (uniform in a ball of radius R
 * centred on the atom) on an alpha whose straight line passes at
 * transverse distance b from the atom centre:
 *
 *   mean  = ⟨k_x⟩  (component along b̂; negative = towards centre)
 *   meanSq = ⟨|k|²⟩
 *
 * Computed by 2-D quadrature in polar coordinates centred on the alpha.
 */
export function electronMoments(
  p: ElectronKick,
  R: number,
  b: number,
): { mean: number; meanSq: number } {
  const norm = 3 / (2 * Math.PI * R * R * R);
  const density = (x: number, y: number) => {
    const s = R * R - x * x - y * y;
    return s > 0 ? norm * Math.sqrt(s) : 0;
  };

  // Angular integral at fixed ρ around the alpha. Electron at
  // (b + ρ cosψ, ρ sinψ); kick points from alpha to electron (cosψ, sinψ).
  const angular = (rho: number): [number, number] => {
    // allowed: b² + ρ² + 2bρ cosψ < R²  →  cosψ < c
    let psi0 = 0;
    if (b > 0 && rho > 0) {
      const c = (R * R - b * b - rho * rho) / (2 * b * rho);
      if (c <= -1) return [0, 0];
      if (c < 1) psi0 = Math.acos(c);
    } else if (rho >= R) {
      return [0, 0];
    }
    const span = Math.PI - psi0;
    // ψ = ψ0 + span·t²  (smooths the √ edge of the density at ψ0)
    const f0 = (t: number) => {
      const psi = psi0 + span * t * t;
      return density(b + rho * Math.cos(psi), rho * Math.sin(psi)) * 2 * span * t;
    };
    const f1 = (t: number) => {
      const psi = psi0 + span * t * t;
      return (
        density(b + rho * Math.cos(psi), rho * Math.sin(psi)) * Math.cos(psi) * 2 * span * t
      );
    };
    // ×2 for the mirror half ψ ∈ [π, 2π − ψ0]
    return [2 * integrate(f0, 0, 1, 2), 2 * integrate(f1, 0, 1, 2)];
  };

  const rhoMin = 1e-4 * p.a;
  const rhoMax = b + R;
  const breaks = [Math.log(rhoMin)];
  const inner = R - b; // below this the full circle is inside the ball
  if (inner > rhoMin && inner < rhoMax) breaks.push(Math.log(inner));
  if (p.a > rhoMin && p.a < rhoMax) breaks.push(Math.log(p.a));
  breaks.push(Math.log(rhoMax));
  breaks.sort((x, y) => x - y);

  let mean = 0;
  let meanSq = 0;
  for (let i = 0; i + 1 < breaks.length; i++) {
    const panels = Math.max(2, Math.ceil((breaks[i + 1] - breaks[i]) / 0.8));
    // integrate over s = ln ρ (ρ dρ = ρ² ds), both moments in one pass
    const h = (breaks[i + 1] - breaks[i]) / panels;
    for (let pnl = 0; pnl < panels; pnl++) {
      const mid = breaks[i] + (pnl + 0.5) * h;
      for (let j = 0; j < GL.x.length; j++) {
        const sv = mid + 0.5 * h * GL.x[j];
        const rho = Math.exp(sv);
        const k = electronKick(p, rho);
        const [a0, a1] = angular(rho);
        const w = 0.5 * h * GL.w[j] * rho * rho;
        mean += w * k * a1;
        meanSq += w * k * k * a0;
      }
    }
  }
  return { mean, meanSq };
}
