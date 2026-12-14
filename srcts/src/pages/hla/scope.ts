// Which cells the Motif Network is made of (HLA-007 to HLA-009, HLA-013): all of them, the ones of the carriers of one
// allele, or the pair of a Class I allele on CD8 cells and a Class II allele on CD4 cells, each in the cohort a reader
// chose. The network of a scope is the part of the network of all cells that has a cell in scope: two CDR3s are joined
// when they differ in one letter, whatever other CDR3s are there, so the graph that would be built on the cells of the
// scope is the subgraph of the nodes that have one (what the layout puts where is left as it was, so a node does not
// move when the scope changes). Nothing here asks R: the typing comes as one derived value (`hla_typing`).
import type { Network } from "./data";

export type ScopeKind = "all" | "allele" | "pair";

export interface AlleleInfo {
  allele: string;
  locus: string;
  class: string;
  n_carrier: number;
  n_noncarrier: number;
  n_untyped: number;
  carriers: readonly string[];
  non_carriers: readonly string[];
}

/** What R knows of the typing: the analysable alleles, the one that can show most contrast first (HLA-012). */
export interface HlaTyping {
  /** There is an allele to analyse. */
  typing: boolean;
  /** The data set stores a typing (it may have no allele to analyse: `reason` says why). */
  stored: boolean;
  source_type: string | null;
  /** Every source type the stored rows have. */
  sources: readonly string[];
  /** The typed samples that are samples of the data set, and how many samples the data set has. */
  covered: number;
  n_samples: number;
  /** Why nothing can be analysed, when a typing is stored and nothing can. */
  reason: string | null;
  unit: string;
  alleles: readonly AlleleInfo[];
}

export const NO_TYPING: HlaTyping = { typing: false, stored: false, source_type: null, sources: [], covered: 0, n_samples: 0, reason: null, unit: "sample", alleles: [] };

const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : []);
const text = (v: unknown, fallback: string): string => (typeof v === "string" ? v : fallback);
const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** The typing from what R answered; anything that does not fit is no typing. */
export function parseTyping(payload: unknown): HlaTyping {
  if (typeof payload !== "object" || payload === null) return NO_TYPING;
  const p = payload as Record<string, unknown>;
  if (!Array.isArray(p.alleles) || (p.typing !== true && p.stored !== true)) return NO_TYPING;
  const alleles: AlleleInfo[] = [];
  for (const raw of p.alleles) {
    if (typeof raw !== "object" || raw === null) continue;
    const a = raw as Record<string, unknown>;
    if (typeof a.allele !== "string" || a.allele === "") continue;
    alleles.push({
      allele: a.allele,
      locus: text(a.locus, ""),
      class: text(a.class, ""),
      n_carrier: count(a.n_carrier),
      n_noncarrier: count(a.n_noncarrier),
      n_untyped: count(a.n_untyped),
      carriers: list(a.carriers),
      non_carriers: list(a.non_carriers),
    });
  }
  return {
    typing: alleles.length > 0,
    stored: true,
    source_type: typeof p.source_type === "string" ? p.source_type : null,
    sources: list(p.sources),
    covered: count(p.covered),
    n_samples: count(p.n_samples),
    reason: typeof p.reason === "string" ? p.reason : null,
    unit: text(p.unit, "sample"),
    alleles,
  };
}

/** The two lines of an allele in the picker (HLA-012): its name, then who carries it. */
export const alleleLabel = (a: AlleleInfo): string => a.allele;
export const alleleHint = (a: AlleleInfo): string => `${a.n_carrier} carrier / ${a.n_noncarrier} non-carrier`;

/** The alleles a scope can use: the ones of a class (HLA-013 offers HLA-DRB1 alone on the Class II side, which R already chose). */
export const allelesOf = (t: HlaTyping, cls: "Class I" | "Class II"): AlleleInfo[] => t.alleles.filter((a) => a.class === cls);

