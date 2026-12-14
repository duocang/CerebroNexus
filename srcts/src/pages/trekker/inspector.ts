// The cell inspector of the Trekker insights (TRK-012): what the data set knows of one nucleus, from the files the page
// has or reads from the data set, and no request to R. The insights region and its tabs are also kept here.
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { ColumnReader } from "../projection/columnreader";
import type { TrekkerData } from "./data";
import type { CloneRow, Neighbourhood } from "./neighbours";

export type InsightTab = "cell" | "qc" | "moran";

export interface InspectorRecord {
  /** The cell of the data set. */
  row: number;
  /** The category the nuclei are coloured by, or "Cell". */
  title: string;
  barcode: string;
  tissue: [number, number];
  umap: [number, number];
  /** The two places as the old card writes them, "x,  y": on the tissue, then on the UMAP. */
  position: [string, string];
  /** What the data set says of how well the place is known. */
  positioning: Array<[string, string]>;
  /** The address of the picture that backs the place; `null` for a nucleus without one. */
  evidence: string | null;
  /** Every metadata column of the cell. */
  meta: Array<[string, string]>;
  /** The nuclei around it by type, within the page's radius. */
  neighbourhood: Neighbourhood | null;
  /** The clone of each receptor the data set has that the cell belongs to; empty for a data set without a receptor. */
  clones: CloneRow[];
}

/** The old card's number: whole above a thousand, then one, two or three places. */
export function fmtVal(v: number): string {
  if (Number.isNaN(v)) return "—";
  const a = Math.abs(v);
  if (a >= 1000) return Math.round(v).toLocaleString("en-US");
  if (a >= 10) return v.toFixed(1);
  if (a >= 1) return v.toFixed(2);
  return v.toFixed(3);
}

/** The numbers of a nucleus's placement after the fields, as the old card names them, in the order shown. */
const CONF_ROWS: ReadonlyArray<{ key: string; label: string; show: (v: number) => string }> = [
  { key: "prop_noise", label: "bead noise", show: (v) => `${Math.round(v * 100)}%` },
  { key: "sb_total", label: "spatial barcodes", show: (v) => Math.round(v).toLocaleString("en-US") },
  // not on the old card, which kept it in the bundle only
  { key: "sb_umi_top", label: "UMIs in the top bead cluster", show: (v) => Math.round(v).toLocaleString("en-US") },
];

export class Inspector {
  /** The insights region is open (it starts closed). */
  readonly open = signal(false);
  readonly tab = signal<InsightTab>("cell");
  readonly record = signal<InspectorRecord | null>(null);
  private latest = 0;
  /** A click asked for the region to open and the nucleus is not shown yet; a refresh that overtakes the click must still open it. */
  private opening = false;

  constructor(
    private readonly dataset: Dataset,
    private readonly manifest: Manifest,
    private readonly reader: ColumnReader,
    private readonly data: () => TrekkerData | null,
    private readonly conf: () => Record<string, ArrayLike<number>>,
    private readonly fields: () => Promise<Array<{ label: string; values: Float32Array }>>,
    private readonly titleOf: () => ((i: number) => string) | null,
    private readonly around: (i: number) => Neighbourhood | null = () => null,
    private readonly clonesOf: (row: number) => Promise<CloneRow[]> = () => Promise.resolve([]),
  ) {}

  private shown: { row: number; i: number; evidence: { path: string } | null } | null = null;

  /** Shows the same nucleus again, for a radius that changed. */
  async refresh(): Promise<void> {
    if (this.shown !== null) await this.show(this.shown.row, this.shown.i, this.shown.evidence, false);
  }

  openTab(tab: InsightTab): void {
    this.tab.value = tab;
    this.open.value = true;
  }

  toggle(): void {
    this.open.value = !this.open.value;
  }

  /** Shows nucleus `i`, which is the cell `row` of the data set, and `evidence` is its picture when it has one. */
  async show(row: number, i: number, evidence: { path: string } | null, open = true): Promise<void> {
    const d = this.data();
    if (d === null) return;
    const ticket = ++this.latest;
    if (open) this.opening = true;
    this.shown = { row, i, evidence };
    const [names, fields, meta, clones] = await Promise.all([this.dataset.cellNames(), this.fields(), Promise.all(this.manifest.meta.map((c) => this.reader.value(c.name, row))), this.clonesOf(row)]);
    if (ticket !== this.latest) return;
    const conf = this.conf();
    const positioning: Array<[string, string]> = fields.map((f): [string, string] => {
      const v = f.values[i] as number;
      return [f.label, Number.isNaN(v) ? "" : fmtVal(v)];
    });
    for (const c of CONF_ROWS) {
      const v = conf[c.key]?.[i];
      if (v !== undefined) positioning.push([c.label, c.show(v)]);
    }
    if (this.manifest.trekker?.evidence?.length) positioning.push(["positioning evidence", evidence === null ? "none" : "recorded"]);
    const title = this.titleOf();
    this.record.value = {
      row,
      title: title === null ? "Cell" : title(i),
      barcode: names[row] ?? String(row),
      tissue: [d.xy[i * 2] as number, d.xy[i * 2 + 1] as number],
      umap: [d.umap[i * 2] as number, d.umap[i * 2 + 1] as number],
      position: [`${fmtVal(d.xy[i * 2] as number)},  ${fmtVal(d.xy[i * 2 + 1] as number)}`, `${fmtVal(d.umap[i * 2] as number)},  ${fmtVal(d.umap[i * 2 + 1] as number)}`],
      positioning,
      evidence: evidence === null ? null : this.dataset.url(evidence),
      meta: this.manifest.meta.map((c, k): [string, string] => [c.name, meta[k] as string]),
      neighbourhood: this.around(i),
      clones,
    };
    if (this.opening) {
      this.opening = false;
      this.openTab("cell");
    }
  }

  clear(): void {
    this.latest++;
    this.opening = false;
    this.shown = null;
    this.record.value = null;
  }

  /** What the probe sees of the inspector. */
  report(): Record<string, unknown> | null {
    const r = this.record.value;
    return r === null ? null : { row: r.row, title: r.title, barcode: r.barcode, tissue: r.tissue, umap: r.umap, positioning: Object.fromEntries(r.positioning), evidence: r.evidence !== null, meta: Object.fromEntries(r.meta), neighbourhood: r.neighbourhood, clones: r.clones };
  }
}
