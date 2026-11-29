import { describe, expect, it } from 'vitest';
import {
  ABSOLUTE_GOLD_45DEG,
  TABLE_II_SERIES_1,
  TABLE_II_SERIES_2,
  TABLE_VII_VELOCITY,
} from '../src/data/geigerMarsden1913';
import { singleScatteringPerSr } from '../src/physics/analytic';
import { ALPHA, COULOMB_K, DEG, FM_PER_CM } from '../src/physics/constants';
import { ELEMENTS, nuclearMass, numberDensity } from '../src/physics/materials';

describe('Geiger & Marsden 1913 transcription is internally consistent', () => {
  it('printed 1/sin⁴(φ/2) matches the angle', () => {
    for (const row of [...TABLE_II_SERIES_1, ...TABLE_II_SERIES_2]) {
      const exact = 1 / Math.sin((row.angleDeg * DEG) / 2) ** 4;
      expect(Math.abs(row.invSin4 - exact) / exact).toBeLessThan(0.01);
    }
  });

  it('printed N·sin⁴ column equals N / (1/sin⁴) to printed precision', () => {
    for (const row of [...TABLE_II_SERIES_1, ...TABLE_II_SERIES_2]) {
      for (const [N, r] of [
        [row.silverN, row.silverNsin4],
        [row.goldN, row.goldNsin4],
      ] as const) {
        if (N === null || r === null) continue;
        expect(Math.abs(N / row.invSin4 - r) / r).toBeLessThan(0.06);
      }
    }
  });

  it('velocity table: N·v⁴ column ≈ N / (1/v⁴)', () => {
    for (const row of TABLE_VII_VELOCITY) {
      expect(Math.abs(row.Nmin / row.relInvV4 - row.Nv4) / row.Nv4).toBeLessThan(0.06);
    }
  });

  it("Rutherford's formula reproduces the absolute 45° measurement within ~20%", () => {
    const au = ELEMENTS.Au;
    const m = ABSOLUTE_GOLD_45DEG;
    const nt = numberDensity(au) * m.thicknessCm * FM_PER_CM;
    const dOmega = (m.screenAreaMm2 * 1e-2) / m.distanceCm ** 2; // sr
    const c = { kappa: COULOMB_K * 2 * au.Z, energyLab: 7.69, massRatio: ALPHA.mass / nuclearMass(au) };
    const predicted = singleScatteringPerSr(c, nt, m.angleDeg * DEG) * dOmega;
    expect(predicted / m.fraction).toBeGreaterThan(0.75);
    expect(predicted / m.fraction).toBeLessThan(1.25);
  });
});