export interface ScopeSpec {
  kind: ScopeKind;
  allele: string | null;
  pairI: string | null;
  pairII: string | null;
  /** The levels kept in each grouping column; a column that is not here, or has no level here, keeps all. */
  cohort: Readonly<Record<string, readonly string[]>>;
}

export const ALL_CELLS: ScopeSpec = { kind: "all", allele: null, pairI: null, pairII: null, cohort: {} };

export function specKey(s: ScopeSpec): string {
  const cohort = Object.keys(s.cohort)
    .filter((k) => (s.cohort[k] as readonly string[]).length > 0)
    .sort()
    .map((k) => [k, [...(s.cohort[k] as readonly string[])].sort()]);
  return JSON.stringify([s.kind, s.kind === "allele" ? s.allele : null, s.kind === "pair" ? [s.pairI, s.pairII] : null, cohort]);
}

/** A categorical column of the cells: the code of every cell and the names of the codes. */
export interface Cat {
  codes: ArrayLike<number>;
  levels: readonly string[];
}

export interface CellInput {
  n: number;
  sample: Cat | null;
  /** The MHC class of every cell from its lineage: 1 Class I, 2 Class II, 0 unknown; `null` when the data set has no lineage column. */
  lineage: Uint8Array | null;
  /** The columns the cohort is chosen on. */
  columns: ReadonlyMap<string, Cat>;
}

export type Tone = "info" | "warn" | "error";
export interface Note {
  tone: Tone;
  text: string;
}

export interface ScopeCells {
  /** 0 for a cell out of the scope; 1 for a cell in it (the Class I side of a pair); 2 for the Class II side of a pair. */
  side: Uint8Array;
  inScope: number;
  total: number;
  /** The samples that have a cell in the cohort. */
  samples: number;
  of: number;
  notes: Note[];
}

export const NO_LINEAGE = "No lineage available, so this scope is carriers only and is NOT class-matched.";
export const CONTRAST_LOST = "Every donor in this scope is a carrier, so recurrence across donors here cannot be told apart from an ordinary public TCR. Use the \"All cells\" scope with HLA carrier colouring for that contrast.";
/** What every cell of a pair scope is shown under, and what a CDR3 seen on both sides is called (the old page's "Both classes"). */
export const PAIR_BOTH = "Both classes";
export const pairMixed = (unit: string): string => `Each ${unit} is shown under the allele its OWN lineage could present on and its donor carries. A CDR3 coloured "${PAIR_BOTH}" was seen in both compartments — which is convergence across lineages, not evidence that either allele restricts it.`;
export const NO_PAIR = "No Class I / Class II allele pair available.";
export const PAIR_NEEDS_LINEAGE = "The Class I x Class II scope needs a lineage column, and this data set has none.";

/** The words of the cells a scope counts (HLA-037). */
export interface Units {
  singular: string;
  plural: string;
}

export function inCohort(spec: ScopeSpec, input: CellInput): Uint8Array {
  const keep = new Uint8Array(input.n).fill(1);
  for (const [name, wanted] of Object.entries(spec.cohort)) {
    const cat = input.columns.get(name) ?? (name === "sample" ? (input.sample ?? undefined) : undefined);
    if (cat === undefined || wanted.length === 0 || wanted.length >= cat.levels.length) continue;
    const ok = new Uint8Array(cat.levels.length);
    cat.levels.forEach((l, k) => {
      if (wanted.includes(l)) ok[k] = 1;
    });
    for (let i = 0; i < input.n; i++) if (ok[cat.codes[i] as number] !== 1) keep[i] = 0;
  }
  return keep;
}

/** The sample of every cell is one of these when its code is in the list. */
function sampleSet(cat: Cat, names: readonly string[]): Uint8Array {
  const ok = new Uint8Array(cat.levels.length);
  const set = new Set(names);
  cat.levels.forEach((l, k) => {
    if (set.has(l)) ok[k] = 1;
  });
  return ok;
}

