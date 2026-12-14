// Where data sets are added (spec 6.7): a button for the system's file dialog,
// one for its folder dialog (SpatialData stores are folders), one for the
// browser's own file chooser (the file is sent to R), and a field for a path
// typed or pasted. A data set is in the bar as soon as R has the path, and the
// bar says how far the reading is; nothing here waits for it.
import type { VNode } from "preact";
import { useRef, useState } from "preact/hooks";
import type { BldExample } from "@cnx/bridge";
import type { Sending } from "./model";

export interface AddMenuProps {
  connected: boolean;
  /** The bundled examples; a click adds one as a data set. */
  examples: readonly BldExample[];
  onExample(id: string): void;
  /** A public demonstration: the examples are all there is to add. */
  demo: boolean;
  /** `false` when R gave this page no address to upload to. */
  canUpload: boolean;
  sending: readonly Sending[];
  onPick(kind: "dataset_files" | "dataset_folder"): void;
  onPaths(paths: readonly string[]): void;
  onUpload(files: readonly File[]): void;
}

/** The paths in what was typed: one per line, quotes (as a file manager copies them) taken off. */
export function pathsOf(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^"(.*)"$/, "$1"))
    .filter((line) => line !== "");
}

function Examples({ examples, connected, open, onExample }: { examples: readonly BldExample[]; connected: boolean; open: boolean; onExample(id: string): void }): VNode | null {
  if (examples.length === 0) return null;
  return (
    <details class="bld-examples" data-field="examples" open={open}>
      <summary>Examples</summary>
      <ul>
        {examples.map((e) => (
          <li key={e.id}>
            <button type="button" data-example={e.id} title={e.detail} disabled={!connected} onClick={() => onExample(e.id)}>
              {e.label}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function AddMenu({ connected, examples, onExample, demo, canUpload, sending, onPick, onPaths, onUpload }: AddMenuProps): VNode {
  const [typed, setTyped] = useState("");
  const chooser = useRef<HTMLInputElement>(null);
  const submit = (): void => {
    const paths = pathsOf(typed);
    if (paths.length === 0) return;
    onPaths(paths);
    setTyped("");
  };
  if (demo) {
    return (
      <section class="bld-add" aria-label="Add data sets" data-mode="demo">
        <p class="bld-hint" data-field="demo.note">
          This is a demonstration: it works with the bundled examples only.
        </p>
        <Examples examples={examples} connected={connected} open={true} onExample={onExample} />
      </section>
    );
  }
  return (
    <section class="bld-add" aria-label="Add data sets">
      <div class="bld-add-buttons">
        <button type="button" data-action="add-files" disabled={!connected} onClick={() => onPick("dataset_files")}>
          Add files
        </button>
        <button type="button" data-action="add-folder" disabled={!connected} onClick={() => onPick("dataset_folder")}>
          Add folder
        </button>
        <button type="button" data-action="upload" disabled={!connected || !canUpload} onClick={() => chooser.current?.click()}>
          Upload
        </button>
        <input
          ref={chooser}
          class="bld-hidden"
          type="file"
          multiple
          data-field="upload.files"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const input = e.currentTarget as HTMLInputElement;
            const files = Array.from(input.files ?? []);
            input.value = "";
            if (files.length > 0) onUpload(files);
          }}
        />
      </div>
      <label class="bld-field bld-add-path">
        <span class="bld-field-label">Path</span>
        <input
          type="text"
          data-field="add.path"
          placeholder="File or folder path, then Enter"
          value={typed}
          disabled={!connected}
          onInput={(e) => setTyped((e.currentTarget as HTMLInputElement).value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
        />
      </label>
      <Examples examples={examples} connected={connected} open={false} onExample={onExample} />
      {sending.length > 0 && (
        <ul class="bld-sending" aria-label="Files being sent">
          {sending.map((s) => (
            <li key={s.id} data-sending={s.name}>
              {s.name} <small>{s.size === 0 ? "" : `${Math.round((s.sent / s.size) * 100)}%`}</small>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
