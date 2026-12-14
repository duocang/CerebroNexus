// The Trajectory page (TRJ-001 to TRJ-020): the cells of one trajectory with its edges, coloured by state,
// pseudotime or a grouping column, and under the picture the distribution along pseudotime, the states by
// group and the expression metrics, each read only when it comes near the screen (TRJ-015).
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { RAMPS } from "@cnx/render";
import { ColourBar, Drawer, PageHeader, Select, Switch } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { AppearanceSection, FilterSection, ScatterActions, ScatterStage, useScatter } from "../scatter/frame";
import { useChartStyle } from "../stats/chartstyle";
import { DistributionBox } from "./distributionbox";
import { MetricsBox } from "./metricsbox";
import { PSEUDOTIME_COLOR, RAMP, TrajectorySession } from "./session";
import { SelectedCellsTable } from "../projection/selectedcells";
import { StatesBox } from "./statesbox";

export const NO_TRAJECTORY = "No trajectories available to display.";
export const SUBTITLE = "Explore inferred cell-state transitions and pseudotime.";
export const INFO = {
  title: "Trajectory",
  body: (
    <p>Cells are coloured by the selected metadata. The black line shows the trajectory; pseudotime and state describe each cell&apos;s position along it.</p>
  ),
};

export function TrajectoryPage(props: PageProps): VNode {
  const { shell, bridge } = props;
  const { canvas, frame, session, failure, flush } = useScatter<TrajectorySession>(
    props,
    (m, renderer, picker, tokens) => new TrajectorySession(props.dataset, m, renderer, picker, tokens),
    (s) => s.open(),
  );
  const [settings, setSettings] = useState(false);
  const every = shell.prefs.showAllPanels.value;
  useEffect(() => {
    if (session?.splitColumn.value) void session.splitBy(session.splitColumn.value, every);
  }, [session, every]);
  const style = useChartStyle();
  const palette = shell.palette.value;
  useEffect(() => setSettings(false), [props.dataset]);
  const choice = session?.choices.find((c) => c.method === session.method.value);
  const status = session?.status.value;
  return (
    <section class="cnx-projection cnx-trajectory" data-status={status ?? "loading"}>
      <PageHeader title="Trajectory" subtitle={SUBTITLE} info={INFO} />
      <div class="cnx-controls cnx-toolbar">
        {session !== null && !session.empty && (
          <>
            <Select
              label="Method"
              value={session.method.value}
              options={session.choices.map((c) => ({ value: c.method, label: c.label }))}
              onChange={(v) => void session.choose(v, session.name.value)}
            />
            <Select
              label="Trajectory"
              value={session.name.value}
              options={(choice?.trajectories ?? []).map((t) => ({ value: t.name, label: t.name }))}
              onChange={(v) => void session.choose(session.method.value ?? "", v)}
            />
            <Select
              label="Colour by"
              value={session.color.value}
              options={session.colorChoices().map((c) => ({ ...c, group: c.value.startsWith("@") ? "Trajectory" : "Grouping variables" }))}
              onChange={(v) => void session.setColor(v)}
            />
            <Select
              label="Split by"
              value={session.splitColumn.value ?? ""}
              options={[{ value: "", label: "None" }, ...session.groups.map((value) => ({ value, label: value }))]}
              onChange={(v) => void session.splitBy(v || null, every)}
            />
            {session.splitColumn.value && (
              <>
                <Select
                  label="Columns"
                  value={String(session.columns.value)}
                  options={["auto", "1", "2", "3", "4", "5", "6"].map((value) => ({ value, label: value === "auto" ? "Auto" : value }))}
                  onChange={(v) => {
                    session.columns.value = v === "auto" ? "auto" : Number(v);
                    session.push();
                  }}
                />
                <Switch label="Sync zoom" checked={session.syncZoom.value} onChange={(v) => (session.syncZoom.value = v)} />
              </>
            )}
            {session.splitColumn.value && (session.notice.value || every) && (
              <label class="cnx-check">
                <input type="checkbox" checked={every} onChange={(e) => (shell.prefs.showAllPanels.value = e.currentTarget.checked)} /> Show all panels
              </label>
            )}
            <ScatterActions settings={settings} open={() => setSettings(true)} canvas={canvas} flush={flush} name="trajectory" />
          </>
        )}
      </div>
      {session !== null && session.empty && (
        <p class="cnx-hint" data-empty="trajectory">
          {NO_TRAJECTORY}
        </p>
      )}
      {session !== null && !session.empty && (
        <Drawer open={settings} title="Settings" movable onClose={() => setSettings(false)}>
          <AppearanceSection session={session} name="Trajectory" />
          <FilterSection session={session} />
        </Drawer>
      )}
      {session?.color.value === PSEUDOTIME_COLOR && session.current.value && (
        <ColourBar ramp={RAMPS[RAMP]} label="Pseudotime" min={session.current.value.ptMin} max={session.current.value.ptMax} digits="significant" />
      )}
      <ScatterStage session={session !== null && session.empty ? null : session} canvas={canvas} frame={frame} failure={failure} bridge={bridge} table={false} />
      {session !== null && !session.empty && <SelectedCellsTable session={session} bridge={bridge} />}
      {session !== null && !session.empty && session.current.value !== null && (
        <>
          <DistributionBox session={session} style={style} palette={palette} />
          <StatesBox session={session} style={style} palette={palette} />
          <MetricsBox session={session} style={style} />
        </>
      )}
    </section>
  );
}
