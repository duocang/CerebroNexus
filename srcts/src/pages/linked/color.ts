// What colours the points of the Linked views panels: any column of the
// metadata (a category, or a number on a ramp), one gene, or three genes as
// red, green and blue (LNK-011 to LNK-014, LNK-032). The numbers behind a
// continuous colouring (the values of a column, the range with its two ends
// cut off) are made once and kept; changing the colour range only changes the
// two numbers the renderer is given.
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import type { GeneRecord, Manifest } from "@cnx/protocol";
import type { Coloring } from "@cnx/render";
import { GeneNames } from "../expression/genes";
import { groupNames, initialChoice, loadNumeric } from "../projection/data";
import { gatherFloats } from "../spatial/data";
import { RAMP } from "../spatial/genes";
import type { LinkedSpace } from "./space";
import { asFloats, DEFAULT_CLIP, rangeOfRecord, rangeOfSorted, sortedFinite } from "./range";
import type { Clip, ColourRange } from "./range";

/** Trekker opens with its cluster grouping unless the author selected a colour. */
export function openingGroup(trekker: boolean, authored: string | null | undefined, fallback: string | null, groups: string[]): string | null {
  if (!trekker || (authored && groups.includes(authored))) return fallback;
  return groups.includes("cluster") ? "cluster" : fallback;
}

export function openingChoice(m: Manifest, choices: ColourChoice[]): ReturnType<typeof initialChoice> {
  const { projection, group } = initialChoice(m);
  const groups = choices.filter((c) => c.kind === "group" && !c.disabled).map((c) => c.value);
  return { projection, group: openingGroup(m.trekker !== null && m.trekker !== undefined, m.defaults?.color_by, group, groups) };
}

export const GENE_CHOICE = "__gene__";
export const RGB_CHOICE = "__rgb__";
export const PANELS_CHOICE = "__panels__";

export interface ColourChoice {
  value: string;
  label: string;
  /** What kind of column it is, written after the label. */
  hint: string;
  disabled?: boolean;
  kind: "group" | "category" | "number";
}

/** The columns the colour menu offers: the groups first, then the other categories, then the numbers (LNK-011). */
export function colourChoices(m: Manifest): ColourChoice[] {
  const groups = new Set(groupNames(m));
  const out: ColourChoice[] = [];
  const category = (name: string, kind: "group" | "category"): ColourChoice => {
    const c = m.meta.find((x) => x.name === name);
    const tooMany = c !== undefined && c.kind === "categorical" && c.levels === undefined;
    const n = c !== undefined && c.kind === "categorical" ? c.counts.length : 0;
    return { value: name, label: name, kind, hint: tooMany ? `${n.toLocaleString("en-US")} levels, too many to colour` : kind === "group" ? "group" : "category", ...(tooMany ? { disabled: true } : {}) };
  };
  for (const g of groups) out.push(category(g, "group"));
  for (const c of m.meta) if (c.kind === "categorical" && !groups.has(c.name)) out.push(category(c.name, "category"));
  for (const c of m.meta) if (c.kind === "numeric") out.push({ value: c.name, label: c.name, kind: "number", hint: "continuous" });
  return out;
}

interface NumberColumn {
  floats: Float32Array;
  sorted: Float64Array | null;
}

export class LinkedColour {
  /** The share of the cells cut off each end of a continuous colouring. */
  readonly clip = signal<Clip>(DEFAULT_CLIP);
  private readonly columns = new Map<string, NumberColumn>();
  private readonly gathered = new Map<string, Float32Array>();
  private readonly ranges = new Map<string, ColourRange>();
  private readonly records = new Map<string, GeneRecord>();
  private readonly asked = new Map<string, Promise<void>>();
  private readonly names = new Map<string, Promise<GeneNames>>();

  constructor(
    private readonly dataset: Dataset,
    private readonly manifest: Manifest,
  ) {}

  // ---- a column of numbers ----

  /** Reads a numeric column once. */
  load(column: string): Promise<void> {
    const key = `col|${column}`;
    let p = this.asked.get(key);
    if (p === undefined) {
      p = loadNumeric(this.dataset, this.manifest, column).then((c) => {
        this.columns.set(column, { floats: asFloats(c.values), sorted: null });
      });
      this.asked.set(key, p);
      p.catch(() => this.asked.delete(key));
    }
    return p;
  }

  has(column: string): boolean {
    return this.columns.has(column);
  }

  /** The values of a loaded column for every cell, a missing one as NaN. */
  values(column: string): Float32Array | undefined {
    return this.columns.get(column)?.floats;
  }

  /** The range of a loaded column, with the ends cut off as the clip says. */
  numberRange(column: string): ColourRange | undefined {
    const c = this.columns.get(column);
    if (c === undefined) return undefined;
    const clip = this.clip.value;
    const key = `col|${column}|${clip}`;
    let r = this.ranges.get(key);
    if (r === undefined) {
      c.sorted ??= sortedFinite(c.floats);
      r = rangeOfSorted(c.sorted, clip);
      this.ranges.set(key, r);
    }
    return r;
  }

  /** The column coloured on a space's points; `null` while it is not read. */
  numberColoring(sp: LinkedSpace, column: string): Coloring | null {
    const all = this.values(column);
    const r = this.numberRange(column);
    if (all === undefined || r === undefined) return null;
    const key = `${sp.key}|${column}`;
    let v = this.gathered.get(key);
    if (v === undefined) {
      v = sp.identity ? all : gatherFloats(all, sp.data.rows);
      this.gathered.set(key, v);
    }
    return { kind: "num", values: v, ramp: RAMP, min: r.lo, max: r.hi };
  }

  // ---- a gene ----

  private geneNames(expr: string): Promise<GeneNames> {
    let p = this.names.get(expr);
    if (p === undefined) {
      p = this.dataset.geneNames(expr).then((n) => new GeneNames(n));
      this.names.set(expr, p);
      p.catch(() => this.names.delete(expr));
    }
    return p;
  }

  /** Reads what a gene's range is made of (the cells that have a value), once; a gene the space lacks has none. */
  loadGene(expr: string, gene: string): Promise<void> {
    const key = `gene|${expr}|${gene.toLowerCase()}`;
    let p = this.asked.get(key);
    if (p === undefined) {
      p = (async () => {
        if (expr === "") return;
        const at = (await this.geneNames(expr)).find(gene);
        if (at < 0) return;
        this.records.set(key, await this.dataset.geneRecord(expr, at));
      })();
      this.asked.set(key, p);
      p.catch(() => this.asked.delete(key));
    }
    return p;
  }

  /** The range of a gene over all the cells of the data set, with the ends cut off as the clip says; `undefined` until it is read. */
  geneRange(expr: string, gene: string): ColourRange | undefined {
    const base = `gene|${expr}|${gene.toLowerCase()}`;
    const record = this.records.get(base);
    if (record === undefined) return undefined;
    const clip = this.clip.value;
    const key = `${base}|${clip}`;
    let r = this.ranges.get(key);
    if (r === undefined) {
      r = rangeOfRecord(record, this.manifest.n_cells, clip);
      this.ranges.set(key, r);
    }
    return r;
  }

  /** A gene colouring of the renderer with the range of the clip instead of 0 to the gene's largest value. */
  clipGene(c: Coloring, expr: string, gene: string): Coloring {
    if (c.kind !== "num") return c;
    const r = this.geneRange(expr, gene);
    return r === undefined ? c : { ...c, min: r.lo, max: r.hi };
  }
}
