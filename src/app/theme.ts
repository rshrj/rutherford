/**
 * Light / dark theme. CSS custom properties are the single source of truth;
 * this module reads them into a palette for the canvas views and plots, and
 * re-reads it whenever the theme (or the OS preference, in Auto) changes.
 */
import type { ModelId } from '../physics/models';

export type ThemeChoice = 'auto' | 'light' | 'dark';

export interface Palette {
  dark: boolean;
  text: string;
  text2: string;
  muted: string;
  canvas: string;
  canvasRule: string;
  accent: string;
  data: string;
  theory: string;
  probe: string;
  electron: string;
  positive: string;
  foil: string;
  models: Record<ModelId, string>;
}

export const FONT = `"Inter Tight Variable", "Helvetica Neue", Helvetica, Arial, sans-serif`;
export const MONO = `"JetBrains Mono Variable", ui-monospace, Menlo, monospace`;

const KEY = 'rutherford-theme';
const media = matchMedia('(prefers-color-scheme: dark)');
const listeners: (() => void)[] = [];

function read(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    dark: v('--is-dark') === '1',
    text: v('--text'),
    text2: v('--text-2'),
    muted: v('--muted'),
    canvas: v('--canvas'),
    canvasRule: v('--canvas-rule'),
    accent: v('--accent'),
    data: v('--data'),
    theory: v('--theory'),
    probe: v('--probe'),
    electron: v('--electron'),
    positive: v('--positive'),
    foil: v('--foil'),
    models: {
      rutherford: v('--m-rutherford'),
      thomson: v('--m-thomson'),
      thomson1911: v('--m-thomson1911'),
      bareNucleus: v('--m-bareNucleus'),
      finiteNucleus: v('--m-finiteNucleus'),
    },
  };
}

export let palette: Palette = read();

export function themeChoice(): ThemeChoice {
  try {
    const t = localStorage.getItem(KEY);
    if (t === 'light' || t === 'dark') return t;
  } catch {
    /* storage unavailable */
  }
  return 'auto';
}

export function setTheme(choice: ThemeChoice): void {
  try {
    if (choice === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    /* storage unavailable */
  }
  apply(choice);
}

function apply(choice: ThemeChoice) {
  const root = document.documentElement;
  if (choice === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice);
  palette = read();
  for (const f of listeners) f();
}

/** Re-read the palette (e.g. once the stylesheet has loaded). */
export function refreshTheme(): void {
  apply(themeChoice());
}

export function onThemeChange(f: () => void): void {
  listeners.push(f);
}

media.addEventListener('change', () => {
  if (themeChoice() === 'auto') apply('auto');
});

/** '#rrggbb' + alpha → rgba(). Passes other formats through unchanged. */
export function withAlpha(hex: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
