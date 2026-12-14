// "Distribution along pseudotime" under the Trajectory picture (TRJ-011, TRJ-012, TRJ-015): a density curve
// for each level of a grouping variable, or the points of a number by pseudotime with a smoothed line.
// Nothing is read or computed until the box is near the screen.
import type { VNode } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { Chart } from "@cnx/charts";
import type { ChartSpec, ChartStyle } from "@cnx/charts";
import { Select, Slider } from "@cnx/ui";
import { Switch } from "@cnx/ui";
import { Box, Gear } from "../scatter/box";
import { CHART_HOST, useNearScreen } from "../stats/chartstyle";
import { densityLines, densitySpec, scatterSpec } from "./distspec";
import type { DensityLine } from "./distspec";
import type { TrajectorySession } from "./session";
import { STATE_VARIABLE } from "./variables";
import type { Variable } from "./variables";

export const DISTRIBUTION_INFO = (
  <>
    <p>This plot shows the distribution of the variable selected above to colour cells by along pseudotime.</p>
    <p>If this is a categorical variable, e.g. &apos;sample&apos; or &apos;cluster&apos;, you will see a density plot. Subgroups of the selected categorical variable that contain only a single cell will not be shown as no density can be calculated for them.</p>
    <p>In contrast, if you have selected a continuous variable, e.g. nUMI or nGene, cells will be coloured by the state they belong to.</p>
  </>
);
/** The cells above which the names of the cells are not put in the tip of a point (TRJ-011). */
export const NAMES_LIMIT = 50_000;

export interface DistributionProps {
  session: TrajectorySession;
  style: ChartStyle;
  palette: Readonly<Record<string, readonly string[]>>;
}

export function DistributionBox({ session, style, palette }: DistributionProps): VNode {
  const [box, near] = useNearScreen();
  const data = session.current.value;
  const preset = session.display();
  const choices = session.variableChoices();
  const [variable, setVariable] = useState(session.defaultVariable());
  const [opacity, setOpacity] = useState(preset.densityOpacity);
  const [trend, setTrend] = useState(preset.trendLine);
  const [bandwidth, setBandwidth] = useState(7);
  const [width, setWidth] = useState(preset.trendWidth);
  const [loaded, setLoaded] = useState<{ id: string; variable: Variable } | null>(null);
  const [names, setNames] = useState<{ id: string; names: string[] } | null>(null);
  const [numbers, setNumbers] = useState<{ id: string; nUMI: Float64Array | null; nGene: Float64Array | null } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const appearance = session.state.value.appearance;
  const size = session.pointSize.value;
  const alpha = session.base.opacity * appearance.opacity;
  const name = choices.includes(variable) ? variable : STATE_VARIABLE;
  const id = data === null ? "" : `${data.id}|${name}`;

  // the variable of the cells of the trajectory
  useEffect(() => {
    if (!near || data === null) return;
    let live = true;
    setFailure(null);
    void session.variable(name, palette).then(
      (v) => live && v !== null && setLoaded({ id, variable: v }),
      (e: unknown) => live && setFailure(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [near, data, name, palette, session, id]);

  const current = loaded !== null && loaded.id === id ? loaded.variable : null;
  const numeric = current !== null && current.kind === "number";

  // what the tip of a point of a number says: the cell, the transcripts and the genes
  useEffect(() => {
    if (!near || data === null || !numeric) return;
    let live = true;
    const cols = session.metricColumns();
    void (async () => {
      try {
        const [nUMI, nGene] = await Promise.all(
          [cols.nUMI, cols.nGene].map(async (c) => {
            if (c === null) return null;
            const v = await session.variable(c, palette);
            return v !== null && v.kind === "number" ? v.values : null;
          }),
        );
        if (live) setNumbers({ id: data.id, nUMI: nUMI ?? null, nGene: nGene ?? null });
        if (data.n <= NAMES_LIMIT) {
          const list = await session.cellNames();
          if (live) setNames({ id: data.id, names: list });
        }
      } catch (e) {
        if (live) setFailure(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [near, data, numeric, palette, session]);

  // the curves of a grouping variable are made once for the variable, not for every setting
  const lines: DensityLine[] | null = useMemo(() => (data === null || current === null || current.kind !== "category" ? null : densityLines(current, data.pseudotime)), [data, current]);
  const spec: ChartSpec | null = useMemo(() => {
    if (data === null || current === null) return null;
    if (current.kind === "category") return lines === null || lines.length === 0 ? null : densitySpec(lines, [data.ptMin, data.ptMax], opacity, current.name);
    const states = session.stateInfo();
    if (states === null) return null;
    const mine = numbers !== null && numbers.id === data.id ? numbers : null;
    const hover = [
      ...(mine?.nUMI == null ? [] : [{ name: "Transcripts", values: mine.nUMI }]),
      ...(mine?.nGene == null ? [] : [{ name: "Expressed genes", values: mine.nGene }]),
    ];
    return scatterSpec(current, data.pseudotime, {
      size,
      opacity: alpha,
      trend,
      bandwidth,
      width,
      trendColor: getComputedStyle(document.documentElement).getPropertyValue("--cnx-color-accent").trim() || style.title,
      states,
      hover,
      names: names !== null && names.id === data.id ? names.names : null,
    });
  }, [data, current, lines, opacity, trend, bandwidth, width, size, alpha, numbers, names, style, session]);

  useEffect(() => {
    const curves = lines === null ? null : lines.map((l) => ({ level: l.level, n: l.n, color: l.color, points: l.curve.x.length }));
    session.boxes.value = {
      ...session.boxes.value,
      distribution: {
        opened: near,
        variable: name,
        choices,
        kind: current === null ? null : current.kind,
        curves,
        nPoints: current !== null && current.kind === "number" ? current.values.length : null,
        trend: current !== null && current.kind === "number" ? trend : null,
        bandwidth,
        trendWidth: width,
        densityOpacity: opacity,
        pointSize: size,
        pointOpacity: alpha,
        error: failure,
      },
    };
  }, [session, near, name, current, lines, trend, bandwidth, width, opacity, size, alpha, failure, choices]);

  return (
    <div ref={box as { current: HTMLDivElement | null }} class="cnx-distribution">
      <Box
        title="Distribution along pseudotime"
        info={{ title: "Distribution along pseudotime", body: DISTRIBUTION_INFO }}
        bar={
          <Gear label="Distribution settings">
            <Slider label="Opacity of density curve" min={0} max={1} step={0.1} value={opacity} onChange={setOpacity} />
            <Switch label="Show trend line" checked={trend} onChange={setTrend} />
            <Slider label="Bandwidth for trend line" min={1} max={50} step={1} value={bandwidth} onChange={setBandwidth} />
            <Slider label="Width of line" min={1} max={10} step={1} value={width} onChange={setWidth} />
          </Gear>
        }
      >
        <div class="cnx-controls">
          <Select label="Variable to show along pseudotime:" value={name} options={choices.map((c) => ({ value: c, label: c }))} onChange={setVariable} />
        </div>
        <div class="cnx-chart-frame">
          {failure !== null && (
            <p class="cnx-error" role="alert">
              {failure}
            </p>
          )}
          {failure === null && spec === null && <p class="cnx-loading">{near && current !== null ? "No group has two cells." : "Loading…"}</p>}
          {failure === null && spec !== null && <Chart spec={spec} style={style} host={CHART_HOST} filename={`distribution_${name}`} empty="No cells to display." />}
        </div>
      </Box>
    </div>
  );
}
