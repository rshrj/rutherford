import '@fontsource-variable/inter-tight';
import '@fontsource-variable/jetbrains-mono';
import './style.css';
import { TABLE_II_SERIES_1, TABLE_II_SERIES_2, type AngleRow } from '../data/geigerMarsden1913';
import { gaussianPerSr, singleScatteringPerSr } from '../physics/analytic';
import { ALPHA, COULOMB_K, DEG, FM_PER_UM } from '../physics/constants';
import { DeflectionFunction, type Collision } from '../physics/deflection';
import { ELEMENTS, nuclearMass, numberDensity, wignerSeitzRadius } from '../physics/materials';
import { buildModel, MODEL_IDS, type ModelId } from '../physics/models';
import { StoppingPower } from '../physics/stopping';
import type { BeamSource } from '../physics/transport';
import { AtomView } from './atomView';
import { LabView } from './labView';
import { renderPlot, type Series } from './plot';
import { SimPool, type SimParams } from './sim';
import { onThemeChange, palette, refreshTheme, setTheme, themeChoice, type ThemeChoice } from './theme';
import { E_BINS } from './worker';

/** Series colours come from the active theme's palette. */
const color = (id: ModelId) => palette.models[id];

const SOURCES: Record<string, { label: string; source: BeamSource | null }> = {
  rac: { label: 'RaC′ (Po-214), 7.69 MeV', source: { energies: [7.687], weights: [1] } },
  emanation: { label: 'Emanation tube: 5.49, 6.00, 7.69 MeV', source: { energies: [5.49, 6.002, 7.687], weights: [1, 1, 1] } },
  custom: { label: 'Custom energy', source: null },
};

const PRESETS = [
  { label: 'Series 1', detail: '0.63 µm', thickness: 0.63, title: 'Geiger & Marsden 1913, series 1: gold 0.63 µm, 15° to 150°, emanation tube' },
  { label: 'Series 2', detail: '0.21 µm', thickness: 0.21, title: 'Geiger & Marsden 1913, series 2: gold 0.21 µm, 5° to 30°, emanation tube' },
];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const shortLabel = (id: ModelId) =>
  ({ rutherford: 'Rutherford', thomson: 'Thomson', thomson1911: 'Thomson (1911 est.)', bareNucleus: 'Bare nucleus', finiteNucleus: 'Finite nucleus' })[id];
const swatch = (id: ModelId) => `<i class="swatch" style="background:var(--m-${id})"></i>`;

