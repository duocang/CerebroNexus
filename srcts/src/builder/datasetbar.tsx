// The data set bar (spec 6.11): one entry per data set with its state. It is a
// list of choices: one entry is in the tab order, the arrow keys, Home and End
// move between the entries, and the one the focus is on is the one whose page
// is open.
import type { VNode } from "preact";
import type { BldDataset, BldJob } from "@cnx/bridge";
import { progressOf } from "./jobs";
import { STATUS_LABEL, STATUS_MARK, STATUS_TONE } from "./statuses";

export interface DatasetBarProps {
  datasets: readonly BldDataset[];
  jobs: readonly BldJob[];
  current: string | null;
  /** What goes above the list (the controls that add data sets). */
  header?: VNode;
  onChoose(id: string): void;
}

/** The entry that a key takes the focus to, or `null` when the key is not a move. */
export function moveTarget(key: string, ids: readonly string[], at: number): string | null {
  if (ids.length === 0) return null;
  switch (key) {
    case "ArrowDown":
    case "ArrowRight":
      return ids[Math.min(at + 1, ids.length - 1)] ?? null;
    case "ArrowUp":
    case "ArrowLeft":
      return ids[Math.max(at - 1, 0)] ?? null;
    case "Home":
      return ids[0] ?? null;
    case "End":
      return ids[ids.length - 1] ?? null;
    default:
      return null;
  }
}

export function DatasetBar({ datasets, jobs, current, header, onChoose }: DatasetBarProps): VNode {
  const ids = datasets.map((d) => d.id);
  const onKey = (e: KeyboardEvent): void => {
    const root = e.currentTarget as HTMLElement;
    // the entry the key was pressed on, which is not always the open one
    const from = (e.target as HTMLElement).closest<HTMLElement>("[data-dataset]")?.dataset.dataset ?? current ?? "";
    const at = ids.indexOf(from);
    const target = moveTarget(e.key, ids, at < 0 ? 0 : at);
    if (target === null) return;
    e.preventDefault();
    onChoose(target);
    root.querySelector<HTMLElement>(`[data-dataset="${target}"]`)?.focus();
  };
  return (
    <div class="bld-databar">
      {header}
      {datasets.length === 0 ? (
        <p class="bld-empty">No data sets yet.</p>
      ) : (
        <ul role="listbox" aria-label="Data sets" onKeyDown={onKey}>
          {datasets.map((d) => {
            const mine = progressOf(jobs, d.id);
            const share = mine.fraction === null ? "" : ` ${Math.round(mine.fraction * 100)}%`;
            return (
              <li
                key={d.id}
                role="option"
                aria-selected={d.id === current}
                tabIndex={d.id === current ? 0 : -1}
                data-dataset={d.id}
                data-status={d.status}
                class={`bld-dataset bld-tone-${STATUS_TONE[d.status]}`}
                title={d.detail ?? undefined}
                onClick={() => onChoose(d.id)}
              >
                <span class="bld-dataset-name">{d.name}</span>
                <span class="bld-dataset-status">
                  <span class="bld-mark" aria-hidden="true">
                    {STATUS_MARK[d.status]}
                  </span>{" "}
                  {STATUS_LABEL[d.status]}
                  {share}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
