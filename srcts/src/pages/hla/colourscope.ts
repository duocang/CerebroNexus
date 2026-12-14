// The colourings that are counted from the cells of a node instead of read from its table (HLA-010, HLA-011, and the
// summary of a node by a grouping column of the data set): the carrier status of an allele, the class of a pair, and
// the MHC context, the sample of origin or any grouping column of the cells that are in the scope. A node whose cells
// have one value has that value; a node with several is Mixed (Shared for the samples). Which cells count is the
// scope's, so the same functions colour the network of all cells and the network of a scope.
import type { Manifest } from "@cnx/protocol";
import { levelColors } from "@cnx/derive";
import type { Colouring } from "./colouring";
import { MAX_LEVELS, MHC, MHC_LEVELS, ORIGIN, SHARED_COLOR } from "./colouring";
import type { Network } from "./data";
import { PAIR_BOTH } from "./scope";
import type { AlleleInfo, Cat, CellInput } from "./scope";

export const CARRIER = "@carrier";
export const PAIR = "@pair";
export const COLUMN = "@col:";

/** Fixed colours of the carrier status (HLA-011): they share nothing with the MHC context but the grey of "no information". */
export const CARRIER_LEVELS = ["Carrier", "Non-carrier", "Mixed", "Untyped"] as const;
const CARRIER_COLORS = ["#d6432f", "#3b6fb6", "#b07aa1", "#b8bcc4"];
const PAIR_COLORS = ["#e08214", "#0f9b8e", "#8a6d3b"];
const MHC_COLORS = ["#e08214", "#0f9b8e", "#8a6d3b", "#b8bcc4"];

/** The value of a node: the one value all its in-scope cells have, -2 for several, -1 for no cell in scope. */
export function singles(net: Network, side: Uint8Array | null, value: ArrayLike<number>): Int32Array {
  const out = new Int32Array(net.n).fill(-1);
  for (let i = 0; i < net.n; i++) {
    let seen = -1;
    for (let k = net.start[i] as number; k < (net.start[i + 1] as number); k++) {
      const cell = net.rows[k] as number;
      if (side !== null && side[cell] === 0) continue;
      const v = value[cell] as number;
      if (seen === -1) seen = v;
      else if (seen !== v) {
        seen = -2;
        break;
      }
    }
    out[i] = seen;
  }
  return out;
}

/** The most frequent value among the in-scope cells of every node, a tie going to the alphabetically first name (the old page's `hla_group_mode`); -1 for a node with no cell in scope. */
export function modes(net: Network, side: Uint8Array | null, value: ArrayLike<number>, names: readonly string[]): Int32Array {
  const out = new Int32Array(net.n).fill(-1);
  const tally = new Map<number, number>();
  for (let i = 0; i < net.n; i++) {
    tally.clear();
    for (let k = net.start[i] as number; k < (net.start[i + 1] as number); k++) {
      const cell = net.rows[k] as number;
      if (side !== null && side[cell] === 0) continue;
      const v = value[cell] as number;
      tally.set(v, (tally.get(v) ?? 0) + 1);
    }
    let best = -1;
    let most = 0;
    for (const [v, c] of tally) {
      const name = names[v] as string;
      if (c > most || (c === most && name < (names[best] as string))) {
        best = v;
        most = c;
      }
    }
    out[i] = best;
  }
  return out;
}

