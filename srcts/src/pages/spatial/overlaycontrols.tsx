// The settings of what is laid over the cells (SPT-901, SPT-902): the "Cells" button of the outlines (outlines, filled,
// off), and a switch for the molecule points that brings up a gene box. Each shows only when a section in view has the
// data for it.
import type { VNode } from "preact";
import { Section } from "@cnx/ui";
import { GeneSelector } from "../expression/geneselector";
import { MODE_LABEL, MODE_TITLE } from "./outlines";
import type { SpatialSession } from "./session";

export function Overlays({ session }: { session: SpatialSession }): VNode | null {
  const o = session.overlays;
  const boundaries = o.hasBoundaries.value;
  const molecules = o.hasMolecules.value;
  if (!boundaries && !molecules) return null;
  const names = o.names.value;
  return (
    <Section
      title="Cells and molecules"
      info="The outline of each cell that is drawn, and the places of the molecules of the genes you choose, on the sections that have them. Cells hidden or filtered out have no outline. Nothing is drawn for molecules until a gene is chosen."
    >
      {boundaries && (
        <p>
          <button type="button" title={MODE_TITLE} onClick={() => session.outlines.cycle()}>
            {MODE_LABEL[session.outlines.mode.value]}
          </button>
        </p>
      )}
      {boundaries && session.outlines.notice.value !== null && <p class="cnx-hint">{session.outlines.notice.value}</p>}
      {molecules && (
        <label class="cnx-check">
          <input type="checkbox" checked={o.molecules.value} onChange={(e) => o.setMolecules((e.currentTarget as HTMLInputElement).checked)} /> Molecules
        </label>
      )}
      {molecules && o.molecules.value && names === null && (
        <p class="cnx-hint" role="status">
          Reading the molecule genes…
        </p>
      )}
      {molecules && o.molecules.value && names !== null && (
        <GeneSelector names={names} chosen={o.genes.value} missing={o.missing.value} inputId="cnx-molecule-input" label="Molecule genes" onText={(t) => o.addText(t)} onToggle={(g) => o.toggle(g)} onClear={() => o.clear()} />
      )}
      {molecules && o.molecules.value && o.sample.value !== null && <p class="cnx-hint">{o.sample.value}</p>}
    </Section>
  );
}
