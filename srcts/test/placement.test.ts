// B-13b: where a picture sits in a section (spec 4.8.2), TS side. The vectors are the ones the R side reads
// (tests/testthat/test-eng-spatial-place.R); the file is made by tools/reference/spatial_placement.R, which composes
// matrices, so the two sides cannot agree with the file by sharing a slip.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  alignedAffine,
  alignMatrix,
  centerTarget,
  firstLevelSize,
  fitTarget,
  halvings,
  initialAffine,
  insidePicture,
  matrixAlign,
  pictureMiddle,
  placement,
  PlacementError,
  recipeAlign,
  resetTarget,
} from "@cnx/derive";
import type { Affine, PlacementRange, PointBox, RecipeAlign } from "@cnx/derive";
import { imageMatrix, NO_ALIGN } from "../src/pages/spatial/data";
import type { SectionImage } from "../src/pages/spatial/data";

interface PlaceInput {
  range?: PlacementRange;
  w: number;
  h: number;
  box: PointBox;
  align?: RecipeAlign;
  base_affine?: Affine;
  halvings?: number;
}
interface Vectors {
  tolerance: number;
  cases: { name: string; input: PlaceInput; expected: { affine0: Affine; affine: Affine; width0: number; height0: number } }[];
  halvings: { w: number; h: number; halvings: number; width0: number; height0: number }[];
  center: { range: PlacementRange; w: number; h: number; box: PointBox; expected: { affine0: Affine; dx: number; dy: number } }[];
  inside: { affine: Affine; width0: number; height0: number; x: number; y: number; inside: boolean }[];
}

const vectorFile = path.resolve(import.meta.dirname, "../../tests/protocol-samples/spatial-placement.json");
const vectors = JSON.parse(readFileSync(vectorFile, "utf8")) as Vectors;

const worst = (got: readonly number[], want: readonly number[]): number => Math.max(...want.map((x, i) => Math.abs((got[i] as number) - x)));
const run = (i: PlaceInput) =>
  placement({ range: i.range, w: i.w, h: i.h, box: i.box, align: i.align, baseAffine: i.base_affine, halvings: i.halvings });

describe("the vectors of the placement", () => {
  it("has the cases the task asks for", () => {
    expect(vectors.tolerance).toBe(1e-9);
    expect(vectors.cases.length).toBeGreaterThanOrEqual(40);
    const modes = new Set(vectors.cases.map((c) => c.input.range?.mode));
    expect([...modes].sort()).toEqual(["cell_box", "fit", "pixels", "units", undefined]);
    expect(vectors.cases.some((c) => c.input.base_affine !== undefined)).toBe(true);
    expect(vectors.cases.some((c) => (c.input.halvings ?? 0) > 0)).toBe(true);
    expect(vectors.cases.some((c) => Number.isInteger(c.input.w) && c.input.w % 2 === 1)).toBe(true);
  });

  it("every case is reproduced to 1e-9", () => {
    for (const c of vectors.cases) {
      const got = run(c.input);
      expect(worst(got.affine0, c.expected.affine0), `affine0 of ${c.name}`).toBeLessThanOrEqual(vectors.tolerance);
      expect(worst(got.affine, c.expected.affine), `affine of ${c.name}`).toBeLessThanOrEqual(vectors.tolerance);
      expect([got.width0, got.height0], c.name).toEqual([c.expected.width0, c.expected.height0]);
    }
  });

  it("the halvings and the size of the first level follow", () => {
    for (const x of vectors.halvings) {
      expect(halvings(x.w, x.h)).toBe(x.halvings);
      expect(firstLevelSize(x.w, x.h, x.halvings)).toEqual([x.width0, x.height0]);
    }
  });

  it("Center image gives the shift the vectors say", () => {
    for (const x of vectors.center) {
      const affine0 = initialAffine({ range: x.range, w: x.w, h: x.h, box: x.box });
      expect(worst(affine0, x.expected.affine0)).toBeLessThanOrEqual(1e-9);
      const t = centerTarget(affine0, x.w, x.h, x.box);
      expect(Math.abs(t.dx - x.expected.dx)).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(t.dy - x.expected.dy)).toBeLessThanOrEqual(1e-9);
      // whatever else turns, the middle lands on the middle of the box
      const moved = alignedAffine(affine0, x.w, x.h, { dx: t.dx, dy: t.dy, rotation: 20, scale_x: 3, flip_y: true });
      const mid = pictureMiddle(moved, x.w, x.h);
      expect(mid[0]).toBeCloseTo((x.box[0] + x.box[1]) / 2, 9);
      expect(mid[1]).toBeCloseTo((x.box[2] + x.box[3]) / 2, 9);
    }
  });

  it("a point is inside the picture exactly when its pixel is", () => {
    expect(vectors.inside.length).toBeGreaterThanOrEqual(30);
    for (const x of vectors.inside) expect(insidePicture(x.affine, x.width0, x.height0, x.x, x.y)).toBe(x.inside);
    expect(insidePicture([1, 0, 0, 1, 0, 0], 10, 10, 5, 5)).toBe(true);
    expect(insidePicture([1, 0, 0, 1, 0, 0], 10, 10, 11, 5)).toBe(false);
    expect(insidePicture([1, 2, 2, 4, 0, 0], 10, 10, 1, 1)).toBe(false);
  });
});

