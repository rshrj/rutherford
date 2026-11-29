/**
 * v0 validation report. Run with `npm run validate`.
 * Prints the numbers behind each physics claim so they can be eyeballed.
 */
import {
  ABSOLUTE_GOLD_45DEG,
  GOLD_CM_PER_CM_AIR,
  TABLE_II_FOILS,
  TABLE_II_SERIES_1,
  TABLE_II_SERIES_2,
  TABLE_III_GOLD_THICKNESS,
  TABLE_V_ATOMIC_WEIGHT_RAC,
  TABLE_VII_VELOCITY,
} from '../src/data/geigerMarsden1913';
import { AIR_DENSITY_15C, StoppingPower } from '../src/physics/stopping';
import { singleScatteringPerSr } from '../src/physics/analytic';
import { ALPHA, DEG, FM_PER_CM, FM_PER_UM } from '../src/physics/constants';
import { AngleHistogram } from '../src/physics/histogram';
import { ELEMENTS } from '../src/physics/materials';
import type { ModelId } from '../src/physics/models';
import { Rng } from '../src/physics/rng';
import { Scatterer } from '../src/physics/scatterer';
import { FoilTransport, newOutcome, type ScatterOutcome } from '../src/physics/transport';

const au = ELEMENTS.Au;
const E = 7.69; // MeV, RaC' (Po-214) alphas
const o: ScatterOutcome = newOutcome();
const f = (x: number, p = 3) => x.toPrecision(p);

function simulate(
  model: ModelId,
  thicknessFm: number,
  n: number,
  mode: 'mixed' | 'brute' = 'mixed',
  seed = 1,
  importance = 0,
  coreCut?: number,
) {
  const sc = new Scatterer({ projectile: ALPHA, element: au, energy: E, model });
  const tr = new FoilTransport(sc, { thicknessFm, mode, hardPerTraversal: 3, importance });
  const h = new AngleHistogram(3600);
  const rng = new Rng(seed);
  const t0 = performance.now();
  let s2core = 0;
  let ncore = 0;
  const cut = coreCut ?? 3 * Math.sqrt(tr.softWidthSq());
  for (let i = 0; i < n; i++) {
    tr.run(rng, o);
    h.add(o.theta, o.weight);
    if (o.theta < cut) {
      s2core += o.theta ** 2;
      ncore++;
    }
  }
  const ms = performance.now() - t0;
  return { sc, tr, h, ms, coreRms: Math.sqrt(s2core / ncore), cut };
}

console.log('=== 1. Brute force (atom by atom) vs mixed (condensed) transport, 50 nm gold ===');
for (const model of ['rutherford', 'thomson', 'thomson1911'] as ModelId[]) {
  const m = simulate(model, 0.05 * FM_PER_UM, 100000, 'mixed', 12);
  const b = simulate(model, 0.05 * FM_PER_UM, 3000, 'brute', 11, 0, m.cut);
  console.log(
    `${model.padEnd(12)} core rms: brute ${f(b.coreRms / DEG)}°  mixed ${f(m.coreRms / DEG)}°   ` +
      `>3σ: brute ${f(b.h.countAbove(m.cut) / b.h.total)}  mixed ${f(m.h.countAbove(m.cut) / m.h.total)}   ` +
      `speed: brute ${f((b.ms * 1000) / 3000)} µs/α, mixed ${f((m.ms * 1000) / 100000)} µs/α`,
  );
}

console.log('\n=== 2. Large-angle law, Rutherford atom, 0.4 µm gold, 2M alphas (importance-sampled) ===');
{
  const t = 0.4 * FM_PER_UM;
  const r = simulate('rutherford', t, 2_000_000, 'mixed', 1, 0.05);
  const nt = r.sc.density * t;
  const edges = [5, 10, 15, 20, 30, 45, 60, 90, 120, 150, 180].map((x) => x * DEG);
  console.log(' θ range      MC dN/dΩ (/sr)      single-scatt.     MC/theory   eff. counts');
  r.h.perSteradian(edges).forEach((bin, k) => {
    const lo = edges[k];
    const hi = edges[k + 1];
    let num = 0;
    let den = 0;
    for (let j = 0; j < 400; j++) {
      const th = lo + ((j + 0.5) / 400) * (hi - lo);
      num += singleScatteringPerSr(r.sc.collision, nt, th) * Math.sin(th);
      den += Math.sin(th);
    }
    const pred = num / den;
    console.log(
      ` ${String(Math.round(lo / DEG)).padStart(3)}–${String(Math.round(hi / DEG)).padEnd(4)}°  ${f(bin.value).padStart(9)} ± ${f(bin.error, 2).padEnd(8)}  ${f(pred).padStart(9)}        ${f(bin.value / pred).padStart(5)}    ${Math.round(bin.effectiveCount)}`,
    );
  });
  console.log(
    ` fraction backscattered (>90°): ${f(r.h.countAbove(90 * DEG) / r.h.total)}  (1 in ${Math.round(r.h.total / r.h.countAbove(90 * DEG))})`,
  );
  console.log(` speed: ${f((r.ms * 1000) / r.h.total)} µs per alpha, single thread`);
}

