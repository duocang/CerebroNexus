// The output bar (spec 6.11): where the result goes and what it will contain,
// as far as the recipe knows it. The options are in the recipe from the start
// and can be changed at any time.
import type { VNode } from "preact";
import type { BldIssue } from "@cnx/bridge";
import { ChoiceField, TextField } from "./fields";
import { IssueList } from "./issuelist";
import type { Recipe } from "./recipe";
import { outputOf } from "./recipe";

export interface OutputBarProps {
  recipe: Recipe;
  issues: readonly BldIssue[];
  refusals: number;
  connected: boolean;
  onSet(key: string, value: unknown): void;
}

const KINDS = [
  { value: "app", label: "App" },
  { value: "datasets", label: "Data sets only" },
];

export function OutputBar({ recipe, issues, refusals, connected, onSet }: OutputBarProps): VNode {
  const out = outputOf(recipe);
  return (
    <aside class="bld-outputbar" aria-label="Output">
      <h2>Output</h2>
      <TextField field="output.name" label="Name" value={out.name ?? ""} refusals={refusals} disabled={!connected} onCommit={(v) => onSet("name", v === "" ? null : v)} />
      <ChoiceField field="output.kind" label="Kind" value={out.kind} options={KINDS} disabled={!connected} onCommit={(v) => onSet("kind", v)} />
      <p class="bld-output-dir" data-field="output.dir">
        <span class="bld-field-label">Folder</span>
        <span>{out.dir ?? "Chosen when you build"}</span>
      </p>
      <p class="bld-output-summary" data-field="datasets">
        {out.datasets === 1 ? "1 data set" : `${out.datasets} data sets`} will be built.
      </p>
      <IssueList id="bld-issues-output" title="To look at" issues={issues} />
    </aside>
  );
}
