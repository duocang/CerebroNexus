// The small picture of a section that shows when the pointer rests on its name in the list of sections (SPT-003): a
// sample of at most `THUMB_CELLS` of its cells laid out as the section is, coloured as the panels are.
import { pointsImage } from "@cnx/render";
import type { Bounds } from "@cnx/state";
import type { GroupData } from "../projection/data";
import type { SectionData } from "./data";

export const THUMB_CELLS = 20_000;
export const THUMB_BOX = 140;
const DOT = 1.2;

export interface ThumbPoints {
  width: number;
  height: number;
  /** Pixel positions, two for each drawn cell. */
  xy: Float32Array;
  /** The index (in the section's own order) of each drawn cell. */
  index: Uint32Array;
}

/** The size the section is drawn at: as large as fits the box, with the section's own shape. */
export function thumbSize(bounds: Bounds, box = THUMB_BOX): { width: number; height: number } {
  const w = Math.max(bounds[0][1] - bounds[0][0], 1e-12);
  const h = Math.max(bounds[1][1] - bounds[1][0], 1e-12);
  const k = box / Math.max(w, h);
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

/** Every k-th cell so that no more than `max` are drawn, at pixel positions of the picture. */
export function thumbPoints(sec: Pick<SectionData, "n" | "xy" | "bounds" | "yDown">, max = THUMB_CELLS, box = THUMB_BOX): ThumbPoints {
  const { width, height } = thumbSize(sec.bounds, box);
  const step = Math.max(1, Math.ceil(sec.n / max));
  const count = Math.ceil(sec.n / step);
  const xy = new Float32Array(count * 2);
  const index = new Uint32Array(count);
  const [[x0, x1], [y0, y1]] = sec.bounds;
  const sx = width / Math.max(x1 - x0, 1e-12);
  const sy = height / Math.max(y1 - y0, 1e-12);
  const down = sec.yDown ?? true;
  for (let k = 0, i = 0; i < sec.n; i += step, k++) {
    const y = ((sec.xy[i * 2 + 1] as number) - y0) * sy;
    xy[k * 2] = ((sec.xy[i * 2] as number) - x0) * sx;
    xy[k * 2 + 1] = down ? y : height - y;
    index[k] = i;
  }
  return { width, height, xy, index };
}

/** The pictures of the sections, made once for each section and colouring. */
export class SectionThumbs {
  private readonly made = new Map<string, Promise<string | null>>();

  constructor(
    private readonly read: (id: string) => Promise<SectionData>,
    private readonly plain: () => string,
    private readonly colouring: () => GroupData | undefined,
  ) {}

  /** The address of the picture of a section, or `null` when it cannot be made (no canvas, a failed read). */
  of(id: string): Promise<string | null> {
    const group = this.colouring();
    const key = `${id}|${group?.name ?? ""}`;
    let p = this.made.get(key);
    if (p === undefined) {
      p = this.read(id).then(
        (sec) => this.paint(sec, group),
        () => null,
      );
      this.made.set(key, p);
    }
    return p;
  }

  private paint(sec: SectionData, group: GroupData | undefined): string | null {
    const pts = thumbPoints(sec);
    const plain = this.plain();
    try {
      return pointsImage(pts.width, pts.height, 2, (g) => {
        g.scale(2, 2);
        for (let k = 0; k < pts.index.length; k++) {
          const row = sec.rows[pts.index[k] as number] as number;
          g.fillStyle = group === undefined ? plain : (group.colors[group.column.codes[row] as number] ?? plain);
          g.fillRect((pts.xy[k * 2] as number) - DOT / 2, (pts.xy[k * 2 + 1] as number) - DOT / 2, DOT, DOT);
        }
      });
    } catch {
      return null;
    }
  }
}