$('app').innerHTML = `
<div class="shell">
  <aside class="sidebar">
    <header class="brand">
      <h1>Rutherford</h1>
      <p>Alpha particles through a foil of model atoms, checked against Geiger and Marsden's 1913 data.</p>
      <div class="theme-switch" role="group" aria-label="Colour theme">
        ${(['auto', 'light', 'dark'] as ThemeChoice[]).map((t) => `<button data-theme-choice="${t}">${cap(t)}</button>`).join('')}
      </div>
    </header>

    <div class="run-box">
      <button id="run" class="primary">Run</button>
      <div class="run-meta">
        <div id="run-status" class="run-status">Ready</div>
        <div class="progress"><i id="run-progress"></i></div>
        <div id="run-detail" class="run-detail"></div>
      </div>
    </div>

    <section class="group">
      <h2><span class="num">01</span>Foil</h2>
      <label class="field">Material
        <select id="element">${['Au', 'Ag', 'Pt', 'Sn', 'Cu', 'Al', 'C'].map((s) => `<option value="${s}">${cap(ELEMENTS[s].name)} (Z = ${ELEMENTS[s].Z})</option>`).join('')}</select>
      </label>
      <label class="field">Thickness
        <span class="with-unit"><input id="thickness" type="number" step="0.01" min="0.005" value="0.63"><span>µm</span></span>
      </label>
      <div class="presets">
        <span>1913 gold foils</span>
        ${PRESETS.map((p, i) => `<button class="chip" data-preset="${i}" title="${p.title}">${p.label} <b>${p.detail}</b></button>`).join('')}
      </div>
      <label class="check" title="Control run: the beam goes straight to the screen. In 1913 the no-foil counts were not zero, because α scattered off the diaphragm edges and box walls. They were subtracted. Apparatus scattering is not simulated here.">
        <input id="nofoil" type="checkbox"> Remove foil (control run)</label>
    </section>

    <section class="group">
      <h2><span class="num">02</span>Beam</h2>
      <label class="field">Source
        <select id="source">${Object.entries(SOURCES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select>
      </label>
      <label class="field" id="energy-wrap" hidden>α energy
        <span class="with-unit"><input id="energy" type="number" step="0.1" min="0.5" max="19" value="7.69"><span>MeV</span></span>
      </label>
      <label class="check"><input id="eloss" type="checkbox" checked> Energy loss in the foil</label>
    </section>

    <section class="group">
      <h2><span class="num">03</span>Atom models</h2>
      <div class="models">
        ${MODEL_IDS.map((id) => `<label class="check model" title="${buildModel(id, ELEMENTS.Au, 1).blurb}"><input type="checkbox" value="${id}" ${id === 'rutherford' || id === 'thomson' ? 'checked' : ''}>${swatch(id)}${shortLabel(id)}</label>`).join('')}
      </div>
    </section>

    <section class="group">
      <h2><span class="num">04</span>Run</h2>
      <label class="field">Alphas per model
        <select id="budget"><option value="1000000">1 million</option><option value="10000000" selected>10 million</option><option value="100000000">100 million</option><option value="1000000000">1 billion</option></select>
      </label>
      <label class="field">Beam speed
        <select id="rate"><option value="Infinity">Full speed</option><option value="20000">20,000 α/s</option><option value="3000">3,000 α/s (watch single flashes)</option></select>
      </label>
      <label class="check" title="Over-samples close collisions and re-weights them. Histograms stay unbiased and rare backscatter fills in about 10⁴ times faster. The lab animation always shows an honest sample.">
        <input id="importance" type="checkbox" checked> Importance-sample rare collisions</label>
    </section>
    <p class="kbd-hint"><kbd>Space</kbd> runs or stops</p>
  </aside>

  <main class="main">
    <section class="views">
      <div class="view">
        <div class="view-head">
          <h2>Lab</h2>
          <span id="lab-caption" class="pill" hidden>Running</span>
        </div>
        <canvas id="lab"></canvas>
        <table id="lab-readout" class="readout-table"></table>
        <details class="about"><summary>How to read the lab view</summary>
          <p>You're looking down on the apparatus. A thin pencil of α leaves the source on the left and hits the foil in the middle.
          Every α deflected by more than 5° flies to the zinc-sulphide screen ring and flashes there. One in 2000 straight-through α is drawn.</p>
          <p>The coloured bands outside the ring add up hits per degree on a log brightness scale, one band per atom model.
          The flashes are an honest sample of the beam even with importance sampling on.</p>
        </details>
      </div>
      <div class="view">
        <div class="view-head">
          <h2>Inside one atom</h2>
          <select id="atom-model">
            <option value="rutherford">Rutherford atom</option>
            <option value="thomson">Thomson atom</option>
            <option value="finiteNucleus">Finite nucleus</option>
          </select>
        </div>
        <canvas id="atom"></canvas>
        <div class="atom-controls">
          <label for="probe-b">Impact parameter</label>
          <input id="probe-b" type="range" min="0" max="1" step="0.001" value="0.35">
          <button id="fire" class="secondary">Fire α</button>
          <label for="zoom">Zoom</label>
          <input id="zoom" type="range" min="0" max="1" step="0.001" value="0">
          <label class="check"><input id="autozoom" type="checkbox" checked> Follow b</label>
        </div>
        <dl id="probe-readout" class="kv"></dl>
      </div>
    </section>

    <section id="stats" class="stats"></section>

    <section class="plots">
      <div id="plot-full"></div>
      <div id="plot-ratio"></div>
      <div id="plot-core"></div>
      <div id="plot-energy"></div>
      <div id="plot-thetab"></div>
    </section>
  </main>
</div>
`;

// ---------------------------------------------------------------------------
const pool = new SimPool();
const lab = new LabView($<HTMLCanvasElement>('lab'));
const atom = new AtomView($<HTMLCanvasElement>('atom'));
let dirty = true;
let lastRender = 0;

function cap(s: string) {
  return s[0].toUpperCase() + s.slice(1);
}

