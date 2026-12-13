// The read-only window for end-to-end tests (spec 11): `window.__cnxProbe`.
// It answers what the page shows, never how it is built, and hands out copies,
// so a test cannot change the page through it.
import { BridgeError } from "./bridge";

export interface RequestRecord {
  /** `array`, `text`, `json`, `packed`, `gene` for the store; `derive` for a derived value. */
  kind: string;
  /** The address fetched, or for `derive` the kind asked for. */
  url: string;
  ok: boolean;
  bytes: number;
  ms: number;
  error?: string;
}

/** A fixed-size record of what was asked for, newest last. */
export class RequestLog {
  private readonly items: RequestRecord[] = [];
  constructor(private readonly capacity = 1000) {}
  add = (record: RequestRecord): void => {
    this.items.push(record);
    if (this.items.length > this.capacity) this.items.splice(0, this.items.length - this.capacity);
  };
  all(): RequestRecord[] {
    return this.items.map((r) => ({ ...r }));
  }
}

/** What a panel is coloured by; `genes` are the genes of an expression colouring (one, or the several averaged, or the three channels in the order R, G, B). */
export type ProbeColorBy = { kind: "category" | "number" | "gene" | "rgb" | "none"; column?: string; genes?: string[] };

export interface ProbePanel {
  index: number;
  id: string;
  /** `projection:<id>`, `section:<id>`, `traj:<method>/<name>`, `clonal:<receptor>`, `network:<chain>` or `trekker`. */
  space: string;
  /** Everything the panel needs has arrived and been drawn. */
  loaded: boolean;
  state: "loading" | "ready" | "empty" | "error";
  /** Why the panel is empty or failed. */
  reason?: string;
  /** Points the panel has. */
  nPoints: number;
  /** Points drawn: after hidden levels, filters and the share of cells shown. */
  nVisible: number;
  /** Selected points among those drawn. */
  nSelected: number;
  /** Times the panel was drawn; only grows. */
  drawCount: number;
  colorBy: ProbeColorBy;
  /** What the panel is named, for a panel that is one of several (the gene or the channel). */
  label?: string;
  /** The ramp and the range of a continuous colouring; `clip` is the share of cells cut from each end of the range (0 for the whole range). */
  color?: { ramp: string; range: [number, number]; clip?: number };
  /** The part of the data the panel shows; a 3D panel has `rot` (yaw, pitch in degrees). */
  camera: { x0: number; x1: number; y0: number; y1: number; rot?: [number, number] };
  /** The picture behind the points of a section: which one, and what the user changed about it. */
  image?: { id: string; level: number; transform: { opacity: number; dx: number; dy: number; sx: number; sy: number; rot: number; flipX: boolean; flipY: boolean } };
  /** The panel is a section of the data set (its id), as opposed to a projection. */
  section?: string;
  /** What is laid over the points (docs/rebuild/contracts.md, SP-05 coverage). */
  overlays?: ProbeOverlays;
  /** The lines laid over the points of a panel that is not a section (the edges of a trajectory, the links of a network). */
  lines?: { segments: number };
}

/** The cell outlines and molecule points of a section's panel. */
export interface ProbeOverlays {
  /** The rows marked in this panel because the pointer is on them in another panel (LNK-033). */
  highlight?: number[];
  /** The group outlines drawn (SPT-016): the levels that have an outline. */
  hulls?: number;
  /** The group names written on the panel (SPT-017). */
  labels?: string[];
  boundaries: {
    /** The section has outlines in its manifest. */
    available: boolean;
    /** The switch is on. */
    on: boolean;
    /** Polygons and vertices drawn: those of the cells that are drawn. */
    polygons: number;
    vertices: number;
  };
  molecules: {
    available: boolean;
    /** The switch is on. */
    on: boolean;
    /** The chosen genes that the section has, in the spelling of its dictionary. */
    genes: string[];
    /** Points drawn. */
    points: number;
    /** What the section holds is a sample of all its molecules. */
    truncated: boolean;
  };
}

export interface ProbeLegend {
  panel: number;
  items: Array<{ label: string; color: string; count: number; hidden: boolean }>;
  /** The colour bar of a continuous colouring: what it shows, its two ends, and whether the ends cut off part of the values (shown as "<=" and ">="). */
  bar?: { label: string; ramp: string; min: number; max: number; clipped: boolean };
}

export interface ProbeSelection {
  /** Cells selected. */
  n: number;
  /** The rows, ascending. */
  rows: number[];
  /** Those of them that are drawn: not hidden or filtered away. */
  visibleN: number;
  /** Where the selection was made: the name of the panel, or "Clonotype table". */
  source?: string | null;
}

/** The composition card under a selection: cells selected and drawn, by level, biggest first. */
export interface ProbeSummary {
  total: number;
  composition: Array<{ level: string; count: number }>;
  /** The clones of the selection, most selected cells first (the Clonal UMAP; CLN-C-07). */
  clonotypes?: Array<{ rank: number; clone: string; selected: number; size: number }>;
  /** Linked views: for each panel, how many of the selected cells it can draw (LNK-043). */
  coverage?: number[];
}

