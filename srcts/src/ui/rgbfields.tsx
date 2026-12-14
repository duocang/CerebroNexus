// The three genes of a red/green/blue picture (C-24), the old Viewer's `cerebroRgbGeneFields`: one field, "Co-expression
// (R / G / B)", with the three channels side by side, each with a dot in its colour, the placeholder "gene", and a
// list of the genes to search (the gene field of the old single selectize).
import type { VNode } from "preact";
import { GeneField } from "./genefield";
import type { GeneIndex } from "./genefield";

export const CHANNEL_NAMES = ["Red", "Green", "Blue"] as const;

export interface RgbFieldsProps {
  names: GeneIndex | null;
  /** The gene of each channel (empty for none). */
  channels: readonly string[];
  /** A channel's gene was picked or typed (empty text clears the channel). */
  onChange: (channel: 0 | 1 | 2, text: string) => void;
  onHover?: ((gene: string | null) => void) | undefined;
  /** The words under the fields. */
  note?: string;
  label?: string;
}

export function RgbFields({ names, channels, onChange, onHover, note, label = "Co-expression (R / G / B)" }: RgbFieldsProps): VNode {
  return (
    <div class="cnx-rgb" role="group" aria-label={label}>
      <span class="cnx-label">{label}</span>
      <div class="cnx-rgb-fields">
        {CHANNEL_NAMES.map((name, i) => {
          const channel = i as 0 | 1 | 2;
          return (
            <div key={name} class="cnx-channel">
              <span class="cnx-channel-dot" data-channel={name.toLowerCase()} aria-hidden="true" />
              {names === null ? (
                <input type="text" placeholder="gene" aria-label={`${name} channel gene`} value={channels[i] ?? ""} spellcheck={false} onChange={(e) => onChange(channel, (e.currentTarget as HTMLInputElement).value)} />
              ) : (
                <GeneField names={names} value={channels[i] ?? ""} placeholder="gene" ariaLabel={`${name} channel gene`} onPick={(g) => onChange(channel, g)} onCommit={(t) => onChange(channel, t)} onHover={onHover} />
              )}
            </div>
          );
        })}
      </div>
      {note !== undefined && <small class="cnx-hint">{note}</small>}
    </div>
  );
}
