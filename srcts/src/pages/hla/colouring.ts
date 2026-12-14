// How the nodes of the network can be coloured (HLA-010, HLA-011): by motif, by a grouping column of the data set, by
// the MHC context of the cells (when the data set names a lineage column) and by the sample the CDR3 comes from.
// A colouring never changes the network: it is one level per node.
import type { Manifest } from "@cnx/protocol";
import type { Network } from "./data";
import { clusterNumbers } from "./nettable";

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

/** The page's palette (the old `hla_distinct_colors`): ten fixed colours, then an HCL "Dynamic" scale of as many as there are levels. */
const BASE_PALETTE = ["#636EFA", "#EF553B", "#00CC96", "#AB63FA", "#FFA15A", "#19D3F3", "#FF6692", "#B6E880", "#FF97FF", "#FECB52"];

/** R's `hcl(h, c, l)` as a hex colour: the CIE-LUV polar form, D65 white, sRGB gamma, clamped. */
export function hclHex(h: number, c: number, l: number): string {
  const WHITE_Y = 100;
  const WHITE_U = 0.1978398;
  const WHITE_V = 0.4683363;
  const gamma = (u: number): number => (u > 0.00304 ? 1.055 * u ** (1 / 2.4) - 0.055 : 12.92 * u);
  const rad = (h * Math.PI) / 180;
  const U = c * Math.cos(rad);
  const V = c * Math.sin(rad);
  let rgb = [0, 0, 0];
  if (l > 0) {
    const Y = WHITE_Y * (l > 7.999592 ? ((l + 16) / 116) ** 3 : l / 903.3);
    const u = U / (13 * l) + WHITE_U;
    const v = V / (13 * l) + WHITE_V;
    const X = (9 * Y * u) / (4 * v);
    const Z = -X / 3 - 5 * Y + (3 * Y) / v;
    rgb = [gamma((3.240479 * X - 1.53715 * Y - 0.498535 * Z) / WHITE_Y), gamma((-0.969256 * X + 1.875992 * Y + 0.041556 * Z) / WHITE_Y), gamma((0.055648 * X - 0.204043 * Y + 1.057311 * Z) / WHITE_Y)];
  }
  return `#${rgb.map((x) => Math.round(255 * Math.min(1, Math.max(0, x))).toString(16).padStart(2, "0").toUpperCase()).join("")}`;
}

/** One colour for each of `n` levels, as the old page gives them. */
export function distinctColors(n: number): string[] {
  if (n <= BASE_PALETTE.length) return BASE_PALETTE.slice(0, n);
  // hcl.colors(n, "Dynamic"): hues from 30 round the circle in n steps, chroma 50, luminance 70
  return Array.from({ length: n }, (_, k) => hclHex(30 + (360 * k) / n, 50, 70));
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

/**
 * One level for each motif that is drawn, named by its number as the old page numbers it (from 1, in the order of the first
 * node of each component of the nodes drawn, the unconnected nodes that are drawn counting too), and one for the nodes that
 * are alone. `shown` is the view: without it every motif counts.
 */
function motifColouring(net: Network, size: Uint32Array, shown?: Uint8Array): Colouring {
  const mask = shown ?? Uint8Array.from(size, (s) => (s >= 2 ? 1 : 0));
  const number = clusterNumbers(net.comp, mask);
  const numbers = [...new Set(Array.from({ length: net.n }, (_, i) => i).filter((i) => (size[i] as number) >= 2 && mask[i] === 1).map((i) => number[i] as number))].sort((a, b) => a - b);
  const levels = [...numbers.map((k) => `Motif ${k}`), UNCONNECTED];
  const at = new Map(numbers.map((k, j) => [k, j]));
  const codes = codesFor(net.n, levels.length);
  for (let i = 0; i < net.n; i++) codes[i] = (size[i] as number) >= 2 ? (at.get(number[i] as number) ?? numbers.length) : numbers.length;
  return { key: MOTIF, title: "Motif cluster", codes, levels, colors: [...distinctColors(numbers.length), UNCONNECTED_COLOR], motifs: numbers.length };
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
  const palette = distinctColors(levels.length);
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
  return { key: ORIGIN, title: "Sample of origin", codes, levels, colors: [...distinctColors(samples.length), SHARED_COLOR], motifs: 0 };
}

export function colouringOf(choice: string, m: Manifest, net: Network, size: Uint32Array, shown?: Uint8Array): Colouring {
  if (choice === MHC && net.table.has("mhc_context")) return mhcColouring(net);
  if (choice === ORIGIN && net.table.has("sample_origin")) return originColouring(m, net);
  if (choice !== MOTIF && net.table.has(choice) && net.table.has(`${choice}_dist`)) return columnColouring(m, net, choice);
  return motifColouring(net, size, shown);
}