function readParams(): SimParams {
  const element = $<HTMLSelectElement>('element').value;
  const key = $<HTMLSelectElement>('source').value;
  const source = SOURCES[key].source ?? { energies: [parseFloat($<HTMLInputElement>('energy').value)], weights: [1] };
  return {
    element,
    thicknessUm: $<HTMLInputElement>('nofoil').checked ? 0 : parseFloat($<HTMLInputElement>('thickness').value),
    source,
    energyLoss: $<HTMLInputElement>('eloss').checked,
    importance: $<HTMLInputElement>('importance').checked ? 0.05 : 0,
    budget: parseInt($<HTMLSelectElement>('budget').value, 10),
    rate: parseFloat($<HTMLSelectElement>('rate').value),
    models: [...document.querySelectorAll<HTMLInputElement>('.model input:checked')].map((i) => i.value as ModelId),
  };
}

/** Why the current settings can't be run, or null if they can. */
function invalidReason(p: SimParams): string | null {
  if (p.models.length === 0) return 'Pick at least one atom model';
  if (!(p.thicknessUm >= 0) || (!$<HTMLInputElement>('nofoil').checked && !(p.thicknessUm > 0))) return 'Enter a foil thickness above 0';
  if (!p.source.energies.every((E) => E >= 0.5 && E <= 19)) return 'Energy must be between 0.5 and 19 MeV';
  return null;
}

function collisionFor(element: string, energy: number): Collision {
  const el = ELEMENTS[element];
  return { kappa: COULOMB_K * ALPHA.z * el.Z, energyLab: energy, massRatio: ALPHA.mass / nuclearMass(el) };
}

pool.onEvents = (model, thetas) => lab.addEvents(model, thetas);
pool.onChange = () => {
  dirty = true;
  updateRunUI();
};

function startRun() {
  const p = readParams();
  if (invalidReason(p)) return;
  lab.reset();
  lab.foilIn = p.thicknessUm > 0;
  lab.label = lab.foilIn ? `${cap(ELEMENTS[p.element].name)} foil, ${p.thicknessUm} µm` : 'No foil (control run)';
  pool.start(p);
}
function toggleRun() {
  if (pool.running) pool.stop();
  else startRun();
}
$('run').onclick = toggleRun;
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat) return;
  const t = e.target as HTMLElement;
  if (t.closest('input, select, textarea, button, summary')) return;
  e.preventDefault();
  toggleRun();
});

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-preset]'))
  b.onclick = () => {
    const pr = PRESETS[+b.dataset.preset!];
    $<HTMLSelectElement>('element').value = 'Au';
    $<HTMLInputElement>('thickness').value = String(pr.thickness);
    $<HTMLInputElement>('nofoil').checked = false;
    $<HTMLInputElement>('thickness').disabled = false;
    $<HTMLSelectElement>('source').value = 'emanation';
    $('energy-wrap').hidden = true;
    settingsChanged();
  };

function settingsChanged() {
  dirty = true;
  updateAtomScene();
  updateRunUI();
}
$('source').addEventListener('change', () => {
  $('energy-wrap').hidden = $<HTMLSelectElement>('source').value !== 'custom';
  settingsChanged();
});
$('nofoil').addEventListener('change', () => {
  $<HTMLInputElement>('thickness').disabled = $<HTMLInputElement>('nofoil').checked;
  settingsChanged();
});
for (const id of ['element', 'thickness', 'energy', 'eloss', 'budget', 'rate', 'importance']) $(id).addEventListener('change', settingsChanged);
for (const id of ['thickness', 'energy']) $(id).addEventListener('input', () => updateRunUI());
for (const i of document.querySelectorAll('.model input')) i.addEventListener('change', settingsChanged);

