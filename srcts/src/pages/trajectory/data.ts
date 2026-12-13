// What the Trajectory page takes from a data set (TRJ-001 to TRJ-005): which trajectories it can show, and
// the cells, positions, pseudotime, states and edges of one of them.
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import { ProtocolError } from "@cnx/protocol";
import type { Bounds } from "@cnx/state";

export type TrajectoryEntry = Manifest["trajectories"][number];

/** The methods the page shows, with the names it gives them (TRJ-001, TRJ-002). */
export const METHODS: ReadonlyArray<{ method: string; label: string }> = [
  { method: "monocle2", label: "Monocle 2" },
  { method: "paga", label: "PAGA (scanpy)" },
  { method: "scvelo", label: "RNA velocity (scVelo)" },
  { method: "pseudotime", label: "Pseudotime" },
  { method: "marker_guided", label: "Marker-guided" },
  { method: "illustrative", label: "Illustrative" },
  { method: "published_pseudotime", label: "Published pseudotime" },
];

export interface MethodChoice {
  method: string;
  label: string;
  /** The trajectories of the method, in the order of the data set. */
  trajectories: Array<{ id: string; name: string }>;
}

/** The supported methods the data set has trajectories of, in the order the data set lists them (the first is the default, TRJ-002). */
export function methodChoices(m: Manifest): MethodChoice[] {
  const out: MethodChoice[] = [];
  for (const t of m.trajectories) {
    const known = METHODS.find((x) => x.method === t.method);
    if (known === undefined) continue;
    const have = out.find((c) => c.method === t.method);
    if (have === undefined) out.push({ method: t.method, label: known.label, trajectories: [{ id: t.id, name: t.name }] });
    else have.trajectories.push({ id: t.id, name: t.name });
  }
  return out;
}

/** The method and the trajectory the page opens on: the first of each, or the ones kept if the data set still has them. */
export function defaultTrajectory(choices: readonly MethodChoice[], keep?: { method: string; name: string } | null): { method: string; id: string; name: string } | null {
  const method = choices.find((c) => c.method === keep?.method) ?? choices[0];
  if (method === undefined) return null;
  const one = method.trajectories.find((t) => t.name === keep?.name) ?? method.trajectories[0];
  return one === undefined ? null : { method: method.method, id: one.id, name: one.name };
}

export interface TrajectoryData {
  id: string;
  method: string;
  name: string;
  n: number;
  /** The cell of every point, ascending. */
  rows: Uint32Array;
  xy: Float32Array;
  bounds: Bounds;
  pseudotime: Float32Array;
  ptMin: number;
  ptMax: number;
  state: { codes: Uint8Array | Uint16Array | Uint32Array; levels: string[]; naLevel: number | null };
  /** `x0, y0, x1, y1` of every edge; `null` when there are none. */
  edges: Float32Array | null;
}

export async function loadTrajectory(ds: Dataset, m: Manifest, id: string): Promise<TrajectoryData> {
  const t = m.trajectories.find((x) => x.id === id);
  if (t === undefined) throw new ProtocolError(`the data set has no trajectory ${id}`);
  const [rows, xy, pseudotime, codes, levels, edges] = await Promise.all([
    ds.array(t.rows) as Promise<Uint32Array>,
    ds.array(t.xy) as Promise<Float32Array>,
    ds.array(t.pseudotime.res) as Promise<Float32Array>,
    ds.array(t.state.res) as Promise<Uint8Array | Uint16Array | Uint32Array>,
    t.state.levels !== undefined ? Promise.resolve(t.state.levels) : (ds.json(t.state.levels_res as NonNullable<typeof t.state.levels_res>) as Promise<string[]>),
    t.edges === null ? Promise.resolve(null) : (ds.array(t.edges.res) as Promise<Float32Array>),
  ]);
  if (rows.length !== t.n || xy.length !== t.n * 2 || pseudotime.length !== t.n || codes.length !== t.n) {
    throw new ProtocolError(`trajectory ${t.name} has ${rows.length} cells, ${xy.length} coordinates, ${pseudotime.length} pseudotimes and ${codes.length} states for ${t.n} points`);
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < pseudotime.length; i++) {
    const v = pseudotime[i] as number;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return {
    id: t.id,
    method: t.method,
    name: t.name,
    n: t.n,
    rows,
    xy,
    bounds: t.bounds as unknown as Bounds,
    pseudotime,
    ptMin: t.pseudotime.min ?? lo,
    ptMax: t.pseudotime.max ?? hi,
    state: { codes, levels, naLevel: t.state.na_level },
    edges,
  };
}

/** The lines between the states as vertices and segments for the renderer; `null` when there are none. */
export function edgeLines(data: TrajectoryData): { xy: Float32Array; segments: Uint32Array } | null {
  const e = data.edges;
  if (e === null || e.length === 0) return null;
  const m = e.length / 4;
  const segments = new Uint32Array(m * 2);
  for (let i = 0; i < m; i++) {
    segments[i * 2] = i * 2;
    segments[i * 2 + 1] = i * 2 + 1;
  }
  return { xy: e, segments };
}

/** The colour of the lines between the states (TRJ-004). */
export const EDGE_COLOR = "#303030";
