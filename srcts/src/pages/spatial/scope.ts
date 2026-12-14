// Which part of a section the single view shows (SPT-007 to SPT-009): the cells of one sample, of one ROI or of
// each ROI apart, and the panels a column splits them into. The sample and ROI columns are the ones the manifest
// declares (`spatial.sample_column`, `spatial.roi_column`); a column is read once, when the page opens or when it is
// first chosen to split by.
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import { groupNames, loadGroup } from "../projection/data";
import type { GroupData } from "../projection/data";
import type { SectionData } from "./data";
import { extentOf, fitted, levelsPresent, narrow, viewKey } from "./views";
import type { ViewDef } from "./views";

export interface Level {
  code: number;
  name: string;
}

/** The ROI choice: every cell in one panel, each ROI in a panel of its own, or one ROI. */
export type RoiChoice = "all" | "separate" | number;

/** The `roi` of a view that keeps the cells of every ROI, but is a ROI view all the same: it shows the pictures made for no ROI in particular. */
export const ALL_ROIS = -1;

/** A column with 2 to this many levels may split a panel (PRJ-125). */
export const MOST_SPLIT_LEVELS = 500;

const present = (g: GroupData, codes: number[]): Level[] => codes.filter((c) => c !== g.naLevel).map((c) => ({ code: c, name: g.levels[c] as string }));

export class SectionScope {
  readonly sampleColumn: string | null;
  readonly roiColumn: string | null;
  /** The samples of the data set that have cells, when it has more than one. */
  readonly samples = signal<Level[]>([]);
  /** The sample shown (a level code), or `null` when every cell is (one sample, or none declared). */
  readonly sample = signal<number | null>(null);
  readonly roi = signal<RoiChoice>("all");
  /** The ROIs of the section and sample in view. */
  readonly rois = signal<Level[]>([]);
  /** The column the single view is split by, or `null`. */
  readonly splitColumn = signal<string | null>(null);
  /** The columns that may split the single view. */
  readonly splitChoices: string[];

  private readonly data = new Map<string, GroupData>();
  private readonly asked = new Map<string, Promise<void>>();

  constructor(
    private readonly dataset: Dataset,
    private readonly manifest: Manifest,
    private readonly onChange: () => void,
    private readonly onFail: (e: unknown) => void,
  ) {
    this.sampleColumn = manifest.spatial?.sample_column ?? null;
    this.roiColumn = manifest.spatial?.roi_column ?? null;
    const groups = new Set(groupNames(manifest));
    const choices = manifest.meta.filter((c) => c.kind === "categorical" && c.levels !== undefined && c.levels.length >= 2 && c.levels.length <= MOST_SPLIT_LEVELS && c.name !== this.sampleColumn).map((c) => c.name);
    this.splitChoices = [...choices.filter((c) => groups.has(c)), ...choices.filter((c) => !groups.has(c))];
  }

  /** The data of a column, once it is read. */
  group(name: string | null): GroupData | undefined {
    return name === null ? undefined : this.data.get(name);
  }

  /** Reads a column's codes, once. */
  ensure(name: string): Promise<void> {
    let p = this.asked.get(name);
    if (p === undefined) {
      p = loadGroup(this.dataset, this.manifest, name).then((g) => {
        this.data.set(name, g);
      });
      this.asked.set(name, p);
      p.catch(() => this.asked.delete(name));
    }
    return p;
  }

  /** Reads the sample and ROI columns and works out the samples: the first is shown when there are several. */
  async open(): Promise<void> {
    const names = [this.sampleColumn, this.roiColumn].filter((c): c is string => c !== null && this.manifest.meta.some((m) => m.name === c && m.kind === "categorical"));
    await Promise.all(names.map((n) => this.ensure(n)));
    const g = this.group(this.sampleColumn);
    if (g === undefined) return;
    const count = new Uint8Array(g.levels.length);
    const codes = g.column.codes;
    for (let i = 0; i < codes.length; i++) count[codes[i] as number] = 1;
    const all = present(g, Array.from(count.keys()).filter((c) => count[c] === 1));
    this.samples.value = all.length > 1 ? all : [];
    this.sample.value = all.length > 1 ? (all[0] as Level).code : null;
  }

  /** The name of a sample or ROI level, for a label. */
  levelName(column: string | null, code: number): string {
    return this.group(column)?.levels[code] ?? String(code);
  }

  /** The ROI whose presets a view takes: its own when it is of one ROI, or the only one its section has (SPT-019). */
  presetRoi(view: ViewDef, single: boolean): string | null {
    if (this.roiColumn === null) return null;
    if (view.roi !== null && view.roi >= 0) return this.levelName(this.roiColumn, view.roi);
    const only = this.rois.value;
    return view.roi === null && single && only.length === 1 ? (only[0] as Level).name : null;
  }

  /** What a view keeps of its section, as the column and level names the Moran's I is asked with. */
  only(view: ViewDef): Array<{ column: string; level: string }> {
    const out: Array<{ column: string; level: string }> = [];
    if (view.sample !== null && this.sampleColumn !== null) out.push({ column: this.sampleColumn, level: this.levelName(this.sampleColumn, view.sample) });
    if (view.roi !== null && view.roi >= 0 && this.roiColumn !== null) out.push({ column: this.roiColumn, level: this.levelName(this.roiColumn, view.roi) });
    if (view.split !== null) out.push({ column: view.split.column, level: this.levelName(view.split.column, view.split.level) });
    return out;
  }

