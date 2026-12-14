// How the nodes of the network can be coloured (HLA-010, HLA-011): by motif, by a grouping column of the data set, by
// the MHC context of the cells (when the data set names a lineage column) and by the sample the CDR3 comes from.
// A colouring never changes the network: it is one level per node.
import type { Manifest } from "@cnx/protocol";
import { levelColors } from "@cnx/derive";
import type { Network } from "./data";

export const MOTIF = "@motif";
export const ORIGIN = "@origin";
export const MHC = "@mhc";
/** A column with more levels than this is not offered (HLA-010). */
export const MAX_LEVELS = 24;

/** Fixed colours (HLA-011): the MHC context, "Shared" for a CDR3 in several samples, and "no information". */
export const MHC_LEVELS = ["Class I", "Class II", "Mixed", "Unknown"] as const;
const MHC_COLORS = ["#e08214", "#0f9b8e", "#8a6d3b", "#b8bcc4"];
export const SHARED_COLOR = "#000000";
export const UNCONNECTED = "Unconnected";
export const UNCONNECTED_COLOR = "#b8bcc4";
export const MIXED = "Mixed";
export const MIXED_COLOR = "#8a8f98";

export interface Colouring {
  key: string;
  title: string;
  codes: Uint8Array | Uint16Array;
  levels: string[];
  colors: string[];
  /** Colourings whose motif numbers mean nothing outside the picture (HLA-017). */
  motifs: number;
}

export interface ColourChoice {
  value: string;
  label: string;
  /** The second line of the option (the old page's "name|explanation"). */
  hint?: string;
}

const codesFor = (n: number, levels: number): Uint8Array | Uint16Array => (levels <= 256 ? new Uint8Array(n) : new Uint16Array(n));

function hla(m: Manifest): NonNullable<Manifest["hla"]> | null {
  return m.hla ?? null;
}

/** The colourings this data set and this network offer, motif first. */
export function colourChoices(m: Manifest, net: Network): ColourChoice[] {
  const h = hla(m);
  const out: ColourChoice[] = [{ value: MOTIF, label: "Motif cluster" }];
  if (h === null) return out;
  for (const [name, levels] of Object.entries(h.color_levels)) {
    if (levels > MAX_LEVELS || levels < 1 || !net.table.has(name) || !net.table.has(`${name}_dist`)) continue;
    out.push({ value: name, label: name });
  }
  if (net.table.has("mhc_context")) out.push({ value: MHC, label: "MHC context", hint: "CD8 -> Class I, CD4 -> Class II" });
  if ((h.filters.sample ?? []).length > 1 && net.table.has("sample_origin")) out.push({ value: ORIGIN, label: "Sample of origin", hint: "seen in more than one = black" });
  return out;
}

/** One level for each connected component of two nodes or more (the largest first), one for the nodes that are alone. */
function motifColouring(net: Network, size: Uint32Array): Colouring {
  const group = net.table.get("motif_group") ?? [];
  const seen = new Map<string, { size: number }>();
  for (let i = 0; i < net.n; i++) {
    const s = size[i] as number;
    const g = group[i] as string;
    if (s >= 2 && !seen.has(g)) seen.set(g, { size: s });
  }
  const names = [...seen.entries()].sort((a, b) => b[1].size - a[1].size || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([g]) => g);
  const levels = [...names, UNCONNECTED];
  const at = new Map(names.map((g, k) => [g, k]));
  const codes = codesFor(net.n, levels.length);
  for (let i = 0; i < net.n; i++) codes[i] = (size[i] as number) >= 2 ? (at.get(group[i] as string) as number) : names.length;
  const colors = levelColors(names.length, null);
  return { key: MOTIF, title: "Motif cluster", codes, levels, colors: [...colors, UNCONNECTED_COLOR], motifs: names.length };
}

/** The level of a node in a grouping column: the value most of its cells have (ties to the alphabetically first), as the old page paints it. */
function columnColouring(m: Manifest, net: Network, name: string): Colouring {
  const value = net.table.get(name) as readonly string[];
  const meta = m.meta.find((c) => c.name === name);
  const order = meta !== undefined && meta.kind === "categorical" ? (meta.levels as string[]) : [];
  const own = new Set<string>(value);
  // the levels in the order of the column, then any other value in the order it is met
  const levels = [...order.filter((l) => own.has(l)), ...[...own].filter((l) => !order.includes(l))];
  const at = new Map(levels.map((l, k) => [l, k]));
  const codes = codesFor(net.n, levels.length);
  for (let i = 0; i < net.n; i++) codes[i] = at.get(value[i] as string) ?? 0;
  // the author's colours for this column, else the palette
  const given = meta !== undefined && meta.kind === "categorical" ? meta.colors : null;
  const palette = levelColors(
    levels.length,
    levels.map((l) => (given === null || given === undefined ? null : (given[order.indexOf(l)] ?? null))),
  );
  return { key: `@col:${name}`, title: name, codes, levels, colors: palette, motifs: 0 };
}

function mhcColouring(net: Network): Colouring {
  const v = net.table.get("mhc_context") as readonly string[];
  const dist = net.table.get("mhc_context_dist") as readonly string[] | undefined;
  const codes = new Uint8Array(net.n);
  for (let i = 0; i < net.n; i++) {
    const single = dist === undefined || (dist[i] as string).startsWith("1 type");
    const k = single ? (MHC_LEVELS as readonly string[]).indexOf(v[i] as string) : 2;
    codes[i] = k < 0 ? 3 : k;
  }
  return { key: MHC, title: "MHC context", codes, levels: [...MHC_LEVELS], colors: MHC_COLORS, motifs: 0 };
}

function originColouring(m: Manifest, net: Network): Colouring {
  const samples = [...(hla(m)?.filters.sample ?? [])].sort();
  const origin = net.table.get("sample_origin") as readonly string[];
  const levels = [...samples, "Shared"];
  const at = new Map(levels.map((l, k) => [l, k]));
  const codes = codesFor(net.n, levels.length);
  for (let i = 0; i < net.n; i++) codes[i] = at.get(origin[i] as string) ?? levels.length - 1;
  return { key: ORIGIN, title: "Sample of origin", codes, levels, colors: [...levelColors(samples.length, null), SHARED_COLOR], motifs: 0 };
}

export function colouringOf(choice: string, m: Manifest, net: Network, size: Uint32Array): Colouring {
  if (choice === MHC && net.table.has("mhc_context")) return mhcColouring(net);
  if (choice === ORIGIN && net.table.has("sample_origin")) return originColouring(m, net);
  if (choice !== MOTIF && net.table.has(choice) && net.table.has(`${choice}_dist`)) return columnColouring(m, net, choice);
  return motifColouring(net, size);
}