// ---------------------------------------------------------------------------
// run status
function updateRunUI() {
  const btn = $<HTMLButtonElement>('run');
  const status = $('run-status');
  const detail = $('run-detail');
  const bar = $('run-progress');
  const p = readParams();
  const invalid = invalidReason(p);
  const running = pool.running;
  const totals = pool.runs.reduce((s, r) => s + r.hist.total, 0);
  const want = pool.params ? pool.params.budget * pool.runs.length : 0;
  const frac = want ? Math.min(1, totals / want) : 0;
  const stale = !!pool.params && JSON.stringify(p) !== JSON.stringify(pool.params);
  bar.style.width = `${(frac * 100).toFixed(1)}%`;
  btn.classList.toggle('stop', running);
  btn.disabled = !running && !!invalid;
  $('lab-caption').hidden = !running;

  if (running) {
    btn.textContent = 'Stop';
    const rate = pool.runs.reduce((s, r) => s + r.rate(), 0);
    const left = rate > 0 ? (want - totals) / rate : Infinity;
    status.textContent = `Running, ${Math.floor(frac * 100)}%`;
    detail.textContent = `${fmt(rate)} α/s${Number.isFinite(left) && left > 1 ? `, about ${fmtDuration(left)} left` : ''}`;
  } else {
    btn.textContent = pool.params ? 'Run again' : 'Run';
    if (invalid) {
      status.textContent = invalid;
      detail.textContent = '';
    } else if (stale) {
      status.textContent = 'Settings changed';
      detail.textContent = 'The plots still show the last run.';
    } else if (pool.params) {
      const secs = Math.max(...pool.runs.map((r) => ((r.finishedAt || performance.now()) - r.startedAt) / 1000));
      status.textContent = frac >= 0.999 ? 'Finished' : `Stopped at ${Math.floor(frac * 100)}%`;
      detail.textContent = `${fmt(totals / Math.max(1, pool.runs.length))} α per model in ${fmtDuration(secs)}`;
    } else {
      status.textContent = 'Ready';
      detail.textContent = '';
    }
  }
  status.classList.toggle('warn', !running && (!!invalid || stale));
}

// ---------------------------------------------------------------------------
// atom view wiring
const probeFromSlider = () => {
  const s = atomSceneBasis();
  const u = parseFloat($<HTMLInputElement>('probe-b').value);
  // log scale from 0.05·d to the atomic radius
  return Math.exp(Math.log(0.05 * s.d) + (Math.log(s.R) - Math.log(0.05 * s.d)) * u);
};

function atomSceneBasis() {
  const p = readParams();
  const el = ELEMENTS[p.element];
  const energies = p.source.energies.filter((E) => E > 0);
  const E = energies.length ? Math.max(...energies) : 7.687;
  const coll = collisionFor(p.element, E);
  const d = coll.kappa / (E / (1 + coll.massRatio));
  return { p, el, E, coll, d, R: wignerSeitzRadius(el) };
}

function updateAtomScene() {
  const { el, E, coll, R } = atomSceneBasis();
  const id = $<HTMLSelectElement>('atom-model').value as ModelId;
  const model = buildModel(id, el, R);
  atom.setScene({
    label: `${cap(el.name)}, α at ${E.toFixed(2)} MeV`,
    shape: model.positive,
    collision: coll,
    cellRadius: R,
    nuclearRadius: 1.2 * Math.cbrt(el.A),
    nElectrons: el.Z,
    color: color(id),
  });
  applyZoomAndProbe();
}

function applyZoomAndProbe() {
  const b = probeFromSlider();
  if ($<HTMLInputElement>('autozoom').checked) {
    const z = atom.zoomFor(b);
    $<HTMLInputElement>('zoom').value = String(z);
  }
  atom.setZoom(parseFloat($<HTMLInputElement>('zoom').value));
  atom.setProbe(b);
  dirty = true;
}

atom.onProbe = (info) => {
  const el = $('probe-readout');
  if (!info) return void (el.innerHTML = '');
  const { d } = atomSceneBasis();
  el.innerHTML = kv([
    ['Impact parameter b', fmtLen(info.b)],
    ['Deflection θ', fmtAngle(info.thetaDeg)],
    ['Closest approach', fmtLen(info.rMin)],
    ['Head-on limit d', `${d.toFixed(1)} fm`],
  ]);
};

$('atom-model').addEventListener('change', updateAtomScene);
$('zoom').addEventListener('input', () => {
  $<HTMLInputElement>('autozoom').checked = false;
  atom.setZoom(parseFloat($<HTMLInputElement>('zoom').value));
});
$('probe-b').addEventListener('input', applyZoomAndProbe);
$('autozoom').addEventListener('change', applyZoomAndProbe);
$('fire').onclick = () => atom.fireProbe();

// ---------------------------------------------------------------------------
// plots
function edgesDeg(): number[] {
  const e: number[] = [];
  for (let x = 0; x < 2; x += 0.1) e.push(x);
  for (let x = 2; x < 10; x += 0.5) e.push(x);
  for (let x = 10; x <= 180; x += 2.5) e.push(x);
  return e.map((v) => +v.toFixed(4));
}

