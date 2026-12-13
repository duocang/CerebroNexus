// Colouring the points of a section by genes (SPT-011, SPT-013, SPT-014): one
// gene by its values, or three genes as the red, green and blue channels. A
// section holds some of the cells, so a gene is read once for the data set and
// only the values of the section's cells are kept. Sections may use different
// feature spaces; each is looked up in its own, by the gene's name.
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import type { GeneIndex, GeneRecord } from "@cnx/protocol";
import type { Coloring } from "@cnx/render";
import { GeneNames } from "../expression/genes";
import { ascendingOrder } from "../expression/values";
import type { SectionData } from "./data";

export type Mode = "groups" | "gene" | "rgb";
export type Channels = [string | null, string | null, string | null];
/** The RGB colouring in one panel (`merged`), or one panel for each channel that has a gene (`split`, SPT-014). */
export type RgbLayout = "merged" | "split";

/** The ramp every continuous colouring uses, as on the Gene expression page. */
export const RAMP = "viridis";

interface Space {
  names: GeneNames;
  index: GeneIndex;
}

/**
 * The values of a gene on the points of a section. The record names the cells
 * that have a value, and the points of a section are cells in ascending order,
 * so the two are walked together; the cells the record leaves out are 0.
 */
export function sectionValues(record: GeneRecord, rows: Uint32Array): Float32Array {
  const out = new Float32Array(rows.length);
  const n = record.rows.length;
  let sorted = true;
  for (let i = 1; i < n; i++) {
    if ((record.rows[i] as number) < (record.rows[i - 1] as number)) {
      sorted = false;
      break;
    }
  }
  const at = sorted ? null : Array.from({ length: n }, (_, i) => i).sort((a, b) => (record.rows[a] as number) - (record.rows[b] as number));
  let p = 0;
  for (let k = 0; k < n; k++) {
    const i = at === null ? k : (at[k] as number);
    const row = record.rows[i] as number;
    while (p < rows.length && (rows[p] as number) < row) p++;
    if (p === rows.length) break;
    if (rows[p] === row) out[p] = record.values[i] as number;
  }
  return out;
}

/** What the genes ask of the page that shows them. */
export interface GeneHooks {
  /** What the points are coloured by changed. */
  changed: () => void;
  /** Draw again with what is known. */
  redraw: () => void;
  failed: (e: unknown) => void;
  /** The page is still there. */
  live: () => boolean;
  /** The sections that are read and in view. */
  inView: () => SectionData[];
}

export class SectionGenes {
  readonly mode = signal<Mode>("groups");
  /** The gene of the "Gene expression" mode, in the spelling of the first space. */
  readonly gene = signal<string | null>(null);
  readonly channels = signal<Channels>([null, null, null]);
  readonly layout = signal<RgbLayout>("merged");
  /** The points with the highest values are drawn last, on top (EXP-017). */
  readonly topFirst = signal(true);
  /** Names that were typed and are not in the data set. */
  readonly missing = signal<string[]>([]);
  /** The genes of the first section's feature space, to choose from. */
  readonly names = signal<GeneNames | null>(null);

  private readonly spaces = new Map<string, Promise<Space>>();
  private readonly loaded = new Map<string, Space>();
  private readonly asked = new Map<string, Promise<void>>();
  private readonly got = new Map<string, Float32Array | null>();
  private readonly orders = new Map<string, Uint32Array>();
  private readonly zeros = new Map<number, Float32Array>();

  /** The genes being read, by section and gene. */
  private readonly fetching = new Set<string>();
  /** The scale of the colour in view, for the colour bar: what it shows and its largest value. */
  readonly bar = signal<{ label: string; max: number } | null>(null);

  constructor(
    private readonly dataset: Dataset,
    /** The feature space the gene box lists. */
    readonly firstSpace: string,
    private readonly hooks: GeneHooks,
  ) {}

  /** The colouring changed: choose again what is drawn. */
  private changed(): void {
    this.hooks.changed();
  }

  fail(e: unknown): void {
    if (this.hooks.live()) this.hooks.failed(e);
  }

  /** The gene of the "Gene expression" mode, by name as typed; `null` takes it away. */
  pickGene(text: string | null): void {
    const g = text === null ? null : this.resolve(text);
    if (text !== null && g === null) return;
    if (text === null) this.missing.value = [];
    this.gene.value = g;
    this.changed();
  }

  /** One of the red, green and blue channels, by name as typed; `null` or empty text takes it away. */
  pickChannel(i: 0 | 1 | 2, text: string | null): void {
    const next: Channels = [...this.channels.value];
    if (text === null || text.trim() === "") {
      next[i] = null;
      this.missing.value = [];
    } else {
      const g = this.resolve(text);
      if (g === null) return;
      next[i] = g;
    }
    this.channels.value = next;
    this.changed();
  }

  setTopFirst(on: boolean): void {
    this.topFirst.value = on;
    this.hooks.redraw();
  }

  /** Reads the genes the colouring needs for the sections in view. */
  readInView(): void {
    const wanted = this.wanted();
    if (wanted.length === 0) return;
    for (const sec of this.hooks.inView()) {
      for (const gene of wanted) {
        const key = `${sec.id}|${gene}`;
        if (this.values(sec, gene) !== undefined || this.fetching.has(key)) continue;
        this.fetching.add(key);
        this.ensure(sec, gene).then(
          () => {
            this.fetching.delete(key);
            if (this.hooks.live()) this.hooks.redraw();
          },
          (e: unknown) => {
            this.fetching.delete(key);
            this.fail(e);
          },
        );
      }
    }
  }

