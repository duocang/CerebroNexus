import { expect, it } from "vitest";
import { alignedAffine, pictureMiddle, type Affine } from "@cnx/derive";
import { dataToPanel, fitCamera, type Bounds } from "@cnx/state";
import { holdPicture } from "../src/builder/spatial/turnpoints";

const affine: Affine = [1, 0.1, -0.3, 0.6, 32, 90];
const bounds: Bounds = [[0, 1000], [0, 600]];
const [mx, my] = pictureMiddle(affine, 120, 80);
const prior = { dx: -42, dy: 13, rotation: 17, flip_x: true, scale_x: 1.3, scale_y: 0.7, opacity: 0.6 };
for (const flip_x of [true, false]) for (const flip_y of [true, false]) {
  it(`keeps every corner fixed while turning points (flips ${flip_x}/${flip_y})`, () => {
    const camera = { ...fitCamera(bounds), flip_x, flip_y };
    const screen = (rotation_degrees: number, x: number, y: number) =>
      dataToPanel({ ...camera, rotation_degrees }, bounds, { width: 900, height: 600 }, true, x, y);
    const next = holdPicture(prior, mx - camera.cx, my - camera.cy, flip_x === flip_y ? 30 : -30);
    expect(next.opacity).toBe(0.6);
    expect(screen(27, 40, 100)).not.toEqual(screen(57, 40, 100));
    for (const x of [0, 120]) for (const y of [0, 80]) {
      const project = (matrix: Affine, angle: number) =>
        screen(angle, matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]);
      const old = project(alignedAffine(affine, 120, 80, prior), 27);
      const now = project(alignedAffine(affine, 120, 80, next), 57);
      expect(now[0]).toBeCloseTo(old[0], 9);
      expect(now[1]).toBeCloseTo(old[1], 9);
    }
  });
}
