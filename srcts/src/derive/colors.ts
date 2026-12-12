// The colours of the levels of a grouping column (SHL-602): the author's if
// given, else a built-in palette of 40; past 40 each new colour is the one
// farthest, in CIELAB, from all those before it, so adding a level never
// changes the colours of the levels already there. The same rule as the
// Builder's `eng_palette_extend` (R/eng_palette.R); the test holds both to the
// same numbers.

/** The Viewer's own palette. */
export const DEFAULT_PALETTE: readonly string[] = [
  "#FFC312", "#C4E538", "#12CBC4", "#FDA7DF", "#ED4C67", "#F79F1F", "#A3CB38", "#1289A7", "#D980FA", "#B53471",
  "#EE5A24", "#009432", "#0652DD", "#9980FA", "#833471", "#EA2027", "#006266", "#1B1464", "#5758BB", "#6F1E51",
  "#40407A", "#706FD3", "#F7F1E3", "#34ACE0", "#33D9B2", "#2C2C54", "#474787", "#AAA69D", "#227093", "#218C74",
  "#FF5252", "#FF793F", "#D1CCC0", "#FFB142", "#FFDA79", "#B33939", "#CD6133", "#84817A", "#CC8E35", "#CCAE62",
];

/** Past this many levels the generated colours are repeated. */
export const PALETTE_MAX = 2000;

type Lab = [number, number, number];

function srgbToLab(r: number, g: number, b: number): Lab {
  const lin = (v: number): number => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const R = lin(r);
  const G = lin(g);
  const B = lin(b);
  const x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const y = 0.2126729 * R + 0.7151522 * G + 0.072175 * B;
  const z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

// R's rgb(maxColorValue = 255) truncates, and the Builder's colours are what this must equal
const hex = (v: number): string => Math.floor(v).toString(16).padStart(2, "0").toUpperCase();
const rgbOf = (c: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];

let candidates: { rgb: [number, number, number]; lab: Lab }[] | null = null;
function candidateGrid(): { rgb: [number, number, number]; lab: Lab }[] {
  if (candidates !== null) return candidates;
  const steps = Array.from({ length: 24 }, (_, i) => (i * 255) / 23);
  const out: { rgb: [number, number, number]; lab: Lab }[] = [];
  // red varies fastest, as in R's expand.grid, so ties are broken the same way
  for (const b of steps) for (const g of steps) for (const r of steps) {
    const lab = srgbToLab(r, g, b);
    if (lab[0] >= 25 && lab[0] <= 92 && Math.hypot(lab[1], lab[2]) >= 20) out.push({ rgb: [r, g, b], lab });
  }
  candidates = out;
  return out;
}

/** The first `n` of `base`, then the farthest-colour rule. `#RRGGBB` in capitals. */
export function extendPalette(base: readonly string[], n: number): string[] {
  if (n <= base.length) return base.slice(0, n).map((c) => c.toUpperCase());
  if (n > PALETTE_MAX) {
    const cycle = extendPalette(base, PALETTE_MAX);
    return Array.from({ length: n }, (_, i) => cycle[i % PALETTE_MAX] as string);
  }
  const grid = candidateGrid();
  const nearest = new Float64Array(grid.length).fill(Infinity);
  const take = (lab: Lab): void => {
    for (let i = 0; i < grid.length; i++) {
      const l = (grid[i] as { lab: Lab }).lab;
      const d = (l[0] - lab[0]) ** 2 + (l[1] - lab[1]) ** 2 + (l[2] - lab[2]) ** 2;
      if (d < (nearest[i] as number)) nearest[i] = d;
    }
  };
  for (const c of base) take(srgbToLab(...rgbOf(c)));
  const out = base.map((c) => c.toUpperCase());
  while (out.length < n) {
    let best = 0;
    for (let i = 1; i < grid.length; i++) if ((nearest[i] as number) > (nearest[best] as number)) best = i;
    const g = grid[best] as { rgb: [number, number, number]; lab: Lab };
    out.push(`#${hex(g.rgb[0])}${hex(g.rgb[1])}${hex(g.rgb[2])}`);
    take(g.lab);
  }
  return out;
}

/**
 * The colour of each level: `given` (the manifest's `colors`, with `null` where
 * the author gave none) over the generated palette, and the user's own choice
 * `chosen` over both.
 */
export function levelColors(n: number, given: readonly (string | null)[] | null, chosen?: readonly string[] | null): string[] {
  const generated = extendPalette(DEFAULT_PALETTE, n);
  return generated.map((g, i) => chosen?.[i] ?? given?.[i] ?? g);
}
