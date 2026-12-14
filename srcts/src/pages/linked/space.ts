// The spaces a panel of the Linked views page can show: a projection (every
// cell has a point) or a section (some of the cells do). Both are given the
// shape of a section's data, so that what gathers a cell's value onto its point
// (codes, numbers, genes, flags) is one piece of code for the two.
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { Camera, SpaceRef } from "@cnx/state";
import { defaultCamera3dFor, fitCamera, sphereOf } from "@cnx/state";
import { DEFAULT_DEFINITION, loadReceptor, receptorsOf } from "../clonal/data";
import { loadSpace } from "../projection/data";
import { subsetRank } from "../scatter/types";
import { loadSection } from "../spatial/data";
import type { SectionData } from "../spatial/data";
import { loadTrekker } from "../trekker/data";
import { layoutClones } from "./clone";
import type { CloneAxes, CloneLayout, CloneLayoutResult } from "./clone";

/** What a panel is: a space, and for the panels of a gene panel colouring, the gene it shows (LNK-012). */
export type PanelRef = SpaceRef & { gene?: string; level?: number };

const SHORT: Record<string, string> = { projection: "proj", section: "sec", clonal: "clone", trekker: "trk" };
const short = (ref: SpaceRef): string => SHORT[ref.kind] ?? ref.kind;

/** The key of a space among the spaces of the page. The renderer's own key of a clone panel also has its layout (`LinkedSpace.key`). */
export function spaceKey(fingerprint: string, ref: SpaceRef): string {
  return `${fingerprint}:${short(ref)}:${ref.id}`;
}

/** The id of a panel on the renderer. */
export const panelKey = (ref: PanelRef): string => `lk:${short(ref)}:${ref.id}${ref.level === undefined ? "" : `:level:${ref.level}`}${ref.gene === undefined ? "" : `:g:${ref.gene}`}`;

export const sameSpace = (a: SpaceRef, b: SpaceRef): boolean => a.kind === b.kind && a.id === b.id;

/** The same space and, for a gene panel, the same gene. */
export const samePanel = (a: PanelRef, b: PanelRef): boolean => sameSpace(a, b) && a.gene === b.gene && a.level === b.level;

/** The space of a panel, without the gene. */
export const spaceOfPanel = (ref: PanelRef): SpaceRef => ({ kind: ref.kind, id: ref.id }) as SpaceRef;

/** The id of the Trekker panel: the nuclei on the tissue. */
export const TREKKER_SPACE = "space";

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
  /** The y axis points down (a section) or up (a projection, the clone and tissue panels). */
  yDown: boolean;
  /** The words under the axes of a panel whose axes are abstract (the clone panel). */
  axes?: CloneAxes;
  /** What the clone panel is made of, to lay it out again and to read the clonotypes of a selection. */
  clone?: { layout: CloneLayoutResult; mode: CloneLayout; nClones: number; receptor: string };
  /** For the Trekker panel: the nucleus of each point (`null` when point `i` is nucleus `i`). */
  nucleus?: Uint32Array | null;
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
export async function loadLinkedSpace(ds: Dataset, m: Manifest, ref: SpaceRef, rows: () => Uint32Array, rank: Uint32Array, clone: CloneLayout = "stack"): Promise<LinkedSpace> {
  const key = spaceKey(ds.fingerprint, ref);
  if (ref.kind === "section") {
    const data = await loadSection(ds, m, ref.id, rank);
    return { ref, key, name: data.name, dims: 2, z: null, identity: false, data, yDown: true };
  }
  if (ref.kind === "clonal") return loadCloneSpace(ds, m, ref, rank, clone);
  if (ref.kind === "trekker") return loadTrekkerSpace(ds, m, ref, rank);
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
    pictures: [],
    presets: null,
    boundaries: null,
    molecules: null,
    rank,
  };
  return { ref, key, name: sp.name, dims: sp.dims, z: sp.z, identity: true, data, yDown: false };
}

