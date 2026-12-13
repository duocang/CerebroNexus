// Two small pieces of the scatter session that do not need the session: the camera that frames some cells, and
// the places of the points of a set that moves between two places (the Trekker transition), which the picker holds
// at wherever the panel has drawn them.
import { fitScale } from "@cnx/state";
import type { Camera2D } from "@cnx/state";
import type { PickerPort, Size } from "../projection/session";
import { pointIndex } from "./types";
import type { PointSet } from "./types";

/** `cam` moved and zoomed to show the cells `rows` of a set in a panel of `size`, 90% of it; `cam` itself when none of them is in the set. */
export function framing(cam: Camera2D, set: PointSet, rows: Iterable<number>, size: Size): Camera2D {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const r of rows) {
    const i = pointIndex(set, r);
    if (i < 0) continue;
    const x = set.xy[i * 2] as number;
    const y = set.xy[i * 2 + 1] as number;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x0 === Infinity) return cam;
  const w = Math.max(x1 - x0, 1e-9);
  const h = Math.max(y1 - y0, 1e-9);
  const zoom = (Math.min(size.width / w, size.height / h) * 0.9) / fitScale(set.bounds, size);
  return { ...cam, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, zoom: Math.min(Math.max(zoom, 0.1), 1e5) };
}

/** The points of a set at `mix` of the way from `xy` to `xy2`. */
export function positionsOf(set: PointSet, mix: number): Float32Array {
  if (set.xy2 === undefined || mix <= 0) return set.xy;
  if (mix >= 1) return set.xy2;
  const out = new Float32Array(set.xy.length);
  for (let k = 0; k < out.length; k++) out[k] = (set.xy[k] as number) * (1 - mix) + (set.xy2[k] as number) * mix;
  return out;
}

/** What the picker was last told of each set: the points it must not pick, and where a moved set's points were. */
export class PickerPlaces {
  private readonly skips = new Map<string, Uint8Array>();
  private readonly mixes = new Map<string, number>();

  skip(key: string, skip: Uint8Array): void {
    this.skips.set(key, skip);
  }

  /** Tells the picker where the points of a moved set are now, when they have moved since it was told. */
  place(picker: PickerPort, set: PointSet, mix: number, total: number): void {
    if (set.xy2 === undefined || this.mixes.get(set.key) === mix) return;
    this.mixes.set(set.key, mix);
    picker.setSpace({ id: set.key, xy: positionsOf(set, mix), z: null, rows: set.rows, total, bounds: set.bounds, yDown: set.yDown });
    const skip = this.skips.get(set.key);
    if (skip !== undefined) picker.setSkip(set.key, skip);
  }
}
