import { describe, expect, it } from 'vitest';
import { GOLD_CM_PER_CM_AIR } from '../src/data/geigerMarsden1913';
import { ALPHA, DEG, FM_PER_CM, FM_PER_UM } from '../src/physics/constants';
import { ELEMENTS } from '../src/physics/materials';
import { Rng } from '../src/physics/rng';
import { Scatterer } from '../src/physics/scatterer';
import { AIR_DENSITY_15C, kinematicFactor, StoppingPower } from '../src/physics/stopping';
import { FoilTransport, newOutcome } from '../src/physics/transport';

const au = ELEMENTS.Au;
const goldS = new StoppingPower('Au', au.density);
const airS = new StoppingPower('air', AIR_DENSITY_15C);

describe('stopping powers (NIST ASTAR)', () => {
  it('7.69 MeV alpha in gold loses ~0.37 MeV/µm', () => {
    const perUm = goldS.dEdx(7.69) * FM_PER_UM;
    expect(perUm).toBeGreaterThan(0.33);
    expect(perUm).toBeLessThan(0.4);
  });

  it('range of RaC′ (Po-214, 7.687 MeV) alphas in 15 °C air is ≈ 6.9–7.0 cm', () => {
    const R = airS.rangeCm(7.687);
    expect(R).toBeGreaterThan(6.6);
    expect(R).toBeLessThan(7.3);
  });

  it("reproduces Geiger & Marsden's own air equivalence: 1 mm air ≈ 2.1e-5 cm gold", () => {
    const lossAir = 7.69 - airS.energyAfter(7.69, 0.1 * FM_PER_CM);
    const lossGold = 7.69 - goldS.energyAfter(7.69, 0.1 * GOLD_CM_PER_CM_AIR * FM_PER_CM);
    expect(lossGold / lossAir).toBeGreaterThan(0.8);
    expect(lossGold / lossAir).toBeLessThan(1.25);
  });

  it('energyForRangeCm inverts rangeCm', () => {
    for (const E of [1, 3, 5.5, 7.69]) expect(airS.energyForRangeCm(airS.rangeCm(E))).toBeCloseTo(E, 3);
  });
});

describe('kinematics', () => {
  it('K(0) = 1 and K(180°) = ((M−m)/(M+m))²', () => {
    const r = 4.0026 / 196.97;
    expect(kinematicFactor(r, 0)).toBeCloseTo(1, 12);
    expect(kinematicFactor(r, Math.PI)).toBeCloseTo(((1 - r) / (1 + r)) ** 2, 12);
    expect(kinematicFactor(r, Math.PI)).toBeCloseTo(0.922, 3);
  });
});

describe('energy dependence of the scatterer', () => {
  for (const model of ['rutherford', 'thomson'] as const) {
    it(`${model}: interpolated soft-collision power at a lower energy matches a direct build`, () => {
      const hi = new Scatterer({ projectile: ALPHA, element: au, energy: 7.69, model });
      const lo = new Scatterer({ projectile: ALPHA, element: au, energy: 5.49, model });
      const bc = model === 'rutherford' ? 5000 : 0;
      const direct = lo.softPowerPerLength(bc);
      expect(Math.abs(hi.softPowerAt(bc, 5.49) / direct - 1)).toBeLessThan(0.02);
      // and it is NOT simply 1/E² for the electron-dominated Thomson atom
      const naive = hi.softPowerPerLength(bc) * (7.69 / 5.49) ** 2;
      if (model === 'thomson') expect(Math.abs(naive / direct - 1)).toBeGreaterThan(0.04);
    }, 60_000);
  }

  it('thomson: interpolated deflection at a new energy matches a freshly built table', () => {
    const ref = new Scatterer({ projectile: ALPHA, element: au, energy: 7.69, model: 'thomson' });
    const direct = new Scatterer({ projectile: ALPHA, element: au, energy: 6.0, model: 'thomson' });
    for (const f of [0.2, 0.5, 0.8]) {
      const b = f * ref.cellRadius;
      const a = ref.thetaLabAt(b, 6.0);
      const d = direct.deflection.thetaLab(b);
      expect(Math.abs(a - d) / d).toBeLessThan(0.01);
    }
  });

  it('point nucleus: thetaLabAt is the exact hyperbola at that energy', () => {
    const ref = new Scatterer({ projectile: ALPHA, element: au, energy: 7.69, model: 'rutherford' });
    const direct = new Scatterer({ projectile: ALPHA, element: au, energy: 5.0, model: 'rutherford' });
    for (const b of [3, 30, 300]) expect(ref.thetaLabAt(b, 5.0)).toBeCloseTo(direct.deflection.thetaLab(b), 12);
  });
});

describe('transport with energy loss', () => {
  const t = 0.63 * FM_PER_UM;
  const sc = new Scatterer({ projectile: ALPHA, element: au, energy: 7.69, model: 'rutherford' });

  it('transmitted alphas lose ≈ S·t on average, with Bohr-sized spread', () => {
    const tr = new FoilTransport(sc, { thicknessFm: t, mode: 'mixed', stopping: goldS });
    const rng = new Rng(4);
    const o = newOutcome();
    let s = 0;
    let s2 = 0;
    let n = 0;
    for (let i = 0; i < 20000; i++) {
      tr.run(rng, o);
      if (o.theta < 5 * DEG) {
        s += o.energy;
        s2 += o.energy ** 2;
        n++;
      }
    }
    const mean = s / n;
    const sd = Math.sqrt(s2 / n - mean * mean);
    const expected = goldS.energyAfter(7.69, t);
    expect(Math.abs(mean - expected)).toBeLessThan(0.01);
    expect(sd).toBeGreaterThan(0.01);
    expect(sd).toBeLessThan(0.05);
  });

  it('backscattered alphas never exceed the kinematic edge K(θ)·E0', { timeout: 60_000 }, () => {
    const tr = new FoilTransport(sc, { thicknessFm: t, mode: 'mixed', stopping: goldS, importance: 0.05 });
    const rng = new Rng(5);
    const o = newOutcome();
    let seen = 0;
    for (let i = 0; i < 200000; i++) {
      tr.run(rng, o);
      if (o.theta > 150 * DEG) {
        seen++;
        expect(o.energy).toBeLessThan(kinematicFactor(sc.collision.massRatio, 150 * DEG) * 7.69 + 0.1);
      }
    }
    expect(seen).toBeGreaterThan(10);
  });

  it('a foil thicker than the range stops everything', () => {
    const thick = 30 * FM_PER_UM; // range of 7.7 MeV alpha in gold is ~ 25 µm
    const tr = new FoilTransport(sc, { thicknessFm: thick, mode: 'mixed', stopping: goldS });
    const rng = new Rng(6);
    const o = newOutcome();
    let stopped = 0;
    for (let i = 0; i < 300; i++) {
      tr.run(rng, o);
      if (o.stopped) stopped++;
    }
    expect(stopped).toBeGreaterThan(280); // the rest are backscattered out of the entrance
  });
});