/** A filter as the page holds it: the levels a categorical one keeps (as labels), the bounds of a numeric one (`null` is open). */
export type ProbeFilter =
  | { kind: "categorical"; column: string; levels: string[] }
  | { kind: "numeric"; column: string; min: number | null; max: number | null };

export interface ProbeFilters {
  /** Column name to the labels of the levels that are hidden. */
  hidden: Record<string, string[]>;
  /** The filters in force, in the order they were added. */
  active: ProbeFilter[];
  /** Share of the cells shown, 0 to 100. */
  pct: number;
}

/** The card of a cell (PRJ-111 to PRJ-113): `values` is the colour column's, `details` the whole record once it is open. */
export interface ProbeCard {
  stage: "none" | "hover" | "pinned" | "detail";
  row: number;
  /** The barcode, once the names are here. */
  title: string | null;
  values: Record<string, string>;
  details: Record<string, string> | null;
}

/** A PNG the page made (PRJ-133), with its size and what it says. */
export interface ProbePngExport {
  kind: "png";
  file: string;
  width: number;
  height: number;
  legend: { title: string; items: Array<{ label: string; color: string; count: number; hidden: boolean }> } | null;
  note: string | null;
  /** The names written over the points (the group names of the Spatial page). */
  labels?: string[];
  /** The name and the ends of the colour scale of every panel (the Gene expression page). */
  keys?: Array<{ label: string; min: string | null; max: string | null }>;
}

/** A table file R made of the selected cells (PRJ-006): where it is, how many rows and which columns it was asked for. */
export interface ProbeFileExport {
  kind: "csv" | "xlsx";
  file: string;
  url: string;
  nRows: number;
  columns: string[];
}

/** A view the page saved as JSON (L-03): the text as it was written. */
export interface ProbeJsonExport {
  kind: "json";
  file: string;
  json: string;
}

/** A link the page made for the view (L-04): the address, and whether the selection is in it. */
export interface ProbeLinkExport {
  kind: "link";
  url: string;
  withSelection: boolean;
  /** What the page told the reader about the selection when it was left out, or `null`. */
  note: string | null;
}

/** The last file the page made. */
export type ProbeExport = ProbePngExport | ProbeFileExport | ProbeJsonExport | ProbeLinkExport;

/** The table of the selected cells (PRJ-006): the rows are the selected cells that are drawn. */
export interface ProbeTable {
  open: boolean;
  nRows: number;
  /** The chosen columns; `@cell` stands for the barcodes. */
  columns: string[];
  /** Some column asked for is still being read; the cells of it show nothing yet. */
  loading: boolean;
  error: string | null;
}

/** One panel of a chart as numbers: the names along the axis and, per statistic, one value for each (a bar's height; a violin's `n`, `mean`, `median`, `q1`, `q3`, `pct`). */
export interface ProbeChartPanel {
  title: string;
  categories: string[];
  stats: Record<string, number[]>;
}

/** A summary chart under the picture: what it was made of, not how it was drawn (EXP-C-14). */
export interface ProbeChart {
  id: string;
  kind: "bar" | "violin";
  panels: ProbeChartPanel[];
  /** Said where there is nothing to draw. */
  empty: string | null;
}

/** What the probe says about the drawing: whether the page has WebGL2, and else the Canvas 2D renderer draws (CT-21). */
export interface ProbeGpu {
  webgl2: boolean;
  software: boolean;
  /** The drawing code in use; absent on a page that draws nothing. */
  backend?: "webgl2" | "canvas2d";
  /** Panels that left points out at their last frame (Canvas 2D only). */
  capped?: number;
}

/** What the open page tells the probe about itself. */
export interface PageReport {
  page: string;
  panels(): ProbePanel[];
  legend(): ProbeLegend[];
  selection(): ProbeSelection;
  filters(): ProbeFilters;
  statusLine(): { shown: number; total: number } | null;
  errors(): string[];
  gpu(): ProbeGpu;
  coords(panel: number, rows: readonly number[]): number[][];
  /** The rows a panel draws, ascending. */
  drawnRows(panel: number): number[];
  summary(): ProbeSummary;
  card(): ProbeCard;
  lastExport(): ProbeExport | null;
  table(): ProbeTable;
  tableCells(rows: readonly number[]): string[][];
  /** The colour (`#rrggbb`) the panel draws for each of these rows. */
  colorOf(panel: number, rows: readonly number[]): string[];
  /** The first `k` rows of the order the panel draws its points in. */
  drawOrder(panel: number, k: number): number[];
  /** The values of the controls of the page. */
  controls(): Record<string, unknown>;
  /** The summary charts of the page, when it has any. */
  charts?(): ProbeChart[];
  /** What a statistics page shows, as plain numbers and texts (a statistics page has no panels). */
  stats?(): Record<string, unknown>;
}

