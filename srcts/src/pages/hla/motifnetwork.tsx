// The Motif Network tab of the HLA and TCR motifs page (HLA-002 to HLA-006, HLA-010, HLA-015 to HLA-018): the CDR3 nodes
// of one chain with their edges, the controls that choose what is drawn, and a note for what must not be misread.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Drawer, Section, Select, Slider } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { ScatterStage, useScatter } from "../scatter/frame";
import { HlaLink } from "./link";
import type { LegendMode } from "./session";
import { NetworkSession } from "./session";
import { MAX_MOTIF, MIN_MOTIF, NODE_EXACT, NODE_SCALE_MAX, NODE_SCALE_MIN } from "./view";

export const EDGE_RULE = "Edges use Hamming distance 1 (fixed).";
export const NO_CHAIN = "This data set has no TCR chain to build a motif network from.";

const LEGEND_CHOICES: Array<{ value: LegendMode; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "always", label: "Always show" },
  { value: "never", label: "Hide" },
];

export function MotifNetwork(props: PageProps & { link?: HlaLink }): VNode {
  const { bridge } = props;
  const link = props.link ?? new HlaLink();
  const { canvas, frame, session, failure } = useScatter<NetworkSession>(
    props,
    (m, renderer, picker, tokens) => new NetworkSession(props.dataset, m, renderer, picker, tokens, link),
    (s) => s.open(),
  );
  const [settings, setSettings] = useState(false);
  useEffect(() => setSettings(false), [props.dataset]);
  const status = session?.status.value;
  const live = session !== null && !session.empty;
  const chain = session?.current();
  const ok = chain !== undefined && chain.status === "ok";
  const counts = session?.counts.value;
  const off = session?.legendOff() ?? null;
  return (
    <section class="cnx-projection cnx-hla" data-status={status ?? "loading"}>
      <div class="cnx-controls">
        {live && session.chains.length > 1 && <Select label="Chain" value={session.chain.value ?? ""} options={session.chains.map((c) => ({ value: c.id, label: c.chain }))} onChange={(v) => void session.choose(v)} />}
        {live && session.chains.length === 1 && (
          <span class="cnx-label" data-chain>
            {session.chains[0]?.chain}
          </span>
        )}
        {live && ok && (
          <>
            <Slider label="Minimum motif size" min={MIN_MOTIF} max={MAX_MOTIF} step={1} value={session.minSize.value} onChange={(v) => session.setMinSize(v)} />
            <span class="cnx-readout" role="status" data-readout>
              {counts === undefined ? "" : `${counts.motifs.toLocaleString("en-US")} motifs, ${counts.nodes.toLocaleString("en-US")} nodes, ${counts.edges.toLocaleString("en-US")} edges`}
            </span>
            <label class="cnx-check">
              <input type="checkbox" checked={session.unconnected.value} onChange={(e) => session.setUnconnected((e.currentTarget as HTMLInputElement).checked)} /> Show unconnected CDR3s
            </label>
            <Select label="Colour by" value={session.colour.value} options={session.colourChoices()} onChange={(v) => session.setColour(v)} />
            <button type="button" class="cnx-settings-button" aria-haspopup="dialog" onClick={() => setSettings(true)}>
              Settings
            </button>
          </>
        )}
      </div>
      {session !== null && session.empty && (
        <p class="cnx-hint" data-empty="hla">
          {NO_CHAIN}
        </p>
      )}
      {live && session.message.value !== null && (
        <p class="cnx-hint" data-message="hla">
          {session.message.value}
        </p>
      )}
      {live && ok && (
        <Drawer open={settings} title="Settings" movable onClose={() => setSettings(false)}>
          <Section title="Appearance" info="How the network is drawn: whether it has a legend, and how large the nodes are. The area of a node is proportional to the cells it stands for, up to a cap.">
            <Select label="Legend" value={session.legendMode.value} options={LEGEND_CHOICES} onChange={(v) => session.setLegendMode(v as LegendMode)} />
            <Slider label="Node size" min={NODE_SCALE_MIN} max={NODE_SCALE_MAX} step={0.1} value={session.nodeScale.value} onChange={(v) => session.setNodeScale(v)} />
          </Section>
        </Drawer>
      )}
      <ScatterStage session={live && ok ? session : null} canvas={canvas} frame={frame} failure={failure} bridge={bridge} table={false} />
      {live && ok && (
        <p class="cnx-note" data-note="hla">
          {EDGE_RULE} Node area is proportional to the {session.unitNoun()} it stands for up to {NODE_EXACT} of them; larger nodes are drawn the same size, so do not compare them by size.
          {off === null ? "" : ` ${off}`}
        </p>
      )}
    </section>
  );
}