/** How many cells of a node have each value, as the "k types: A (5), B (2)" text of the node table (alphabetical among equal counts). */
export function distribution(net: Network, side: Uint8Array | null, node: number, value: ArrayLike<number>, names: readonly string[]): string {
  const tally = new Map<string, number>();
  for (let k = net.start[node] as number; k < (net.start[node + 1] as number); k++) {
    const cell = net.rows[k] as number;
    if (side !== null && side[cell] === 0) continue;
    const name = names[value[cell] as number] ?? "";
    tally.set(name, (tally.get(name) ?? 0) + 1);
  }
  const parts = [...tally.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  if (parts.length === 0) return "";
  return `${parts.length} type${parts.length === 1 ? "" : "s"}: ${parts.map(([n, c]) => `${n} (${c})`).join(", ")}`;
}

const codesFor = (n: number, levels: number): Uint8Array | Uint16Array => (levels <= 256 ? new Uint8Array(n) : new Uint16Array(n));

/** A colouring from the values of the nodes: `levels` are the values that are named, then the one for several (`mixedAt`) and the colours. */
function fromSingles(key: string, title: string, found: Int32Array, levels: string[], colors: string[], mixedAt: number): Colouring {
  const codes = codesFor(found.length, levels.length);
  for (let i = 0; i < found.length; i++) {
    const v = found[i] as number;
    codes[i] = v === -2 ? mixedAt : v < 0 ? 0 : v;
  }
  return { key, title, codes, levels, colors, motifs: 0 };
}

/** The status of every cell for one allele, by the sample of the cell: 0 Carrier, 1 Non-carrier, 3 Untyped (an untyped sample is neither listed). */
export function carrierStatus(allele: AlleleInfo, sample: Cat, n: number): Uint8Array {
  const per = new Uint8Array(sample.levels.length).fill(3);
  const carriers = new Set(allele.carriers);
  const others = new Set(allele.non_carriers);
  sample.levels.forEach((l, k) => {
    if (carriers.has(l)) per[k] = 0;
    else if (others.has(l)) per[k] = 1;
  });
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = per[sample.codes[i] as number] ?? 3;
  return out;
}

export interface ScopeColour {
  net: Network;
  side: Uint8Array | null;
  cells: CellInput;
  manifest: Manifest;
  /** The allele of the carrier colouring. */
  allele: AlleleInfo | null;
  /** The two alleles of a pair scope: the levels of its colouring are their names and "Both classes". */
  pair?: { one: string; two: string } | null;
}

/** The grouping columns of the data set a node can be summarised by (HLA-010): the ones it declares, with up to 24 levels. */
export function groupColumns(m: Manifest): string[] {
  const hla = m.hla;
  if (hla === null || hla === undefined) return [];
  // a data set the engine built declares no colour levels: its grouping columns stand in
  if (Object.keys(hla.color_levels).length === 0) return Object.keys(groupLevels(m));
  return Object.entries(hla.color_levels)
    .filter(([name, levels]) => levels >= 1 && levels <= MAX_LEVELS && m.meta.some((c) => c.name === name && c.kind === "categorical"))
    .map(([name]) => name);
}

/** The categorical grouping columns of the data set that list their levels in the manifest, up to 24 levels each. */
function groupLevels(m: Manifest): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const name of m.groups.columns) {
    const col = m.meta.find((c) => c.name === name);
    if (col !== undefined && col.kind === "categorical" && Array.isArray(col.levels) && col.levels.length >= 1 && col.levels.length <= MAX_LEVELS) out[name] = col.levels;
  }
  return out;
}

/** The levels of the columns the cohort can be chosen on: the ones the writer declared, else the data set's grouping columns (a data set the engine built declares none). */
export function cohortFilters(m: Manifest): Record<string, readonly string[]> {
  const hla = m.hla;
  if (hla === null || hla === undefined) return {};
  return Object.keys(hla.filters).length > 0 ? hla.filters : groupLevels(m);
}

/** The colouring of a choice for the nodes of a network as the scope sees it; `null` when the choice needs what the page does not have. */
export function scopeColouring(choice: string, input: ScopeColour): Colouring | null {
  const { net, side, cells } = input;
  if (choice === CARRIER) {
    if (input.allele === null || cells.sample === null) return null;
    const status = carrierStatus(input.allele, cells.sample, cells.n);
    return fromSingles(CARRIER, `HLA carrier status: ${input.allele.allele}`, singles(net, side, status), [...CARRIER_LEVELS], CARRIER_COLORS, 2);
  }
  if (choice === PAIR) {
    if (side === null || input.pair === undefined || input.pair === null) return null;
    return fromSingles(PAIR, "Pair class", singles(net, side, Uint8Array.from(side, (s) => (s === 2 ? 1 : 0))), [input.pair.one, input.pair.two, PAIR_BOTH], PAIR_COLORS, 2);
  }
  if (choice === MHC) {
    if (cells.lineage === null) return null;
    // the value of a cell is its class, in the order the legend has them: Class I, Class II, (Mixed), Unknown
    const order = Uint8Array.from(cells.lineage, (k) => (k === 1 ? 0 : k === 2 ? 1 : 3));
    return fromSingles(MHC, "MHC context", singles(net, side, order), [...MHC_LEVELS], MHC_COLORS, 2);
  }
  if (choice === ORIGIN) {
    if (cells.sample === null) return null;
    const found = singles(net, side, cells.sample.codes);
    const levels = [...cells.sample.levels].sort();
    const at = new Map(levels.map((l, k) => [l, k]));
    const remapped = Int32Array.from(found, (v) => (v < 0 ? v : (at.get(cells.sample?.levels[v] as string) as number)));
    return fromSingles(ORIGIN, "Sample of origin", remapped, [...levels, "Shared"], [...levelColors(levels.length, null), SHARED_COLOR], levels.length);
  }
  if (choice.startsWith(COLUMN)) {
    const name = choice.slice(COLUMN.length);
    const cat = cells.columns.get(name);
    if (cat === undefined) return null;
    const found = modes(net, side, cat.codes, cat.levels);
    const used = new Set<number>();
    for (const v of found) if (v >= 0) used.add(v);
    const kept = [...used].sort((a, b) => a - b);
    const at = new Map(kept.map((v, k) => [v, k]));
    const meta = input.manifest.meta.find((c) => c.name === name);
    const given = meta !== undefined && meta.kind === "categorical" ? meta.colors : null;
    const palette = levelColors(
      kept.length,
      kept.map((v) => (given === null || given === undefined ? null : (given[v] ?? null))),
    );
    const remapped = Int32Array.from(found, (v) => (v < 0 ? v : (at.get(v) as number)));
    return fromSingles(choice, name, remapped, kept.map((v) => cat.levels[v] as string), palette, 0);
  }
  return null;
}
