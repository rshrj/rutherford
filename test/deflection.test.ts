import { describe, expect, it } from 'vitest';
import { ALPHA, COULOMB_K, MASS_ELECTRON } from '../src/physics/constants';
import {
  chiNumerical,
  chiPointCoulomb,
  cmEnergy,
  DeflectionFunction,
  labAngle,
  type Collision,
} from '../src/physics/deflection';
import {
  electronKick,
  electronKickParams,
  electronMoments,
  sampleProjectedBallRadius,
} from '../src/physics/electrons';
import { ELEMENTS, nuclearMass, wignerSeitzRadius } from '../src/physics/materials';
import { Rng } from '../src/physics/rng';
import { integrateOrbit } from '../src/physics/trajectory';

const au = ELEMENTS.Au;
const goldCollision: Collision = {
  kappa: COULOMB_K * 2 * au.Z,
  energyLab: 7.69,
  massRatio: ALPHA.mass / nuclearMass(au),
};
const E = cmEnergy(goldCollision);
const d = goldCollision.kappa / E;

describe('point Coulomb deflection', () => {
  it('closest approach for 7.69 MeV alpha on gold is ~30 fm', () => {
    expect(d).toBeGreaterThan(29);
    expect(d).toBeLessThan(31);
  });

  it('orbit-integral quadrature reproduces the Rutherford hyperbola', () => {
    for (const b of [0.01, 0.3, 3, 15, 60, 500, 1e4, 1e5]) {
      const exact = chiPointCoulomb(b, d);
      const quad = chiNumerical({ kind: 'point' }, goldCollision.kappa, E, b);
      expect(Math.abs(quad - exact) / exact).toBeLessThan(1e-8);
    }
  });

  it("direct integration of Newton's equations reproduces the hyperbola", () => {
    for (const b of [0.5, 10, 100, 3000]) {
      const exact = chiPointCoulomb(b, d);
      const orbit = integrateOrbit({ kind: 'point' }, goldCollision, b);
      expect(Math.abs(orbit.chi - exact) / exact).toBeLessThan(1e-6);
      // closest approach r0 = d/2 + sqrt(d²/4 + b²)
      const r0 = d / 2 + Math.sqrt((d * d) / 4 + b * b);
      expect(Math.abs(orbit.rMin - r0) / r0).toBeLessThan(1e-3);
    }
  });

  it('lab angle: backscatter stays 180°, small angles shrink by 1/(1+m/M)', () => {
    expect(labAngle(Math.PI, 0.02)).toBeCloseTo(Math.PI, 12);
    const chi = 1e-4;
    expect(labAngle(chi, 0.02)).toBeCloseTo(chi / 1.02, 9);
  });
});

describe('uniform sphere (Thomson positive charge / finite nucleus)', () => {
  it('equals point Coulomb when the orbit never enters the sphere', () => {
    const R = 7; // fm, ~gold nucleus; turning point always > 30 fm here
    for (const b of [0, 1, 20, 200]) {
      const exact = chiPointCoulomb(b, d);
      const q = chiNumerical({ kind: 'uniformSphere', radius: R }, goldCollision.kappa, E, b);
      expect(Math.abs(q - exact)).toBeLessThan(1e-9);
    }
  });

  it('weak-field limit matches the analytic impulse approximation', () => {
    const R = wignerSeitzRadius(au);
    // impulse approx: χ = (d/b)·[ b²√(R²−b²)/R³ + (1 − √(R²−b²)/R) ]
    for (const f of [0.1, 0.5, 0.9, 1.5]) {
      const b = f * R;
      const s = b < R ? Math.sqrt(R * R - b * b) : 0;
      const impulse = b < R ? (d / b) * ((b * b * s) / R ** 3 + (1 - s / R)) : d / b;
      const q = chiNumerical({ kind: 'uniformSphere', radius: R }, goldCollision.kappa, E, b);
      expect(Math.abs(q - impulse) / impulse).toBeLessThan(1e-3);
    }
  });

  it('maximum Thomson single-atom deflection is ~1e-4 rad', () => {
    const R = wignerSeitzRadius(au);
    const df = new DeflectionFunction({ kind: 'uniformSphere', radius: R }, goldCollision, R);
    const max = df.maxThetaAbove(1e-3);
    expect(max).toBeGreaterThan(1e-4);
    expect(max).toBeLessThan(5e-4);
  });

  it('penetrating orbit: quadrature agrees with direct integration', () => {
    // A 40 MeV alpha on a "fat" 20 fm gold nucleus gets inside the charge.
    const c: Collision = { ...goldCollision, energyLab: 40 };
    const shape = { kind: 'uniformSphere' as const, radius: 20 };
    const Ec = cmEnergy(c);
    for (const b of [2, 8, 15]) {
      const q = chiNumerical(shape, c.kappa, Ec, b);
      const o = integrateOrbit(shape, c, b);
      expect(o.rMin).toBeLessThan(20);
      expect(Math.abs(o.chi - q)).toBeLessThan(1e-5);
    }
  });
});

describe('electrons', () => {
  const p = electronKickParams(2, ALPHA.mass, MASS_ELECTRON, 7.69, COULOMB_K);

  it('kick peaks at ρ = a with value μ/m ≈ m_e/m_α', () => {
    expect(electronKick(p, p.a)).toBeCloseTo(p.peak, 15);
    expect(p.peak).toBeCloseTo(MASS_ELECTRON / ALPHA.mass, 6);
    expect(electronKick(p, p.a * 1.1)).toBeLessThan(p.peak);
    expect(electronKick(p, p.a * 0.9)).toBeLessThan(p.peak);
  });

  it('projected-ball sampler has the right mean radius (3πR/16)', () => {
    const rng = new Rng(7);
    let s = 0;
    const N = 200000;
    for (let i = 0; i < N; i++) s += sampleProjectedBallRadius(1, rng.uniform());
    expect(s / N).toBeCloseTo((3 * Math.PI) / 16, 2);
  });

  it('quadrature moments agree with Monte Carlo sampling', () => {
    const R = wignerSeitzRadius(au);
    const rng = new Rng(11);
    for (const b of [0.2 * R, 0.7 * R]) {
      const q = electronMoments(p, R, b);
      let m = 0;
      let m2 = 0;
      const N = 400000;
      for (let i = 0; i < N; i++) {
        const re = sampleProjectedBallRadius(R, rng.uniform());
        const ph = 2 * Math.PI * rng.uniform();
        const rx = re * Math.cos(ph) - b;
        const ry = re * Math.sin(ph);
        const rho = Math.hypot(rx, ry);
        const k = electronKick(p, rho);
        m += (k * rx) / rho;
        m2 += k * k;
      }
      m /= N;
      m2 /= N;
      expect(Math.abs(q.mean - m) / Math.abs(q.mean)).toBeLessThan(0.02);
      expect(Math.abs(q.meanSq - m2) / m2).toBeLessThan(0.1); // heavy-tailed estimator
    }
  });

  it('electron mean field cancels the Thomson sphere: a smooth neutral atom barely scatters', () => {
    const R = wignerSeitzRadius(au);
    const df = new DeflectionFunction({ kind: 'uniformSphere', radius: R }, goldCollision, R);
    for (const f of [0.3, 0.6, 0.9]) {
      const b = f * R;
      const m = electronMoments(p, R, b);
      const net = df.thetaLab(b) + au.Z * m.mean;
      expect(Math.abs(net) / df.thetaLab(b)).toBeLessThan(0.05);
    }
  });
});
