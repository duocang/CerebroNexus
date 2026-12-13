// The variables the boxes under the Trajectory picture compare along pseudotime: the state, a grouping
// column or a number, each as it is for the cells of the trajectory (TRJ-011, TRJ-020).
import type { ColumnReader } from "../projection/columnreader";
import { axisOf, loadAxis } from "../stats/groups/axes";
import { gatherCodes } from "../spatial/data";
import type { TrajectoryData } from "./data";

export const STATE_VARIABLE = "state";

export interface CategoryVariable {
  kind: "category";
  name: string;
  levels: readonly string[];
  colors: readonly string[];
  /** The level of every point of the trajectory. */
  codes: Uint8Array | Uint16Array | Uint32Array;
  /** The level that stands for a missing value, or `null`. */
  naLevel: number | null;
}

export interface NumberVariable {
  kind: "number";
  name: string;
  /** The value of every point of the trajectory. */
  values: Float64Array;
}

export type Variable = CategoryVariable | NumberVariable;

/** Which of the data set's columns are numbers. */
export function isNumeric(reader: ColumnReader, name: string): boolean {
  return reader.manifest.meta.some((c) => c.name === name && c.kind === "numeric");
}

/** The variable `name` for the cells of `data`; `stateColors` are the colours of the states. */
export async function loadVariable(reader: ColumnReader, data: TrajectoryData, stateColors: readonly string[], palette: Readonly<Record<string, readonly string[]>>, name: string): Promise<Variable> {
  if (name === STATE_VARIABLE) return { kind: "category", name, levels: data.state.levels, colors: stateColors, codes: data.state.codes, naLevel: data.state.naLevel };
  if (isNumeric(reader, name)) {
    const all = (await reader.number(name)).values;
    const values = new Float64Array(data.n);
    for (let i = 0; i < data.n; i++) values[i] = all[data.rows[i] as number] as number;
    return { kind: "number", name, values };
  }
  const axis = axisOf(await loadAxis(reader, name), palette[name]);
  return { kind: "category", name, levels: axis.levels, colors: axis.colors, codes: gatherCodes(axis.column.codes, data.rows), naLevel: axis.naLevel };
}
