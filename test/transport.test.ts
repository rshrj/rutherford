import { describe, expect, it } from 'vitest';
import { singleScatteringPerSr } from '../src/physics/analytic';
import { ALPHA, DEG, FM_PER_UM } from '../src/physics/constants';
import { AngleHistogram } from '../src/physics/histogram';
import { ELEMENTS } from '../src/physics/materials';
import { Rng } from '../src/physics/rng';
import { Scatterer } from '../src/physics/scatterer';
import { FoilTransport, newOutcome, rotate, type ScatterOutcome } from '../src/physics/transport';

const au = ELEMENTS.Au;
const outcome = (): ScatterOutcome => newOutcome();

function runMany(tr: FoilTransport, n: number, seed: number) {
  const rng = new Rng(seed);
  const o = outcome();
  const thetas = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    tr.run(rng, o);
    thetas[i] = o.theta;
  }
  return thetas;
}

function coreStats(thetas: Float64Array, cut: number) {
  let s2 = 0;
  let n = 0;
  let above = 0;
  for (const t of thetas) {
    if (t < cut) {
      s2 += t * t;
      n++;
    } else above++;
  }
  return { meanSqCore: s2 / n, fracAbove: above / thetas.length };
}

describe('rotation', () => {
  it('rotating by θ changes the polar angle from the beam by θ (first step)', () => {
    const u = new Float64Array([0, 0, 1]);
    rotate(u, 0.3, 1.1);
    expect(Math.acos(u[2])).toBeCloseTo(0.3, 12);
    expect(Math.hypot(u[0], u[1], u[2])).toBeCloseTo(1, 12);
  });
});

describe('no foil (control run)', () => {
  it('every alpha goes straight through with its source energy', () => {
    const sc = new Scatterer({ projectile: ALPHA, element: au, energy: 7.69, model: 'rutherford' });
    const tr = new FoilTransport(sc, { thicknessFm: 0, mode: 'mixed', importance: 0.05, source: { energies: [5.49, 7.69], weights: [1, 1] } });
    const rng = new Rng(8);
    const o = outcome();
    for (let i = 0; i < 1000; i++) {
      tr.run(rng, o);
      expect(o.theta).toBe(0);
      expect(o.weight).toBe(1);
      expect([5.49, 7.69]).toContain(o.energy);
    }
  });
});

describe('mixed (condensed) transport agrees with brute-force atom-by-atom transport', () => {
  const thickness = 0.05 * FM_PER_UM;

  for (const model of ['thomson', 'thomson1911', 'rutherford'] as const) {
    it(`${model}: same small-angle width and tail`, () => {
      const sc = new Scatterer({ projectile: ALPHA, element: au, energy: 7.69, model });
      const brute = new FoilTransport(sc, { thicknessFm: thickness, mode: 'brute' });
      const mixed = new FoilTransport(sc, { thicknessFm: thickness, mode: 'mixed' });
      const nb = 3000;
      const tb = runMany(brute, nb, 1);
      const tm = runMany(mixed, 60000, 2);
      const width = Math.sqrt(mixed.softWidthSq());
      const cut = 3 * width;
      const sb = coreStats(tb, cut);
      const sm = coreStats(tm, cut);
      // core width: relative statistical error on ⟨θ²⟩ with nb samples ≈ 1/√nb ≈ 2%
      expect(Math.abs(sb.meanSqCore - sm.meanSqCore) / sm.meanSqCore).toBeLessThan(0.08);
      // tail fraction beyond 3σ-ish: compare with Poisson tolerance
      const expected = sm.fracAbove * nb;
      expect(Math.abs(sb.fracAbove * nb - expected)).toBeLessThan(4 * Math.sqrt(expected + 1) + 2);
    }, 120_000);
  }
});

describe('Rutherford atom reproduces the single-scattering law at large angles', () => {
  it('MC dN/dΩ matches n·t·dσ/dΩ (sin⁻⁴) from 20° to 150°', () => {
    const t = 0.4 * FM_PER_UM;
    const sc = new Scatterer({ projectile: ALPHA, element: au, energy: 7.69, model: 'rutherford' });
    const tr = new FoilTransport(sc, { thicknessFm: t, mode: 'mixed', hardPerTraversal: 3 });
    const rng = new Rng(3);
    const o = outcome();
    const h = new AngleHistogram(1800);
    const N = 2_000_000;
    for (let i = 0; i < N; i++) {
      tr.run(rng, o);
      h.add(o.theta);
    }
    const nt = sc.density * t;
    const edges = [20, 30, 45, 70, 110, 150].map((x) => x * DEG);
    const bins = h.perSteradian(edges);
    let chi2 = 0;
    for (const bin of bins) {
      // average prediction over the bin (dΩ-weighted)
      let num = 0;
      let den = 0;
      const lo = edges[bins.indexOf(bin)];
      const hi = edges[bins.indexOf(bin) + 1];
      for (let k = 0; k < 200; k++) {
        const th = lo + ((k + 0.5) / 200) * (hi - lo);
        num += singleScatteringPerSr(sc.collision, nt, th) * Math.sin(th);
        den += Math.sin(th);
      }
      const pred = num / den;
      chi2 += ((bin.value - pred) / bin.error) ** 2;
      expect(Math.abs(bin.value - pred) / pred).toBeLessThan(Math.max(0.12, 4 * (bin.error / pred)));
    }
    expect(chi2 / bins.length).toBeLessThan(4);
  }, 120_000);

  it('importance sampling is unbiased (weighted == unweighted within errors)', () => {
    const t = 0.4 * FM_PER_UM;
    const sc = new Scatterer({ projectile: ALPHA, element: au, energy: 7.69, model: 'rutherford' });
    const plain = new FoilTransport(sc, { thicknessFm: t, mode: 'mixed', hardPerTraversal: 3 });
    const biased = new FoilTransport(sc, { thicknessFm: t, mode: 'mixed', hardPerTraversal: 3, importance: 0.05 });
    const edges = [0, 1, 2, 5, 15, 40].map((x) => x * DEG);
    const fill = (tr: FoilTransport, n: number, seed: number) => {
      const h = new AngleHistogram(1800);
      const rng = new Rng(seed);
      const o = outcome();
      for (let i = 0; i < n; i++) {
        tr.run(rng, o);
        h.add(o.theta, o.weight);
      }
      return h.perSteradian(edges);
    };
    const a = fill(plain, 1_000_000, 21);
    const b = fill(biased, 300_000, 22);
    for (let k = 0; k < a.length; k++) {
      const err = Math.hypot(a[k].error, b[k].error);
      expect(Math.abs(a[k].value - b[k].value)).toBeLessThan(4 * err);
    }
  }, 120_000);

  it('Thomson atom: no alpha ever comes back', () => {
    const sc = new Scatterer({ projectile: ALPHA, element: au, energy: 7.69, model: 'thomson1911' });
    const tr = new FoilTransport(sc, { thicknessFm: 0.4 * FM_PER_UM, mode: 'mixed' });
    const thetas = runMany(tr, 200_000, 9);
    let max = 0;
    for (const t of thetas) max = Math.max(max, t);
    expect(max).toBeLessThan(5 * DEG);
  });
});
