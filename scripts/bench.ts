// Replicates the worker's inner loop to measure per-alpha cost.
import { ALPHA, FM_PER_UM } from '../src/physics/constants';
import { AngleHistogram } from '../src/physics/histogram';
import { ELEMENTS } from '../src/physics/materials';
import { Rng } from '../src/physics/rng';
import { Scatterer } from '../src/physics/scatterer';
import { StoppingPower } from '../src/physics/stopping';
import { FoilTransport, newOutcome } from '../src/physics/transport';
const au = ELEMENTS.Au;
for (const model of ['rutherford', 'thomson'] as const) for (const eloss of [false, true]) {
  let t = performance.now();
  const sc = new Scatterer({ projectile: ALPHA, element: au, energy: 7.687, model });
  const tr = new FoilTransport(sc, { thicknessFm: 0.63 * FM_PER_UM, mode: 'mixed', hardPerTraversal: 3, importance: 0.05,
    source: { energies: [7.687], weights: [1] }, stopping: eloss ? new StoppingPower('Au', au.density) : undefined });
  const setup = performance.now() - t;
  const rng = new Rng(1), o = newOutcome(), h = new AngleHistogram(3600);
  const slices: number[] = [];
  for (let s = 0; s < 40; s++) {
    t = performance.now(); let n = 0;
    while (performance.now() - t < 40) for (let i = 0; i < 1000; i++, n++) { tr.run(rng, o); h.add(o.theta, o.weight); }
    slices.push((performance.now() - t) * 1000 / n);
  }
  console.log(model, eloss ? 'eloss' : 'no-loss', 'setup', setup.toFixed(0), 'ms; µs/α first slices', slices.slice(0, 4).map((x) => x.toFixed(1)).join(' '), '… last', slices.slice(-3).map((x) => x.toFixed(1)).join(' '));
}
