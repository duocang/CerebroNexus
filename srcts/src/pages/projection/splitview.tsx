// Split by on the Projection page (PJ-05): the panels of `ProjectionSplit` on the common scatter stage, with the
// table and the plot of the selected cells under them. The page keeps its own picture mounted underneath and
// takes it back when the split is taken away.
import type { VNode } from "preact";
import { useEffect, useMemo } from "preact/hooks";
import type { PageProps } from "../shell/shell";
import { ScatterStage, useScatter } from "../scatter/frame";
import { SelectedCellsTable } from "./selectedcells";
import { SelectedCellsPlot } from "./selectedplotview";
import type { PlotSession } from "./selectedplotview";
import { ProjectionSplit } from "./split";
import type { Handoff } from "./split";

export interface SplitViewProps {
  page: Pick<PageProps, "shell" | "dataset" | "bridge" | "report">;
  /** What the single picture was showing when the split was asked for. */
  handoff: Handoff;
  /** Tells the page the session (and `null` when the split is gone). */
  onSession: (session: ProjectionSplit | null) => void;
  /** Applied once the panels are there: the look the page has chosen. */
  onOpen?: (session: ProjectionSplit) => void;
}

export function ProjectionSplitView({ page, handoff, onSession, onOpen }: SplitViewProps): VNode {
  const { canvas, frame, session, failure } = useScatter(
    page,
    (manifest, renderer, picker, tokens) => new ProjectionSplit(page.dataset, manifest, renderer, picker, tokens),
    async (s) => {
      await s.open(handoff);
      onOpen?.(s);
    },
  );
  useEffect(() => {
    onSession(session);
    return () => onSession(null);
  }, [session]);
  const plot = useMemo<PlotSession | null>(() => (session === null ? null : { manifest: session.manifest, reader: session.reader, effective: session.effective, shown: session.shown, colorColumn: () => session.column.value }), [session]);
  return (
    <>
      <ScatterStage session={session} canvas={canvas} frame={frame} failure={failure} bridge={page.bridge} legendGroups={session?.legendGroups()} table={false} />
      {session !== null && <SelectedCellsTable session={session} bridge={page.bridge} />}
      {plot !== null && <SelectedCellsPlot session={plot} />}
    </>
  );
}