/** What the page tells the probe; the probe asks again at every call. */
export interface ProbeSource {
  fingerprint(): string | null;
  panels(): readonly ProbePanel[];
  selectedRows(): ArrayLike<number>;
  legend(): readonly ProbeLegend[];
  requests(): readonly RequestRecord[];
  /** The page that is open. */
  page?(): string | null;
  selection?(): ProbeSelection;
  filters?(): ProbeFilters;
  /** What the page says about the cells it shows. */
  statusLine?(): { shown: number; total: number } | null;
  errors?(): readonly string[];
  gpu?(): ProbeGpu;
  /** The uploaded coordinates of these rows in a panel (`x, y` or `x, y, z` each). */
  coords?(panel: number, rows: readonly number[]): number[][];
  drawnRows?(panel: number): number[];
  summary?(): ProbeSummary;
  card?(): ProbeCard;
  lastExport?(): ProbeExport | null;
  table?(): ProbeTable;
  tableCells?(rows: readonly number[]): string[][];
  colorOf?(panel: number, rows: readonly number[]): string[];
  drawOrder?(panel: number, k: number): number[];
  controls?(): Record<string, unknown>;
  charts?(): ProbeChart[];
  stats?(): Record<string, unknown>;
}

export interface Probe {
  readonly version: 1;
  fingerprint(): string | null;
  panels(): ProbePanel[];
  selectedRows(): number[];
  legend(): ProbeLegend[];
  requests(): RequestRecord[];
  page(): string | null;
  selection(): ProbeSelection;
  filters(): ProbeFilters;
  statusLine(): { shown: number; total: number } | null;
  errors(): string[];
  gpu(): ProbeGpu;
  coords(panel: number, rows: readonly number[]): number[][];
  drawnRows(panel: number): number[];
  summary(): ProbeSummary;
  card(): ProbeCard;
  lastExport(): ProbeExport | null;
  table(): ProbeTable;
  colorOf(panel: number, rows: readonly number[]): string[];
  drawOrder(panel: number, k: number): number[];
  controls(): Record<string, unknown>;
  charts(): ProbeChart[];
  /** What the open statistics page shows (spec 7.3): its numbers, its choices and its notices; `{}` on a page that has none. */
  stats(): Record<string, unknown>;
  /** The text of the cells of these rows of the table, a list of the chosen columns each. */
  tableCells(rows: readonly number[]): string[][];
}

const copy = <T>(v: T): T => structuredClone(v);

/** Makes the probe and puts it on `target` as `__cnxProbe`, fixed there: it cannot be replaced, changed or removed. */
export function installProbe(source: ProbeSource, target: object = globalThis): Probe {
  if (Object.prototype.hasOwnProperty.call(target, "__cnxProbe")) throw new BridgeError("the probe is already installed");
  const probe: Probe = Object.freeze({
    version: 1 as const,
    fingerprint: () => source.fingerprint(),
    panels: () => copy([...source.panels()]),
    selectedRows: () => Array.from(source.selectedRows()),
    legend: () => copy([...source.legend()]),
    requests: () => copy([...source.requests()]),
    page: () => source.page?.() ?? null,
    selection: () => copy(source.selection?.() ?? { n: 0, rows: [], visibleN: 0 }),
    filters: () => copy(source.filters?.() ?? { hidden: {}, active: [], pct: 100 }),
    statusLine: () => copy(source.statusLine?.() ?? null),
    errors: () => [...(source.errors?.() ?? [])],
    gpu: () => copy(source.gpu?.() ?? { webgl2: false, software: false }),
    coords: (panel: number, rows: readonly number[]) => copy(source.coords?.(panel, rows) ?? []),
    drawnRows: (panel: number) => [...(source.drawnRows?.(panel) ?? [])],
    summary: () => copy(source.summary?.() ?? { total: 0, composition: [] }),
    card: () => copy(source.card?.() ?? { stage: "none" as const, row: -1, title: null, values: {}, details: null }),
    lastExport: () => copy(source.lastExport?.() ?? null),
    table: () => copy(source.table?.() ?? { open: false, nRows: 0, columns: [], loading: false, error: null }),
    tableCells: (rows: readonly number[]) => copy(source.tableCells?.(rows) ?? []),
    colorOf: (panel: number, rows: readonly number[]) => copy(source.colorOf?.(panel, rows) ?? []),
    drawOrder: (panel: number, k: number) => [...(source.drawOrder?.(panel, k) ?? [])],
    controls: () => copy(source.controls?.() ?? {}),
    charts: () => copy(source.charts?.() ?? []),
    stats: () => copy(source.stats?.() ?? {}),
  });
  Object.defineProperty(target, "__cnxProbe", { value: probe, writable: false, configurable: false, enumerable: true });
  return probe;
}
