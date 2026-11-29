/** Angular histogram on [0, π] with uniform bins in θ. Mergeable across workers. */
export class AngleHistogram {
  /** Sum of weights per bin. */
  readonly counts: Float64Array;
  /** Sum of squared weights per bin (for error bars with weighted events). */
  readonly sumW2: Float64Array;
  /** Number of primaries simulated (the normalisation). */
  total = 0;

  constructor(readonly nBins = 3600) {
    this.counts = new Float64Array(nBins);
    this.sumW2 = new Float64Array(nBins);
  }

  get binWidth(): number {
    return Math.PI / this.nBins;
  }

  add(theta: number, weight = 1): void {
    let i = Math.floor(theta / this.binWidth);
    if (i >= this.nBins) i = this.nBins - 1;
    if (i < 0) i = 0;
    this.counts[i] += weight;
    this.sumW2[i] += weight * weight;
    this.total += 1;
  }

  merge(other: { counts: ArrayLike<number>; sumW2: ArrayLike<number>; total: number }): void {
    for (let i = 0; i < this.nBins; i++) {
      this.counts[i] += other.counts[i];
      this.sumW2[i] += other.sumW2[i];
    }
    this.total += other.total;
  }

  /** Count of entries with θ ≥ thetaMin. */
  countAbove(thetaMin: number): number {
    let s = 0;
    const i0 = Math.ceil(thetaMin / this.binWidth - 1e-9);
    for (let i = i0; i < this.nBins; i++) s += this.counts[i];
    return s;
  }

  /**
   * Rebin into coarser bins with edges `edges` (rad, ascending, aligned to
   * fine bins) and return the probability per steradian, with Poisson errors.
   */
  perSteradian(edges: number[]): { theta: number; value: number; error: number; count: number; effectiveCount: number }[] {
    const out = [];
    for (let k = 0; k + 1 < edges.length; k++) {
      const i0 = Math.round(edges[k] / this.binWidth);
      const i1 = Math.round(edges[k + 1] / this.binWidth);
      let c = 0;
      let w2 = 0;
      for (let i = i0; i < i1; i++) {
        c += this.counts[i];
        w2 += this.sumW2[i];
      }
      const lo = i0 * this.binWidth;
      const hi = i1 * this.binWidth;
      const dOmega = 2 * Math.PI * (Math.cos(lo) - Math.cos(hi));
      const norm = 1 / (this.total * dOmega);
      out.push({
        theta: 0.5 * (lo + hi),
        value: c * norm,
        error: Math.sqrt(w2) * norm,
        count: c,
        effectiveCount: w2 > 0 ? (c * c) / w2 : 0,
      });
    }
    return out;
  }
}
