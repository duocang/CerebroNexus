// The arrays behind the cell boundaries and the molecule points of a section (spec 4.8): checking what a packed file
// holds, choosing the polygons of the cells that are drawn, and cutting the points of some genes out of the whole.
import { ProtocolError } from "@cnx/protocol";
import type { TypedArray } from "@cnx/protocol";

/** The most molecule points drawn on a panel (the writer already keeps no more than this for a section). */
export const MOST_MOLECULES = 200_000;

/** `bounds.bin`: polygon `p` belongs to cell `cell[p]` and has the vertices `start[p]` up to `start[p + 1]` of `xy`. */
export interface BoundaryData {
  cell: Uint32Array;
  start: Uint32Array;
  /** x, y of each vertex, interleaved. */
  xy: Float32Array;
}

/** `mol.bin`: the points of gene `g` are `start[g]` up to `start[g + 1]`; `gene` names the gene of each point. */
export interface MoleculeData {
  gene: Uint32Array;
  start: Uint32Array;
  xy: Float32Array;
}

function u32(parts: Record<string, TypedArray>, name: string, file: string): Uint32Array {
  const a = parts[name];
  if (!(a instanceof Uint32Array)) throw new ProtocolError(`${file} has no u32 array ${name}`);
  return a;
}

function f32(parts: Record<string, TypedArray>, name: string, file: string): Float32Array {
  const a = parts[name];
  if (!(a instanceof Float32Array)) throw new ProtocolError(`${file} has no f32 array ${name}`);
  return a;
}

function checkStarts(start: Uint32Array, total: number, file: string): void {
  if (start.length === 0 || start[0] !== 0 || start[start.length - 1] !== total) throw new ProtocolError(`${file}: start does not run from 0 to ${total}`);
  for (let i = 1; i < start.length; i++) {
    if ((start[i] as number) < (start[i - 1] as number)) throw new ProtocolError(`${file}: start goes down at ${i}`);
  }
}

/** The boundaries of a section as the manifest counts them; a file that disagrees is refused. */
export function checkBoundaries(parts: Record<string, TypedArray>, polygons: number, vertices: number): BoundaryData {
  const file = "the boundaries";
  const cell = u32(parts, "cell", file);
  const start = u32(parts, "start", file);
  const xy = f32(parts, "xy", file);
  if (cell.length !== polygons || start.length !== polygons + 1 || xy.length !== vertices * 2) {
    throw new ProtocolError(`${file} have ${cell.length} polygons and ${xy.length / 2} vertices, the manifest says ${polygons} and ${vertices}`);
  }
  checkStarts(start, vertices, file);
  return { cell, start, xy };
}

/** The molecules of a section: `genes` is the number of lines of the dictionary, `n` the number of points. */
export function checkMolecules(parts: Record<string, TypedArray>, n: number, genes: number): MoleculeData {
  const file = "the molecules";
  const gene = u32(parts, "gene", file);
  const start = u32(parts, "start", file);
  const xy = f32(parts, "xy", file);
  if (gene.length !== n || xy.length !== n * 2 || start.length !== genes + 1) {
    throw new ProtocolError(`${file} have ${gene.length} points and ${start.length - 1} genes, the manifest and the dictionary say ${n} and ${genes}`);
  }
  checkStarts(start, n, file);
  return { gene, start, xy };
}

/** One byte per polygon: 1 when the cell of the polygon is drawn (`shown` is by row of the data set). */
export function visiblePolygons(b: BoundaryData, shown: Uint8Array): Uint8Array {
  const out = new Uint8Array(b.cell.length);
  for (let p = 0; p < out.length; p++) out[p] = shown[b.cell[p] as number] === 1 ? 1 : 0;
  return out;
}

/** Line segments of the closed outlines: two vertex numbers for each segment. */
export interface Outline {
  segments: Uint32Array;
  polygons: number;
  vertices: number;
}

/** The outlines of the polygons marked in `visible`; the last vertex of a polygon is joined to its first. */
export function outlineOf(b: BoundaryData, visible: Uint8Array): Outline {
  let polygons = 0;
  let vertices = 0;
  for (let p = 0; p < visible.length; p++) {
    if (visible[p] === 1) {
      polygons++;
      vertices += (b.start[p + 1] as number) - (b.start[p] as number);
    }
  }
  const segments = new Uint32Array(vertices * 2);
  let at = 0;
  for (let p = 0; p < visible.length; p++) {
    if (visible[p] !== 1) continue;
    const from = b.start[p] as number;
    const to = b.start[p + 1] as number;
    for (let v = from; v < to; v++) {
      segments[at++] = v;
      segments[at++] = v + 1 < to ? v + 1 : from;
    }
  }
  return { segments, polygons, vertices };
}

export function sameBytes(a: Uint8Array | undefined, b: Uint8Array): boolean {
  if (a === undefined || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The points of the genes with these codes (ascending, once each): one gene is a view of the file's own array. */
export function moleculePoints(m: MoleculeData, codes: readonly number[], limit = MOST_MOLECULES): { xy: Float32Array; points: number } {
  const ranges: Array<[number, number]> = [];
  let points = 0;
  for (const g of codes) {
    const from = m.start[g];
    const to = m.start[g + 1];
    if (from === undefined || to === undefined || to === from) continue;
    const take = Math.min(to - from, limit - points);
    if (take <= 0) break;
    ranges.push([from, from + take]);
    points += take;
  }
  const only = ranges[0];
  if (ranges.length === 1 && only !== undefined) return { xy: m.xy.subarray(only[0] * 2, only[1] * 2), points };
  const xy = new Float32Array(points * 2);
  let at = 0;
  for (const [from, to] of ranges) {
    xy.set(m.xy.subarray(from * 2, to * 2), at);
    at += (to - from) * 2;
  }
  return { xy, points };
}
