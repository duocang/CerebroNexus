// The trajectories of a data set as spaces a page can draw in (FP-13): the Projection page and the Gene
// expression page list them next to the projections, and choosing one draws the cells of the trajectory at
// the places the Trajectory page puts them, with the lines between its states. The data is read by the
// Trajectory page's own reader (`loadTrajectory`), so a trajectory is read the same way wherever it is shown.
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { OverlayLayer } from "@cnx/render";
import type { Bounds } from "@cnx/state";
import { edgeLines, EDGE_COLOR, loadTrajectory, methodChoices } from "../trajectory/data";
import type { TrajectoryData } from "../trajectory/data";
import { loadSpace } from "./data";
import type { SpaceData } from "./data";

/** What a trajectory's id starts with among the ids of the spaces, so that it cannot be the id of a projection. */
export const TRAJECTORY_PREFIX = "trajectory:";
export const PROJECTIONS = "Projections";
export const TRAJECTORIES = "Trajectories";

export interface SpaceChoice {
  id: string;
  name: string;
  /** The heading of the drop-down it is listed under. */
  group: typeof PROJECTIONS | typeof TRAJECTORIES;
}

/** The name a trajectory has in the list: the method and the name, as the old page wrote them. */
export const trajectoryName = (method: string, name: string): string => `${method} // ${name}`;

export const isTrajectoryId = (id: string): boolean => id.startsWith(TRAJECTORY_PREFIX);

/** The trajectories of the data set that the Trajectory page can show, in the order of the data set, as choices. */
export function trajectoryChoices(m: Manifest): SpaceChoice[] {
  return methodChoices(m).flatMap((c) => c.trajectories.map((t) => ({ id: `${TRAJECTORY_PREFIX}${t.id}`, name: trajectoryName(c.method, t.name), group: TRAJECTORIES })));
}

/** The projections, then the trajectories. */
export function spaceChoices(m: Manifest): SpaceChoice[] {
  return [...m.projections.map((p): SpaceChoice => ({ id: p.id, name: p.name, group: PROJECTIONS })), ...trajectoryChoices(m)];
}

/** The coordinates of a projection or of a trajectory, by the id the choices give. */
export async function loadAnySpace(ds: Dataset, m: Manifest, id: string): Promise<SpaceData> {
  if (!isTrajectoryId(id)) return loadSpace(ds, m, id);
  const data = await loadTrajectory(ds, m, id.slice(TRAJECTORY_PREFIX.length));
  return trajectorySpace(id, data, m.n_cells);
}

/** A trajectory as a space over every cell of the data set: the cells that are on it have their place, the others are marked as not there. */
export function trajectorySpace(id: string, data: TrajectoryData, n: number): SpaceData {
  const xy = new Float32Array(n * 2);
  const present = new Uint8Array(n);
  const at = new Int32Array(n).fill(-1);
  for (let i = 0; i < data.n; i++) {
    const r = data.rows[i] as number;
    xy[r * 2] = data.xy[i * 2] as number;
    xy[r * 2 + 1] = data.xy[i * 2 + 1] as number;
    present[r] = 1;
    at[r] = i;
  }
  const lines = edgeLines(data);
  const overlay: OverlayLayer | null = lines === null ? null : { lines: { xy: lines.xy, segments: lines.segments, color: EDGE_COLOR, opacity: 1 } };
  return { id, name: trajectoryName(data.method, data.name), dims: 2, xy, z: null, bounds: data.bounds as unknown as Bounds, axes: ["DR_1", "DR_2"], trajectory: { present, at, data, overlay } };
}

/** The mask with the cells that are not on the trajectory taken out; the mask is changed and returned. A projection (and `null`) leaves it as it is. */
export function onlyOnSpace(mask: Uint8Array, space: SpaceData | null | undefined): Uint8Array {
  const present = space?.trajectory?.present;
  if (present === undefined) return mask;
  for (let i = 0; i < mask.length; i++) if (present[i] !== 1) mask[i] = 0;
  return mask;
}

/** What the card of a cell tells of its place on the trajectory (the old page's hover): the state and the pseudotime. */
export function trajectoryCard(space: SpaceData | null | undefined, row: number): Array<[string, string]> {
  const t = space?.trajectory;
  const i = t?.at[row] ?? -1;
  if (t === undefined || i < 0) return [];
  const d = t.data;
  return [
    ["State", d.state.levels[d.state.codes[i] as number] ?? ""],
    ["Pseudotime", (d.pseudotime[i] as number).toFixed(2)],
  ];
}

/** The choices as the options of a drop-down. The headings "Projections" and "Trajectories" are written when `always` is set, or when there is a trajectory to tell apart (the old Gene expression page always had them; the old Projection page had a plain list). */
export function spaceOptions(choices: readonly SpaceChoice[], always: boolean): Array<{ value: string; label: string; group?: string }> {
  const grouped = always || choices.some((c) => c.group === TRAJECTORIES);
  return choices.map((c) => (grouped ? { value: c.id, label: c.name, group: c.group } : { value: c.id, label: c.name }));
}

/** What the probe calls the space on show: `projection:<id>`, or `traj:<method>/<name>` as the Trajectory page does. */
export function probeSpace(space: SpaceData | null | undefined, id: string): string {
  return space?.trajectory !== undefined ? `traj:${space.trajectory.data.method}/${space.trajectory.data.name}` : `projection:${id}`;
}

/** What the probe says of the lines a space draws: how many segments, when it draws any. */
export function probeLines(space: SpaceData | null | undefined): { lines: { segments: number } } | Record<string, never> {
  const lines = space?.trajectory?.overlay?.lines;
  return lines === undefined ? {} : { lines: { segments: lines.segments.length / 2 } };
}
