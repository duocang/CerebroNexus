// The problems of one place, a data set or the output. R found them; the user
// can only say "I know" to a warning, which is a change of the recipe like any
// other (spec 6.11).
import type { VNode } from "preact";
import type { BldIssue } from "@cnx/bridge";
import { fieldLabel } from "./issues";

export interface IssueListProps {
  id: string;
  title: string;
  issues: readonly BldIssue[];
  /** Absent where a warning cannot be acknowledged (a problem of the output). */
  onAcknowledge?(issue: BldIssue): void;
}

export function IssueList({ id, title, issues, onAcknowledge }: IssueListProps): VNode | null {
  if (issues.length === 0) return null;
  return (
    <section class="bld-issues" id={id} tabIndex={-1} aria-label={title}>
      <h3>{title}</h3>
      <ul>
        {issues.map((i) => (
          <li key={`${i.code}|${i.field}|${i.fact}`} data-level={i.level} data-code={i.code} data-acknowledged={i.acknowledged ? "true" : undefined}>
            <span class="bld-issue-level">{i.level === "blocking" ? "Must fix" : i.acknowledged ? "Noted" : "Note"}</span>
            <span class="bld-issue-text">
              {i.message}
              {i.field !== "" && <small> ({fieldLabel(i.field)})</small>}
            </span>
            {onAcknowledge !== undefined && i.level === "warning" && !i.acknowledged && (
              <button type="button" onClick={() => onAcknowledge(i)}>
                Got it
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
