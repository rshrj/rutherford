/** Worker-pool manager: one or more workers per atom model, merged results. */
import { AngleHistogram } from '../physics/histogram';
import type { ModelId } from '../physics/models';
import type { BeamSource } from '../physics/transport';
import { E_BINS, type FromWorker, type RunConfig, type ToWorker } from './worker';

export interface SimParams {
  element: string;
  thicknessUm: number;
  source: BeamSource;
  energyLoss: boolean;
  importance: number;
  budget: number;
  /** Total alphas/s per model, or Infinity. */
  rate: number;
  models: ModelId[];
}

export class ModelRun {
  readonly hist = new AngleHistogram(3600);
  readonly eForward = new Float64Array(E_BINS);
  readonly eBack = new Float64Array(E_BINS);
  eMax = 0;
  stopped = 0;
  busyMs = 0;
  softWidthSq = 0;
  hardPerTraversal = 0;
  active = 0;
  readonly workers: Worker[] = [];
  /** Wall-clock start, for the rate readout. */
  readonly startedAt = performance.now();
  finishedAt = 0;

  constructor(readonly model: ModelId) {}

  rate(): number {
    const end = this.finishedAt || performance.now();
    return this.hist.total / Math.max(1e-3, (end - this.startedAt) / 1000);
  }
}

export class SimPool {
  runs: ModelRun[] = [];
  params: SimParams | null = null;
  onEvents: (model: ModelId, thetas: Float32Array) => void = () => {};
  onChange: () => void = () => {};

  get running(): boolean {
    return this.runs.some((r) => r.active > 0);
  }

  start(p: SimParams): void {
    this.stop();
    this.params = p;
    if (p.models.length === 0) return;
    const cores = Math.max(1, (navigator.hardwareConcurrency || 4) - 1);
    // in slow "Geiger" mode one worker per model is plenty
    const perModel = Number.isFinite(p.rate) ? 1 : Math.max(1, Math.floor(cores / p.models.length));
    this.runs = p.models.map((m) => new ModelRun(m));
    let seed = 1;
    for (const run of this.runs) {
      for (let w = 0; w < perModel; w++) {
        const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        run.workers.push(worker);
        run.active++;
        worker.onmessage = (ev: MessageEvent<FromWorker>) => this.handle(run, worker, ev.data);
        const config: RunConfig = {
          model: run.model,
          element: p.element,
          source: p.source,
          thicknessUm: p.thicknessUm,
          importance: p.importance,
          energyLoss: p.energyLoss,
          seed: (seed++ * 2654435761) >>> 0,
          budget: Math.ceil(p.budget / perModel),
          rate: p.rate / perModel,
        };
        worker.postMessage({ type: 'start', config } satisfies ToWorker);
      }
    }
    this.onChange();
  }

  stop(): void {
    for (const r of this.runs) {
      for (const w of r.workers) w.terminate();
      if (r.active) r.finishedAt = performance.now();
      r.active = 0;
    }
    this.onChange();
  }

  private handle(run: ModelRun, worker: Worker, m: FromWorker): void {
    if (m.type === 'ready') {
      run.softWidthSq = m.softWidthSq;
      run.hardPerTraversal = m.hardPerTraversal;
    } else if (m.type === 'progress') {
      run.hist.merge(m);
      for (let i = 0; i < E_BINS; i++) {
        run.eForward[i] += m.eForward[i];
        run.eBack[i] += m.eBack[i];
      }
      run.eMax = m.eMax;
      run.stopped += m.stopped;
      run.busyMs += m.ms;
      if (m.events.length) this.onEvents(run.model, m.events);
      this.onChange();
    } else if (m.type === 'done') {
      run.active--;
      worker.terminate();
      if (run.active === 0) run.finishedAt = performance.now();
      this.onChange();
    }
  }
}
