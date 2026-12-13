// The toolbar of the Gene expression page, in the order of the old page:
// Projection, Display mode, the genes (or the three channels of RGB), then the
// options of the mode, and the sentences about genes that are missing or whose
// layout fell back.
import type { VNode } from "preact";
import { Select } from "@cnx/ui";
import { spaceOptions } from "../projection/trajectoryspace";
import { GeneSelector } from "./geneselector";
import { RGB_NOTE } from "./info";
import { PreviewCard } from "./summaryview";
import type { DisplayMode, ExpressionSession } from "./session";
import { CHANNEL_COLORS } from "./summary";

const MODES: ReadonlyArray<{ value: DisplayMode; label: string }> = [
  { value: "combined", label: "Mean expression" },
  { value: "separate", label: "Separate panels" },
  { value: "rgb", label: "RGB co-expression" },
];
const CHANNELS = ["Red", "Green", "Blue"] as const;

const isMode = (v: string): v is DisplayMode => MODES.some((m) => m.value === v);

export function ExpressionToolbar({ session: s }: { session: ExpressionSession }): VNode | null {
  const names = s.names.value;
  if (names === null) return null;
  const genes = s.genes.value;
  const mode = s.displayMode.value;
  return (
    <>
      <div class="cnx-controls cnx-expression-toolbar">
        <Select label="Projection" value={s.projection.value} options={spaceOptions(s.choices, true)} onChange={(id) => void s.setProjection(id)} />
        <Select label="Display mode" value={mode} options={MODES} onChange={(v) => isMode(v) && void s.setDisplayMode(v)} />
        {mode !== "rgb" && (
          <div class="cnx-gene-box">
            <GeneSelector compact label="Gene(s)" names={names} chosen={genes} missing={s.missing.value} onText={(t) => void s.addText(t)} onToggle={(g) => void (genes.includes(g) ? s.removeGene(g) : s.setGenes([...genes, g]))} onClear={() => void s.setGenes([])} onHover={(g) => s.hoverGene(g)} />
            {s.preview.value !== null && <PreviewCard preview={s.preview.value} />}
          </div>
        )}
        {mode === "rgb" && (
          <div class="cnx-rgb" role="group" aria-label="Co-expression (R / G / B)">
            <span class="cnx-label">Co-expression (R / G / B)</span>
            <div class="cnx-rgb-fields">
              {CHANNELS.map((name, i) => (
                <label key={name} class="cnx-channel">
                  <span class="cnx-channel-dot" style={{ background: CHANNEL_COLORS[i] }} aria-hidden="true" />
                  <input type="text" placeholder="gene" aria-label={`${name} channel gene`} value={s.channels.value[i] ?? ""} spellcheck={false} onChange={(e) => void s.setChannel(i as 0 | 1 | 2, (e.currentTarget as HTMLInputElement).value)} />
                </label>
              ))}
            </div>
            <small class="cnx-hint">{RGB_NOTE}</small>
          </div>
        )}
        {mode === "rgb" && (
          <Select
            label="RGB layout"
            value={s.layout.value}
            options={[
              { value: "merged", label: "Composite RGB" },
              { value: "split", label: "Separate channels" },
            ]}
            onChange={(v) => void s.setLayout(v === "split" ? "split" : "merged")}
          />
        )}
        {mode === "separate" && genes.length >= 2 && (
          <Select
            label="Panel colours"
            value={s.scale.value}
            options={[
              { value: "shared", label: "Shared scale" },
              { value: "own", label: "Distinct colours" },
            ]}
            onChange={(v) => void s.setScale(v === "own" ? "own" : "shared")}
          />
        )}
      </div>
      {s.notice.value !== null && (
        <div class="cnx-gene-validation" role="status">
          {s.notice.value}
        </div>
      )}
      {s.missing.value.length > 0 && (
        <div class="cnx-gene-validation" role="status">
          <span aria-hidden="true">{"⚠"}</span> <span>Not found in this data set:</span> <strong>{s.missing.value.join(", ")}</strong>
        </div>
      )}
    </>
  );
}