function scaledData(rows: AngleRow[], key: 'goldN' | 'silverN', theory: (th: number) => number) {
  const pts = rows.filter((r) => r[key] !== null);
  let s = 0;
  for (const r of pts) s += Math.log(theory(r.angleDeg * DEG) / (r[key] as number));
  const k = Math.exp(s / pts.length);
  return { x: pts.map((r) => r.angleDeg), y: pts.map((r) => (r[key] as number) * k) };
}

const stopperCache = new Map<string, StoppingPower>();
const thomsonCache = new Map<string, DeflectionFunction>();
const PRESS_RUN = 'Press Run to fill this plot';

function render() {
  const p = pool.params ?? readParams();
  if (invalidReason(p)) return;
  const el = ELEMENTS[p.element];
  const tFm = p.thicknessUm * FM_PER_UM;
  const nt = numberDensity(el) * tFm;
  let stopper = stopperCache.get(p.element);
  if (!stopper) stopperCache.set(p.element, (stopper = new StoppingPower(p.element, el.density)));
  const wsum = p.source.weights.reduce((a, b) => a + b, 0);
  // single-scattering theory averaged over source lines, at mid-foil energy
  const lines = p.source.energies.map((E, i) => ({
    E: p.energyLoss ? stopper!.energyAfter(E, tFm / 2, 20) : E,
    w: p.source.weights[i] / wsum,
  }));
  const theory = (th: number) => lines.reduce((s, l) => s + l.w * singleScatteringPerSr(collisionFor(p.element, l.E), nt, th), 0);
  const edges = edgesDeg().map((d) => d * DEG);

  const full: Series[] = [];
  const ratio: Series[] = [];
  const core: Series[] = [];
  const energy: Series[] = [];
  const thGrid = Array.from({ length: 400 }, (_, i) => 0.5 + (i * 179.5) / 399);
  const foilIn = p.thicknessUm > 0;
  if (foilIn) {
    full.push({ label: 'Rutherford formula', color: palette.theory, kind: 'line', dash: '5 4', x: thGrid, y: thGrid.map((t) => theory(t * DEG)) });
    ratio.push({ label: '', color: palette.theory, kind: 'line', dash: '5 4', x: [0, 180], y: [1, 1] });
  }

  let hasRun = false;
  for (const r of pool.runs) {
    if (r.hist.total === 0) continue;
    hasRun = true;
    const c = color(r.model);
    const label = shortLabel(r.model);
    const bins = r.hist.perSteradian(edges).filter((b) => b.count > 0);
    full.push({ label, color: c, kind: 'points', x: bins.map((b) => b.theta / DEG), y: bins.map((b) => b.value), yErr: bins.map((b) => b.error) });
    const big = bins.filter((b) => b.theta > 3 * DEG);
    ratio.push({ label, color: c, kind: 'points', x: big.map((b) => b.theta / DEG), y: big.map((b) => b.value / theory(b.theta)), yErr: big.map((b) => b.error / theory(b.theta)) });
    const small = r.hist.perSteradian(Array.from({ length: 81 }, (_, i) => i * 0.05 * DEG)).filter((b) => b.count > 0);
    core.push({ label, color: c, kind: 'points', x: small.map((b) => b.theta / DEG), y: small.map((b) => b.value), yErr: small.map((b) => b.error) });
    if (r.softWidthSq > 0) {
      const g = Array.from({ length: 200 }, (_, i) => (i * 4) / 199);
      core.push({ label: '', color: c, kind: 'line', dash: '3 3', x: g, y: g.map((t) => gaussianPerSr(r.softWidthSq, t * DEG)) });
    }
    if (r.eMax > 0) {
      const dE = r.eMax / E_BINS;
      const ex = Array.from({ length: E_BINS }, (_, i) => (i + 0.5) * dE);
      energy.push({ label: `${label}, forward`, color: c, kind: 'line', x: ex, y: Array.from(r.eForward, (v) => v / r.hist.total / dE) });
      energy.push({ label: `${label}, backscattered`, color: c, kind: 'line', dash: '4 3', x: ex, y: Array.from(r.eBack, (v) => v / r.hist.total / dE) });
    }
  }

  const key = !foilIn ? null : p.element === 'Au' ? 'goldN' : p.element === 'Ag' ? 'silverN' : null;
  if (key) {
    const s1 = scaledData(TABLE_II_SERIES_1, key, theory);
    const s2 = scaledData(TABLE_II_SERIES_2, key, theory);
    full.push({ label: 'Geiger & Marsden, series 1', color: palette.data, kind: 'points', marker: 'diamond', hollow: true, ...s1 });
    full.push({ label: 'Geiger & Marsden, series 2', color: palette.data, kind: 'points', marker: 'square', hollow: true, ...s2 });
    ratio.push({ label: 'Geiger & Marsden, series 1', color: palette.data, kind: 'points', marker: 'diamond', hollow: true, x: s1.x, y: s1.x.map((x, i) => s1.y[i] / theory(x * DEG)) });
    ratio.push({ label: 'Geiger & Marsden, series 2', color: palette.data, kind: 'points', marker: 'square', hollow: true, x: s2.x, y: s2.x.map((x, i) => s2.y[i] / theory(x * DEG)) });
  }

  const theta = { xName: 'θ', xUnit: '°' };
  renderPlot($('plot-full'), {
    title: foilIn ? 'Angular distribution' : 'Angular distribution (no foil, so everything is at 0°)',
    xLabel: 'scattering angle θ (°)', yLabel: 'dN/dΩ per incident α (sr⁻¹)', ...theta, yName: 'dN/dΩ',
    xRange: [0, 180], yRange: [1e-8, 1e4], yScale: 'log', series: full,
  });
  renderPlot($('plot-ratio'), {
    title: 'Ratio to Rutherford’s formula', xLabel: 'scattering angle θ (°)', yLabel: 'simulation or data ÷ formula', ...theta, yName: 'ratio',
    xRange: [0, 180], yRange: [0, 2.5], series: ratio, note: foilIn ? undefined : 'Needs a foil',
  });
  renderPlot($('plot-core'), {
    title: 'Small angles: the multiple-scattering core', xLabel: 'scattering angle θ (°)', yLabel: 'dN/dΩ (sr⁻¹)', ...theta, yName: 'dN/dΩ',
    xRange: [0, 4], yScale: 'log', yRange: [1e-1, 1e6], series: core, note: hasRun ? undefined : PRESS_RUN,
  });
  const eMaxPlot = Math.max(...p.source.energies) * 1.02;
  renderPlot($('plot-energy'), {
    title: 'Exit energy spectrum', xLabel: 'α energy after the foil (MeV)', yLabel: 'per incident α per MeV', xName: 'E', xUnit: ' MeV', yName: 'dN/dE',
    xRange: [0, eMaxPlot], yScale: 'log', yRange: [1e-9, 1e2], series: energy, legend: 'tl', note: hasRun ? undefined : PRESS_RUN,
  });
  renderThetaB(p);
  renderStats(p);
}