describe("the numeric examples of spec 4.8.2", () => {
  const box: PointBox = [0, 1000, 0, 600];
  const at = (range: PlacementRange | undefined, align?: RecipeAlign) => placement({ range, w: 400, h: 200, box, align }).affine;
  const close = (got: readonly number[], want: readonly number[], digits = 9) => {
    expect(got).toHaveLength(6);
    want.forEach((x, i) => expect(got[i]).toBeCloseTo(x, digits));
  };
  it("the four ranges", () => {
    close(at({ mode: "pixels" }), [1, 0, 0, 1, 0, 0]);
    close(at({ mode: "units", per_pixel: 0.5 }), [0.5, 0, 0, 0.5, 0, 0]);
    close(at({ mode: "cell_box" }), [2.5, 0, 0, 3, 0, 0]);
    close(at({ mode: "fit" }), [2.5, 0, 0, 2.5, 0, 50]);
    close(at(undefined), [2.5, 0, 0, 2.5, 0, 50]);
  });
  it("the shifts, the flip and the scale", () => {
    const fit: PlacementRange = { mode: "fit" };
    close(at(fit, { rotation: 90, dx: 10, dy: 5 }), [0, -2.5, 2.5, 0, 260, 795]);
    close(at(fit, { flip_x: true }), [-2.5, 0, 0, 2.5, 1000, 50]);
    close(at(fit, { scale_x: 2 }), [5, 0, 0, 2.5, -500, 50]);
    close(at(fit, { dy: 5 }), [2.5, 0, 0, 2.5, 0, 45]);
  });
  it("the turn of 30 degrees either way", () => {
    const fit: PlacementRange = { mode: "fit" };
    close(at(fit, { rotation: 30 }), [2.165064, -1.25, 1.25, 2.165064, -58.012702, 333.493649], 6);
    close(at(fit, { rotation: -30 }), [2.165064, 1.25, -1.25, 2.165064, 191.987298, -166.506351], 6);
  });
  it("the middle pixel lands on the middle plus the shift; a positive turn is counter-clockwise", () => {
    const m = at({ mode: "fit" }, { rotation: 90, dx: 10, dy: 5 });
    const px = (u: number, v: number) => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]];
    expect(px(200, 100)[0]).toBeCloseTo(510, 9);
    expect(px(200, 100)[1]).toBeCloseTo(295, 9);
    expect(px(400, 100)[0]).toBeCloseTo(510, 9);
    // the right edge of the picture turns up on the screen (smaller y)
    expect(px(400, 100)[1]).toBeCloseTo(-205, 9);
  });
  it("does not round the shift", () => {
    const base = at({ mode: "fit" });
    const m = at({ mode: "fit" }, { dx: 12.345678, dy: -7.25 });
    expect(m[4] - base[4]).toBeCloseTo(12.345678, 12);
    expect(m[5] - base[5]).toBeCloseTo(7.25, 12);
  });
});

