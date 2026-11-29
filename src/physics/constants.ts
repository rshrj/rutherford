/**
 * Units used throughout the physics core:
 *   length  : fm (1e-15 m)        energy : MeV
 *   mass    : MeV/c^2             velocity : units of c
 *   momentum: MeV/c               angles : radians
 *
 * Everything is non-relativistic classical mechanics (a 7.7 MeV alpha has
 * gamma = 1.002, so this is an excellent approximation).
 */

/** Coulomb constant e^2 / (4 pi eps0) in MeV fm. */
export const COULOMB_K = 1.43996448;

export const MASS_ELECTRON = 0.51099895; // MeV/c^2
export const MASS_ALPHA = 3727.3794; // MeV/c^2 (He-4 nucleus)
export const AMU = 931.49410; // MeV/c^2

export const AVOGADRO = 6.02214076e23;

/** Length conversions to fm. */
export const FM_PER_ANGSTROM = 1e5;
export const FM_PER_NM = 1e6;
export const FM_PER_UM = 1e9;
export const FM_PER_CM = 1e13;

export const DEG = Math.PI / 180;

export interface Projectile {
  name: string;
  /** Charge number (signed): +2 for alpha. */
  z: number;
  /** Rest mass, MeV/c^2. */
  mass: number;
}

export const ALPHA: Projectile = { name: 'alpha', z: 2, mass: MASS_ALPHA };
