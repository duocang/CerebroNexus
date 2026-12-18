// The "Expression metrics" box of the Groups page (GRP-012 to GRP-015): one tab
// for each metric the data set has, a violin for each level of the grouping
// column. Nothing is read until the box is near the screen.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Chart } from "@cnx/charts";
import type { ChartStyle, ViolinPanel, ViolinSpec } from "@cnx/charts";
import type { Dataset } from "@cnx/dataset";
import { Box, LoadingCard } from "@cnx/ui";
import type { ColumnReader } from "../../projection/columnreader";
import { CHART_HOST, useNearScreen } from "../chartstyle";
import { axisOf } from "./axes";
import type { LoadedAxis } from "./axes";
import { availableMetrics, metricPanel } from "./metrics";
import type { MetricColumn } from "./metrics";

export const METRICS_INFO = "Compare transcripts (nUMI/nCounts), expressed genes (nGene/nFeature), and mitochondrial or ribosomal transcript percentages by group.";
/** The explanation covers every tab of the box. */
export const METRICS_INFO_TITLE = "Expression metrics";
export const NO_METRICS = "Expression metric columns are not available for this data set.";

/** What the probe says of the box. */
export interface MetricsReport {
  /** The box has been near the screen, so its columns are being read. */
  opened: boolean;
  tabs: Array<{ metric: string; column: string; title: string }>;
  tab: string | null;
  empty: string | null;
  groups: Array<{ group: string; n: number; mean: number; q1: number; median: number; q3: number; lowerFence: number; upperFence: number; min: number; max: number; approximate: boolean }> | null;
}

export interface MetricsBoxProps {
  dataset: Dataset;
  reader: { current: ColumnReader | null };
  groups: readonly string[];
  /** The grouping column the violins are made by. */
  group: LoadedAxis | null;
  palette: Readonly<Record<string, readonly string[]>>;
  style: ChartStyle;
  onReport: (r: MetricsReport) => void;
}

const rowsOf = (p: ViolinPanel): NonNullable<MetricsReport["groups"]> =>
  p.groups.map((group, i) => ({
    group,
    n: p.n[i] as number,
    mean: p.mean[i] as number,
    q1: p.q1[i] as number,
    median: p.median[i] as number,
    q3: p.q3[i] as number,
    lowerFence: p.lowerFence[i] as number,
    upperFence: p.upperFence[i] as number,
    min: p.min[i] as number,
    max: p.max[i] as number,
    approximate: p.approximate[i] === true,
  }));

/** The violins painted in the colours of the levels they are of. */
function painted(panel: ViolinPanel, colors: readonly string[], levels: readonly string[]): ViolinPanel {
  const at = new Map(levels.map((l, i) => [l, i]));
  return { ...panel, colors: panel.groups.map((g) => colors[at.get(g) ?? -1] ?? "") };
}

// Only derived numbers and shapes survive navigation. Dataset identity
// separates uploads and releases the cache when a dataset is replaced.
const recent = new WeakMap<Dataset, Map<string, ViolinPanel>>();

export function MetricsBox({ dataset, reader, groups, group, palette, style, onReport }: MetricsBoxProps): VNode {
  const [box, near] = useNearScreen();
  const [tabs, setTabs] = useState<MetricColumn[] | null>(null);
  const [tab, setTab] = useState<string | null>(null);
  const [current, setCurrent] = useState<{ dataset: Dataset; key: string; panel: ViolinPanel } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setTabs(null);
    setTab(null);
    setCurrent(null);
    setFailure(null);
    void dataset.manifest().then((m) => {
      if (!live) return;
      const list = availableMetrics(m);
      setTabs(list);
      setTab(list[0]?.key ?? null);
    });
    return () => {
      live = false;
    };
  }, [dataset]);

  // the violins of the shown metric by the grouping column, made once for the pair
  const active = tabs?.find((t) => t.key === tab) ?? null;
  const key = group === null || active === null ? null : `${group.name}|${active.key}`;
  const panel = current?.dataset === dataset && current.key === key ? current.panel : undefined;
  useEffect(() => {
    const r = reader.current;
    if (!near || r === null || group === null || active === null || key === null || panel !== undefined) return;
    const cached = recent.get(dataset)?.get(key);
    if (cached) {
      setCurrent({ dataset, key, panel: cached });
      return;
    }
    let live = true;
    void (async () => {
      try {
        const values = (await r.number(active.column)).values;
        // let the "Loading…" be drawn before a column of a million cells is sorted
        await new Promise((done) => setTimeout(done, 0));
        if (!live || dataset.closed) return;
        const axis = axisOf(group);
        const panel = metricPanel(values, axis, undefined, active.title);
        if (group.levels.length <= 256) {
          const cache = recent.get(dataset) ?? new Map<string, ViolinPanel>();
          if (cache.size >= 8) cache.delete(cache.keys().next().value as string);
          cache.set(key, panel);
          recent.set(dataset, cache);
        }
        setCurrent({ dataset, key, panel });
      } catch (e) {
        if (live) setFailure(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [near, group, active, key, panel, reader, dataset]);

  const levelsColors = group === null ? [] : axisOf(group, palette[group.name]).colors;
  const shown = panel === undefined || group === null ? null : painted(panel, levelsColors, group.levels);
  const spec: ViolinSpec | null = shown === null || active === null ? null : { kind: "violin", panels: [shown], mode: active.mode, yTitle: active.yTitle };

  useEffect(() => {
    onReport({
      opened: near,
      tabs: (tabs ?? []).map((t) => ({ metric: t.key, column: t.column, title: t.title })),
      tab,
      empty: tabs !== null && tabs.length === 0 ? NO_METRICS : null,
      groups: panel === undefined ? null : rowsOf(panel),
    });
  }, [near, tabs, tab, panel, onReport]);

  return (
    <div ref={box as { current: HTMLDivElement | null }} class="cnx-metrics">
      <Box title="Expression metrics" info={METRICS_INFO} infoTitle={METRICS_INFO_TITLE}>
        {tabs !== null && tabs.length === 0 && <p class="cnx-hint">{NO_METRICS}</p>}
        {tabs !== null && tabs.length > 0 && (
          <>
            <div class="cnx-tabs" role="tablist" aria-label="Expression metrics">
              {tabs.map((t) => (
                <button key={t.key} type="button" role="tab" aria-selected={t.key === tab} data-metric={t.key} onClick={() => setTab(t.key)}>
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
              {failure === null && (spec === null || group === null || groups.length === 0 ? (!near || groups.length > 0 ? <LoadingCard /> : <p class="cnx-loading">No grouping variable.</p>) : <Chart spec={spec} style={style} host={CHART_HOST} filename={`${tab ?? "metric"}_by_${group.name}`} empty="No cells to display." />)}
            </div>
          </>
        )}
      </Box>
    </div>
  );
}
