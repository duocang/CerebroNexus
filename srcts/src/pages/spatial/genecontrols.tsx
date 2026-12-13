// The controls and the corner notes of the gene modes of the Spatial page: the
// display mode, the gene box, the three channels, the colour bar and the
// Moran's I (SPT-011, SPT-013 to SPT-015).
import { useState } from "preact/hooks";
import type { VNode } from "preact";
import { RAMPS } from "@cnx/render";
import { Dialog, Icon, Select } from "@cnx/ui";
import { GeneSelector } from "../expression/geneselector";
import { RAMP } from "./genes";
import type { Mode } from "./genes";
import type { SpatialSession } from "./session";

const MODES: { value: Mode; label: string }[] = [
  { value: "groups", label: "Groups" },
  { value: "gene", label: "Gene expression" },
  { value: "rgb", label: "RGB co-expression" },
];
const gradient = `linear-gradient(to right, ${RAMPS[RAMP].join(", ")})`;
const shown = (v: number): string => String(Number(v.toPrecision(4)));

/** The display mode, when the data set has expression to colour by. */
export function ModeSelect({ session }: { session: Pick<SpatialSession, "genes" | "setMode"> }): VNode | null {
  if (session.genes.names.value === null) return null;
  return <Select label="Display mode" value={session.genes.mode.value} options={MODES} onChange={(m) => void session.setMode(m === "gene" ? "gene" : m === "rgb" ? "rgb" : "groups")} />;
}

/** The gene box of the gene mode, or the three channel boxes of the RGB mode. */
export function GenePanel({ session }: { session: Pick<SpatialSession, "genes"> }): VNode | null {
  const g = session.genes;
  const names = g.names.value;
  const mode = g.mode.value;
  if (names === null || mode === "groups") return null;
  if (mode === "gene") {
    const chosen = g.gene.value === null ? [] : [g.gene.value];
    return (
      <>
        <GeneSelector
          names={names}
          chosen={chosen}
          missing={g.missing.value}
          onText={(t) => g.pickGene(t.split(/[\s,;]+/).find((w) => w !== "") ?? null)}
          onToggle={(x) => g.pickGene(x === g.gene.value ? null : x)}
          onClear={() => g.pickGene(null)}
        />
        <label class="cnx-check">
          <input type="checkbox" checked={g.topFirst.value} onChange={(e) => g.setTopFirst((e.currentTarget as HTMLInputElement).checked)} /> Highest expression on top
        </label>
      </>
    );
  }
  return (
    <div class="cnx-rgb">
      {(["Red", "Green", "Blue"] as const).map((name, i) => (
        <label key={name} class="cnx-channel">
          {name}
          <input type="text" aria-label={`${name} channel gene`} value={g.channels.value[i] ?? ""} spellcheck={false} onChange={(e) => g.pickChannel(i as 0 | 1 | 2, (e.currentTarget as HTMLInputElement).value)} />
        </label>
      ))}
      {g.missing.value.length > 0 && (
        <p class="cnx-hint" role="status">
          Not in the data set: {g.missing.value.join(", ")}
        </p>
      )}
      <p class="cnx-hint">R + G is yellow, R + B magenta, G + B cyan. Each channel is scaled on its own, so brightness cannot be compared between genes.</p>
    </div>
  );
}

/** The colour bar of the gene in view and the Moran's I, in the corner of the canvas. */
export function GeneOverlay({ session }: { session: SpatialSession }): VNode | null {
  const [info, setInfo] = useState(false);
  const bar = session.genes.bar.value;
  const moran = session.moran.text.value;
  if (bar === null && moran === null) return null;
  return (
    <div class="cnx-spatial-corner">
      {bar !== null && (
        <span class="cnx-colorbar" aria-label={`${bar.label}: colour scale 0 to ${shown(bar.max)}`}>
          <span>{bar.label}</span>
          <span>0</span>
          <span class="cnx-ramp" style={{ background: gradient }} />
          <span>{shown(bar.max)}</span>
        </span>
      )}
      {moran !== null && (
        <span class="cnx-moran">
          <strong>Moran's I:</strong> {moran}
          <button type="button" class="cnx-info-button" title="What is Moran's I?" aria-label="What is Moran's I?" aria-haspopup="dialog" onClick={() => setInfo(true)}>
            <Icon name="circle-info" />
          </button>
        </span>
      )}
      <Dialog open={info && moran !== null} title="Spatial autocorrelation (Moran's I)" onClose={() => setInfo(false)}>
        <p>Moran's I tells how clustered a gene's expression is across the section, using each cell's 6 nearest neighbours.</p>
        <ul>
          <li>Near +1: high and low cells sit in patches.</li>
          <li>Near 0: no spatial structure.</li>
          <li>Negative: high and low cells alternate.</li>
        </ul>
      </Dialog>
    </div>
  );
}
