// Where data sets are added (spec 6.7): a button for the system's file dialog,
// one for its folder dialog (SpatialData stores are folders), one for the
// browser's own file chooser (the file is sent to R), and a field for a path
// typed or pasted. A data set is in the bar as soon as R has the path, and the
// bar says how far the reading is; nothing here waits for it.
import type { VNode } from "preact";
import { useRef, useState } from "preact/hooks";
import type { Sending } from "./model";

export interface AddMenuProps {
  connected: boolean;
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

export function AddMenu({ connected, canUpload, sending, onPick, onPaths, onUpload }: AddMenuProps): VNode {
  const [typed, setTyped] = useState("");
  const chooser = useRef<HTMLInputElement>(null);
  const submit = (): void => {
    const paths = pathsOf(typed);
    if (paths.length === 0) return;
    onPaths(paths);
    setTyped("");
  };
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
