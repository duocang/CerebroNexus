// "Expression metrics" under the Trajectory picture (TRJ-014, TRJ-015): a tab for each metric, a violin of it
// for each state of the trajectory. The number of transcripts and of genes always have a tab; the three
// shares (mitochondrial, ribosomal, erythrocyte) only when the data set says which column holds them.
import type { VNode } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { Chart } from "@cnx/charts";
import type { ChartStyle, ViolinPanel, ViolinSpec } from "@cnx/charts";
import { Box } from "../scatter/box";
import type { Manifest } from "@cnx/protocol";
import { CHART_HOST, useNearScreen } from "../stats/chartstyle";
import type { Axis } from "../stats/groups/composition";
import { METRICS, metricPanel } from "../stats/groups/metrics";
import type { MetricSpec } from "../stats/groups/metrics";
import type { TrajectorySession } from "./session";

export const METRICS_INFO = "Compare transcripts (nUMI/nCounts), expressed genes (nGene/nFeature), and mitochondrial, ribosomal or hemoglobin transcript percentages by state.";
/** What a tab says when the data set has no column for it (the old Viewer's sentences). */
export const NO_COLUMN: Readonly<Record<string, string>> = {
  nUMI: "Column with number of transcript per cell not available.",
  nGene: "Column with number of expressed genes per cell not available.",
  mito: "Column with percentage of mitochondrial expression not available.",
  ribo: "Column with percentage of ribosomal expression not available.",
  ery: "Column with percentage of erythrocyte/hemoglobin expression not available.",
};
const missing = (key: string): string => NO_COLUMN[key] ?? "This data set has no such column.";

export type TrajectoryMetricKey = MetricSpec["key"] | "ery";
export interface TrajectoryMetric extends Omit<MetricSpec, "key"> {
  key: TrajectoryMetricKey;
  /** The numeric column that holds it, or `null` when the data set has none. */
  column: string | null;
}

const ERYTHROCYTE: Omit<TrajectoryMetric, "column"> = { key: "ery", title: "Erythrocyte gene expression", yTitle: "Percentage of transcripts", mode: "percent" };

/** The tabs: the first two always, the others when the data set names a numeric column for them. */
export function trajectoryMetrics(m: Manifest): TrajectoryMetric[] {
  const named = m.defaults?.metrics ?? null;
  const numeric = (c: unknown): string | null => (typeof c === "string" && m.meta.some((x) => x.name === c && x.kind === "numeric") ? c : null);
  const out: TrajectoryMetric[] = [];
  for (const spec of [...METRICS, ERYTHROCYTE]) {
    const column = numeric(named === null ? null : (named as Record<string, unknown>)[spec.key]);
    if (column !== null || spec.key === "nUMI" || spec.key === "nGene") out.push({ ...spec, column });
  }
  return out;
}

export interface MetricsProps {
  session: TrajectorySession;
  style: ChartStyle;
}

export function MetricsBox({ session, style }: MetricsProps): VNode {
  const [box, near] = useNearScreen();
  const data = session.current.value;
  const tabs = useMemo(() => trajectoryMetrics(session.reader.manifest), [session]);
  const [tab, setTab] = useState<TrajectoryMetricKey>("nUMI");
  const [panels, setPanels] = useState<Readonly<Record<string, ViolinPanel>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const active = tabs.find((t) => t.key === tab) ?? tabs[0] ?? null;
  const key = data === null || active === null ? null : `${data.id}|${active.key}`;

  useEffect(() => {
    setPanels({});
  }, [data]);

  useEffect(() => {
    if (!near || data === null || active === null || active.column === null || key === null || panels[key] !== undefined) return;
    let live = true;
    void (async () => {
      try {
        const values = (await session.reader.number(active.column as string)).values;
        // let the "Loading…" be drawn before a column of a million cells is sorted
        await new Promise((done) => setTimeout(done, 0));
        const states = session.stateColumn();
        if (states === null) return;
        const axis: Axis = { name: "state", levels: states.levels, colors: states.colors, naLevel: states.levels.length - 1, column: states.column };
        const panel = metricPanel(values, axis, states.mask, active.title);
        if (live) setPanels((p) => ({ ...p, [key]: panel }));
      } catch (e) {
        if (live) setFailure(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [near, data, active, key, panels, session]);

  const panel = key === null ? undefined : panels[key];
  const spec: ViolinSpec | null = panel === undefined || active === null ? null : { kind: "violin", panels: [panel], mode: active.mode, yTitle: active.yTitle };

  useEffect(() => {
    session.boxes.value = {
      ...session.boxes.value,
      metrics: {
        opened: near,
        tabs: tabs.map((t) => ({ metric: t.key, column: t.column, title: t.title })),
        tab: active === null ? null : active.key,
        empty: active !== null && active.column === null ? missing(active.key) : null,
        groups:
          panel === undefined
            ? null
            : panel.groups.map((group, i) => ({ group, n: panel.n[i] as number, mean: panel.mean[i] as number, q1: panel.q1[i] as number, median: panel.median[i] as number, q3: panel.q3[i] as number, min: panel.min[i] as number, max: panel.max[i] as number })),
        error: failure,
      },
    };
  }, [session, near, tabs, active, panel, failure]);

  return (
    <div ref={box as { current: HTMLDivElement | null }} class="cnx-metrics">
      <Box title="Expression metrics" info={{ title: "Number of transcripts", body: <p>{METRICS_INFO}</p> }}>
        <div class="cnx-tabs" role="tablist" aria-label="Expression metrics">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={t.key === active?.key} data-metric={t.key} onClick={() => setTab(t.key)}>
              {t.title}
            </button>
          ))}
        </div>
        <div class="cnx-chart-frame" role="tabpanel">
          {failure !== null && (
            <p class="cnx-error" role="alert">
              {failure}
            </p>
          )}
          {failure === null && active !== null && active.column === null && <p class="cnx-hint">{missing(active.key)}</p>}
          {failure === null && active !== null && active.column !== null && (spec === null ? <p class="cnx-loading">Loading…</p> : <Chart spec={spec} style={style} host={CHART_HOST} filename={`${active.key}_by_state`} empty="No cells to display." />)}
        </div>
      </Box>
    </div>
  );
}
