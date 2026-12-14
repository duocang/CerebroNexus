// The control that attaches files to a data set (spec 6.11): a button for the
// system's file dialog, and a box for a path typed in. Both go to R, which
// checks the files and edits the recipe; what it refuses comes back as a
// refusal and as the notice in the status bar.
import type { VNode } from "preact";
import { useState } from "preact/hooks";

export type AttachKind = "tables" | "markers" | "immune" | "hla";

export interface AttachAddProps {
  dataset: string;
  kind: AttachKind;
  /** The text of the button. */
  label: string;
  connected: boolean;
  /** What goes with the files: for the markers, the level they are for. */
  params?: Record<string, unknown>;
  onAction(name: string, params: Record<string, unknown>): void;
}

export function AttachAdd({ dataset, kind, label, connected, params, onAction }: AttachAddProps): VNode {
  const [typed, setTyped] = useState("");
  const send = (): void => {
    const path = typed.trim();
    if (path === "") return;
    onAction("attach_paths", { dataset, kind, paths: [path], ...params });
    setTyped("");
  };
  return (
    <div class="bld-attach-add" data-attach={kind}>
      <button type="button" data-action={`attach-${kind}`} disabled={!connected} onClick={() => onAction("pick", { kind: `attach_${kind}`, dataset, ...params })}>
        {label}
      </button>
      <input
        type="text"
        aria-label={`${label}: a path`}
        data-field={`attach.${kind}.path`}
        placeholder="or type a path"
        value={typed}
        disabled={!connected}
        onInput={(e) => setTyped((e.currentTarget as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") send();
        }}
      />
      <button type="button" data-action={`attach-${kind}-path`} disabled={!connected || typed.trim() === ""} onClick={send}>
        Add
      </button>
    </div>
  );
}