/** The cells of the scope in the cohort, and what to tell the reader about them (HLA-007, HLA-009). */
export function scopeCells(spec: ScopeSpec, typing: HlaTyping, input: CellInput, units: Units): ScopeCells {
  const side = inCohort(spec, input);
  const notes: Note[] = [];
  const total = input.n;
  const find = (name: string | null): AlleleInfo | undefined => (name === null ? undefined : typing.alleles.find((a) => a.allele === name));
  const sample = input.sample;
  const cohortOnly = spec.kind === "all" || sample === null;
  if (!cohortOnly) {
    if (spec.kind === "allele") {
      const a = find(spec.allele);
      if (a === undefined) {
        side.fill(0);
        notes.push({ tone: "error", text: "Nothing in scope: no allele is chosen." });
      } else {
        const carrier = sampleSet(sample, a.carriers);
        const cls = a.class === "Class I" ? 1 : a.class === "Class II" ? 2 : 0;
        for (let i = 0; i < input.n; i++) {
          if (side[i] === 0) continue;
          const ok = carrier[sample.codes[i] as number] === 1 && (input.lineage === null || cls === 0 || input.lineage[i] === cls);
          if (!ok) side[i] = 0;
        }
        if (input.lineage === null) notes.push({ tone: "warn", text: NO_LINEAGE });
      }
    } else {
      const a = find(spec.pairI);
      const b = find(spec.pairII);
      if (input.lineage === null) {
        side.fill(0);
        notes.push({ tone: "error", text: PAIR_NEEDS_LINEAGE });
      } else if (a === undefined || b === undefined || a.class !== "Class I" || b.class !== "Class II") {
        side.fill(0);
        notes.push({ tone: "error", text: NO_PAIR });
      } else {
        const one = sampleSet(sample, a.carriers);
        const two = sampleSet(sample, b.carriers);
        for (let i = 0; i < input.n; i++) {
          if (side[i] === 0) continue;
          const code = sample.codes[i] as number;
          const k = input.lineage[i] as number;
          side[i] = k === 1 && one[code] === 1 ? 1 : k === 2 && two[code] === 1 ? 2 : 0;
        }
      }
    }
  }
  let inScope = 0;
  let one = 0;
  let two = 0;
  const seen = new Set<number>();
  for (let i = 0; i < input.n; i++) {
    const s = side[i] as number;
    if (s === 0) continue;
    inScope++;
    if (s === 1) one++;
    else two++;
    if (sample !== null) seen.add(sample.codes[i] as number);
  }
  const words = units.plural;
  if (spec.kind === "allele" && notes.every((n) => n.tone !== "error")) {
    const a = find(spec.allele) as AlleleInfo;
    const lineage = input.lineage === null ? "" : `, ${a.class} lineage only`;
    notes.unshift({ tone: "info", text: `Scope: ${inScope.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} ${words} — carriers of ${a.allele}${lineage}.` });
    if (inScope === 0) notes.push({ tone: "error", text: `Nothing in scope: no typed carrier of ${a.allele} has a ${a.class}-lineage cell here.` });
    notes.push({ tone: "info", text: CONTRAST_LOST });
  } else if (spec.kind === "pair" && notes.every((n) => n.tone !== "error")) {
    notes.unshift({ tone: "info", text: `Scope: ${inScope.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} ${words} — ${one.toLocaleString("en-US")} on ${spec.pairI} (CD8), ${two.toLocaleString("en-US")} on ${spec.pairII} (CD4).` });
    if (inScope === 0) notes.push({ tone: "error", text: `Nothing in scope: no typed carrier of ${spec.pairI} has a CD8 ${units.singular}, and no carrier of ${spec.pairII} has a CD4 ${units.singular}.` });
    notes.push({ tone: "info", text: pairMixed(units.singular) });
  }
  if (sample !== null && inScope === 0 && spec.kind === "all") notes.push({ tone: "error", text: "Nothing in scope: the cohort has no cell." });
  return { side, inScope, total, samples: seen.size, of: sample === null ? 0 : sample.levels.length, notes };
}

