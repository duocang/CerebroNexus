// VIV-17: which way up a picture lies under the cells. The four cases of the old Viewer's test of `matchOrientation`
// (tests/testthat/fixtures/ome-tiff-stack.js at 677f54961) must give the flips the old function gave; the same decisions
// must come out when the picture's matrix turns or shears it; the brightness grid is the old `intensityGrid`.
import { describe, expect, it } from "vitest";
import { alignMatrix, brightnessGrid, flipText, matchOrientation, ORIENT_N, pictureMiddle } from "@cnx/derive";
import type { Affine, GridTile, TileLevel } from "@cnx/derive";
import { NO_ALIGN } from "../src/pages/spatial/data";

const n = 16;
/** The old fixture: a bright blob in the top left of the picture (row 0 is the top). */
const grid = Float64Array.from({ length: n * n }, (_, i) => {
  const r = Math.floor(i / n);
  const c = i % n;
  return r < 6 && c < 6 ? 800 : 5;
});
/** The old `scatter`: 400 points of a fixed pattern in a box of the data. */
const scatter = (x0: number, x1: number, y0: number, y1: number, count: number): number[] => {
  const xy: number[] = [];
  for (let k = 0; k < count; k++) xy.push(x0 + (x1 - x0) * (((k * 37) % 101) / 101), y0 + (y1 - y0) * (((k * 53) % 103) / 103));
  return xy;
};
/** The old fixture's picture: bounds 0..100 each way, whose top is at ymax (y grows up there): picture row v is y = 100 - v. */
const OLD: Affine = [1, 0, 0, -1, 0, 100];
const verdict = (xy: number[], a: Affine = OLD, w = 100, h = 100) => {
  const v = matchOrientation(xy, a, w, h, grid, n);
  return v === null ? null : { best: v.best, confident: v.confident };
};

describe("the old Viewer's four fixtures", () => {
  it("cells in the top left of the data under a picture bright in its top left: no flip", () => {
    expect(verdict(scatter(0, 37, 62, 100, 400))).toEqual({ best: "none", confident: true });
  });
  it("cells in the bottom left: the picture is upside down", () => {
    expect(verdict(scatter(0, 37, 0, 37, 400))).toEqual({ best: "y", confident: true });
  });
  it("cells in the top right and the bottom right: across, and both", () => {
    expect(verdict(scatter(62, 100, 62, 100, 400))?.best).toBe("x");
    expect(verdict(scatter(62, 100, 0, 37, 400))?.best).toBe("xy");
  });
  it("cells everywhere (a fixed pseudo-random set): nothing to choose", () => {
    let seed = 7;
    const random = (): number => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const xy: number[] = [];
    for (let k = 0; k < 2000; k++) xy.push(random() * 100, random() * 100);
    expect(verdict(xy)?.confident).toBe(false);
  });
  it("no cells, a grid of the wrong size and a flat picture give no verdict", () => {
    expect(verdict([])).toBeNull();
    expect(matchOrientation(scatter(0, 37, 62, 100, 400), OLD, 100, 100, new Float64Array(5), n)).toBeNull();
    expect(matchOrientation(scatter(0, 37, 62, 100, 400), [0, 0, 0, 0, 0, 0], 100, 100, grid, n)).toBeNull();
  });
  it("is the same when y grows downwards (the picture's top is at the smallest y)", () => {
    // the section's y is the old y mirrored: the picture's affine has a positive d, and a cell's y is 100 - y_old
    const down = (xy: number[]): number[] => xy.map((v, i) => (i % 2 === 1 ? 100 - v : v));
    const A: Affine = [1, 0, 0, 1, 0, 0];
    expect(verdict(down(scatter(0, 37, 62, 100, 400)), A)).toEqual({ best: "none", confident: true });
    expect(verdict(down(scatter(0, 37, 0, 37, 400)), A)).toEqual({ best: "y", confident: true });
    expect(verdict(down(scatter(62, 100, 62, 100, 400)), A)?.best).toBe("x");
    expect(verdict(down(scatter(62, 100, 0, 37, 400)), A)?.best).toBe("xy");
  });
  it("does not depend on the pixel size of the picture or on where it lies", () => {
    const A: Affine = [0.2125, 0, 0, 0.2125, 500, -300];
    // a picture of 1000 x 1000 pixels of 0.2125 is 212.5 across; the scatter of 0..100 is scaled by 2.125 into it
    const at = (xy: number[]): number[] => xy.map((v, i) => (i % 2 === 0 ? 500 : -300) + v * 2.125);
    const xy = at(scatter(0, 37, 0, 37, 400));
    expect(verdict(xy, A, 1000, 1000)).toEqual({ best: "none", confident: true });
    const lower = at(scatter(0, 37, 62, 100, 400));
    expect(verdict(lower, A, 1000, 1000)?.best).toBe("y");
  });
});

