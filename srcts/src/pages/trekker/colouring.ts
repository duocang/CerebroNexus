// What the nuclei of the Trekker page can be coloured by (TRK-005 to TRK-009), and how the least confidently placed
// ones are dissolved into the background (LNK-062). The choices are keys: the first three are fixed, the rest come from
// the data set.
import type { Manifest } from "@cnx/protocol";
import type { CatPaint } from "../scatter/types";
import type { FieldEntry } from "./data";

export const TYPE = "@type";
export const CLUSTER = "@cluster";
export const GENE = "@gene";
export const META = "@meta";
export const FIELD = "field:";
export const RAMP = "viridis";
/** The alpha, in hex, that a dissolved nucleus keeps. */
export const FADE = "26";

/** The mouse brain markers the gene box offers after the genes of the Moran table (TRK-007). */
export const MARKERS = ["Snap25", "Slc17a7", "Gad1", "Gad2", "Plp1", "Mbp", "Aqp4", "Gfap", "Cx3cr1", "C1qa", "Csf1r", "Pdgfra", "Prox1"] as const;

/** The numeric metadata columns that are not constant (TRK-005, TRK-008); the first choice is Myelination when there is one. */
export function metaChoices(m: Manifest): { names: string[]; first: string | null } {
  const names = m.meta.filter((c) => c.kind === "numeric" && c.min !== null && c.max !== null && c.min < c.max).map((c) => c.name);
  return { names, first: names.includes("Myelination") ? "Myelination" : (names[0] ?? null) };
}

/** The genes the gene box lists first: the Moran genes in their order, then the markers the data set has (each once). */
export function suggestedGenes(moran: readonly string[], has: (gene: string) => string | null): string[] {
  const out: string[] = [];
  for (const g of [...moran, ...MARKERS]) {
    const name = has(g);
    if (name !== null && !out.includes(name)) out.push(name);
  }
  return out;
}

/** What the colour menu offers, in order (TRK-005). */
export function colourChoices(fields: readonly FieldEntry[], hasGenes: boolean, hasMeta: boolean): Array<{ value: string; label: string; group: string }> {
  return [
    { value: TYPE, group: "Grouping variables", label: "Cell type" },
    { value: CLUSTER, group: "Grouping variables", label: "Cluster" },
    ...(hasGenes ? [{ value: GENE, group: "Expression and analysis", label: "Gene expression" }] : []),
    ...(hasMeta ? [{ value: META, group: "Expression and analysis", label: "Meta / analysis field" }] : []),
    ...fields.map((f) => ({ value: `${FIELD}${f.id}`, group: "Positioning metrics", label: f.label })),
  ];
}

/** The lowest `percent` of the nuclei by confidence, as a mask; nuclei with the same confidence go in the order they are in. */
export function leastConfident(conf: ArrayLike<number>, percent: number): Uint8Array | null {
  const k = Math.round((conf.length * percent) / 100);
  if (k <= 0) return null;
  const order = Uint32Array.from({ length: conf.length }, (_, i) => i).sort((a, b) => (conf[a] as number) - (conf[b] as number) || a - b);
  const out = new Uint8Array(conf.length);
  for (let j = 0; j < k; j++) out[order[j] as number] = 1;
  return out;
}

/** A categorical colouring with the dissolved nuclei in a second copy of every colour, see-through. */
export function fadedCat(cat: CatPaint, mask: Uint8Array, hidden: readonly number[]): { codes: Uint16Array; colors: string[]; hidden: number[] } {
  const levels = cat.levels.length;
  const codes = new Uint16Array(cat.codes.length);
  for (let i = 0; i < codes.length; i++) codes[i] = (cat.codes[i] as number) + (mask[i] === 1 ? levels : 0);
  return { codes, colors: [...cat.colors, ...cat.colors.map((c) => c.slice(0, 7) + FADE)], hidden: [...hidden, ...hidden.map((h) => h + levels)] };
}

/** A continuous colouring with the dissolved nuclei missing, so that they take the neutral colour. */
export function fadedValues(values: Float32Array, mask: Uint8Array): Float32Array {
  const out = Float32Array.from(values);
  for (let i = 0; i < out.length; i++) if (mask[i] === 1) out[i] = Number.NaN;
  return out;
}

/** The range of a continuous colouring: what the data set says for a field, else the range of the finite values (TRK-009). */
export function rangeOf(values: ArrayLike<number>, given?: { min: number | null; max: number | null }): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = values[i] as number;
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (lo === Infinity) return [0, 1];
  return [given?.min ?? lo, given?.max ?? hi];
}