/**
 * The line under the cohort controls (HLA-007), in the old page's words: the samples chosen of all, and the distinct CDR3s of
 * the cohort. `recommended` is the cohort the page opened on for a data set too large to show whole.
 */
export function cohortLine(chosen: number, of: number, cdr3s: number, recommended = false): string {
  const n = cdr3s.toLocaleString("en-US");
  if (of === 0) return `Active cohort: ${n} unique CDR3s.`;
  return `${recommended ? "Recommended initial cohort: " : "Active cohort: "}${chosen}/${of} samples; ${n} unique CDR3s in the active cohort.`;
}

/** The distinct CDR3 texts of the nodes that have a cell in `cells` (every node when `cells` is `null`). */
export function distinctCdr3(net: Network, cells: Uint8Array | null): number {
  const text = net.table.get("cdr3");
  const seen = new Set<string>();
  for (let i = 0; i < net.n; i++) {
    let keep = cells === null;
    for (let k = net.start[i] as number; !keep && k < (net.start[i + 1] as number); k++) keep = cells?.[net.rows[k] as number] === 1;
    if (keep) seen.add(text?.[i] ?? String(i));
  }
  return seen.size;
}

/** The MHC class of every cell from the level its lineage column gives it; `classOf` is the rule of the package. */
export function lineageOf(cat: Cat, n: number, classOf: (label: string) => string): Uint8Array {
  const per = Uint8Array.from(cat.levels, (l) => {
    const c = classOf(l);
    return c === "Class I" ? 1 : c === "Class II" ? 2 : 0;
  });
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = per[cat.codes[i] as number] ?? 0;
  return out;
}

export interface Restricted {
  net: Network;
  /** 1 for a node that has a cell in scope. */
  active: Uint8Array;
  /** The sides that have a cell of the node: 1 for the first, 2 for the second, 3 for both. */
  sides: Uint8Array;
  /** The nodes with a cell in scope. */
  nodes: number;
}

/** Union-find root with halving. */
function root(parent: Int32Array, i: number): number {
  let x = i;
  while (parent[x] !== x) {
    parent[x] = parent[parent[x] as number] as number;
    x = parent[x] as number;
  }
  return x;
}

/**
 * The part of a network a scope has cells in: a node with its in-scope cells as the size, the edges between two such
 * nodes, and the components those edges make. The nodes, their places and the cells they hold are the original arrays.
 */
export function restrict(net: Network, side: Uint8Array): Restricted {
  const count = new Uint32Array(net.n);
  const active = new Uint8Array(net.n);
  const sides = new Uint8Array(net.n);
  let nodes = 0;
  for (let i = 0; i < net.n; i++) {
    for (let k = net.start[i] as number; k < (net.start[i + 1] as number); k++) {
      const s = side[net.rows[k] as number] as number;
      if (s === 0) continue;
      count[i] = (count[i] as number) + 1;
      sides[i] = (sides[i] as number) | s;
    }
    if ((count[i] as number) > 0) {
      active[i] = 1;
      nodes++;
    }
  }
  const kept: number[] = [];
  for (let e = 0; e < net.edges.length; e += 2) {
    const a = net.edges[e] as number;
    const b = net.edges[e + 1] as number;
    if (active[a] === 1 && active[b] === 1) kept.push(a, b);
  }
  const parent = Int32Array.from({ length: net.n }, (_, i) => i);
  for (let e = 0; e < kept.length; e += 2) {
    const a = root(parent, kept[e] as number);
    const b = root(parent, kept[e + 1] as number);
    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
  }
  // components numbered from 0 in the order of their first node
  const number = new Map<number, number>();
  const comp = new Uint32Array(net.n);
  for (let i = 0; i < net.n; i++) {
    const r = root(parent, i);
    let c = number.get(r);
    if (c === undefined) {
      c = number.size;
      number.set(r, c);
    }
    comp[i] = c;
  }
  return { net: { ...net, count, comp, edges: Uint32Array.from(kept), active }, active, sides, nodes };
}
