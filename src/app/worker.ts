/// <reference lib="webworker" />
/**
 * Monte Carlo worker: builds the scatterer once, then runs time-sliced
 * batches of alphas and streams histogram *deltas* plus a small sample of
 * individual events (for the lab animation) back to the main thread.
 */
import { ALPHA, DEG, FM_PER_UM } from '../physics/constants';
import { AngleHistogram } from '../physics/histogram';
import { ELEMENTS } from '../physics/materials';
import type { ModelId } from '../physics/models';
import { Rng } from '../physics/rng';
import { Scatterer } from '../physics/scatterer';
import { StoppingPower } from '../physics/stopping';
import { FoilTransport, newOutcome, type BeamSource } from '../physics/transport';

export interface RunConfig {
  model: ModelId;
  element: string;
  source: BeamSource;
  thicknessUm: number;
  importance: number;
  energyLoss: boolean;
  seed: number;
  /** Stop after this many alphas from this worker. */
  budget: number;
  /** Alphas per second for this worker (Infinity = as fast as possible). */
  rate: number;
}

export const E_BINS = 240;

export type ToWorker = { type: 'start'; config: RunConfig } | { type: 'stop' };

export type FromWorker =
  | { type: 'ready'; setupMs: number; softWidthSq: number; hardPerTraversal: number }
  | {
      type: 'progress';
      counts: Float64Array;
      sumW2: Float64Array;
      total: number;
      ms: number;
      /** Weighted exit-energy histograms, E ∈ [0, eMax]. */
      eForward: Float64Array;
      eBack: Float64Array;
      eMax: number;
      stopped: number;
      /** Honest (unweighted-equivalent) sample of exit angles for display, rad. */
      events: Float32Array;
      /** How many alphas the small-angle part of `events` stands for, per event. */
      beamSampleEvery: number;
    }
  | { type: 'done' };

const NBINS = 3600;
let running = false;

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  if (msg.type === 'stop') {
    running = false;
    return;
  }
  const c = msg.config;
  const t0 = performance.now();
  const el = ELEMENTS[c.element];
  const eMaxBeam = Math.max(...c.source.energies);
  const thicknessFm = c.thicknessUm * FM_PER_UM;
  const scatterer = new Scatterer({ projectile: ALPHA, element: el, energy: eMaxBeam, model: c.model });
  const tr = new FoilTransport(scatterer, {
    thicknessFm,
    mode: 'mixed',
    hardPerTraversal: 3,
    importance: c.importance,
    source: c.source,
    stopping: c.energyLoss ? new StoppingPower(c.element, el.density) : undefined,
  });
  post({
    type: 'ready',
    setupMs: performance.now() - t0,
    softWidthSq: tr.softWidthSq(),
    hardPerTraversal: tr.hardRate * thicknessFm,
  });

  const rng = new Rng(c.seed);
  const displayRng = new Rng(c.seed ^ 0x5bd1e995);
  const out = newOutcome();
  const eMax = eMaxBeam * 1.02;
  const wRef = 1 / (1 - c.importance);
  const bigAngle = 5 * DEG;
  const beamSampleEvery = 2000;
  let done = 0;
  const tRun = performance.now();
  running = true;

  const loop = () => {
    if (!running || done >= c.budget) {
      post({ type: 'done' });
      return;
    }
    const h = new AngleHistogram(NBINS);
    const eF = new Float64Array(E_BINS);
    const eB = new Float64Array(E_BINS);
    const events: number[] = [];
    let stopped = 0;
    const tStart = performance.now();
    const quota = Number.isFinite(c.rate) ? Math.floor(((tStart - tRun) / 1000) * c.rate) : Infinity;
    // run for ~40 ms per slice so the UI stays live and 'stop' is responsive
    while (performance.now() - tStart < 40 && done < c.budget && done < quota) {
      for (let i = 0; i < 1000 && done < c.budget && done < quota; i++, done++) {
        tr.run(rng, out);
        const w = out.weight;
        if (out.stopped) {
          stopped += w;
          h.total += 1;
        } else {
          h.add(out.theta, w);
          const bin = Math.min(E_BINS - 1, Math.floor((out.energy / eMax) * E_BINS));
          (out.theta < Math.PI / 2 ? eF : eB)[bin] += w;
        }
        // thinning by weight keeps the displayed events an honest sample
        if (displayRng.uniform() < w / wRef) {
          if (out.stopped || out.theta > bigAngle) {
            if (events.length < 400) events.push(out.stopped ? -1 : out.theta);
          } else if (displayRng.uniform() < 1 / beamSampleEvery && events.length < 400) {
            events.push(out.theta);
          }
        }
      }
    }
    const msg: FromWorker = {
      type: 'progress',
      counts: h.counts,
      sumW2: h.sumW2,
      total: h.total,
      ms: performance.now() - tStart,
      eForward: eF,
      eBack: eB,
      eMax,
      stopped,
      events: Float32Array.from(events),
      beamSampleEvery,
    };
    (self as unknown as Worker).postMessage(msg, [h.counts.buffer, h.sumW2.buffer, eF.buffer, eB.buffer, msg.events.buffer]);
    setTimeout(loop, Number.isFinite(c.rate) ? 30 : 0);
  };
  loop();
};

function post(m: FromWorker) {
  (self as unknown as Worker).postMessage(m);
}
