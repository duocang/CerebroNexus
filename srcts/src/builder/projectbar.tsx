// The Project (spec 6.10): where the recipe is kept, saving as a Project,
// opening one, and the cache. Everything shown is what R last said in
// `bld_state.project`; the buttons only ask. There is no "unsaved" state to
// show: a Project is written by R a second after each change.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { BldProject, BldRecentProject } from "@cnx/bridge";

export interface ProjectBarProps {
  project: BldProject | null;
  /** The workspace holds data sets that no Project keeps: opening a Project replaces them, and the user is asked first. */
  unsaved: boolean;
  connected: boolean;
  onAction(name: string, params?: Record<string, unknown>): void;
}

/** A size in the unit that reads best: `3.4 GB`, `210 KB`. */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = -1;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** What waits for the user's yes: opening a Project over unsaved data sets, or clearing the whole cache. */
type Pending = { kind: "open"; params: Record<string, unknown> } | { kind: "clear" };

function Recent({ items, disabled, onOpen, onForget }: { items: readonly BldRecentProject[]; disabled: boolean; onOpen(path: string): void; onForget(path: string): void }): VNode | null {
  if (items.length === 0) return null;
  return (
    <ul class="bld-recent" aria-label="Recent Projects" data-list="recent">
      {items.map((r) => (
        <li key={r.path} data-recent={r.path} data-exists={String(r.exists)}>
          <span class="bld-recent-name">{r.name}</span> <small class="bld-path">{r.path}</small>
          {r.exists ? (
            <button type="button" data-action="open-recent" disabled={disabled} onClick={() => onOpen(r.path)}>
              Open
            </button>
          ) : (
            <small> No Project there any more.</small>
          )}
          <button type="button" data-action="forget-recent" disabled={disabled} onClick={() => onForget(r.path)}>
            Forget
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ProjectBar({ project, unsaved, connected, onAction }: ProjectBarProps): VNode | null {
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  // the size of the cache is asked for once, when the page can ask
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (connected && project !== null && !asked) {
      setAsked(true);
      onAction("cache_info");
    }
  }, [connected, project !== null, asked]);
  if (project === null) return null;
  const open = project.path !== null;
  const off = !connected;
  const ask = (params: Record<string, unknown>): void => {
    if (unsaved) setPending({ kind: "open", params });
    else onAction("open_project", params);
  };
  const typedPath = typed.trim();
  return (
    <section class="bld-projectbar" aria-label="Project" data-field="project">
      <p class="bld-project-line" data-field="project.name">
        {open ? (
          <>
            <strong>{project.name}</strong> <small class="bld-path">{project.path}</small>
            {project.readonly && <span class="bld-badge"> Read-only</span>}
          </>
        ) : (
          <span class="bld-hint">Not saved as a Project. Your data sets are kept for this session only.</span>
        )}
      </p>
      <div class="bld-project-buttons">
        {!open && (
          <button type="button" data-action="save-project" disabled={off} onClick={() => onAction("save_project")}>
            Save as Project
          </button>
        )}
        <button type="button" data-action="open-project" disabled={off} onClick={() => ask({})}>
          Open Project
        </button>
        {open && (
          <button type="button" data-action="close-project" disabled={off} onClick={() => onAction("close_project")}>
            Close Project
          </button>
        )}
        {open && project.readonly && (
          <button type="button" data-action="take-lock" disabled={off} onClick={() => onAction("take_lock")}>
            Take over
          </button>
        )}
      </div>
      <details class="bld-project-typed">
        <summary>Type a folder</summary>
        <label class="bld-field">
          <span class="bld-field-label">Project folder</span>
          <input type="text" data-field="project.path" placeholder="Folder path" value={typed} disabled={off} onInput={(e) => setTyped((e.currentTarget as HTMLInputElement).value)} />
        </label>
        <div class="bld-project-buttons">
          {!open && (
            <button type="button" data-action="save-project-here" disabled={off || typedPath === ""} onClick={() => onAction("save_project", { path: typedPath })}>
              Save here
            </button>
          )}
          <button type="button" data-action="open-project-here" disabled={off || typedPath === ""} onClick={() => ask({ path: typedPath })}>
            Open here
          </button>
        </div>
      </details>
      {pending?.kind === "open" && (
        <p class="bld-confirm" role="alert" data-field="project.confirm">
          The data sets in the Builder are not saved in a Project. Opening a Project replaces them.{" "}
          <button
            type="button"
            data-action="confirm-open"
            onClick={() => {
              onAction("open_project", { ...pending.params, replace: true });
              setPending(null);
            }}
          >
            Replace them
          </button>{" "}
          <button type="button" data-action="cancel-confirm" onClick={() => setPending(null)}>
            Keep them
          </button>
        </p>
      )}
      {project.note !== null && (
        <p class="bld-project-note" role="status" data-field="project.note">
          {project.note}
        </p>
      )}
      {project.error !== null && (
        <p class="bld-error" role="alert" data-field="project.error">
          {project.error}
        </p>
      )}
      {project.collecting !== null && (
        <p class="bld-project-note" role="status" data-field="project.collecting">
          {project.collecting === 1 ? "Copying 1 source file into the Project." : `Copying ${project.collecting} source files into the Project.`}
        </p>
      )}
      <Recent items={project.recent} disabled={off} onOpen={(path) => ask({ path })} onForget={(path) => onAction("forget_project", { path })} />
      <p class="bld-project-cache" data-field="project.cache">
        <span>Cache: {project.cache_bytes === null ? "not measured" : sizeText(project.cache_bytes)}</span>{" "}
        <button type="button" data-action="cache-measure" disabled={off} onClick={() => onAction("cache_info")}>
          Measure
        </button>{" "}
        <button type="button" data-action="cache-clean" disabled={off} onClick={() => onAction("clean_cache", { mode: "unused" })}>
          Clean up
        </button>{" "}
        {pending?.kind === "clear" ? (
          <>
            <small>Everything in the cache is removed and the data sets are read again.</small>{" "}
            <button
              type="button"
              data-action="confirm-clear"
              onClick={() => {
                onAction("clean_cache", { mode: "all" });
                setPending(null);
              }}
            >
              Clear it
            </button>{" "}
            <button type="button" data-action="cancel-confirm" onClick={() => setPending(null)}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" data-action="cache-clear" disabled={off} onClick={() => setPending({ kind: "clear" })}>
            Clear all
          </button>
        )}
      </p>
    </section>
  );
}