describe("the sign conversion to the Viewer's matrix", () => {
  const align: RecipeAlign = { dx: 3, dy: 5, scale_x: 2, scale_y: 0.5, rotation: 40, flip_x: true };
  it("flips the turn and the vertical shift, nothing else", () => {
    expect(matrixAlign(align)).toEqual({ dx: 3, dy: -5, sx: 2, sy: 0.5, rotation: -40, flipX: true, flipY: false });
    expect(matrixAlign(undefined)).toEqual({ dx: 0, dy: 0, sx: 1, sy: 1, rotation: 0, flipX: false, flipY: false });
  });
  it("goes back and forth, writing only what differs from the default", () => {
    expect(recipeAlign(matrixAlign(align))).toEqual(align);
    expect(recipeAlign({ ...matrixAlign({}), opacity: 0.5 })).toEqual({ opacity: 0.5 });
    expect(recipeAlign({ ...matrixAlign({}), opacity: 1 })).toEqual({});
    expect(Object.is(recipeAlign(matrixAlign({ dy: 0 })).dy, -0)).toBe(false);
  });
  it("the Viewer's matrix of the same picture is the placement the build writes", () => {
    // a picture the Viewer sees with the affine0 the preview data set carries: imageMatrix over it is what the build burns
    for (const c of vectors.cases) {
      const i = c.input;
      const p = run(i);
      const img = {
        affine: p.affine0,
        levels: [{ width: p.width0, height: p.height0 }],
      } as unknown as SectionImage;
      const m = imageMatrix(img, 0, { ...NO_ALIGN, ...matrixAlign(i.align) });
      expect(worst(m, p.affine), c.name).toBeLessThanOrEqual(1e-9);
    }
  });
});

describe("the buttons", () => {
  it("Fit goes back to fit and keeps the turn, the flips and the opacity", () => {
    expect(fitTarget({ dx: 1, dy: 2, scale_x: 3, scale_y: 4, rotation: 5, flip_x: true, opacity: 0.5 })).toEqual({
      range: { mode: "fit" },
      align: { rotation: 5, flip_x: true, opacity: 0.5 },
    });
    expect(fitTarget({ dx: 1, scale_x: 2 }).align).toBeNull();
    expect(fitTarget(null).align).toBeNull();
  });
  it("Reset deletes the whole alignment", () => {
    expect(resetTarget()).toBeNull();
  });
});

describe("what the formula refuses", () => {
  const box: PointBox = [0, 1000, 0, 600];
  const bad = (f: () => unknown) => expect(f).toThrow(PlacementError);
  it("points that do not spread, a missing or non-positive size, a scale of zero", () => {
    bad(() => initialAffine({ range: { mode: "fit" }, w: 400, h: 200, box: [0, 0, 0, 600] }));
    bad(() => initialAffine({ range: { mode: "cell_box" }, w: 400, h: 200, box: [0, 1000, 5, 5] }));
    bad(() => initialAffine({ range: { mode: "units" } as PlacementRange, w: 400, h: 200, box }));
    bad(() => initialAffine({ range: { mode: "units", per_pixel: 0 }, w: 400, h: 200, box }));
    bad(() => initialAffine({ range: { mode: "sideways" } as unknown as PlacementRange, w: 400, h: 200, box }));
    bad(() => initialAffine({ range: { mode: "fit" }, w: 0, h: 200, box }));
    bad(() => initialAffine({ w: 400, h: 200, box, baseAffine: [1, 0, 0, 1, 0] as unknown as Affine }));
    bad(() => alignedAffine([1, 0, 0, 1, 0, 0], 10, 10, { scale_x: 0 }));
    bad(() => alignedAffine([1, 0, 0, 1, 0, 0], 10, 10, { rotation: Number.NaN }));
  });
  it("pixels, units and a base_affine do not look at the box", () => {
    expect(initialAffine({ range: { mode: "pixels" }, w: 4, h: 2, box: [0, 0, 0, 0] })).toEqual([1, 0, 0, 1, 0, 0]);
    expect(initialAffine({ range: { mode: "fit" }, w: 4, h: 2, box: [0, 0, 0, 0], baseAffine: [2, 0, 0, 2, 1, 1] })).toEqual([2, 0, 0, 2, 1, 1]);
  });
});

describe("alignMatrix is what imageMatrix uses", () => {
  it("returns the matrix itself when nothing is changed", () => {
    const m: Affine = [2, 0.5, -0.5, 2, 10, 20];
    expect(alignMatrix(m, [0, 0], { dx: 0, dy: 0, sx: 1, sy: 1, rotation: 0, flipX: false, flipY: false })).toEqual([2, 0.5, -0.5, 2, 10, 20]);
  });
});
