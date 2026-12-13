// The spaces a panel of the Linked views page can show: a projection (every
// cell has a point) or a section (some of the cells do). Both are given the
// shape of a section's data, so that what gathers a cell's value onto its point
// (codes, numbers, genes, flags) is one piece of code for the two.
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { Camera, SpaceRef } from "@cnx/state";
import { defaultCamera3dFor, fitCamera, sphereOf } from "@cnx/state";
import { loadSpace } from "../projection/data";
import { loadSection } from "../spatial/data";
import type { SectionData } from "../spatial/data";

/** The key of a space among the spaces the renderer and the picker hold. */
export function spaceKey(fingerprint: string, ref: SpaceRef): string {
  return `${fingerprint}:${ref.kind === "projection" ? "proj" : "sec"}:${ref.id}`;
}

/** The id of a panel on the renderer. */
export const panelKey = (ref: SpaceRef): string => `lk:${ref.kind === "projection" ? "proj" : "sec"}:${ref.id}`;

export const sameSpace = (a: SpaceRef, b: SpaceRef): boolean => a.kind === b.kind && a.id === b.id;

export interface LinkedSpace {
  ref: SpaceRef;
  /** The renderer's key of the space. */
  key: string;
  name: string;
  dims: 2 | 3;
  z: Float32Array | null;
  /** The projection has a point for every cell in the order of the cells, so `data.rows` is 0, 1, 2, ... */
  identity: boolean;
  /** The points as a section holds them; the `id` of a projection is `proj:<id>`, that of a section its own. */
  data: SectionData;
}

/** The cells 0 to `n - 1`; one array does for every projection. */
export function identityRows(n: number): Uint32Array {
  const rows = new Uint32Array(n);
  for (let i = 0; i < n; i++) rows[i] = i;
  return rows;
}

/** The feature space a projection's genes are looked up in. */
export const projectionExpr = (m: Manifest): string => m.expression[0]?.id ?? "";

/** Reads the coordinates (and, for a section, its cells) of a space. */
export async function loadLinkedSpace(ds: Dataset, m: Manifest, ref: SpaceRef, rows: () => Uint32Array, rank: Uint32Array): Promise<LinkedSpace> {
  const key = spaceKey(ds.fingerprint, ref);
  if (ref.kind === "section") {
    const data = await loadSection(ds, m, ref.id, rank);
    return { ref, key, name: data.name, dims: 2, z: null, identity: false, data };
  }
  const sp = await loadSpace(ds, m, ref.id);
  const data: SectionData = {
    id: `proj:${ref.id}`,
    name: sp.name,
    exprId: projectionExpr(m),
    n: m.n_cells,
    rows: rows(),
    xy: sp.xy,
    bounds: sp.bounds,
    pointSize: 0,
    images: [],
    presets: null,
    boundaries: null,
    molecules: null,
    rank,
  };
  return { ref, key, name: sp.name, dims: sp.dims, z: sp.z, identity: true, data };
}

/** The camera that shows a whole space: the author's turn and flip for a section, the orbit for a 3D projection. */
export function homeCamera(sp: LinkedSpace): Camera {
  if (sp.z !== null) return defaultCamera3dFor(sphereOf(sp.data.xy, sp.z));
  const p = sp.data.presets;
  return { ...fitCamera(sp.data.bounds), rotation_degrees: p?.rotation_degrees ?? 0, flip_x: p?.flip_x ?? false, flip_y: p?.flip_y ?? false };
}
