import { AMU, AVOGADRO, FM_PER_CM } from './constants';

export interface Element {
  symbol: string;
  name: string;
  Z: number;
  /** Standard atomic weight, g/mol. */
  A: number;
  /** Bulk density, g/cm^3. */
  density: number;
}

export const ELEMENTS: Record<string, Element> = {
  Au: { symbol: 'Au', name: 'gold', Z: 79, A: 196.96657, density: 19.32 },
  Pt: { symbol: 'Pt', name: 'platinum', Z: 78, A: 195.084, density: 21.45 },
  Ag: { symbol: 'Ag', name: 'silver', Z: 47, A: 107.8682, density: 10.49 },
  Sn: { symbol: 'Sn', name: 'tin', Z: 50, A: 118.71, density: 7.287 },
  Cu: { symbol: 'Cu', name: 'copper', Z: 29, A: 63.546, density: 8.96 },
  Al: { symbol: 'Al', name: 'aluminium', Z: 13, A: 26.981538, density: 2.70 },
  C: { symbol: 'C', name: 'carbon', Z: 6, A: 12.011, density: 2.26 },
};

/** Nuclear rest mass in MeV/c^2 (atomic mass minus electrons; binding ignored). */
export function nuclearMass(el: Element): number {
  return el.A * AMU - el.Z * 0.51099895;
}

/** Atomic number density in atoms / fm^3. */
export function numberDensity(el: Element): number {
  const perCm3 = (el.density / el.A) * AVOGADRO;
  return perCm3 / FM_PER_CM ** 3;
}

/**
 * Wigner–Seitz radius (fm): radius of a sphere whose volume is the volume
 * per atom. We use it as the size of a "cell" each atom owns, so that
 * neutral atoms tile the foil.
 */
export function wignerSeitzRadius(el: Element): number {
  return Math.cbrt(3 / (4 * Math.PI * numberDensity(el)));
}