  /** Whether a section has cells of a sample. */
  hasSample(sec: SectionData, sample: number): boolean {
    const g = this.group(this.sampleColumn);
    return g !== undefined && levelsPresent(g.column.codes, sec.rows, g.levels.length).includes(sample);
  }

  /** The ROIs of a section among the cells of a sample, and the choice that goes with them when it is not valid any more. */
  setRois(sec: SectionData | undefined, reset: boolean): void {
    const g = this.group(this.roiColumn);
    const sample = this.sample.value;
    const s = this.group(this.sampleColumn);
    let rois: Level[] = [];
    if (g !== undefined && sec !== undefined) {
      const keep = sample !== null && s !== undefined ? (i: number): boolean => s.column.codes[sec.rows[i] as number] === sample : null;
      rois = present(g, levelsPresent(g.column.codes, sec.rows, g.levels.length, keep));
    }
    this.rois.value = rois;
    const now = this.roi.peek();
    const valid = now === "all" || (now === "separate" && rois.length > 1) || (typeof now === "number" && rois.some((r) => r.code === now));
    if (reset || !valid) this.roi.value = rois.length === 0 ? "all" : rois.length === 1 ? (rois[0] as Level).code : "separate";
  }

  /** The views of one section as the single view shows them. Without the section's cells the whole section is the one view. */
  views(section: string, base: SectionData | undefined): ViewDef[] {
    const sg = this.group(this.sampleColumn);
    const rg = this.group(this.roiColumn);
    const chosen = this.sample.value;
    // a sample that holds every cell of the section, and a ROI that is the section's only one, cut nothing: the view stays the whole section
    const sample = chosen !== null && base !== undefined && sg !== undefined && levelsPresent(sg.column.codes, base.rows, sg.levels.length).length === 1 ? null : chosen;
    const roi = this.rois.value.length === 1 && typeof this.roi.value === "number" ? "all" : this.roi.value;
    const split = this.splitColumn.value;
    const xg = this.group(split);
    const one = (r: number | null, level: number | null, label: string | null): ViewDef => {
      const def: ViewDef = { key: "", section, sample, roi: r, split: split === null || level === null ? null : { column: split, level }, label };
      return { ...def, key: viewKey(def) };
    };
    const rois = this.rois.value;
    const roiParts: Array<number | null> = rg === undefined || rois.length === 0 ? [null] : roi === "all" ? [this.rois.value.length === 1 ? null : ALL_ROIS] : roi === "separate" ? rois.map((r) => r.code) : [roi];
    const out: ViewDef[] = [];
    for (const r of roiParts) {
      const name = r !== null && r >= 0 && roi === "separate" ? this.levelName(this.roiColumn, r) : null;
      if (xg === undefined || base === undefined) {
        out.push(one(r, null, name));
        continue;
      }
      const keep = (i: number): boolean => (sample === null || sg === undefined || sg.column.codes[base.rows[i] as number] === sample) && (r === null || r < 0 || rg === undefined || rg.column.codes[base.rows[i] as number] === r);
      for (const c of present(xg, levelsPresent(xg.column.codes, base.rows, xg.levels.length, keep))) out.push(one(r, c.code, name === null ? c.name : `${name} · ${c.name}`));
    }
    return out;
  }

  /**
   * The part of `base` a view keeps. A sample alone keeps the section's own extent, so its picture still fits; a ROI
   * (and a split inside one) fits the cells it keeps.
   */
  cut(base: SectionData, def: ViewDef, pictures: (roi: number | null, middle: [number, number] | null) => SectionData["pictures"]): SectionData {
    if (def.sample === null && def.roi === null && def.split === null) return base;
    const sg = this.group(this.sampleColumn);
    const rg = this.group(this.roiColumn);
    const xg = this.group(def.split?.column ?? null);
    const keep = new Uint8Array(base.n);
    const scoped = new Uint8Array(base.n);
    for (let i = 0; i < base.n; i++) {
      const row = base.rows[i] as number;
      const inScope = (def.sample === null || sg === undefined || sg.column.codes[row] === def.sample) && (def.roi === null || def.roi < 0 || rg === undefined || rg.column.codes[row] === def.roi);
      scoped[i] = inScope ? 1 : 0;
      keep[i] = inScope && (def.split === null || xg === undefined || xg.column.codes[row] === def.split.level) ? 1 : 0;
    }
    // a ROI is fitted to its own cells, and its picture is the one whose box holds their middle
    const around = def.roi === null || def.roi < 0 ? null : extentOf(base.xy, scoped);
    const middle: [number, number] | null = around === null ? null : [(around[0][0] + around[0][1]) / 2, (around[1][0] + around[1][1]) / 2];
    return narrow(base, def, keep, fitted(around), pictures(def.roi, middle));
  }

  /** What the Sample and ROI controls tell the page changed. */
  changed(): void {
    this.onChange();
  }

  fail(e: unknown): void {
    this.onFail(e);
  }
}