console.log('\n=== 3. Small-angle width, 0.4 µm gold (Gaussian core rms) ===');
for (const model of ['rutherford', 'thomson', 'thomson1911'] as ModelId[]) {
  const r = simulate(model, 0.4 * FM_PER_UM, 200000);
  console.log(
    `${model.padEnd(12)} core rms ${f(r.coreRms / DEG)}°   largest deflection seen ${f(maxTheta(r.h) / DEG)}°   P(>90°) ${r.h.countAbove(90 * DEG)}/${r.h.total}`,
  );
}

console.log('\n=== 4. Geiger & Marsden 1913, Table II, gold ===');
for (const [label, rows, airCm] of [
  ['series 1', TABLE_II_SERIES_1, TABLE_II_FOILS.series1.goldAirCm],
  ['series 2', TABLE_II_SERIES_2, TABLE_II_FOILS.series2.goldAirCm],
] as const) {
  const t = airCm * GOLD_CM_PER_CM_AIR * FM_PER_CM;
  const r = simulate('rutherford', t, 2_000_000, 'mixed', 5, 0.05);
  // narrow window around each angle: ±min(1°, 5% of φ)
  const sim = rows.map((row) => {
    const w = Math.min(1, 0.05 * row.angleDeg);
    return r.h.perSteradian([(row.angleDeg - w) * DEG, (row.angleDeg + w) * DEG])[0];
  });
  const data = rows.map((row) => row.goldN!);
  // one free scale per series (log least squares)
  let s = 0;
  for (let i = 0; i < rows.length; i++) s += Math.log(data[i] / sim[i].value);
  const scale = Math.exp(s / rows.length);
  console.log(`${label}: foil ${airCm} cm air ≈ ${f(t / FM_PER_UM)} µm Au, fitted scale ${f(scale)}`);
  console.log('   φ     data N    sim (scaled)   data/sim ± MC err');
  rows.forEach((row, i) =>
    console.log(
      `  ${String(row.angleDeg).padStart(5)}  ${String(data[i]).padStart(8)}  ${f(sim[i].value * scale).padStart(10)}     ${f(data[i] / (sim[i].value * scale)).padStart(5)} ± ${f((data[i] / (sim[i].value * scale)) * (sim[i].error / sim[i].value), 1)}`,
    ),
  );
}

function maxTheta(h: AngleHistogram): number {
  for (let i = h.nBins - 1; i >= 0; i--) if (h.counts[i] > 0) return (i + 1) * h.binWidth;
  return 0;
}

// ---------------------------------------------------------------------------
// Energy loss and the remaining Geiger & Marsden experiments
// ---------------------------------------------------------------------------
const air = new StoppingPower('air', AIR_DENSITY_15C);
const stoppers = new Map<string, StoppingPower>();
const stopperFor = (sym: string) => {
  let s = stoppers.get(sym);
  if (!s) stoppers.set(sym, (s = new StoppingPower(sym, ELEMENTS[sym].density)));
  return s;
};

