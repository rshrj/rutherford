// Is the dip at θ≈90° physical (grazing exit from a slab) or an importance-sampling artifact?
import { singleScatteringPerSr } from '../src/physics/analytic';
import { ALPHA, DEG, FM_PER_UM } from '../src/physics/constants';
import { AngleHistogram } from '../src/physics/histogram';
import { ELEMENTS } from '../src/physics/materials';
import { Rng } from '../src/physics/rng';
import { Scatterer } from '../src/physics/scatterer';
import { FoilTransport, newOutcome } from '../src/physics/transport';
const t = 0.63 * FM_PER_UM;
const sc = new Scatterer({ projectile: ALPHA, element: ELEMENTS.Au, energy: 7.69, model: 'rutherford' });
const edges = [70, 80, 86, 89, 91, 94, 100, 110].map((x) => x * DEG);
for (const eps of [0, 0.05]) {
  const tr = new FoilTransport(sc, { thicknessFm: t, mode: 'mixed', hardPerTraversal: 3, importance: eps });
  const h = new AngleHistogram(3600); const rng = new Rng(eps ? 77 : 78);
  const o = newOutcome();
  const N = eps ? 4_000_000 : 25_000_000;
  for (let i = 0; i < N; i++) { tr.run(rng, o); h.add(o.theta, o.weight); }
  console.log(`ε=${eps}, N=${N}`);
  h.perSteradian(edges).forEach((b, k) => {
    const th = b.theta; const pred = singleScatteringPerSr(sc.collision, sc.density * t, th);
    console.log(`  ${edges[k] / DEG}–${edges[k + 1] / DEG}°: ratio ${(b.value / pred).toFixed(3)} ± ${(b.error / pred).toFixed(3)}  (eff ${Math.round(b.effectiveCount)})`);
  });
}
