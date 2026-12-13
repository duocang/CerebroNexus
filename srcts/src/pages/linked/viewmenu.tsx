// Save, load and share the view of the Linked views page (LNK-080 to LNK-084).
import { useEffect, useRef, useState } from "preact/hooks";
import type { VNode } from "preact";
import { saveBlob } from "@cnx/charts";
import { locationSearch } from "../shell/pages";
import type { Shell } from "../shell/state";
import type { LinkedSession } from "./session";
import { makeLink } from "./link";
import { MAX_VIEW_BYTES, viewText, ViewError } from "./view";
import { loadView, namesOf, viewOf } from "./viewapply";

const stamp = (d: Date): string => d.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

/** The colours of the view become the data set's colours for every page (the palette is the shell's). */
export function takePalette(shell: Pick<Shell, "palette" | "setPalette">, palette: Readonly<Record<string, readonly string[]>>): void {
  for (const k of Object.keys(shell.palette.value)) if (!(k in palette)) shell.setPalette(k, null);
  for (const [k, v] of Object.entries(palette)) shell.setPalette(k, v);
}

export function ViewMenu({ session, shell }: { session: LinkedSession; shell: Pick<Shell, "palette" | "setPalette" | "datasetKey" | "entries"> }): VNode {
  const input = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState<string | null>(null);
  const note = session.viewNote.value;
  const selection = session.state.value.selection;
  // the barcodes of the selection are listed in the file, so the file waits until they are read (CT-11)
  const [named, setNamed] = useState<{ of: unknown; names: string[] | null } | null>(null);
  useEffect(() => {
    let live = true;
    if (selection === null) return;
    namesOf(session).then(
      (names) => live && setNamed({ of: selection, names }),
      (e: unknown) => {
        if (live) session.viewNote.value = { kind: "error", text: `The cell names could not be read: ${e instanceof Error ? e.message : String(e)}` };
      },
    );
    return () => {
      live = false;
    };
  }, [session, selection]);
  const waiting = session.status.value !== "ready" || session.pending.value > 0 ? "The workspace is waiting for its panels." : selection !== null && named?.of !== selection ? "The workspace is waiting for the names of the selected cells." : null;

  const save = (): void => {
    if (waiting !== null) return;
    const text = viewText(viewOf(session, selection === null ? null : (named?.names ?? null)), true);
    const file = `linked-view-${(shell.datasetKey.value ?? "data").replace(/[^\w.-]+/g, "_")}-${stamp(new Date())}.json`;
    saveBlob(new Blob([text], { type: "application/json" }), file);
    session.lastExport.value = { kind: "json", file, json: text };
    session.viewNote.value = { kind: "info", text: selection !== null && named?.names === null ? `Saved the view as ${file}. The selection is too large to list by name, so it is saved as a bitmap of rows.` : `Saved the view as ${file}.` };
  };

  const share = async (): Promise<void> => {
    if (waiting !== null) return;
    try {
      const where = window.location;
      const made = await makeLink(session, `${where.origin}${where.pathname}${locationSearch("linked_views", shell.datasetKey.value, shell.entries.value.length >= 2)}`);
      setLink(made.url);
      session.lastExport.value = { kind: "link", url: made.url, withSelection: made.withSelection, note: made.note };
      const copied = await navigator.clipboard?.writeText(made.url).then(
        () => true,
        () => false,
      );
      session.viewNote.value = { kind: "info", text: `${copied === true ? "Link copied." : "Link made; copy it from the box."}${made.note === null ? "" : ` ${made.note}`}` };
    } catch (e) {
      setLink(null);
      session.viewNote.value = { kind: "error", text: e instanceof Error ? e.message : String(e) };
    }
  };

  const load = async (file: File): Promise<void> => {
    try {
      if (file.size > MAX_VIEW_BYTES) throw new ViewError(`The view is not valid: the file is larger than ${MAX_VIEW_BYTES / 1024 / 1024} MB.`);
      const doc = await loadView(session, await file.text());
      takePalette(shell, doc.state.palette);
      session.viewNote.value = { kind: "info", text: `Loaded the view from ${file.name}.` };
    } catch (e) {
      session.viewNote.value = { kind: "error", text: e instanceof Error ? e.message : String(e) };
    }
  };

  return (
    <div class="cnx-view-menu" role="group" aria-label="View">
      <button type="button" data-action="save-view" disabled={waiting !== null} title={waiting ?? "Save the view as a file"} onClick={save}>
        Save view
      </button>
      {waiting !== null && (
        <span class="cnx-hint" role="status" data-view-wait>
          {waiting}
        </span>
      )}
      <button type="button" data-action="share-link" disabled={waiting !== null} title={waiting ?? "Make a link that opens this view"} onClick={() => void share()}>
        Copy link
      </button>
      <button type="button" data-action="load-view" onClick={() => input.current?.click()}>
        Load view
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        aria-label="View file"
        hidden
        onChange={(e) => {
          const el = e.currentTarget as HTMLInputElement;
          const file = el.files?.[0];
          if (file !== undefined) void load(file);
          el.value = "";
        }}
      />
      {link !== null && <input type="text" class="cnx-link-box" readOnly aria-label="Link to this view" value={link} onFocus={(e) => (e.currentTarget as HTMLInputElement).select()} />}
      {note !== null && (
        <p class={note.kind === "error" ? "cnx-error" : "cnx-status"} role={note.kind === "error" ? "alert" : "status"} data-view-note={note.kind}>
          {note.text}
        </p>
      )}
    </div>
  );
}
