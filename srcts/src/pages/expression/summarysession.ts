// The three summary charts under the picture (EXP-021 to EXP-023), made when
// they are in view and made again when what they are about changes: the genes,
// the filters, the selection, the column they are grouped by. They read the
// values the picture already holds; the bar chart reads the gene index and
// nothing else unless a filter is on (then the records of its genes).
import { signal } from "@preact/signals";
import type { BarSpec, ViolinSpec } from "@cnx/charts";
import type { ProbeChart } from "@cnx/bridge";
import type { Mask } from "@cnx/derive";
import { levelColors } from "@cnx/derive";
import type { GeneRecord } from "@cnx/protocol";
import type { Selection } from "@cnx/state";
import type { GroupData } from "../projection/data";
import { chartOfVariable } from "./variable";
import type { Variable } from "./variable";
import { assembleViolins, barsOfMeans, meansOverMask, REST_COLOR, SELECTED_COLOR, SELECTED_LEVELS, selectedAgainstRest, topGenes, violinOne } from "./summary";
import type { Made, Series } from "./summary";

export type Part = "bars" | "group" | "selected" | "variable";
const ALL: readonly Part[] = ["bars", "group", "selected", "variable"];
/** What the genes decide: the chart by a variable of the metadata does not depend on them. */
export const GENE_PARTS: readonly Part[] = ["bars", "group", "selected"];

/** What the summary reads of the page. */
export interface SummarySource {
  n: number;
  /** The ramp the picture colours by. */
  ramp: Parameters<typeof barsOfMeans>[1];
  /** The values the picture is made of, a series for each panel (none without a gene). */
  series(): Series[];
  /** The genes the bar chart is about. */
  barGenes(): string[];
  /** The mean of a gene over every cell, from the gene index. */
  indexMean(gene: string): number;
  record(gene: string): Promise<GeneRecord>;
  /** The cells that are drawn (`null`: all) and how many. */
  mask(): Mask | null;
  drawn(): number;
  /** The selected cells that are drawn. */
  selection(): Selection | null;
  group(column: string): Promise<GroupData>;
  /** A column of the metadata, categorical or numeric, for the chart of the selected cells by a variable. */
  variable(column: string): Promise<Variable>;
  /** The colours of the levels of a column: the data set's, or the reader's choice. */
  colors(group: GroupData): readonly string[];
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** After the next frame has been drawn. */
const afterFrame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => setTimeout(resolve, 0));
    else setTimeout(resolve, 0);
  });

/** How long the page is left alone after the last change before the charts are made: the picture is drawn first and a run of changes (genes, filters) makes them once. */
export const SUMMARY_SETTLE_MS = 150;

