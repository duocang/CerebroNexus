// The Trekker page (TRK-001 to TRK-011): the same nuclei in the two places each has, with the controls that choose the
// view and the colouring, and the insights under the picture.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Drawer, Section, Select, Slider } from "@cnx/ui";
import { RAMPS } from "@cnx/render";
import type { PageProps } from "../shell/shell";
import { GeneSelector } from "../expression/geneselector";
import { ScatterStage, AppearanceSection, FilterSection, useScatter } from "../scatter/frame";
import { AdjustPicture } from "../spatial/alignment";
import { GENE, META, RAMP } from "./colouring";
import { Insights } from "./insightsview";
import { TrekkerSession, TRANSITION_LABEL, VIEWS } from "./session";
import type { View } from "./session";

export const NO_TREKKER = "This data set has no Trekker content.";
const gradient = `linear-gradient(to right, ${RAMPS[RAMP].join(", ")})`;
const shown = (v: number): string => String(Number(v.toPrecision(4)));

function ColourBar({ session }: { session: TrekkerSession }): VNode | null {
  const bar = session.bar.value;
  if (bar === null) return null;
  return (
    <div class="cnx-spatial-corner" data-colourbar>
      <span class="cnx-colorbar" aria-label={`${bar.label}: colour scale ${shown(bar.min)} to ${shown(bar.max)}`}>
        <span>{bar.label}</span>
        <span>{shown(bar.min)}</span>
        <span class="cnx-ramp" style={{ background: gradient }} />
        <span>{shown(bar.max)}</span>
      </span>
    </div>
  );
}

export function TrekkerPage(props: PageProps): VNode {
  const { bridge } = props;
  const { canvas, frame, session, failure } = useScatter<TrekkerSession>(
    props,
    (m, renderer, picker, tokens) => new TrekkerSession(props.dataset, m, renderer, picker, tokens),
    (s) => s.open(),
  );
  const [settings, setSettings] = useState(false);
  useEffect(() => setSettings(false), [props.dataset]);
  const status = session?.status.value;
  const live = session !== null && !session.empty;
  const ready = live && session.data !== null;
  const colour = session?.colour.value;
  const names = session?.names.value ?? null;
  const picture = live ? session.picture() : null;
  return (
    <section class="cnx-projection cnx-trekker" data-status={status ?? "loading"}>
      <div class="cnx-controls">
        {ready && (
          <>
            <Select label="View" value={session.view.value} options={VIEWS.map((v) => ({ value: v.value, label: v.label }))} onChange={(v) => session.setView(v as View)} />
            {session.view.value === "morph" && <Slider label={TRANSITION_LABEL} min={0} max={1} step={0.01} value={session.mix.value} onChange={(v) => session.setMix(v)} />}
            <Select label="Colour by" value={colour ?? ""} options={session.colourOptions()} onChange={(v) => void session.setColour(v)} />
            {colour === META && session.metas.names.length > 0 && (
              <Select label="Field" value={session.metaColumn.value ?? ""} options={session.metas.names.map((n) => ({ value: n, label: n }))} onChange={(v) => void session.setMeta(v)} />
            )}
            <span class="cnx-readout" role="status" data-readout>
              {session.data?.n.toLocaleString("en-US")} nuclei
            </span>
            <button type="button" class="cnx-settings-button" aria-haspopup="dialog" onClick={() => setSettings(true)}>
              Settings
            </button>
          </>
        )}
      </div>
      {ready && colour === GENE && names !== null && (
        <GeneSelector
          names={names}
          chosen={session.gene.value === null ? [] : [session.gene.value]}
          missing={[]}
          inputId="cnx-trekker-gene"
          label="Gene"
          onText={(t) => void session.setGene(t.split(/[\s,;]+/).find((w) => w !== "") ?? null)}
          onToggle={(g) => void session.setGene(g)}
          onClear={() => void session.setGene(null)}
        />
      )}
      {session !== null && session.empty && (
        <p class="cnx-hint" data-empty="trekker">
          {NO_TREKKER}
        </p>
      )}
      {ready && (
        <Drawer open={settings} title="Settings" movable onClose={() => setSettings(false)}>
          <AppearanceSection session={session} name="Trekker" />
          <FilterSection session={session} />
          {picture !== null && (
            <Section title="Picture" info="The tissue picture behind the nuclei in the spatial view. Changes to it are kept for this visit only.">
              <AdjustPicture images={session.images} sec={picture} bounds={session.bounds()} />
            </Section>
          )}
          {(session.hasConfidence() || session.hasEvidence()) && (
            <Section title="Positioning" info="How well each nucleus's place is known. Dissolving fades the least confidently placed nuclei; the markers show the nuclei that have a picture of the evidence for their place.">
              {session.hasConfidence() && <Slider label="Dissolve least-confident (%)" min={0} max={50} step={5} value={session.dissolve.value} onChange={(v) => void session.setDissolve(v)} />}
              {session.hasEvidence() && (
                <label class="cnx-check">
                  <input type="checkbox" checked={session.evidenceOn.value} onChange={(e) => session.setEvidence((e.currentTarget as HTMLInputElement).checked)} /> Mark positioning evidence
                </label>
              )}
            </Section>
          )}
        </Drawer>
      )}
      <ScatterStage session={ready ? session : null} canvas={canvas} frame={frame} failure={failure} bridge={bridge} overlay={ready ? <ColourBar session={session} /> : undefined} />
      {ready && session.evidenceOn.value && (
        <p class="cnx-note" data-note="evidence">
          Dark dots mark the {session.hasEvidence() ? "nuclei that have positioning evidence" : "nuclei"}.
        </p>
      )}
      {ready && <Insights session={session} />}
    </section>
  );
}