function renderThetaB(p: SimParams) {
  const { coll, d, R, el } = atomSceneBasis();
  const key = `${p.element}:${coll.energyLab}`;
  let thomson = thomsonCache.get(key);
  if (!thomson) thomsonCache.set(key, (thomson = new DeflectionFunction({ kind: 'uniformSphere', radius: R }, coll, R)));
  const rutherford = new DeflectionFunction({ kind: 'point' }, coll, R);
  const bs = Array.from({ length: 300 }, (_, i) => Math.exp(Math.log(0.05 * d) + ((Math.log(R) - Math.log(0.05 * d)) * i) / 299));
  const series: Series[] = [
    { label: 'Rutherford: point nucleus', color: color('rutherford'), kind: 'line', x: bs, y: bs.map((b) => rutherford.thetaLab(b) / DEG) },
    { label: 'Thomson: uniform sphere', color: color('thomson'), kind: 'line', x: bs, y: bs.map((b) => thomson!.thetaLab(b) / DEG) },
  ];
  if (atom.probeB !== null) {
    const b = atom.probeB;
    series.push({ label: 'Atom view probe', color: palette.data, kind: 'points', marker: 'diamond', x: [b, b], y: [rutherford.thetaLab(b) / DEG, thomson.thetaLab(b) / DEG] });
  }
  renderPlot($('plot-thetab'), {
    title: `Deflection by one ${el.name} atom, no electrons`,
    xLabel: 'impact parameter b (fm), where 1 Å = 10⁵ fm',
    yLabel: 'deflection θ (°)',
    xName: 'b', xUnit: ' fm', yName: 'θ', yUnit: '°',
    xRange: [bs[0], bs[bs.length - 1]],
    xScale: 'log',
    yScale: 'log',
    yRange: [1e-5, 1e3],
    series,
    legend: 'bl',
  });
}