export class ExpressionSummary {
  readonly bars = signal<Made<BarSpec> | null>(null);
  readonly byGroup = signal<Made<ViolinSpec> | null>(null);
  readonly inSelection = signal<Made<ViolinSpec> | null>(null);
  /** The selected cells by a variable of the metadata (EXP-025). */
  readonly byVariable = signal<Made<BarSpec> | Made<ViolinSpec> | null>(null);
  /** The variable to compare. */
  readonly variableColumn = signal<string | null>(null);
  /** The grouping column of the violins of the levels. */
  readonly column = signal<string | null>(null);
  /** The charts are on screen: nothing is made while they are not. */
  readonly visible = signal(false);
  /** How many are being made now. */
  readonly busy = signal(0);
  readonly error = signal<string | null>(null);
  private readonly dirty = new Set<Part>(ALL);
  private readonly tickets: Record<Part, number> = { bars: 0, group: 0, selected: 0, variable: 0 };
  // Only immutable, unfiltered expression columns. Weak keys do not pin
  // the dense cache. Keep one grouping per column, capped at 16 inserts.
  private panels = new WeakMap<Float32Array, { group: GroupData; colors: readonly string[]; result: ReturnType<typeof violinOne> }>();
  private inserts = 0;
  private disposed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly src: SummarySource,
    /** The grouping columns offered. */
    readonly columns: readonly string[],
    first: string | null,
    /** The variables the chart of the selected cells can be made by: every column of the metadata. */
    readonly variables: readonly string[] = [],
  ) {
    this.column.value = first;
    this.variableColumn.value = first ?? variables[0] ?? null;
  }

  dispose(): void {
    this.disposed = true;
    this.panels = new WeakMap();
    if (this.timer !== null) clearTimeout(this.timer);
    for (const p of ALL) this.tickets[p]++;
  }

  setVisible(on: boolean): void {
    this.visible.value = on;
    if (on) this.schedule();
  }

  setColumn(name: string): void {
    if (name === this.column.value) return;
    this.column.value = name;
    this.refresh(["group"]);
  }

  setVariable(name: string): void {
    if (name === this.variableColumn.value) return;
    this.variableColumn.value = name;
    this.refresh(["variable"]);
  }

  /** What these charts are about changed: they are made again when they are in view. */
  refresh(parts: readonly Part[] = ALL): void {
    for (const p of parts) this.dirty.add(p);
    if (!this.visible.value) return;
    // Give the point layer a frame before a single-gene summary. Keep the
    // debounce for bursts, multi-gene changes, filters and selections.
    if (parts === GENE_PARTS && this.timer === null && this.busy.value === 0) {
      const series = this.src.series();
      const cached = series.length > 0 && this.src.mask() === null && series.every((s) => this.panels.has(s.values));
      this.schedule(cached ? 0 : series.length === 1 ? 32 : SUMMARY_SETTLE_MS);
    } else {
      this.schedule();
    }
  }

  private schedule(delay = SUMMARY_SETTLE_MS): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, delay);
  }

  private flush(): void {
    for (const p of [...this.dirty]) {
      this.dirty.delete(p);
      this.busy.value++;
      void this.make(p)
        .catch((e: unknown) => {
          if (!this.disposed) this.error.value = e instanceof Error ? e.message : String(e);
        })
        .finally(() => this.busy.value--);
    }
  }

  private async make(part: Part): Promise<void> {
    const ticket = ++this.tickets[part];
    const stale = (): boolean => this.disposed || ticket !== this.tickets[part];
    // the picture is drawn before the work starts
    await afterFrame();
    if (stale()) return;
    if (part === "bars") {
      const genes = this.src.barGenes();
      if (genes.length < 2) {
        this.bars.value = null;
        return;
      }
      const mask = this.src.mask();
      const means = mask === null ? genes.map((g) => this.src.indexMean(g)) : meansOverMask(await Promise.all(genes.map((g) => this.src.record(g))), mask, this.src.drawn());
      if (stale()) return;
      this.bars.value = barsOfMeans(topGenes(genes, means), this.src.ramp);
      this.error.value = null;
      return;
    }
    if (part === "variable") {
      const selection = this.src.selection();
      const name = this.variableColumn.value;
      if (selection === null || name === null) {
        this.byVariable.value = null;
        return;
      }
      const v = await this.src.variable(name);
      if (stale()) return;
      this.byVariable.value = chartOfVariable(v, selection, this.src.mask(), this.src.n);
      this.error.value = null;
      return;
    }
    const series = this.src.series();
    const selection = this.src.selection();
    const column = this.column.value;
    if (series.length === 0 || (part === "group" && column === null) || (part === "selected" && selection === null)) {
      (part === "group" ? this.byGroup : this.inSelection).value = null;
      return;
    }
    const mask = this.src.mask();
    let input;
    let id: string;
    if (part === "group") {
      const g = await this.src.group(column as string);
      if (stale()) return;
      input = { group: g.column, levels: g.levels, colors: this.src.colors(g), mask };
      if (mask === null && g.levels.length <= 256) {
        const parts = [];
        for (const s of series) {
          const hit = this.panels.get(s.values);
          const colors = input.colors;
          const reuse = hit && hit.group === g && hit.colors.length === colors.length && hit.colors.every((v, i) => v === colors[i]);
          // Store only the unlabelled, palette-coloured statistics. A repeated
          // gene may be in different channels or occupy several panels.
          const result = reuse ? hit.result : violinOne({ ...s, color: null }, input, false);
          if (!reuse) {
            if (this.inserts === 16) {
              this.panels = new WeakMap();
              this.inserts = 0;
            }
            this.panels.set(s.values, { group: g, colors: colors.slice(), result });
            this.inserts++;
          }
          const title = series.length > 1 ? s.label : undefined;
          parts.push(title === undefined && s.color === null ? result : {
            panel: {
              ...result.panel,
              ...(title === undefined ? {} : { title }),
              ...(s.color === null ? {} : { colors: result.panel.groups.map(() => s.color as string) }),
            },
            probe: { ...result.probe, title: title ?? "" },
          });
          if (!reuse && series.length > 1) {
            await tick();
            if (stale()) return;
          }
        }
        this.byGroup.value = assembleViolins(parts, "by_group");
        this.error.value = null;
        return;
      }
      id = "by_group";
    } else {
      input = { group: selectedAgainstRest(selection as Selection, this.src.n), levels: SELECTED_LEVELS, colors: [SELECTED_COLOR, REST_COLOR], mask };
      id = "in_selection";
    }
    const parts = [];
    for (const s of series) {
      parts.push(violinOne(s, input, series.length > 1));
      await tick();
      if (stale()) return;
    }
    (part === "group" ? this.byGroup : this.inSelection).value = assembleViolins(parts, id);
    this.error.value = null;
  }

  /** The numbers of the charts that are drawn, for the probe. */
  charts(): ProbeChart[] {
    return [this.bars.value, this.byGroup.value, this.inSelection.value, this.byVariable.value].filter((m): m is Made<BarSpec> | Made<ViolinSpec> => m !== null).map((m) => m.probe);
  }
}

/** The colours of the levels of a column: the data set's, unless the reader chose others on the colour page. */
export function colorsFor(group: GroupData, given: readonly (string | null)[] | null | undefined, chosen: readonly string[] | undefined): readonly string[] {
  return chosen === undefined ? group.colors : levelColors(group.levels.length, given ?? null, chosen);
}
