// Which way up a picture lies under the cells (VIV-17, VIV-302, spec 4.8.1, the old Viewer's `matchOrientation`). A
// picture nobody has aligned may lie upside down or mirrored under the cells, because platforms disagree on which way
// y grows. Of the four flips (none, across, up and down, both) the right one puts the bright parts of the picture
// under the cells: it has the highest correlation between the picture's brightness (an n by n grid of its coarsest
// level) and the density of the cells over the same grid. A flip is taken only when it is clearly the best.
//
// The flips are those of the page's alignment (`ImageAlign.flipX`, `flipY`): in the section's x and y directions, about
// the middle of the picture, so a verdict can be applied by ticking the same boxes and undone by unticking them. The
// picture's own `affine` may turn or shear it (a registration matrix does); the cells are carried into the picture's
// pixels through its inverse, so the density is laid over the same grid whatever the matrix is.
import { pictureMiddle } from "./placement";
import type { Affine } from "./placement";
import { tileBox, tileGrid } from "./tiles";
import type { TileLevel } from "./tiles";

/** The side of the grid, as the old Viewer. */
export const ORIENT_N = 48;
/** A flip is taken when its score is at least this and is above the runner-up by at least `ORIENT_LEAD`. */
export const ORIENT_MIN_SCORE = 0.3;
export const ORIENT_LEAD = 0.2;
/** Each cell of the grid is the mean of this many samples on a side. */
const SUB = 3;

export type FlipName = "none" | "x" | "y" | "xy";
const FLIPS: readonly FlipName[] = ["none", "x", "y", "xy"];

export interface OrientVerdict {
  scores: Readonly<Record<FlipName, number>>;
  best: FlipName;
  flipX: boolean;
  flipY: boolean;
  /** A good correlation that clearly beats the other three. */
  confident: boolean;
}

/** One tile of one channel as the grid needs it: its stored width, its rows and the samples of one channel. */
export interface GridTile {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

/** A channel that is shown: its window, and its tiles of the coarsest level (`null` where the file has none). */
export interface GridChannel {
  window: readonly [number, number];
  tileAt: (x: number, y: number) => GridTile | null;
}

/**
 * The brightness of a picture as an `n` by `n` grid (row 0 is the top of the picture): of the shown channels, each
 * sample taken to 0..1 by the channel's window and summed, then the mean of `SUB` by `SUB` samples in every cell, as the
 * old Viewer's `intensityGrid`. `level` is the coarsest level, whose tiles are all at hand; a tile the file does not have
 * counts as black. A picture with no shown channel has no grid (`null`).
 */
export function brightnessGrid(level: TileLevel, channels: readonly GridChannel[], n: number = ORIENT_N): Float64Array | null {
  if (channels.length === 0) return null;
  const { cols } = tileGrid(level);
  // tiles are looked at once, whichever samples fall in them
  const cache = new Map<number, (GridTile | null)[]>();
  const tile = (ch: number, tx: number, ty: number): GridTile | null => {
    let all = cache.get(tx + ty * cols);
    if (all === undefined) cache.set(tx + ty * cols, (all = channels.map((c) => c.tileAt(tx, ty))));
    return all[ch] ?? null;
  };
  const out = new Float64Array(n * n);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      let total = 0;
      for (let a = 0; a < SUB; a++) {
        for (let b = 0; b < SUB; b++) {
          const u = (c + (b + 0.5) / SUB) / n;
          const v = (r + (a + 0.5) / SUB) / n;
          const px = Math.min(level.width - 1, Math.floor(u * level.width));
          const py = Math.min(level.height - 1, Math.floor(v * level.height));
          const tx = Math.floor(px / level.tileW);
          const ty = Math.floor(py / level.tileH);
          const box = tileBox(level, tx, ty);
          for (let s = 0; s < channels.length; s++) {
            const t = tile(s, tx, ty);
            if (t === null) continue;
            const row = py - box.y0;
            const col = px - box.x0;
            if (row >= t.height || col >= t.width) continue;
            const [lo, hi] = (channels[s] as GridChannel).window;
            const v0 = t.data[row * t.width + col] as number;
            total += Math.max(0, Math.min(1, (v0 - lo) / (hi - lo)));
          }
        }
      }
      out[r * n + c] = total / (SUB * SUB);
    }
  }
  return out;
}