describe("a picture whose matrix turns or shears it", () => {
  const w = 100;
  const h = 100;
  // 90 degrees, then a shear and a scale: picture (u, v) lands at (x, y) = (-0.5 v + 0.3 u + 40, 0.8 u + 10)
  const sheared: Affine = [0.3, 0.8, -0.5, 0, 40, 10];
  const turned: Affine = [0, 1, -1, 0, 100, 0];
  const at = (a: Affine, u: number, v: number): [number, number] => [a[0] * u + a[2] * v + a[4], a[1] * u + a[3] * v + a[5]];
  /** The cells over the blob of the picture (its top left, u and v up to 37), carried by the matrix. */
  const blobCells = (a: Affine): number[] => {
    const out: number[] = [];
    const p = scatter(0, 37, 0, 37, 400);
    for (let i = 0; i < p.length; i += 2) out.push(...at(a, p[i] as number, p[i + 1] as number));
    return out;
  };
  /** The same cells mirrored in the section about the middle of the picture, as the page's flips do. */
  const mirrored = (a: Affine, xy: number[], flipX: boolean, flipY: boolean): number[] => {
    const [mx, my] = pictureMiddle(a, w, h);
    return xy.map((v, i) => (i % 2 === 0 ? (flipX ? 2 * mx - v : v) : flipY ? 2 * my - v : v));
  };

  it.each([
    ["sheared", sheared],
    ["turned by 90 degrees", turned],
  ])("%s: the cells on the blob need no flip, and each mirror image needs its own", (_name, a) => {
    const cells = blobCells(a);
    expect(verdict(cells, a, w, h)).toEqual({ best: "none", confident: true });
    expect(verdict(mirrored(a, cells, true, false), a, w, h)?.best).toBe("x");
    expect(verdict(mirrored(a, cells, false, true), a, w, h)?.best).toBe("y");
    expect(verdict(mirrored(a, cells, true, true), a, w, h)?.best).toBe("xy");
  });

  it("the flip that is chosen is the page's own: under it the blob and the cells lie on each other", () => {
    for (const a of [sheared, turned, OLD]) {
      const cells = mirrored(a, blobCells(a), true, false);
      const v = matchOrientation(cells, a, w, h, grid, n);
      expect(v?.flipX).toBe(true);
      // with the picture drawn by that flip, no flip is needed: the same verdict of "none" with a bigger score than any other
      const flipped = alignMatrix(a, pictureMiddle(a, w, h), { dx: 0, dy: 0, sx: 1, sy: 1, rotation: 0, flipX: v?.flipX === true, flipY: v?.flipY === true });
      const after = matchOrientation(cells, flipped, w, h, grid, n);
      expect(after?.best).toBe("none");
      expect(after?.scores.none).toBeCloseTo(v?.scores.x ?? NaN, 9);
    }
    expect(NO_ALIGN.flipX).toBe(false);
  });
});

describe("the brightness grid", () => {
  const level: TileLevel = { width: 600, height: 300, tileW: 256, tileH: 256 };
  /** A channel of 600 x 300 pixels whose sample is `f(x, y)`, cut into the 256 pixel tiles the level has. */
  const channel = (f: (x: number, y: number) => number, window: [number, number] = [0, 100]) => ({
    window,
    tileAt: (tx: number, ty: number): GridTile | null => {
      const w = Math.min(256, 600 - tx * 256);
      const hh = Math.min(256, 300 - ty * 256);
      const data = new Float32Array(w * hh);
      for (let r = 0; r < hh; r++) for (let c = 0; c < w; c++) data[r * w + c] = f(tx * 256 + c, ty * 256 + r);
      return { width: w, height: hh, data };
    },
  });

  it("is the mean of the window-scaled samples of the pixels in each cell, row 0 at the top", () => {
    const g = brightnessGrid(level, [channel((x) => (x < 300 ? 100 : 0))], 4);
    expect(g).not.toBeNull();
    const rows = [0, 1, 2, 3].map((r) => Array.from(g as Float64Array).slice(r * 4, r * 4 + 4));
    for (const row of rows) expect(row).toEqual([1, 1, 0, 0]);
  });

  it("adds the shown channels, each cut to 0..1 by its own window", () => {
    const g = brightnessGrid(level, [channel(() => 50), channel(() => 500, [0, 100]), channel(() => 20, [10, 30])], 4) as Float64Array;
    // 0.5 + 1 (clamped) + 0.5
    for (const v of g) expect(v).toBeCloseTo(2, 12);
  });

  it("counts a tile the file does not have as black, and has no grid without a shown channel", () => {
    const missing = { window: [0, 100] as [number, number], tileAt: () => null };
    expect(Array.from(brightnessGrid(level, [missing], 4) as Float64Array).every((v) => v === 0)).toBe(true);
    expect(brightnessGrid(level, [], 4)).toBeNull();
    expect(ORIENT_N).toBe(48);
  });

  it("reads a tile of strips that has only some rows without going past them", () => {
    const strip = { window: [0, 1] as [number, number], tileAt: (): GridTile => ({ width: 256, height: 64, data: new Float32Array(256 * 64).fill(1) }) };
    const g = brightnessGrid({ width: 256, height: 256, tileW: 256, tileH: 256 }, [strip], 4) as Float64Array;
    expect(Array.from(g.slice(0, 4))).toEqual([1, 1, 1, 1]);
    expect(Array.from(g.slice(4, 16)).every((v) => v === 0)).toBe(true);
  });
});

describe("what is said", () => {
  it("names the flips", () => {
    expect(flipText({ flipX: true, flipY: false })).toBe("horizontally");
    expect(flipText({ flipX: false, flipY: true })).toBe("vertically");
    expect(flipText({ flipX: true, flipY: true })).toBe("horizontally and vertically");
  });
});
