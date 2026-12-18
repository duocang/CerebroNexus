// The Groups page (GRP-001 to GRP-017): the composition of one grouping column
// by another, as bars, a Sankey or a table, and the expression metrics by group.
// The counts and the violins are made here from the columns; R is not asked.
import type { VNode } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Chart } from "@cnx/charts";
import type { ChartSpec } from "@cnx/charts";
import { Box, LoadingCard, PageHeader, Select, Switch } from "@cnx/ui";
import type { PageProps } from "../../shell/shell";
import { ColumnReader } from "../../projection/columnreader";
import { CHART_HOST, useChartStyle } from "../chartstyle";
import { PagedTable } from "../pagedtable";
import { statsReport } from "../report";
import { axisOf, groupingColumns, loadAxis } from "./axes";
import type { LoadedAxis } from "./axes";
import { compositionBar, compositionSankey, wideTable } from "./composition";
import type { Cross, Wide } from "./composition";
import { crossCounts } from "@cnx/charts";
import { MetricsBox } from "./metricsbox";
import type { MetricsReport } from "./metricsbox";

export const COMPOSITION_INFO = "Compare cell groups as bars, a Sankey plot, or a table. Use percentages to compare groups of different sizes. Click a legend item to hide or show a group.";
export const COMPOSITION_INFO_TITLE = "Composition of group by another group";
export const NO_GROUPS = "No grouping variables are available.";
export const ONE_GROUP = "At least two grouping variables are needed to compare composition.";

const thousands = (n: number): string => n.toLocaleString("en-US");

/** The cells of a table of the composition as the page shows them. */
export function tableText(w: Wide, percent: boolean): string[][] {
  return w.rows.map((r) => [r.level, thousands(r.total), ...r.values.map((v) => (percent ? `${(100 * v).toFixed(2)}%` : thousands(v)))]);
}

interface Counted {
  first: LoadedAxis;
  second: LoadedAxis;
  counts: Uint32Array;
}

const CROSS_CACHE_MAX = 16;
const crossCache = new WeakMap<object, Map<string, Uint32Array>>();

function cachedCrossCounts(dataset: object, first: LoadedAxis, second: LoadedAxis): Uint32Array {
  let byPair = crossCache.get(dataset);
  if (byPair === undefined) {
    byPair = new Map();
    crossCache.set(dataset, byPair);
  }
  const key = `${first.name}\0${second.name}`;
  const hit = byPair.get(key);
  if (hit !== undefined) return hit;
  const counts = crossCounts(first.column, second.column);
  if (byPair.size >= CROSS_CACHE_MAX) {
    const oldest = byPair.keys().next().value;
    if (oldest !== undefined) byPair.delete(oldest);
  }
  byPair.set(key, counts);
  return counts;
}