/** Each value the mean of those around it (the 3 by 3 block, fewer at the edge). */
function blur(values: ArrayLike<number>, n: number): Float64Array {
  const out = new Float64Array(n * n);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      let sum = 0;
      let count = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
          sum += values[rr * n + cc] as number;
          count++;
        }
      }
      out[r * n + c] = sum / count;
    }
  }
  return out;
}

/** Mean 0 and spread 1 (a flat grid is left at 0). */
function standardise(values: Float64Array): Float64Array {
  let mean = 0;
  for (let i = 0; i < values.length; i++) mean += values[i] as number;
  mean /= values.length;
  let variance = 0;
  for (let i = 0; i < values.length; i++) variance += ((values[i] as number) - mean) ** 2;
  const spread = Math.sqrt(variance / values.length) || 1;
  const out = new Float64Array(values.length);
  for (let i = 0; i < values.length; i++) out[i] = ((values[i] as number) - mean) / spread;
  return out;
}

/**
 * Which flip puts the picture under the cells. `xy` is the cells' coordinates in the section, interleaved; `affine` takes
 * a pixel of the picture's first level (`width` by `height`) to the section; `grid` is `brightnessGrid`'s. `null` when
 * there is nothing to decide on: a grid of the wrong size, a picture with no area, or a picture that has no cell under
 * any of the four flips.
 */
export function matchOrientation(xy: ArrayLike<number>, affine: Affine, width: number, height: number, grid: ArrayLike<number>, n: number = ORIENT_N): OrientVerdict | null {
  const [a, b, c, d, e, f] = affine;
  const det = a * d - b * c;
  if (!(Math.abs(det) > 0) || !Number.isFinite(det) || !(width > 0) || !(height > 0) || grid.length !== n * n) return null;
  const [mx, my] = pictureMiddle(affine, width, height);
  const picture = standardise(blur(Float64Array.from(grid, (v) => Math.log1p(Math.max(0, v))), n));
  const scores = {} as Record<FlipName, number>;
  let any = false;
  for (const name of FLIPS) {
    const flipX = name.includes("x");
    const flipY = name.includes("y");
    const density = new Float64Array(n * n);
    let used = 0;
    for (let i = 0; i + 1 < xy.length; i += 2) {
      let x = xy[i] as number;
      let y = xy[i + 1] as number;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      // the flipped picture shows at a place what the picture shows at the place's mirror image
      if (flipX) x = 2 * mx - x;
      if (flipY) y = 2 * my - y;
      const u = (d * (x - e) - c * (y - f)) / det / width;
      const v = (-b * (x - e) + a * (y - f)) / det / height;
      if (!(u >= 0 && u < 1 && v >= 0 && v < 1)) continue;
      density[Math.floor(v * n) * n + Math.floor(u * n)]!++;
      used++;
    }
    if (used === 0) {
      scores[name] = 0;
      continue;
    }
    any = true;
    const z = standardise(blur(density, n));
    let sum = 0;
    for (let k = 0; k < z.length; k++) sum += (z[k] as number) * (picture[k] as number);
    scores[name] = sum / z.length;
  }
  if (!any) return null;
  let best: FlipName = "none";
  for (const name of FLIPS) if (scores[name] > scores[best]) best = name;
  let second = -Infinity;
  for (const name of FLIPS) if (name !== best && scores[name] > second) second = scores[name];
  return { scores, best, flipX: best.includes("x"), flipY: best.includes("y"), confident: scores[best] >= ORIENT_MIN_SCORE && scores[best] - second >= ORIENT_LEAD };
}

/** What the page says when it flipped a picture: `"horizontally"`, `"vertically"` or both. */
export function flipText(v: Pick<OrientVerdict, "flipX" | "flipY">): string {
  return [v.flipX ? "horizontally" : "", v.flipY ? "vertically" : ""].filter((t) => t !== "").join(" and ");
}
