/**
 * Direct numerical integration of Newton's equations for one two-body
 * encounter (relative coordinate, CM frame). This is the "visual engine":
 * it produces actual orbits to draw, and it independently cross-checks the
 * deflection function used by the statistics engine.
 */

import { cmEnergy, potential, type ChargeShape, type Collision } from './deflection';

export interface Orbit {
  /** Flattened [x0, y0, x1, y1, ...] in fm (relative coordinate). */
  points: Float64Array;
  /** Time of each recorded point, in units of (start distance)/(asymptotic speed). */
  times: Float64Array;
  /** CM deflection angle (rad). */
  chi: number;
  /** Distance of closest approach reached (fm). */
  rMin: number;
  steps: number;
}

/** Radial force magnitude F(r) = −dV/dr (positive = repulsive). */
function radialForce(shape: ChargeShape, kappa: number, r: number): number {
  if (shape.kind === 'uniformSphere' && r < shape.radius) {
    return (kappa * r) / shape.radius ** 3;
  }
  return kappa / (r * r);
}

export function integrateOrbit(
  shape: ChargeShape,
  c: Collision,
  b: number,
  opts: {
    startDistance?: number;
    eta?: number;
    maxPoints?: number;
    /** Only record a point once the particle has moved this far (fm). */
    recordSpacing?: number;
  } = {},
): Orbit {
  const E = cmEnergy(c);
  const d = c.kappa / E;
  const L = opts.startDistance ?? 2000 * Math.max(b, d);
  const eta = opts.eta ?? 4e-3;
  // Work in units where μ = 1, so v² = 2E: only ratios matter for the shape of the orbit.
  const mu = 1;
  // start on the energy shell: kinetic energy E − V(L) at the start distance
  const v0 = Math.sqrt((2 * (E - potential(shape, c.kappa, Math.hypot(L, b)))) / mu);
  const acc = (x: number, y: number): [number, number] => {
    const r = Math.hypot(x, y);
    const f = radialForce(shape, c.kappa, r) / mu / r;
    return [f * x, f * y];
  };

  // Match the angular momentum of the asymptotic orbit, ℓ = μ·v∞·b, so the
  // finite start distance does not shift the effective impact parameter.
  const vInf = Math.sqrt((2 * E) / mu);
  let x = -L;
  let y = (b * vInf) / v0;
  let vx = v0;
  let vy = 0;
  let rMin = Infinity;
  const maxPoints = opts.maxPoints ?? 4000;
  const pts: number[] = [x, y];
  const ts: number[] = [0];
  const spacing2 = (opts.recordSpacing ?? 0) ** 2;
  let lastX = x;
  let lastY = y;
  let time = 0;
  let steps = 0;

  for (; steps < 5_000_000; steps++) {
    const r = Math.hypot(x, y);
    rMin = Math.min(rMin, r);
    if (r > L * 1.0000001 && x * vx + y * vy > 0) break;
    const [ax, ay] = acc(x, y);
    const v = Math.hypot(vx, vy);
    const a = Math.hypot(ax, ay);
    const dt = eta * Math.min(r / v, Math.sqrt(r / Math.max(a, 1e-300)));
    // classic RK4
    const k1x = vx, k1y = vy, k1vx = ax, k1vy = ay;
    const [a2x, a2y] = acc(x + 0.5 * dt * k1x, y + 0.5 * dt * k1y);
    const k2x = vx + 0.5 * dt * k1vx, k2y = vy + 0.5 * dt * k1vy;
    const [a3x, a3y] = acc(x + 0.5 * dt * k2x, y + 0.5 * dt * k2y);
    const k3x = vx + 0.5 * dt * a2x, k3y = vy + 0.5 * dt * a2y;
    const [a4x, a4y] = acc(x + dt * k3x, y + dt * k3y);
    const k4x = vx + dt * a3x, k4y = vy + dt * a3y;
    x += (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
    y += (dt / 6) * (k1y + 2 * k2y + 2 * k3y + k4y);
    vx += (dt / 6) * (k1vx + 2 * a2x + 2 * a3x + a4x);
    vy += (dt / 6) * (k1vy + 2 * a2y + 2 * a3y + a4y);
    time += dt;
    if (pts.length < 2 * maxPoints && (x - lastX) ** 2 + (y - lastY) ** 2 >= spacing2) {
      pts.push(x, y);
      ts.push(time);
      lastX = x;
      lastY = y;
    }
  }
  pts.push(x, y);
  ts.push(time);
  const timeUnit = L / vInf;
  // Truncating the Coulomb tails at distance L leaves an angular error of
  // order b·d/L², negligible for the default L = 2000·max(b, d).
  return {
    points: Float64Array.from(pts),
    times: Float64Array.from(ts, (t) => t / timeUnit),
    chi: Math.atan2(vy, vx),
    rMin,
    steps,
  };
}