  /** Sets the colour bar from a section in view (the scale is the same for all). */
  mark(sec: SectionData | undefined): void {
    const next = this.barOf(sec);
    const now = this.bar.peek();
    if (next?.label !== now?.label || next?.max !== now?.max) this.bar.value = next;
  }

  private barOf(sec: SectionData | undefined): { label: string; max: number } | null {
    if (sec === undefined) return null;
    if (this.mode.value === "gene" && this.gene.value !== null) return { label: this.gene.value, max: this.max(sec, this.gene.value) };
    return null;
  }

  async open(): Promise<void> {
    if (this.firstSpace === "") return;
    this.names.value = (await this.space(this.firstSpace)).names;
  }

  private space(id: string): Promise<Space> {
    let p = this.spaces.get(id);
    if (p === undefined) {
      p = Promise.all([this.dataset.geneNames(id), this.dataset.geneIndex(id)]).then(([names, index]) => {
        const s = { names: new GeneNames(names), index };
        this.loaded.set(id, s);
        return s;
      });
      this.spaces.set(id, p);
      p.catch(() => this.spaces.delete(id));
    }
    return p;
  }

  /** The genes the mode now colours by. */
  wanted(): string[] {
    if (this.mode.value === "gene") return this.gene.value === null ? [] : [this.gene.value];
    if (this.mode.value === "rgb") return this.channels.value.filter((g): g is string => g !== null);
    return [];
  }

  /** The gene named as typed, in the spelling of the first space; `null` for a name it does not have (which is told in `missing`). */
  resolve(text: string): string | null {
    const names = this.names.value;
    const at = names === null ? -1 : names.find(text);
    if (names === null || at < 0) {
      this.missing.value = text.trim() === "" ? [] : [text.trim()];
      return null;
    }
    this.missing.value = [];
    return names.names[at] as string;
  }

  /** Reads a gene for a section, once. */
  ensure(sec: SectionData, gene: string): Promise<void> {
    const key = `${sec.id}|${gene.toLowerCase()}`;
    let p = this.asked.get(key);
    if (p === undefined && sec.exprId === "") {
      this.got.set(key, null);
      return Promise.resolve();
    }
    if (p === undefined) {
      p = this.space(sec.exprId).then(async (space) => {
        const number = space.names.find(gene);
        if (number < 0) {
          this.got.set(key, null);
          return;
        }
        this.got.set(key, sectionValues(await this.dataset.geneRecord(sec.exprId, number), sec.rows));
      });
      this.asked.set(key, p);
      p.catch(() => this.asked.delete(key));
    }
    return p;
  }

  /** The values of a gene on the points of a section: `undefined` before they are read, `null` when the section's feature space has no such gene. */
  values(sec: SectionData, gene: string): Float32Array | null | undefined {
    return this.got.get(`${sec.id}|${gene.toLowerCase()}`);
  }

  /** The largest value of a gene over the whole feature space, so that sections share a scale. */
  max(sec: SectionData, gene: string): number {
    const space = this.loaded.get(sec.exprId);
    const at = space?.names.find(gene) ?? -1;
    return space === undefined || at < 0 ? 0 : (space.index.max[at] as number);
  }

  private zero(n: number): Float32Array {
    let z = this.zeros.get(n);
    if (z === undefined) {
      z = new Float32Array(n);
      this.zeros.set(n, z);
    }
    return z;
  }

  /** The channels that have their own panel: those with a gene when the layout is split, else none (one panel holds them all). */
  apart(): Array<0 | 1 | 2> {
    if (this.mode.value !== "rgb" || this.layout.value !== "split") return [];
    return ([0, 1, 2] as const).filter((i) => this.channels.value[i] !== null);
  }

  /** How the points of a section are coloured in the gene modes; `null` in the group mode. `channel` is the one channel a split panel shows. */
  coloring(sec: SectionData, plain: string, channel: 0 | 1 | 2 | null = null): Coloring | null {
    if (this.mode.value === "gene") {
      const g = this.gene.value;
      const v = g === null ? null : this.values(sec, g);
      return g === null || v === null || v === undefined ? { kind: "none", color: plain } : { kind: "num", values: v, ramp: RAMP, min: 0, max: this.max(sec, g) };
    }
    if (this.mode.value === "rgb") {
      const chs = this.channels.value;
      if (chs.every((g) => g === null)) return { kind: "none", color: plain };
      const value = (g: string | null, i: number): Float32Array => (g === null || (channel !== null && channel !== i) ? this.zero(sec.n) : (this.values(sec, g) ?? this.zero(sec.n)));
      const max = (g: string | null, i: number): number => (g === null || (channel !== null && channel !== i) ? (channel === null ? 0 : 1) : this.values(sec, g) == null ? 0 : this.max(sec, g));
      return { kind: "rgb", values: [value(chs[0], 0), value(chs[1], 1), value(chs[2], 2)], max: [max(chs[0], 0), max(chs[1], 1), max(chs[2], 2)] };
    }
    return null;
  }

  /** The cells of a section from the lowest value to the highest, when the highest are to lie on top. */
  order(sec: SectionData): Uint32Array | null {
    const g = this.gene.value;
    if (this.mode.value !== "gene" || !this.topFirst.value || g === null) return null;
    const v = this.values(sec, g);
    if (v === null || v === undefined) return null;
    const max = this.max(sec, g);
    const key = `${sec.id}|${g.toLowerCase()}|${max}`;
    let o = this.orders.get(key);
    if (o === undefined) {
      o = ascendingOrder(v, max);
      this.orders.set(key, o);
    }
    return o;
  }
}
