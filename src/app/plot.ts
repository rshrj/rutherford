/**
 * A deliberately tiny SVG plotter: linear/log axes, points with error bars,
 * lines, a legend, an empty-state note and a hover crosshair readout.
 * The SVG is sized to its container in CSS pixels so text stays crisp and
 * legible at every width (call renderPlot again after a resize).
 */

export type Scale = 'linear' | 'log';
export type Marker = 'circle' | 'square' | 'diamond';

export interface Series {
  label: string;
  color: string;
  kind: 'points' | 'line';
  x: number[];
  y: number[];
  yErr?: number[];
  marker?: Marker;
  dash?: string;
  hollow?: boolean;
}

export interface PlotSpec {
  title: string;
  xLabel: string;
  yLabel: string;
  xRange: [number, number];
  yRange?: [number, number];
  xScale?: Scale;
  yScale?: Scale;
  series: Series[];
  /** Centred message drawn over the plot area (e.g. "Press Run…"). */
  note?: string;
  /** Legend corner. Default top-right. */
  legend?: 'tr' | 'tl' | 'br' | 'bl';
  /** Names and units for the hover readout, e.g. θ / °. */
  xName?: string;
  xUnit?: string;
  yName?: string;
  yUnit?: string;
}

const NS = 'http://www.w3.org/2000/svg';
const M = { l: 62, r: 14, t: 38, b: 46 };

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

function niceLinearTicks(lo: number, hi: number, n = 6): number[] {
  const span = hi - lo;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? 10 * mag;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9 * span; v += step) out.push(+v.toPrecision(12));
  return out;
}

const SUP: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
const sup = (n: number) => String(n).split('').map((c) => SUP[c]).join('');

function fmtPow10(v: number): string {
  const e = Math.round(Math.log10(v));
  if (e === 0) return '1';
  if (e === 1) return '10';
  return '10' + sup(e);
}

/** Readout formatting: plain for moderate magnitudes, m×10ⁿ otherwise. */
export function fmtValue(v: number): string {
  if (v === 0 || !Number.isFinite(v)) return String(v);
  const a = Math.abs(v);
  if (a >= 0.01 && a < 1e4) return String(+v.toPrecision(3));
  const e = Math.floor(Math.log10(a));
  const m = v / Math.pow(10, e);
  return `${+m.toFixed(2)}×10${sup(e)}`;
}

function drawMarker(parent: SVGElement, marker: Marker | undefined, X: number, Y: number, color: string, hollow: boolean, scale = 1) {
  const fill = hollow ? 'var(--surface)' : color;
  if (marker === 'square') {
    const s = 3.5 * scale;
    parent.appendChild(el('rect', { x: X - s, y: Y - s, width: 2 * s, height: 2 * s, fill, stroke: color, 'stroke-width': 1.5 }));
  } else if (marker === 'diamond') {
    const s = 4.5 * scale;
    parent.appendChild(el('path', { d: `M${X},${Y - s}L${X + s},${Y}L${X},${Y + s}L${X - s},${Y}Z`, fill, stroke: color, 'stroke-width': 1.5 }));
  } else {
    parent.appendChild(el('circle', { cx: X, cy: Y, r: 2.6 * scale, fill, stroke: color, 'stroke-width': 1.2 }));
  }
}

// --- hover plumbing: one listener per container survives re-renders --------
type Pointer = { fx: number; fy: number } | null;
const pointerOf = new WeakMap<HTMLElement, Pointer>();
const hoverUpdater = new WeakMap<HTMLElement, (p: Pointer) => void>();

function ensureHover(container: HTMLElement) {
  if (pointerOf.has(container)) return;
  pointerOf.set(container, null);
  container.addEventListener('pointermove', (e) => {
    const svg = container.querySelector('svg');
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const p = { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height };
    pointerOf.set(container, p);
    hoverUpdater.get(container)?.(p);
  });
  container.addEventListener('pointerleave', () => {
    pointerOf.set(container, null);
    hoverUpdater.get(container)?.(null);
  });
}