/** Thickness (fm) of element `sym` with the same energy loss as `airCm` of air, for alphas of energy E. */
function airEquivalentFm(sym: string, airCm: number, E0: number): number {
  const target = air.energyAfter(E0, airCm * FM_PER_CM);
  const st = stopperFor(sym);
  let lo = 0;
  let hi = (airCm * FM_PER_CM * air.dEdx(E0)) / st.dEdx(E0) * 3;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (st.energyAfter(E0, mid) > target) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/** dN/dΩ (per incident α) in a window around `angleDeg`, with full energy loss. */
function scatterAt(sym: string, thicknessFm: number, E0: number, angleDeg: number, n: number, seed: number) {
  const sc = new Scatterer({ projectile: ALPHA, element: ELEMENTS[sym], energy: E0, model: 'rutherford' });
  const tr = new FoilTransport(sc, { thicknessFm, mode: 'mixed', hardPerTraversal: 3, importance: 0.05, stopping: stopperFor(sym) });
  const h = new AngleHistogram(3600);
  const rng = new Rng(seed);
  for (let i = 0; i < n; i++) {
    tr.run(rng, o);
    if (!o.stopped) h.add(o.theta, o.weight);
  }
  return h.perSteradian([(angleDeg - 2.5) * DEG, (angleDeg + 2.5) * DEG])[0];
}

console.log('\n=== 5. Energy loss (NIST ASTAR) vs Geiger & Marsden\'s own numbers ===');
{
  console.log(`range of 7.687 MeV RaC′ alphas in 15 °C air: ${f(air.rangeCm(7.687))} cm  (accepted ≈ 6.9–7.0 cm)`);
  const tAu = airEquivalentFm('Au', 0.1, 7.69);
  console.log(`gold equivalent to 1 mm air: ${f(tAu / FM_PER_CM)} cm   (paper p.622: ${ABSOLUTE_GOLD_45DEG.thicknessCm} cm)`);
  console.log(`  → GOLD_CM_PER_CM_AIR used for Table II foils: ${GOLD_CM_PER_CM_AIR}; ASTAR gives ${f(tAu / FM_PER_CM / 0.1)}`);
}

console.log('\n=== 6. Table III — gold, scattering vs thickness (RaC 7.69 MeV, simulated at 25°) ===');
{
  const rows = TABLE_III_GOLD_THICKNESS.map((r, k) => {
    const t = airEquivalentFm('Au', r.airCm, 7.69);
    const b = scatterAt('Au', t, 7.69, 25, 400_000, 100 + k);
    return { ...r, t, simPerT: b.value / r.airCm, err: b.error / r.airCm };
  });
  const k0 = rows[0].NoverT / rows[0].simPerT;
  console.log('  air cm   gold µm   data N/T   sim N/T (scaled to row 1)');
  for (const r of rows)
    console.log(`  ${r.airCm.toFixed(2)}     ${f(r.t / FM_PER_UM).padStart(6)}    ${String(r.NoverT).padStart(5)}      ${f(r.simPerT * k0)} ± ${f(r.err * k0, 1)}`);
  console.log('  (theory: N/T rises slowly with T as the alphas slow down; the data drift the other way)');
}

console.log('\n=== 7. Table V — atomic-weight dependence (RaC, foils of 0.5 cm air equivalent, 25°) ===');
{
  const rows = TABLE_V_ATOMIC_WEIGHT_RAC.map((r, k) => {
    const T = 0.5;
    const t = airEquivalentFm(r.substance, T, 7.69);
    const b = scatterAt(r.substance, t, 7.69, 25, 400_000, 200 + k);
    return { ...r, ratioSim: b.value / T / r.A32, err: b.error / T / r.A32, t };
  });
  const k0 = rows[0].ratio / rows[0].ratioSim;
  console.log('  foil   Z    thickness µm   data (N per cm air)/A^1.5   sim (scaled to Au)');
  for (const r of rows)
    console.log(`  ${r.substance.padEnd(4)} ${String(ELEMENTS[r.substance].Z).padStart(3)}   ${f(r.t / FM_PER_UM).padStart(8)}       ${String(r.ratio).padStart(5)}                     ${f(r.ratioSim * k0)} ± ${f(r.err * k0, 1)}`);
  console.log('  (constant ⇔ scattering per atom ∝ A²; the real law is ∝ Z², and Z/A falls for heavy atoms)');
}

console.log('\n=== 8. Table VII — velocity dependence (gold foil ≈ 0.3 cm air, simulated at 25°) ===');
{
  const t = airEquivalentFm('Au', 0.3, 7.69);
  const rows = TABLE_VII_VELOCITY.map((r, k) => {
    const E0 = air.energyForRangeCm(r.rangeCm);
    const b = scatterAt('Au', t, E0, 25, 300_000, 300 + k);
    return { ...r, E0, sim: b.value, err: b.error };
  });
  const k0 = rows[0].Nmin / rows[0].sim;
  console.log('  range cm   E (ASTAR) MeV   data N/min   sim (scaled)   data rel 1/v⁴ (Geiger v³∝R)   modern (E₁/E)²');
  for (const r of rows)
    console.log(
      `  ${r.rangeCm.toFixed(2).padStart(5)}      ${f(r.E0).padStart(6)}        ${String(r.Nmin).padStart(6)}      ${f(r.sim * k0).padStart(6)} ± ${f(r.err * k0, 1).padEnd(5)}   ${String(r.relInvV4).padStart(6)}                     ${f((rows[0].E0 / r.E0) ** 2)}`,
    );
}
