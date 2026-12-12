// The Colour management page (SHL-601): one folding box for each grouping
// column, one colour for each of its levels. A choice goes to the shell, and
// every page that colours by the column uses it at once. Nothing is read but
// the level names.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { DEFAULT_PALETTE, levelColors } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import { Card, ColorPicker } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { groupNames, loadLevels } from "../projection/data";

interface Column {
  name: string;
  levels: string[];
  given: Array<string | null> | null;
}

function ColumnBox({ column, chosen, onChange }: { column: Column; chosen: readonly string[] | undefined; onChange: (colors: string[] | null) => void }): VNode {
  const colors = levelColors(column.levels.length, column.given, chosen);
  return (
    <div class="cnx-colour-column" data-column={column.name}>
      <Card title={`${column.name} (${column.levels.length})`} collapsible collapsed>
        <div class="cnx-colour-levels">
          {column.levels.map((level, i) => (
            <ColorPicker
              key={level}
              label={level}
              value={colors[i] as string}
              swatches={DEFAULT_PALETTE}
              onChange={(c) => {
                const next = [...colors];
                next[i] = c;
                onChange(next);
              }}
            />
          ))}
        </div>
        <button type="button" disabled={chosen === undefined} onClick={() => onChange(null)}>
          Reset {column.name}
        </button>
      </Card>
    </div>
  );
}

export function ColourManagementPage({ shell, dataset, report }: PageProps): VNode {
  const [columns, setColumns] = useState<Column[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    report(null);
    void dataset.manifest().then(async (m: Manifest) => {
      try {
        const loaded = await Promise.all(groupNames(m).map(async (name) => ({ name, ...(await loadLevels(dataset, m, name)) })));
        if (live) setColumns(loaded);
      } catch (e) {
        if (live) setFailure(e instanceof Error ? e.message : String(e));
      }
    });
    return () => {
      live = false;
    };
  }, [dataset]);
  const chosen = shell.palette.value;
  return (
    <section class="cnx-colours" aria-label="Colour management">
      <p class="cnx-hint">The colour of each level of a grouping column, used on every page. A change shows at once.</p>
      {failure !== null && (
        <p class="cnx-error" role="alert">
          {failure}
        </p>
      )}
      {columns === null && failure === null && <p class="cnx-loading">Loading…</p>}
      {columns?.length === 0 && <p class="cnx-hint">This data set has no grouping column.</p>}
      {columns?.map((c) => (
        <ColumnBox key={c.name} column={c} chosen={chosen[c.name]} onChange={(colors) => shell.setPalette(c.name, colors)} />
      ))}
    </section>
  );
}
