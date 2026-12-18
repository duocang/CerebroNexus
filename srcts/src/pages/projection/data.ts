// What the Projection page takes from a data set: the coordinates of a
// projection, the codes and colours of a grouping column, and the starting
// choices the data set's author made (PRJ-002).
import type { Manifest } from "@cnx/protocol";
import { ProtocolError } from "@cnx/protocol";
import type { Dataset } from "@cnx/dataset";
import type { CategoricalColumn, NumericColumn } from "@cnx/derive";
import { levelColors } from "@cnx/derive";
import type { OverlayLayer } from "@cnx/render";
import type { Bounds } from "@cnx/state";
import type { TrajectoryData } from "../trajectory/data";

type MetaColumn = Manifest["meta"][number];
export type Projection = Manifest["projections"][number];

export interface SpaceData {
  id: string;
  name: string;
  dims: 2 | 3;
  xy: Float32Array;
  z: Float32Array | null;
  bounds: Bounds;
  axes: readonly string[];
  /** Set when the space is a trajectory: which cells it has, and what it draws between them (FP-13). */
  trajectory?: TrajectoryPart;
}

/** What a trajectory has that a projection has not: only some of the cells, the edges between its states, and a state and a pseudotime for each cell. */
export interface TrajectoryPart {
  /** One byte per cell of the data set, 1 for a cell on the trajectory; the others have no place in the space and are never drawn. */
  present: Uint8Array;
  /** For each cell of the data set, its place among the points of the trajectory, or -1. */
  at: Int32Array;
  data: TrajectoryData;
  /** What the panel draws over the points; one object for the life of the space, so the renderer keeps its copy. */
  overlay: OverlayLayer | null;
}

export interface GroupData {
  name: string;
  column: CategoricalColumn;
  levels: string[];
  /** The colour of every level, from the data set or the built-in palette. */
  colors: string[];
  naLevel: number | null;
}

/** A column the filters can use: a categorical one with its levels in the manifest, or a numeric one with its range. */
export type FilterColumn =
  | { name: string; kind: "categorical"; levels: string[] }
  | { name: string; kind: "numeric"; min: number | null; max: number | null };

/** The columns a filter may be put on, in the order of the manifest. A column with too many levels to list (`levels_res`) is left out. */
export function filterColumns(m: Manifest): FilterColumn[] {
  const out: FilterColumn[] = [];
  for (const c of m.meta) {
    if (c.kind === "numeric") out.push({ name: c.name, kind: "numeric", min: c.min, max: c.max });
    else if (c.levels !== undefined) out.push({ name: c.name, kind: "categorical", levels: c.levels });
  }
  return out;
}

/** The values of a numeric column. */
export async function loadNumeric(ds: Dataset, m: Manifest, name: string): Promise<NumericColumn> {
  const c: MetaColumn | undefined = m.meta.find((x) => x.name === name);
  if (c === undefined || c.kind !== "numeric") throw new ProtocolError(`the data set has no numeric column ${name}`);
  return { kind: "numeric", values: (await ds.array(c.res)) as Float32Array | Int32Array };
}

/** The grouping columns the colour menu offers: those the data set registers as groups, else every categorical column. */
export function groupNames(m: Manifest): string[] {
  const registered = m.groups.columns.filter((c) => m.meta.some((x) => x.name === c && x.kind === "categorical"));
  return registered.length > 0 ? registered : m.meta.filter((x) => x.kind === "categorical").map((x) => x.name);
}

/** The projection and the colour column to open on: the author's, else the first projection and the main group. */
export function initialChoice(m: Manifest): { projection: string; group: string | null } {
  const projections = m.projections;
  const wanted = m.defaults?.projection;
  const projection = (projections.find((p) => p.name === wanted) ?? projections[0])?.id;
  if (projection === undefined) throw new ProtocolError("this data set has no projection");
  return { projection, group: initialGroup(m) };
}

/** Start the two default reads while the first canvas is being mounted. Dataset
 * coalesces pending requests and cancels them when the data set is closed.
 * The regular session still owns decoding, report state and error display. */
export async function warmProjection(ds: Dataset, manifest?: Manifest): Promise<void> {
  const m = manifest ?? await ds.manifest();
  if (ds.closed || !m.projections.length) return;
  const { projection, group } = initialChoice(m);
  const coords = m.projections.find((p) => p.id === projection);
  const column = m.meta.find((c) => c.name === group);
  await Promise.all([
    coords && ds.array(coords.res),
    column?.kind === "categorical" && ds.array(column.res),
  ]);
}

/** A spatial data set can have sections without a projection. */
export function initialGroup(m: Manifest): string | null {
  const groups = groupNames(m);
  const pick = [m.defaults?.color_by, m.groups.main_group, "cell_type"].find((c): c is string => typeof c === "string" && groups.includes(c));
  return pick ?? groups[0] ?? null;
}

/** The coordinates of a projection: `xy` as pairs, and `z` for a 3D one. */
export async function loadSpace(ds: Dataset, m: Manifest, id: string): Promise<SpaceData> {
  const p = m.projections.find((x) => x.id === id);
  if (p === undefined) throw new ProtocolError(`the data set has no projection ${id}`);
  const raw = (await ds.array(p.res)) as Float32Array;
  const n = m.n_cells;
  if (raw.length !== n * p.dims) throw new ProtocolError(`projection ${p.name} has ${raw.length} values for ${n} cells of ${p.dims} dimensions`);
  const bounds = p.bounds as unknown as Bounds;
  if (p.dims === 2) return { id, name: p.name, dims: 2, xy: raw, z: null, bounds, axes: p.axes };
  const xy = new Float32Array(n * 2);
  const z = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    xy[i * 2] = raw[i * 3] as number;
    xy[i * 2 + 1] = raw[i * 3 + 1] as number;
    z[i] = raw[i * 3 + 2] as number;
  }
  return { id, name: p.name, dims: 3, xy, z, bounds, axes: p.axes };
}

/** The level names of a categorical column and the colours the data set gave them (`null` where it gave none). */
export async function loadLevels(ds: Dataset, m: Manifest, name: string): Promise<{ levels: string[]; given: Array<string | null> | null }> {
  const c: MetaColumn | undefined = m.meta.find((x) => x.name === name);
  if (c === undefined || c.kind !== "categorical") throw new ProtocolError(`the data set has no grouping column ${name}`);
  const levels = c.levels ?? ((await ds.json(c.levels_res as NonNullable<typeof c.levels_res>)) as string[]);
  return { levels, given: c.colors ?? null };
}

/** The codes, level names and colours of a categorical column. */
export async function loadGroup(ds: Dataset, m: Manifest, name: string, chosen?: readonly string[] | null): Promise<GroupData> {
  const c: MetaColumn | undefined = m.meta.find((x) => x.name === name);
  if (c === undefined || c.kind !== "categorical") throw new ProtocolError(`the data set has no grouping column ${name}`);
  const levels = c.levels ?? ((await ds.json(c.levels_res as NonNullable<typeof c.levels_res>)) as string[]);
  const codes = (await ds.array(c.res)) as Uint8Array | Uint16Array | Uint32Array;
  return {
    name,
    column: { kind: "categorical", codes, nLevels: levels.length },
    levels,
    colors: levelColors(levels.length, c.colors, chosen),
    naLevel: c.na_level,
  };
}