/** The name a clone panel has in the menu and above the panel. */
export const cloneName = (receptor: string): string => `Clonal (${receptor})`;
/** The panels a data set opens on: the projection and the tissue, which is the first section, or the Trekker nuclei when there is none (as the old page). */
export function openingRefs(projection: string, section: string | null, trekker: boolean): SpaceRef[] {
  const tissue: SpaceRef[] = section !== null ? [{ kind: "section", id: section }] : trekker ? [{ kind: "trekker", id: TREKKER_SPACE }] : [];
  return [{ kind: "projection", id: projection }, ...tissue];
}
export const TREKKER_NAME = "Trekker";

/** The cells that have a receptor, laid out by the size of their clone (LNK-051). The key has the layout, so that a new layout is a new space. */
async function loadCloneSpace(ds: Dataset, m: Manifest, ref: SpaceRef, rank: Uint32Array, mode: CloneLayout): Promise<LinkedSpace> {
  const r = receptorsOf(m).find((x) => x.id === ref.id);
  if (r === undefined) throw new Error(`the data set has no receptor ${ref.id}`);
  const loaded = await loadReceptor(ds, r, DEFAULT_DEFINITION);
  const layout = layoutClones(mode, loaded.rows, loaded.ids, r.n_clones[DEFAULT_DEFINITION]);
  const n = layout.rows.length;
  const data: SectionData = { id: `clone:${ref.id}`, name: cloneName(r.receptor), exprId: projectionExpr(m), n, rows: layout.rows, xy: layout.xy, bounds: layout.bounds, pointSize: layout.pointSize, images: [], pictures: [], presets: null, boundaries: null, molecules: null, rank: subsetRank(rank, layout.rows, n) };
  return { ref, key: `${spaceKey(ds.fingerprint, ref)}:${mode}`, name: data.name, dims: 2, z: null, identity: false, data, yDown: false, axes: layout.axes, clone: { layout, mode, nClones: r.n_clones[DEFAULT_DEFINITION], receptor: r.receptor } };
}

/** The nuclei of a Trekker data set on the tissue, each as the cell it is (LNK-061). The nuclei are put in the order of their cells. */
async function loadTrekkerSpace(ds: Dataset, m: Manifest, ref: SpaceRef, rank: Uint32Array): Promise<LinkedSpace> {
  const t = await loadTrekker(ds, m);
  let sorted = true;
  for (let i = 1; i < t.n && sorted; i++) if ((t.rows[i] as number) <= (t.rows[i - 1] as number)) sorted = false;
  let rows = t.rows;
  let xy = t.xy;
  let nucleus: Uint32Array | null = null;
  if (!sorted) {
    const order = Uint32Array.from({ length: t.n }, (_, i) => i).sort((a, b) => (t.rows[a] as number) - (t.rows[b] as number));
    nucleus = order;
    rows = Uint32Array.from(order, (k) => t.rows[k] as number);
    xy = new Float32Array(t.n * 2);
    order.forEach((k, i) => {
      xy[i * 2] = t.xy[k * 2] as number;
      xy[i * 2 + 1] = t.xy[k * 2 + 1] as number;
    });
  }
  const w = t.xyBounds[0][1] - t.xyBounds[0][0];
  const h = t.xyBounds[1][1] - t.xyBounds[1][0];
  const data: SectionData = { id: `trekker:${ref.id}`, name: TREKKER_NAME, exprId: projectionExpr(m), n: t.n, rows, xy, bounds: t.xyBounds, pointSize: 0.8 * Math.sqrt((w * h) / Math.max(1, t.n)), images: [], pictures: [], presets: null, boundaries: null, molecules: null, rank: subsetRank(rank, rows, t.n) };
  return { ref, key: spaceKey(ds.fingerprint, ref), name: TREKKER_NAME, dims: 2, z: null, identity: false, data, yDown: false, nucleus };
}

/** The camera that shows a whole space: the author's turn and flip for a section, the orbit for a 3D projection. */
export function homeCamera(sp: LinkedSpace): Camera {
  if (sp.z !== null) return defaultCamera3dFor(sphereOf(sp.data.xy, sp.z));
  const p = sp.data.presets;
  return { ...fitCamera(sp.data.bounds), rotation_degrees: p?.rotation_degrees ?? 0, flip_x: p?.flip_x ?? false, flip_y: p?.flip_y ?? false };
}
