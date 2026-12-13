// The grouping columns of the Groups page as the composition and the violins
// take them: levels, colours (the user's choice over the data set's over the
// built-in palette), and the codes. Read once each and kept.
import { levelColors } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import type { ColumnReader } from "../../projection/columnreader";
import type { Axis } from "./composition";

/** The grouping columns of the data set that are categorical, in the order the manifest lists them. */
export function groupingColumns(m: Manifest): string[] {
  return m.groups.columns.filter((c) => m.meta.some((x) => x.name === c && x.kind === "categorical"));
}

/** What a column is without the colours the user chose, which come in at the last moment. */
export interface LoadedAxis {
  name: string;
  levels: readonly string[];
  given: ReadonlyArray<string | null> | null;
  naLevel: number | null;
  column: Axis["column"];
}

export async function loadAxis(reader: ColumnReader, name: string): Promise<LoadedAxis> {
  const g = await reader.group(name);
  const meta = reader.manifest.meta.find((c) => c.name === name);
  return { name, levels: g.levels, given: meta !== undefined && meta.kind === "categorical" ? meta.colors : null, naLevel: g.naLevel, column: g.column };
}

/** The axis with its colours; `chosen` is what the user picked on the Colour management page. */
export function axisOf(loaded: LoadedAxis, chosen?: readonly string[]): Axis {
  return { name: loaded.name, levels: loaded.levels, colors: levelColors(loaded.levels.length, loaded.given, chosen), naLevel: loaded.naLevel, column: loaded.column };
}
