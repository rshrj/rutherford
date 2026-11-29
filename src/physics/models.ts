import type { ChargeShape } from './deflection';
import type { Element } from './materials';

export type ModelId = 'rutherford' | 'thomson' | 'thomson1911' | 'bareNucleus' | 'finiteNucleus';

/**
 * How the atom's Z electrons are treated.
 *  - 'correlated': electrons sit inside the atom whose positive charge the
 *     alpha is passing, so their pull partially cancels the positive push
 *     (a neutral atom). This is the physically honest picture.
 *  - 'independent': electrons scatter as if they were an uncorrelated free
 *     electron gas, i.e. variances simply add. This is how Rutherford (1911)
 *     estimated the Thomson atom's scattering.
 *  - 'none': bare positive charge only.
 */
export type ElectronMode = 'correlated' | 'independent' | 'none';

export interface AtomModel {
  id: ModelId;
  label: string;
  blurb: string;
  positive: ChargeShape;
  electrons: ElectronMode;
  /** Radius of the electron cloud (fm). */
  cloudRadius: number;
}

/**
 * Build a model for a given element. `cellRadius` is the Wigner–Seitz radius,
 * which we use as the atomic radius so that neutral atoms tile the foil.
 */
export function buildModel(id: ModelId, el: Element, cellRadius: number): AtomModel {
  switch (id) {
    case 'rutherford':
      return {
        id,
        label: 'Rutherford (nuclear) atom',
        blurb: 'Point nucleus +Ze, surrounded by Z electrons spread through the atom.',
        positive: { kind: 'point' },
        electrons: 'correlated',
        cloudRadius: cellRadius,
      };
    case 'thomson':
      return {
        id,
        label: 'Thomson (plum-pudding) atom',
        blurb: 'Positive charge +Ze spread uniformly through the atom, Z point electrons embedded in it.',
        positive: { kind: 'uniformSphere', radius: cellRadius },
        electrons: 'correlated',
        cloudRadius: cellRadius,
      };
    case 'thomson1911':
      return {
        id,
        label: 'Thomson atom, Rutherford-1911 estimate',
        blurb: 'Thomson sphere and electrons treated as independent scatterers (no cancellation).',
        positive: { kind: 'uniformSphere', radius: cellRadius },
        electrons: 'independent',
        cloudRadius: cellRadius,
      };
    case 'bareNucleus':
      return {
        id,
        label: 'Bare point nucleus',
        blurb: 'Pure Coulomb scattering, no electrons (cut off at the atomic cell).',
        positive: { kind: 'point' },
        electrons: 'none',
        cloudRadius: cellRadius,
      };
    case 'finiteNucleus':
      return {
        id,
        label: 'Finite-size nucleus',
        blurb: 'Nucleus as a uniform ball of radius 1.2·A^{1/3} fm (Coulomb only, no nuclear force).',
        positive: { kind: 'uniformSphere', radius: 1.2 * Math.cbrt(el.A) },
        electrons: 'correlated',
        cloudRadius: cellRadius,
      };
  }
}

export const MODEL_IDS: ModelId[] = ['rutherford', 'thomson', 'thomson1911', 'bareNucleus', 'finiteNucleus'];
