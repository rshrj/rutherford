/** Closed-form reference results used to validate the Monte Carlo. */

import type { Collision } from './deflection';
import { cmEnergy } from './deflection';

/**
 * Rutherford cross-section in the LAB frame, dσ/dΩ (fm²/sr), for a point
 * Coulomb target of finite mass. massRatio = m_projectile / m_target < 1.
 */
export function rutherfordLab(c: Collision, thetaLab: number): number {
  const d = c.kappa / cmEnergy(c);
  const r = c.massRatio;
  const chi = thetaLab + Math.asin(r * Math.sin(thetaLab));
  const cm = (d / 4) ** 2 / Math.sin(chi / 2) ** 4;
  // Jacobian dΩ_cm / dΩ_lab
  const jac = Math.pow(1 + 2 * r * Math.cos(chi) + r * r, 1.5) / Math.abs(1 + r * Math.cos(chi));
  return cm * jac;
}

/**
 * Probability per steradian of single scattering into θ for a thin foil
 * with areal density nt (atoms/fm²).
 */
export function singleScatteringPerSr(c: Collision, nt: number, thetaLab: number): number {
  return nt * rutherfordLab(c, thetaLab);
}

/**
 * Small-angle multiple-scattering Gaussian, probability per steradian,
 * for total 2-D mean-square angle w2 = ⟨θ²⟩.
 */
export function gaussianPerSr(w2: number, theta: number): number {
  return Math.exp(-(theta * theta) / w2) / (Math.PI * w2);
}
