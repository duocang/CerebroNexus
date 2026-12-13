// "States by group" under the Trajectory picture (TRJ-013, TRJ-015): how the states of the trajectory divide
// among the levels of a grouping variable, as bars, a Sankey or a table. It is the composition of the Groups
// page with the first variable fixed to the state and the cells those of the trajectory.
import type { VNode } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { Chart } from "@cnx/charts";
import type { ChartSpec, ChartStyle } from "@cnx/charts";
import { Select } from "@cnx/ui";
import { Switch } from "@cnx/ui";
import { Box } from "../scatter/box";
import { CHART_HOST, useNearScreen } from "../stats/chartstyle";
import { PagedTable } from "../stats/pagedtable";
import { axisOf, groupingColumns, loadAxis } from "../stats/groups/axes";
import { compositionBar, compositionSankey, crossOf, wideTable } from "../stats/groups/composition";
import type { Axis, Cross, Wide } from "../stats/groups/composition";
import { tableText } from "../stats/groups/groups";
import type { TrajectorySession } from "./session";

export const STATES_INFO = "Compare trajectory states with the selected group using bars or a Sankey plot. Show the table for exact values. Percentages apply to bars and the table; Sankey links show cell counts.";

export interface StatesProps {
  session: TrajectorySession;
  style: ChartStyle;
  palette: Readonly<Record<string, readonly string[]>>;
}

export function StatesBox({ session, style, palette }: StatesProps): VNode {
  const [box, near] = useNearScreen();
  const data = session.current.value;
  const groups = useMemo(() => groupingColumns(session.reader.manifest), [session]);
  const [group, setGroup] = useState<string | null>(groups[0] ?? null);
  const [plot, setPlot] = useState<"bar" | "sankey">("bar");
  const [percent, setPercent] = useState(false);
  const [table, setTable] = useState(false);
  const [second, setSecond] = useState<{ id: string; axis: Axis } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const name = group !== null && groups.includes(group) ? group : (groups[0] ?? null);
  const id = data === null || name === null ? "" : `${data.id}|${name}`;

  useEffect(() => {
    if (!near || data === null || name === null) return;
    let live = true;
    setFailure(null);
    void loadAxis(session.reader, name).then(
      (loaded) => live && setSecond({ id, axis: axisOf(loaded, palette[name]) }),
      (e: unknown) => live && setFailure(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [near, data, name, palette, session, id]);

  const cross: Cross | null = useMemo(() => {
    const states = session.stateColumn();
    if (states === null || second === null || second.id !== id) return null;
    const first: Axis = { name: "state", levels: states.levels, colors: states.colors, naLevel: states.levels.length - 1, column: states.column };
    return crossOf(first, second.axis, states.mask);
  }, [session, data, second, id]);
  const asPercent = percent && plot === "bar";
  const spec: ChartSpec | null = useMemo(() => (cross === null ? null : plot === "sankey" ? compositionSankey(cross) : compositionBar(cross, percent)), [cross, plot, percent]);
  const wide: Wide | null = useMemo(() => (cross === null ? null : wideTable(cross, asPercent)), [cross, asPercent]);

  useEffect(() => {
    session.boxes.value = {
      ...session.boxes.value,
      states: {
        opened: near,
        group: name,
        groups,
        plot: plot === "bar" ? "Bar chart" : "Sankey plot",
        percent: asPercent,
        showTable: table,
        composition: wide === null ? null : { columns: wide.columns, rows: wide.rows.map((r) => ({ level: r.level, total: r.total, values: r.values })) },
        chart: spec === null ? null : spec.kind === "bar" ? { kind: "bar", categories: spec.categories, series: spec.series, values: spec.values.map((v) => Array.from(v)) } : spec.kind === "sankey" ? { kind: "sankey", sources: spec.sources, targets: spec.targets, links: spec.links.map((l) => [l.source, l.target, l.value]) } : null,
        error: failure,
      },
    };
  }, [session, near, name, groups, plot, asPercent, table, wide, spec, failure]);

  return (
    <div ref={box as { current: HTMLDivElement | null }} class="cnx-states">
      <Box title="States by group" info={{ title: "Composition of states by another group", body: <p>{STATES_INFO}</p> }}>
        {groups.length === 0 && <p class="cnx-hint">No grouping variables are available.</p>}
        {groups.length > 0 && (
          <>
            <div class="cnx-controls">
              <Select label="Group to compare to" value={name} options={groups.map((g) => ({ value: g, label: g }))} onChange={setGroup} />
              <Select
                label="Plot type"
                value={plot}
                options={[
                  { value: "bar", label: "Bar chart" },
                  { value: "sankey", label: "Sankey plot" },
                ]}
                onChange={(v) => setPlot(v === "sankey" ? "sankey" : "bar")}
              />
              {plot === "bar" && (
                <Select
                  label="Bars show"
                  value={percent ? "percent" : "count"}
                  options={[
                    { value: "count", label: "Number of cells" },
                    { value: "percent", label: "Percent of cells" },
                  ]}
                  onChange={(v) => setPercent(v === "percent")}
                />
              )}
              <Switch label="Show table" checked={table} onChange={setTable} />
            </div>
            <div class="cnx-chart-frame">
              {failure !== null && (
                <p class="cnx-error" role="alert">
                  {failure}
                </p>
              )}
              {failure === null && spec === null && <p class="cnx-loading">Loading…</p>}
              {failure === null && spec !== null && <Chart spec={spec} style={style} host={CHART_HOST} filename={`states_by_${name ?? "group"}`} empty="No cells to display." />}
            </div>
            {table && wide !== null && <PagedTable columns={wide.columns} rows={tableText(wide, asPercent)} label="States by group table" />}
          </>
        )}
      </Box>
    </div>
  );
}
