// The Clonal UMAP tab of the Immune repertoire page (IMR-007 to IMR-013): the cells of a projection coloured by how
// expanded their clone is. It stands alone so that the page that holds the other tabs can mount it as it is.
import { offerAllPanels } from "../shell/panelpref";
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Drawer, Select } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { AppearanceSection, FilterSection, ScatterActions, ScatterStage, useScatter } from "../scatter/frame";
import { DEFINITIONS } from "./data";
import type { Definition } from "./data";
import { ClonalSession } from "./session";

export const NO_RECEPTOR = "This data set has no immune receptor to show.";

function Readout({ session }: { session: ClonalSession }): VNode | null {
  const rows = session.readout.value;
  if (rows.length === 0) return null;
  return (
    <div class="cnx-clonotypes" aria-label="Clones of the selection">
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Clone</th>
            <th class="cnx-num">Selected</th>
            <th class="cnx-num">Size</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.clone}>
              <td>{r.rank}</td>
              <td>{r.clone}</td>
              <td class="cnx-num">{r.selected.toLocaleString("en-US")}</td>
              <td class="cnx-num">{r.size.toLocaleString("en-US")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ClonalUmap(props: PageProps): VNode {
  const { bridge } = props;
  const { canvas, frame, session, failure, flush } = useScatter<ClonalSession>(
    props,
    (m, renderer, picker, tokens) => new ClonalSession(props.dataset, m, renderer, picker, tokens),
    (s) => s.open(),
  );
  const every = props.shell.prefs.showAllPanels.value;
  useEffect(() => {
    if (session !== null) void session.setEveryPanel(every);
  }, [session, every]);
  const [settings, setSettings] = useState(false);
  const status = session?.status.value;
  const split = session?.split.value ?? null;
  return (
    <section class="cnx-projection cnx-clonal" data-status={status ?? "loading"}>
      <div class="cnx-controls">
        {session !== null && !session.empty && (
          <>
            {session.receptors.length > 1 && (
              <Select
                label="Receptor"
                value={session.receptor.value}
                options={session.receptors.map((r) => ({ value: r.id, label: r.receptor }))}
                onChange={(v) => void session.setReceptor(v)}
              />
            )}
            <Select
              label="Projection"
              value={session.projection.value}
              options={session.projections.map((p) => ({ value: p.id, label: p.name }))}
              onChange={(v) => void session.setProjection(v)}
            />
            <Select
              label="Clone definition"
              value={session.definition.value}
              options={DEFINITIONS.map((d) => ({ value: d.value, label: d.label }))}
              onChange={(v) => void session.setDefinition(v as Definition)}
            />
            <Select
              label="Split by"
              value={split ?? ""}
              options={[{ value: "", label: "None" }, ...session.groups.map((g) => ({ value: g, label: g }))]}
              onChange={(v) => void session.setSplit(v === "" ? null : v)}
            />
            <label class="cnx-check">
              <input
                type="checkbox"
                checked={session.background.value}
                onChange={(e) => void session.setBackground((e.currentTarget as HTMLInputElement).checked)}
              />{" "}
              Show all cells (grey background)
            </label>
            <ScatterActions settings={settings} open={() => setSettings(true)} canvas={canvas} flush={flush} name="clonal" />
          </>
        )}
      </div>
      {session !== null && session.empty && (
        <p class="cnx-hint" data-empty="clonal">
          {NO_RECEPTOR}
        </p>
      )}
      {session !== null && !session.empty && (
        <Drawer open={settings} title="Settings" movable onClose={() => setSettings(false)}>
          <AppearanceSection session={session} name="Immune repertoire" />
          <FilterSection session={session} />
          {offerAllPanels(props.shell) && (
            <label class="cnx-check">
              <input
                type="checkbox"
                checked={every}
                onChange={(e) => (props.shell.prefs.showAllPanels.value = (e.currentTarget as HTMLInputElement).checked)}
              />{" "}
              Show all panels, even without graphics hardware
            </label>
          )}
        </Drawer>
      )}
      <ScatterStage
        session={session !== null && session.empty ? null : session}
        canvas={canvas}
        frame={frame}
        failure={failure}
        bridge={bridge}
        overlay={session === null ? null : <Readout session={session} />}
      />
    </section>
  );
}
