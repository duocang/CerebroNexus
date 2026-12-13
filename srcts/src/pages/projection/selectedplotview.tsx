// "Plot of selected cells" (CP-06): a box under the table, with the variable to compare and the chart.
import type { VNode } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { Chart } from "@cnx/charts";
import type { Mask } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import type { ReadonlySignal } from "@preact/signals";
import type { Selection } from "@cnx/state";
import { Box, Select } from "@cnx/ui";
import { CHART_HOST, useChartStyle } from "../stats/chartstyle";
import type { ColumnReader, TypedColumn } from "./columnreader";
import { selectionPlot } from "./selectedplot";

export const PLOT_TITLE = "Plot of selected cells";
export const PLOT_INFO = "For categorical colours, bars show the groups in the selected cells. For continuous colours, violin/box plots compare selected and unselected cells.";

/** What the box uses of a page's session. */
export interface PlotSession {
  readonly manifest: Manifest;
  readonly reader: ColumnReader;
  readonly effective: ReadonlySignal<Selection | null>;
  readonly shown: ReadonlySignal<number>;
  /** The cells that are drawn, from the last picture; `null` for every cell. */
  drawn?(): Mask | null;
  /** The column the points are coloured by now. */
  colorColumn?(): string | null;
}

/** The columns to compare: the grouping columns first, then the numbers. */
export function plotChoices(m: Manifest): string[] {
  return [...m.meta.filter((c) => c.kind === "categorical"), ...m.meta.filter((c) => c.kind === "numeric")].map((c) => c.name);
}

export function SelectedCellsPlot({ session }: { session: PlotSession }): VNode | null {
  const style = useChartStyle();
  const choices = useMemo(() => plotChoices(session.manifest), [session.manifest]);
  const [picked, setPicked] = useState<string | null>(null);
  const [column, setColumn] = useState<{ name: string; data: TypedColumn | null } | null>(null);
  const sel = session.effective.value;
  void session.shown.value;
  const fallback = session.colorColumn?.() ?? null;
  const name = picked !== null && choices.includes(picked) ? picked : fallback !== null && choices.includes(fallback) ? fallback : (choices[0] ?? null);
  const hidden = sel === null || name === null;
  useEffect(() => {
    if (hidden || name === null) return undefined;
    let live = true;
    void session.reader.typed(name).then(
      (data) => live && setColumn({ name, data }),
      () => live && setColumn({ name, data: null }),
    );
    return () => {
      live = false;
    };
  }, [hidden, name, session.reader]);
  const drawn = session.drawn?.() ?? null;
  const spec = useMemo(() => (sel === null || name === null || column === null || column.name !== name ? null : selectionPlot(column.data, name, sel, drawn)), [sel, name, column, drawn]);
  if (hidden) return null;
  return (
    <Box title={PLOT_TITLE} info={PLOT_INFO}>
      <div class="cnx-seltable-plot">
        <Select label="Variable to compare:" value={name} options={choices.map((c) => ({ value: c, label: c }))} onChange={(c) => setPicked(c)} />
        <div class="cnx-chart-frame">{spec === null ? <p class="cnx-loading">Loading…</p> : <Chart spec={spec} style={style} host={CHART_HOST} filename={`selected_cells_${name}`} empty="No cells to display." />}</div>
      </div>
    </Box>
  );
}
