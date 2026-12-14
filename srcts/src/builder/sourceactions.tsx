// What the user can do about the source file of a data set (spec 6.10): read
// it again when it changed, point the data set at it when it moved, copy it
// into the Project. Which of these is offered follows the state R reports; the
// buttons only ask.
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import type { BldDataset, BldProject } from "@cnx/bridge";
import type { RecipeDataset } from "./recipe";

export interface SourceActionsProps {
  dataset: BldDataset;
  recipe: RecipeDataset;
  project: BldProject | null;
  connected: boolean;
  onAction(name: string, params: Record<string, unknown>): void;
}

export function SourceActions({ dataset, recipe, project, connected, onAction }: SourceActionsProps): VNode | null {
  const [typed, setTyped] = useState("");
  const kind = recipe.source.kind;
  if (kind !== "file" && kind !== "upload") return null;
  const locked = project?.readonly === true;
  const off = !connected || locked;
  const changed = dataset.status === "changed";
  const lost = dataset.status === "relink";
  // a file that was added by its path can be copied into a Project; an upload already is in one
  const collect = kind === "file" && project?.path != null && !lost;
  if (!changed && !lost && !collect) return null;
  const id = dataset.id;
  const find = typed.trim();
  return (
    <div class="bld-source-actions" data-field="source.actions">
      {changed && (
        <button type="button" data-action="reread-source" disabled={off} onClick={() => onAction("reread_source", { dataset: id })}>
          Read the file again
        </button>
      )}
      {(lost || changed) && (
        <button type="button" data-action="relink-source" disabled={off} onClick={() => onAction("relink_source", { dataset: id })}>
          Find the file
        </button>
      )}
      {collect && (
        <button type="button" data-action="collect-source" disabled={off} onClick={() => onAction("collect_sources", { dataset: id })}>
          Copy into the Project
        </button>
      )}
      {(lost || changed) && (
        <label class="bld-field">
          <span class="bld-field-label">Or type where the file is</span>
          <input
            type="text"
            data-field="source.relink"
            value={typed}
            disabled={off}
            onInput={(e) => setTyped((e.currentTarget as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && find !== "") {
                onAction("relink_source", { dataset: id, path: find });
                setTyped("");
              }
            }}
          />
        </label>
      )}
    </div>
  );
}
