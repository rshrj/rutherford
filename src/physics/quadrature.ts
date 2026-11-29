/** Gauss–Legendre nodes/weights on [-1, 1], computed by Newton iteration. */
export function gaussLegendre(n: number): { x: Float64Array; w: Float64Array } {
  const x = new Float64Array(n);
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5));
    let dp = 0;
    for (let iter = 0; iter < 100; iter++) {
      let p0 = 1;
      let p1 = z;
      for (let k = 2; k <= n; k++) {
        const p2 = ((2 * k - 1) * z * p1 - (k - 1) * p0) / k;
        p0 = p1;
        p1 = p2;
      }
      dp = (n * (z * p1 - p0)) / (z * z - 1);
      const dz = p1 / dp;
      z -= dz;
      if (Math.abs(dz) < 1e-16) break;
    }
    x[i] = z;
    w[i] = 2 / ((1 - z * z) * dp * dp);
  }
  return { x, w };
}

const GL20 = gaussLegendre(20);

/** Composite 20-point Gauss–Legendre over [a, b] split into `panels` equal panels. */
export function integrate(f: (x: number) => number, a: number, b: number, panels = 8): number {
  const h = (b - a) / panels;
  let total = 0;
  for (let p = 0; p < panels; p++) {
    const lo = a + p * h;
    const mid = lo + h / 2;
    let s = 0;
    for (let i = 0; i < GL20.x.length; i++) s += GL20.w[i] * f(mid + (h / 2) * GL20.x[i]);
    total += (s * h) / 2;
  }
  return total;
}
