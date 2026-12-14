// The scripted camera of the perf runs: from the whole picture, in to 1:1 and across it, out and in again at 2:1 with a
// turn, and back to the whole picture. It depends on the clock fraction `f` (0 to 1) only, so a run of 3 seconds and a
// run of 20 are the same tour.
import type { TiledPicture } from "../../../../srcts/src/pages/spatial/tilesource";

export interface TourView {
  scale: number;
  center: [number, number];
  rotation: number;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * Math.min(1, Math.max(0, t));
const ease = (t: number): number => t * t * (3 - 2 * t);
/** Geometric steps look even: a zoom of a factor 8 is the same speed all the way. */
const geo = (a: number, b: number, t: number): number => a * (b / a) ** Math.min(1, Math.max(0, t));

export function tourAt(f: number, picture: Pick<TiledPicture, "width" | "height">, panel: { width: number; height: number }): TourView {
  const { width: w, height: h } = picture;
  const fit = Math.min(panel.width / w, panel.height / h) * 0.9;
  const mid: [number, number] = [w / 2, h / 2];
  const at = (x: number, y: number): [number, number] => [x, y];
  // 0.00 - 0.15 the whole picture goes in to 1:1 above the top left; 0.15 - 0.55 across to the right at 1:1; 0.55 - 0.65 out to 1/4;
  // 0.65 - 0.80 in at 2:1 below, turning; 0.80 - 1 back out to the whole picture
  if (f < 0.15) {
    const t = ease(f / 0.15);
    return { scale: geo(fit, 1, t), center: at(lerp(mid[0], panel.width / 2, t), lerp(mid[1], panel.height / 2, t)), rotation: 0 };
  }
  if (f < 0.55) {
    const t = (f - 0.15) / 0.4;
    return { scale: 1, center: at(lerp(panel.width / 2, Math.max(panel.width / 2, w - panel.width / 2), t), lerp(panel.height / 2, Math.min(h - panel.height / 2, panel.height / 2 + (h - panel.height) * 0.3), t)), rotation: 0 };
  }
  if (f < 0.65) {
    const t = ease((f - 0.55) / 0.1);
    return { scale: geo(1, 0.25, t), center: at(Math.max(panel.width / 2, w - panel.width / 2), lerp(panel.height / 2 + (h - panel.height) * 0.3, mid[1], t)), rotation: 0 };
  }
  if (f < 0.8) {
    const t = ease((f - 0.65) / 0.15);
    return { scale: geo(0.25, 2, t), center: at(lerp(Math.max(panel.width / 2, w - panel.width / 2), w * 0.6, t), mid[1] * 1.2), rotation: lerp(0, 40, t) };
  }
  const t = ease((f - 0.8) / 0.2);
  return { scale: geo(2, fit, t), center: at(lerp(w * 0.6, mid[0], t), lerp(mid[1] * 1.2, mid[1], t)), rotation: lerp(40, 0, t) };
}
