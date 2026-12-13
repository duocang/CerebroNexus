// Save, load and share the view of the Linked views page (LNK-080 to LNK-084).
import { useEffect, useRef, useState } from "preact/hooks";
import type { VNode } from "preact";
import { saveBlob } from "@cnx/charts";
import { Dialog, Icon } from "@cnx/ui";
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

export interface SaveGate {
  /** What the file is waiting for, or `null` when it can be made. */
  waiting: string | null;
  /** The barcodes of the selection once they are read; `null` when too many are selected to list them. */
  names: string[] | null;
}

/** Saving and sharing wait for the panels and for the names of the selected cells: a file made before is half a view (CT-11, LNK-084). */
export function useSaveGate(session: LinkedSession | null): SaveGate {
  const selection = session?.state.value.selection ?? null;
  const [named, setNamed] = useState<{ of: unknown; names: string[] | null } | null>(null);
  useEffect(() => {
    let live = true;
    if (selection === null || session === null) return;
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
  const waiting = session === null || session.status.value !== "ready" || session.pending.value > 0 ? "The workspace is waiting for its panels." : selection !== null && named?.of !== selection ? "The workspace is waiting for the names of the selected cells." : null;
  return { waiting, names: selection === null ? null : (named?.names ?? null) };
}

/** What the last save, load or share said, over the top of the canvas so that it moves nothing; a click puts it away. */
export function ViewBanner({ session, gate }: { session: LinkedSession; gate: SaveGate }): VNode | null {
  const note = session.viewNote.value;
  if (gate.waiting !== null && session.state.value.selection !== null) {
    return (
      <p class="cnx-view-note" role="status" data-view-wait>
        {gate.waiting}
      </p>
    );
  }
  if (note === null) return null;
  return (
    <p class="cnx-view-note" role={note.kind === "error" ? "alert" : "status"} data-view-note={note.kind} title="Click to put this away" onClick={() => (session.viewNote.value = null)}>
      {note.text}
    </p>
  );
}

export function ViewMenu({ session, shell, gate, onPng }: { session: LinkedSession; shell: Pick<Shell, "palette" | "setPalette" | "datasetKey" | "entries">; gate: SaveGate; onPng?: () => Promise<void> }): VNode {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const selection = session.state.value.selection;
  const { waiting, names } = gate;

  const save = (): void => {
    if (waiting !== null) return;
    const text = viewText(viewOf(session, names), true);
    const file = `linked-view-${(shell.datasetKey.value ?? "data").replace(/[^\w.-]+/g, "_")}-${stamp(new Date())}.json`;
    saveBlob(new Blob([text], { type: "application/json" }), file);
    session.lastExport.value = { kind: "json", file, json: text };
    session.viewNote.value = { kind: "info", text: selection !== null && names === null ? `Saved the view as ${file}. The selection is too large to list by name, so it is saved as a bitmap of rows.` : `Saved the view as ${file}.` };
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

  const wait = waiting ?? undefined;
  return (
    <>
      <button type="button" class="cnx-share-button" data-action="share" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon name="share-alt" />
        Share
      </button>
      <Dialog open={open} title="Share view" onClose={() => setOpen(false)}>
        <div class="cnx-share" role="group" aria-label="View">
          <p class="cnx-share-kicker">View configuration</p>
          <p>Download this display state and its selected cell barcodes as JSON, then open it in another compatible CerebroNexus session. Source data stays on this device.</p>
          <h3>Image</h3>
          <p>Download the current view as an image.</p>
          <button type="button" data-action="save-png" disabled={waiting !== null} title={wait ?? "Download the current view as a PNG"} onClick={() => void onPng?.()}>
            <Icon name="download" />
            Download PNG
          </button>
          <h3>View JSON</h3>
          <p>Download or open a validated view configuration.</p>
          <div class="cnx-view-menu">
            <button type="button" data-action="save-view" disabled={waiting !== null} title={wait ?? "Save the view as a file"} onClick={save}>
              <Icon name="download" />
              Download JSON
            </button>
            <button type="button" data-action="load-view" onClick={() => input.current?.click()}>
              Open JSON
            </button>
            <button type="button" data-action="share-link" disabled={waiting !== null} title={wait ?? "Make a link that opens this view"} onClick={() => void share()}>
              <Icon name="share-alt" />
              Copy link
            </button>
          </div>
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
        </div>
      </Dialog>
    </>
  );
}
