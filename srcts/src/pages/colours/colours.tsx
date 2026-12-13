// The Colour management page (SHL-601): one box for each grouping column, one
// colour for each of its levels, three boxes to a row as in the old Viewer. A
// choice goes to the shell, and every page that colours by the column uses it
// at once. Nothing is read but the level names.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { DEFAULT_PALETTE, levelColors } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import { Box, ColorField, LoadingCard, PageHeader } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { groupNames, loadLevels } from "../projection/data";

export const COLOURS_SUBTITLE = "Set the group colours used throughout CerebroNexus.";
export const COLOURS_INFO = { title: "Colours for groups", body: "Set group colours for all Viewer pages." };

interface Column {
  name: string;
  levels: string[];
  given: Array<string | null> | null;
}

/** The columns that have colours: the grouping columns, and the cell cycle column when the data set names one. */
export function colourColumns(m: Manifest): string[] {
  const names = groupNames(m);
  const cycle = m.groups.cell_cycle;
  const categorical = cycle !== null && cycle !== undefined && m.meta.some((x) => x.name === cycle && x.kind === "categorical");
  return categorical && !names.includes(cycle) ? [...names, cycle] : names;
}

function ColumnBox({ column, chosen, onChange }: { column: Column; chosen: readonly string[] | undefined; onChange: (colors: string[] | null) => void }): VNode {
  const colors = levelColors(column.levels.length, column.given, chosen);
  return (
    <div class="cnx-colour-column" data-column={column.name}>
      <Box title={column.name}>
        <div class="cnx-colour-levels">
          {column.levels.map((level, i) => (
            <ColorField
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
      </Box>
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
        const loaded = await Promise.all(colourColumns(m).map(async (name) => ({ name, ...(await loadLevels(dataset, m, name)) })));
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
      <PageHeader title="Colour management" subtitle={COLOURS_SUBTITLE} info={COLOURS_INFO} />
      {failure !== null && (
        <p class="cnx-error" role="alert">
          {failure}
        </p>
      )}
      {columns === null && failure === null && <LoadingCard />}
      {columns?.length === 0 && <p class="cnx-hint">This dataset has no grouping column.</p>}
      <div class="cnx-colour-grid">
        {columns?.map((c) => (
          <ColumnBox key={c.name} column={c} chosen={chosen[c.name]} onChange={(colors) => shell.setPalette(c.name, colors)} />
        ))}
      </div>
    </section>
  );
}