export function renderPlot(container: HTMLElement, spec: PlotSpec): void {
  const W = Math.max(300, Math.round(container.clientWidth || 560));
  const H = Math.round(Math.min(400, Math.max(270, W * 0.64)));
  const xs = spec.xScale ?? 'linear';
  const ys = spec.yScale ?? 'linear';
  let [y0, y1] = spec.yRange ?? autoRange(spec, ys);
  if (!(y1 > y0)) [y0, y1] = ys === 'log' ? [1e-6, 1] : [0, 1];
  const [x0, x1] = spec.xRange;
  const tx = (x: number) => (xs === 'log' ? Math.log10(x) : x);
  const ty = (y: number) => (ys === 'log' ? Math.log10(y) : y);
  const px = (x: number) => M.l + ((tx(x) - tx(x0)) / (tx(x1) - tx(x0))) * (W - M.l - M.r);
  const py = (y: number) => H - M.b - ((ty(y) - ty(y0)) / (ty(y1) - ty(y0))) * (H - M.t - M.b);
  const invX = (X: number) => {
    const t = tx(x0) + ((X - M.l) / (W - M.l - M.r)) * (tx(x1) - tx(x0));
    return xs === 'log' ? Math.pow(10, t) : t;
  };
  const invY = (Y: number) => {
    const t = ty(y0) + ((H - M.b - Y) / (H - M.t - M.b)) * (ty(y1) - ty(y0));
    return ys === 'log' ? Math.pow(10, t) : t;
  };

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'plot', role: 'img', 'aria-label': spec.title });
  const clipId = 'clip' + Math.random().toString(36).slice(2);
  const defs = el('defs', {});
  const cp = el('clipPath', { id: clipId });
  cp.appendChild(el('rect', { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b }));
  defs.appendChild(cp);
  svg.appendChild(defs);

  const title = el('text', { x: 16, y: 22, class: 'plot-title' });
  title.textContent = spec.title;
  svg.appendChild(title);

  // grid + ticks (thin out linear x ticks on narrow plots)
  const xt = xs === 'log' ? decades(x0, x1) : niceLinearTicks(x0, x1, W < 420 ? 4 : 6);
  const yt = ys === 'log' ? decades(y0, y1) : niceLinearTicks(y0, y1, 5);
  const yEvery = ys === 'log' && yt.length > 8 && H < 320 ? 2 : 1;
  for (const v of xt) {
    const X = px(v);
    svg.appendChild(el('line', { x1: X, x2: X, y1: M.t, y2: H - M.b, class: 'grid' }));
    const t = el('text', { x: X, y: H - M.b + 16, class: 'tick', 'text-anchor': 'middle' });
    t.textContent = xs === 'log' ? fmtPow10(v) : String(v);
    svg.appendChild(t);
  }
  yt.forEach((v, i) => {
    const Y = py(v);
    svg.appendChild(el('line', { x1: M.l, x2: W - M.r, y1: Y, y2: Y, class: 'grid' }));
    if (i % yEvery) return;
    const t = el('text', { x: M.l - 6, y: Y + 4, class: 'tick', 'text-anchor': 'end' });
    t.textContent = ys === 'log' ? fmtPow10(v) : String(v);
    svg.appendChild(t);
  });
  svg.appendChild(el('rect', { x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b, class: 'frame' }));
  const xl = el('text', { x: (M.l + W - M.r) / 2, y: H - 10, class: 'axis-label', 'text-anchor': 'middle' });
  xl.textContent = spec.xLabel;
  svg.appendChild(xl);
  const yl = el('text', { x: 14, y: (M.t + H - M.b) / 2, class: 'axis-label', 'text-anchor': 'middle', transform: `rotate(-90 14 ${(M.t + H - M.b) / 2})` });
  yl.textContent = spec.yLabel;
  svg.appendChild(yl);

  const g = el('g', { 'clip-path': `url(#${clipId})` });
  const ok = (x: number, y: number) => Number.isFinite(x) && Number.isFinite(y) && (ys !== 'log' || y > 0) && (xs !== 'log' || x > 0);
  for (const s of spec.series) {
    if (s.kind === 'line') {
      let d = '';
      let pen = false;
      s.x.forEach((x, i) => {
        if (!ok(x, s.y[i])) {
          pen = false;
          return;
        }
        d += `${pen ? 'L' : 'M'}${px(x).toFixed(1)},${py(s.y[i]).toFixed(1)}`;
        pen = true;
      });
      g.appendChild(el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 1.75, 'stroke-dasharray': s.dash ?? '' }));
    } else {
      s.x.forEach((x, i) => {
        const y = s.y[i];
        if (!ok(x, y)) return;
        const X = px(x);
        const Y = py(y);
        const e = s.yErr?.[i];
        if (e && e > 0) {
          const lo = ys === 'log' ? Math.max(y - e, y * 1e-3) : y - e;
          g.appendChild(el('line', { x1: X, x2: X, y1: py(lo), y2: py(y + e), stroke: s.color, 'stroke-width': 1, opacity: 0.6 }));
        }
        drawMarker(g, s.marker, X, Y, s.color, !!s.hollow);
      });
    }
  }
  svg.appendChild(g);

  if (spec.note) {
    const t = el('text', { x: (M.l + W - M.r) / 2, y: (M.t + H - M.b) / 2, class: 'plot-note', 'text-anchor': 'middle' });
    t.textContent = spec.note;
    svg.appendChild(t);
  }

  // legend, on a backdrop so it never fights the data underneath
  const items = spec.series.filter((s) => s.label);
  if (items.length) {
    const lw = Math.max(...items.map((s) => s.label.length)) * 6.7 + 40;
    const lh = items.length * 16 + 8;
    const pos = spec.legend ?? 'tr';
    const lx = pos.endsWith('r') ? W - M.r - lw - 6 : M.l + 6;
    const ly = pos.startsWith('t') ? M.t + 6 : H - M.b - lh - 6;
    svg.appendChild(el('rect', { x: lx, y: ly, width: lw, height: lh, class: 'legend-bg' }));
    items.forEach((s, i) => {
      const cy = ly + 12 + i * 16;
      if (s.kind === 'line')
        svg.appendChild(el('line', { x1: lx + 8, x2: lx + 26, y1: cy, y2: cy, stroke: s.color, 'stroke-width': 2, 'stroke-dasharray': s.dash ?? '' }));
      else drawMarker(svg, s.marker, lx + 17, cy, s.color, !!s.hollow, s.marker === 'circle' || !s.marker ? 1.3 : 1);
      const t = el('text', { x: lx + 32, y: cy + 4, class: 'legend' });
      t.textContent = s.label;
      svg.appendChild(t);
    });
  }

  // hover crosshair + value readout
  const hover = el('g', { class: 'hover', visibility: 'hidden', 'pointer-events': 'none' });
  const vLine = el('line', { y1: M.t, y2: H - M.b, class: 'cross' });
  const hLine = el('line', { x1: M.l, x2: W - M.r, class: 'cross' });
  const tagBg = el('rect', { height: 20, class: 'tag-bg' });
  const tag = el('text', { class: 'tag' });
  hover.append(vLine, hLine, tagBg, tag);
  svg.appendChild(hover);
  const update = (p: Pointer) => {
    const X = p ? p.fx * W : -1;
    const Y = p ? p.fy * H : -1;
    if (!p || X < M.l || X > W - M.r || Y < M.t || Y > H - M.b) return void hover.setAttribute('visibility', 'hidden');
    hover.setAttribute('visibility', 'visible');
    vLine.setAttribute('x1', String(X));
    vLine.setAttribute('x2', String(X));
    hLine.setAttribute('y1', String(Y));
    hLine.setAttribute('y2', String(Y));
    const text = `${spec.xName ?? 'x'} = ${fmtValue(invX(X))}${spec.xUnit ?? ''},  ${spec.yName ?? 'y'} = ${fmtValue(invY(Y))}${spec.yUnit ?? ''}`;
    tag.textContent = text;
    const tw = text.length * 7.4 + 14;
    const left = X + 10 + tw > W - M.r ? X - 10 - tw : X + 10;
    const top = Y - 28 < M.t ? Y + 8 : Y - 28;
    tagBg.setAttribute('x', String(left));
    tagBg.setAttribute('y', String(top));
    tagBg.setAttribute('width', String(tw));
    tag.setAttribute('x', String(left + 7));
    tag.setAttribute('y', String(top + 14));
  };
  ensureHover(container);
  hoverUpdater.set(container, update);
  update(pointerOf.get(container) ?? null);

  container.replaceChildren(svg);
}

function decades(lo: number, hi: number): number[] {
  const out = [];
  for (let e = Math.ceil(Math.log10(lo) - 1e-9); e <= Math.floor(Math.log10(hi) + 1e-9); e++) out.push(Math.pow(10, e));
  return out;
}

function autoRange(spec: PlotSpec, ys: Scale): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of spec.series)
    s.y.forEach((y, i) => {
      const x = s.x[i];
      if (x < spec.xRange[0] || x > spec.xRange[1] || !Number.isFinite(y)) return;
      if (ys === 'log' && y <= 0) return;
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    });
  if (ys === 'log') return [Math.pow(10, Math.floor(Math.log10(lo))), Math.pow(10, Math.ceil(Math.log10(hi)))];
  return [Math.min(0, lo), hi * 1.1];
}