function renderStats(p: SimParams) {
  const el = ELEMENTS[p.element];
  $('stats').innerHTML = pool.runs
    .map((r) => {
      const n = r.hist.total;
      const back = r.hist.countAbove(90 * DEG);
      const frac = Math.min(1, n / (pool.params?.budget || 1));
      const rows: [string, string][] = [
        ['Alphas', fmt(n)],
        ['Speed', `${fmt(r.rate())} α/s`],
        ['Backscattered (θ > 90°)', back > 0 ? `1 in ${fmt(n / back)}` : 'none yet'],
        ['Soft scattering width', `${(Math.sqrt(r.softWidthSq) / DEG).toFixed(3)}°`],
        ['Close collisions per α', r.hardPerTraversal.toFixed(1)],
      ];
      if (p.energyLoss && r.stopped > 0) rows.splice(3, 0, ['Stopped in foil', `${((r.stopped / n) * 100).toPrecision(2)}%`]);
      return `<div class="stat" style="--c:var(--m-${r.model})">
        <div class="stat-head">${swatch(r.model)}<h3>${buildModel(r.model, el, 1).label}</h3>${r.active ? '<span class="pill">Running</span>' : ''}</div>
        <div class="progress thin"><i style="width:${(frac * 100).toFixed(1)}%"></i></div>
        <dl class="kv">${kv(rows)}</dl>
      </div>`;
    })
    .join('');
}

function kv(rows: [string, string][]): string {
  return rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
}

function fmt(x: number): string {
  if (!Number.isFinite(x)) return '∞';
  if (x === 0) return '0';
  if (x >= 1e9) return (x / 1e9).toFixed(1) + ' G';
  if (x >= 1e6) return (x / 1e6).toFixed(x >= 1e7 ? 0 : 1) + ' M';
  if (x >= 1e3) return (x / 1e3).toFixed(x >= 1e4 ? 0 : 1) + ' k';
  return String(+x.toPrecision(3));
}
function fmtDuration(s: number): string {
  if (s < 60) return `${Math.max(1, Math.round(s))} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
  return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
}
function fmtLen(fm: number): string {
  if (fm >= 1e4) return `${(fm / 1e5).toPrecision(3)} Å`;
  return `${fm.toPrecision(3)} fm`;
}
function fmtAngle(deg: number): string {
  if (deg >= 0.1) return `${deg.toPrecision(3)}°`;
  return `${deg.toExponential(2)}°`;
}

// ---------------------------------------------------------------------------
const animate = !new URLSearchParams(location.search).has('noanim');
let last = performance.now();
let lastReadout = 0;
function renderLabReadout() {
  const rows = [...lab.tally.entries()];
  $('lab-readout').innerHTML = rows.length
    ? `<thead><tr><th>Model</th><th>Flashes past 5°</th><th>Bounced back</th></tr></thead><tbody>${rows
        .map(([m, c]) => `<tr><td>${swatch(m)}${shortLabel(m)}</td><td>${c.shown.toLocaleString()}</td><td>${c.back.toLocaleString()}</td></tr>`)
        .join('')}</tbody>`
    : '';
}
function frame(t: number) {
  const dt = Math.min(0.1, (t - last) / 1000);
  last = t;
  if (animate) {
    lab.frame(dt);
    atom.frame(dt);
  }
  if (dirty && t - lastRender > 300) {
    dirty = false;
    lastRender = t;
    render();
  }
  if (t - lastReadout > 250) {
    lastReadout = t;
    renderLabReadout();
    if (pool.running) updateRunUI();
  }
  requestAnimationFrame(frame);
}

// plots are sized to their containers, so re-render on resize
const plotResize = new ResizeObserver(() => (dirty = true));
for (const d of document.querySelectorAll('.plots > div')) plotResize.observe(d);

// theme switch
function syncThemeButtons() {
  const t = themeChoice();
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-theme-choice]')) b.setAttribute('aria-pressed', String(b.dataset.themeChoice === t));
}
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-theme-choice]'))
  b.onclick = () => {
    setTheme(b.dataset.themeChoice as ThemeChoice);
    syncThemeButtons();
  };
onThemeChange(() => {
  updateAtomScene();
  dirty = true;
});
syncThemeButtons();
refreshTheme();
window.addEventListener('load', refreshTheme);

updateAtomScene();
updateRunUI();
render();
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).has('autorun')) startRun();
(window as unknown as { __pool: SimPool }).__pool = pool;