export function GroupsPage({ shell, dataset, report }: PageProps): VNode {
  const reader = useRef<ColumnReader | null>(null);
  const [groups, setGroups] = useState<string[] | null>(null);
  const [first, setFirst] = useState<string | null>(null);
  const [second, setSecond] = useState<string | null>(null);
  const [plot, setPlot] = useState<"bar" | "sankey">("bar");
  const [percent, setPercent] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [counted, setCounted] = useState<Counted | null>(null);
  const [loaded, setLoaded] = useState<LoadedAxis | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<MetricsReport | null>(null);
  const snapshot = useRef<Record<string, unknown>>({ kind: "groups", ready: false });
  const style = useChartStyle();
  const palette = shell.palette.value;

  useEffect(() => {
    let live = true;
    setGroups(null);
    setFirst(null);
    setSecond(null);
    setCounted(null);
    setLoaded(null);
    setFailure(null);
    setMetrics(null);
    report(statsReport("groups", () => snapshot.current));
    void dataset.manifest().then(
      (m) => {
        if (!live) return;
        reader.current = new ColumnReader(dataset, m);
        const names = groupingColumns(m);
        setGroups(names);
        setFirst(names[0] ?? null);
        setSecond(names[1] ?? null);
      },
      (e: unknown) => live && setFailure(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
      report(null);
    };
  }, [dataset]);

  // the first column by itself: what the metrics group by
  useEffect(() => {
    const r = reader.current;
    if (r === null || first === null) return;
    let live = true;
    void loadAxis(r, first).then(
      (a) => live && setLoaded(a),
      (e: unknown) => live && setFailure(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [groups, first]);

  // the counts of the two columns
  useEffect(() => {
    const r = reader.current;
    if (r === null || first === null || second === null || first === second) {
      setCounted(null);
      return;
    }
    let live = true;
    void Promise.all([loadAxis(r, first), loadAxis(r, second)]).then(
      ([a, b]) => {
        if (!live) return;
        setCounted({ first: a, second: b, counts: cachedCrossCounts(dataset, a, b) });
      },
      (e: unknown) => live && setFailure(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [groups, first, second]);

  const cross: Cross | null = useMemo(
    () => (counted === null ? null : { first: axisOf(counted.first, palette[counted.first.name]), second: axisOf(counted.second, palette[counted.second.name]), counts: counted.counts }),
    [counted, palette],
  );
  const spec: ChartSpec | null = useMemo(() => (cross === null ? null : plot === "sankey" ? compositionSankey(cross) : compositionBar(cross, percent)), [cross, plot, percent]);
  const wide: Wide | null = useMemo(() => (cross === null ? null : wideTable(cross, percent && plot === "bar")), [cross, percent, plot]);

  const choices = groups === null || first === null ? [] : groups.filter((g) => g !== first);
  const pickFirst = (name: string): void => {
    setFirst(name);
    const others = (groups ?? []).filter((g) => g !== name);
    setSecond(second !== null && others.includes(second) ? second : (others[0] ?? null));
  };
  const asPercent = percent && plot === "bar";

  const composition = (() => {
    if (spec === null) return null;
    if (spec.kind === "bar") return { kind: "bar", categories: spec.categories, series: spec.series, values: spec.values.map((v) => Array.from(v)), percent: spec.percent === true };
    if (spec.kind === "sankey") return { kind: "sankey", sources: spec.sources, targets: spec.targets, links: spec.links.map((l) => [l.source, l.target, l.value]) };
    return null;
  })();
  const notice = groups === null ? null : groups.length === 0 ? NO_GROUPS : groups.length === 1 ? ONE_GROUP : null;
  const ready = failure === null && groups !== null && (groups.length < 2 || (counted !== null && counted.first.name === first && counted.second.name === second));
  snapshot.current = {
    kind: "groups",
    ready: ready && (groups?.length === 0 || (loaded !== null && loaded.name === first)),
    groups: groups ?? [],
    first,
    second: groups !== null && groups.length >= 2 ? second : null,
    secondChoices: choices,
    plot: plot === "bar" ? "Bar chart" : "Sankey plot",
    percent: asPercent,
    showTable,
    notice,
    composition: ready ? composition : null,
    table: ready && showTable && wide !== null ? { columns: wide.columns, rows: wide.rows.map((r) => [r.level, r.total, ...r.values]), percent: asPercent } : null,
    metrics,
    ...(failure === null ? {} : { error: failure }),
  };

  if (failure !== null) {
    return (
      <p class="cnx-error" role="alert">
        {failure}
      </p>
    );
  }
  if (groups === null) return <LoadingCard />;
  // the controls are a toolbar card of their own above the boxes, as in the old Viewer
  return (
    <section class="cnx-groups" aria-label="Groups">
      <PageHeader title="Groups" />
      {groups.length > 0 && (
        <div class="cnx-controls cnx-groups-controls">
          <Select label="Grouping variable" value={first} options={groups.map((g) => ({ value: g, label: g }))} onChange={pickFirst} />
          {groups.length >= 2 && (
            <>
              <Select label="Group to compare to" value={second} options={choices.map((g) => ({ value: g, label: g }))} onChange={setSecond} />
              <Select
                label="Plot type"
                value={plot === "bar" ? "Bar chart" : "Sankey plot"}
                options={[
                  { value: "Bar chart", label: "Bar chart" },
                  { value: "Sankey plot", label: "Sankey plot" },
                ]}
                onChange={(v) => setPlot(v === "Sankey plot" ? "sankey" : "bar")}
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
              <Switch label="Show table" checked={showTable} onChange={setShowTable} />
            </>
          )}
        </div>
      )}
      <Box title="Composition by other group" info={COMPOSITION_INFO} infoTitle={COMPOSITION_INFO_TITLE}>
        {groups.length === 0 && (
          <p class="cnx-hint" data-composition-unavailable>
            {NO_GROUPS}
          </p>
        )}
        {groups.length === 1 && (
          <p class="cnx-hint" data-composition-unavailable>
            {ONE_GROUP}
          </p>
        )}
        {groups.length >= 2 && (
          <>
            <div class="cnx-chart-frame">
              {spec === null || !ready ? <LoadingCard /> : <Chart spec={spec} style={style} host={CHART_HOST} filename={`composition_${first}_by_${second}`} empty="No cells to display." />}
            </div>
            {showTable && wide !== null && ready && <PagedTable columns={wide.columns} rows={tableText(wide, asPercent)} label="Composition table" />}
          </>
        )}
      </Box>
      <MetricsBox dataset={dataset} reader={reader} groups={groups} group={loaded} palette={palette} style={style} onReport={setMetrics} />
    </section>
  );
}
