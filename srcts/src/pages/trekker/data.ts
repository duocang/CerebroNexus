// What the Trekker page takes from a data set (TRK-001 to TRK-006, TRK-017): the nuclei with the two places each has,
// their cell type and cluster, and the fields, positioning numbers and text that are read when they are asked for.
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import { ProtocolError } from "@cnx/protocol";
import type { Bounds } from "@cnx/state";

export type TrekkerEntry = NonNullable<Manifest["trekker"]>;
export type FieldEntry = TrekkerEntry["fields"][number];

export interface Category {
  codes: Uint8Array | Uint16Array | Uint32Array;
  levels: string[];
}

export interface TrekkerData {
  n: number;
  /** The cell (row of the data set) of every nucleus. */
  rows: Uint32Array;
  /** The places on the tissue and on the UMAP, `x, y` for each nucleus. */
  xy: Float32Array;
  umap: Float32Array;
  xyBounds: Bounds;
  umapBounds: Bounds;
  type: Category;
  cluster: Category;
}

/** The bounds of a set of `x, y` pairs; a set without any extent is widened so a camera can fit it. */
export function boundsOf(xy: Float32Array): Bounds {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < xy.length; i += 2) {
    const x = xy[i] as number;
    const y = xy[i + 1] as number;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x0 === Infinity) return [[0, 1], [0, 1]];
  if (x1 === x0) x1 = x0 + 1;
  if (y1 === y0) y1 = y0 + 1;
  return [[x0, x1], [y0, y1]];
}

/** How the UMAP is laid into the frame of the physical places for the transition: one scale for both axes (the shape of the UMAP is kept), its middle on the middle of the tissue. */
export interface Placement {
  scale: number;
  dx: number;
  dy: number;
}

export function placement(from: Bounds, into: Bounds): Placement {
  const fw = from[0][1] - from[0][0];
  const fh = from[1][1] - from[1][0];
  const iw = into[0][1] - into[0][0];
  const ih = into[1][1] - into[1][0];
  const scale = Math.min(iw / fw, ih / fh);
  return { scale, dx: (into[0][0] + into[0][1]) / 2 - (scale * (from[0][0] + from[0][1])) / 2, dy: (into[1][0] + into[1][1]) / 2 - (scale * (from[1][0] + from[1][1])) / 2 };
}

/** The UMAP places in the frame of the tissue, where the transition starts. */
export function laidInto(umap: Float32Array, p: Placement): Float32Array {
  const out = new Float32Array(umap.length);
  for (let i = 0; i < umap.length; i += 2) {
    out[i] = (umap[i] as number) * p.scale + p.dx;
    out[i + 1] = (umap[i + 1] as number) * p.scale + p.dy;
  }
  return out;
}

async function category(ds: Dataset, field: TrekkerEntry["type"], n: number, what: string): Promise<Category> {
  const [codes, levels] = await Promise.all([
    ds.array(field.res) as Promise<Uint8Array | Uint16Array | Uint32Array>,
    field.levels !== undefined ? Promise.resolve(field.levels) : (ds.json(field.levels_res as NonNullable<typeof field.levels_res>) as Promise<string[]>),
  ]);
  if (codes.length !== n) throw new ProtocolError(`the Trekker ${what} has ${codes.length} values for ${n} nuclei`);
  return { codes, levels };
}

/** The nuclei, their places and their labels; the four lengths must agree (TRK-017). */
export async function loadTrekker(ds: Dataset, m: Manifest): Promise<TrekkerData> {
  const t = m.trekker;
  if (t === null) throw new ProtocolError("the data set has no Trekker content");
  const [rows, xy, umap, type, cluster] = await Promise.all([
    ds.array(t.rows) as Promise<Uint32Array>,
    ds.array(t.xy) as Promise<Float32Array>,
    ds.array(t.umap) as Promise<Float32Array>,
    category(ds, t.type, t.n, "cell types"),
    category(ds, t.cluster, t.n, "clusters"),
  ]);
  if (rows.length !== t.n || xy.length !== t.n * 2 || umap.length !== t.n * 2) {
    throw new ProtocolError(`the Trekker content has ${rows.length} nuclei, ${xy.length} tissue and ${umap.length} UMAP coordinates for ${t.n} nuclei`);
  }
  return { n: t.n, rows, xy, umap, xyBounds: boundsOf(xy), umapBounds: boundsOf(umap), type, cluster };
}

export async function loadField(ds: Dataset, field: FieldEntry, n: number): Promise<Float32Array> {
  const v = (await ds.array(field.res)) as Float32Array;
  if (v.length !== n) throw new ProtocolError(`the Trekker field ${field.name} has ${v.length} values for ${n} nuclei`);
  return v;
}

/** The positioning numbers of each nucleus, by name (`prop_top`, `prop_noise`, `sb_total`, `sb_umi_top`); none when the data set has none. */
export async function loadConf(ds: Dataset, m: Manifest): Promise<Record<string, Float32Array | Int32Array>> {
  const c = m.trekker?.conf;
  if (c === null || c === undefined) return {};
  return (await ds.packed(c)) as Record<string, Float32Array | Int32Array>;
}

/** The text and numbers the inspector and the QC tab show (`trekker/info.json`), as written. */
export interface Info {
  meta?: Record<string, unknown> | null;
  qc?: Record<string, unknown> | null;
  moran?: Array<{ rank?: number; gene: string; I: number }> | null;
  provenance?: Array<{ label: string; value: unknown }> | null;
}

export async function loadInfo(ds: Dataset, m: Manifest): Promise<Info> {
  const t = m.trekker;
  if (t === null) return {};
  const raw = (await ds.json(t.info)) as Info | null;
  return raw ?? {};
}
