// VIV-16: which polygons of a section are drawn in a view, in which colour, which cell a click inside a polygon means,
// and the triangles of a fill. The expected numbers are worked out here from the polygons (areas, counts by hand), not
// by the code under test.
import { describe, expect, it } from "vitest";
import {
  fillTriangles,
  mayBeWideEnough,
  OUTLINE_MAX_DRAW,
  OUTLINE_MAX_VERTICES,
  OUTLINE_MIN_PX,
  outlineHit,
  outlineLimitNotice,
  outlineSet,
  outlinesAllowed,
  planOutlines,
  polygonsOf,
  sideSegments,
  trianglesOf,
  wideEnough,
} from "@cnx/derive";
import type { OutlineSet, OutlineView } from "@cnx/derive";
import { fitCamera } from "@cnx/state";
import type { Bounds, Camera2D } from "@cnx/state";

const BOUNDS: Bounds = [[0, 100], [0, 100]];
const SIZE = { width: 500, height: 500 };
const view = (camera: Camera2D, yDown = true, bounds: Bounds = BOUNDS, size = SIZE): OutlineView => ({ camera, bounds, size, yDown });
// zoom 1 shows the 100 x 100 units in 450 pixels: 4.5 pixels a unit
const FIT = view(fitCamera(BOUNDS));
const PX_PER_UNIT = 4.5;

/** Squares of side `side` with their lower left corner at the given places, one polygon each, for the cell rows given. */
function squares(places: Array<[number, number]>, rows: number[], side: number): OutlineSet {
  const xy: number[] = [];
  const start = [0];
  for (const [x, y] of places) {
    xy.push(x, y, x + side, y, x + side, y + side, x, y + side);
    start.push(xy.length / 2);
  }
  return outlineSet(Uint32Array.from(rows), Uint32Array.from(start), Float32Array.from(xy));
}

const all = (n: number): Uint8Array => new Uint8Array(n).fill(1);
const plain = (set: OutlineSet, v: OutlineView, shown: Uint8Array, extra: Partial<Parameters<typeof planOutlines>[0]> = {}) =>
  planOutlines({ set, view: v, shown, colorOf: () => 0x112233, focus: null, ...extra });

describe("the set of polygons", () => {
  it("refuses arrays that do not agree", () => {
    expect(() => outlineSet(Uint32Array.of(0), Uint32Array.of(0, 3, 6), new Float32Array(12))).toThrow(/outlines/);
    expect(() => outlineSet(Uint32Array.of(0), Uint32Array.of(0, 3), new Float32Array(10))).toThrow(/outlines/);
  });

  it("finds the boxes, and the polygons of a cell that has several parts", () => {
    const set = squares([[10, 10], [30, 10], [50, 50]], [7, 3, 7], 5);
    expect(Array.from(set.minx)).toEqual([10, 30, 50]);
    expect(Array.from(set.maxy)).toEqual([15, 15, 55]);
    expect(polygonsOf(set, 7)).toEqual([0, 2]);
    expect(polygonsOf(set, 3)).toEqual([1]);
    expect(polygonsOf(set, 4)).toEqual([]);
    expect(set.size).toBe(5);
  });
});

describe("what is wide enough (VIV-403)", () => {
  it("draws nothing while the typical cell is under 4 pixels, and does once it is not", () => {
    // side 0.8 unit is 3.6 pixels at 4.5 pixels a unit, side 0.9 is 4.05
    const small = squares([[10, 10]], [0], 0.8);
    const big = squares([[10, 10]], [0], 0.9);
    expect(wideEnough(small, FIT)).toBe(false);
    expect(wideEnough(big, FIT)).toBe(true);
    expect(plain(small, FIT, all(1)).polygons).toBe(0);
    expect(plain(small, FIT, all(1)).reason).toBe("small");
    expect(plain(big, FIT, all(1)).polygons).toBe(1);
    // zooming in by two makes the small ones wide enough
    const zoomed = view({ ...fitCamera(BOUNDS), zoom: 2, cx: 10, cy: 10 });
    expect(wideEnough(small, zoomed)).toBe(true);
    expect(OUTLINE_MIN_PX).toBe(4);
  });

  it("can tell before the file is read whether any cell could be wide enough", () => {
    // 100 x 100 units and 63,162 cells: a cell is at most 0.398 unit wide, 1.8 pixels at 4.5 pixels a unit
    expect(mayBeWideEnough(63_162, FIT)).toBe(false);
    expect(mayBeWideEnough(63_162, view({ ...fitCamera(BOUNDS), zoom: 2.5 }))).toBe(true);
    expect(mayBeWideEnough(0, FIT)).toBe(false);
  });

  it("measures pixels with the rotation and the flips of the camera in no way different", () => {
    const set = squares([[10, 10]], [0], 0.9);
    for (const cam of [{ rotation_degrees: 37 }, { flip_x: true }, { flip_y: true }]) expect(wideEnough(set, view({ ...fitCamera(BOUNDS), ...cam }))).toBe(true);
  });
});

describe("the polygons drawn", () => {
  const places: Array<[number, number]> = [[10, 10], [20, 10], [30, 10], [10, 30], [20, 30], [90, 90]];
  const set = squares(places, [0, 1, 2, 3, 4, 5], 5);

  it("takes the polygons of the cells that are drawn and in view, and no others", () => {
    const shown = all(6);
    shown[1] = 0;
    const zoomed = view({ ...fitCamera(BOUNDS), zoom: 4, cx: 20, cy: 20 });
    const plan = plain(set, zoomed, shown);
    // the view holds 100/4 = 25 units about (20, 20): x 7.5..32.5; cell 5 at 90 is out, cell 1 is hidden
    const drawn = plan.groups.flatMap((g) => Array.from(g.polygons)).sort();
    expect(drawn).toEqual([0, 2, 3, 4]);
    expect(plan.polygons).toBe(4);
    expect(plan.vertices).toBe(16);
  });

  it("groups them by colour, and the cells outside the selection as faint", () => {
    const colorOf = (row: number): number => (row % 2 === 0 ? 0xff0000 : 0x00ff00);
    const focus = (row: number): boolean => row < 3;
    const plan = plain(set, FIT, all(6), { colorOf, focus });
    const key = (g: { rgb: number; dim: boolean }): string => `${g.rgb.toString(16)}${g.dim ? "d" : ""}`;
    expect(plan.groups.map((g) => [key(g), Array.from(g.polygons)])).toEqual([
      ["ff00", [1]],
      ["ff00d", [3, 5]],
      ["ff0000", [0, 2]],
      ["ff0000d", [4]],
    ]);
  });

  it("draws no more than 30,000 at once and says so", () => {
    const n = 40;
    const small = squares(Array.from({ length: n }, (_, i): [number, number] => [i, 0]), Array.from({ length: n }, (_, i) => i), 0.9);
    const many = plain(small, view({ ...fitCamera(BOUNDS), zoom: 3, cx: 20, cy: 0 }), all(n), { maxDraw: 10 });
    expect(many.polygons).toBe(10);
    expect(many.capped).toBe(true);
    expect(OUTLINE_MAX_DRAW).toBe(30_000);
    expect(plain(small, view({ ...fitCamera(BOUNDS), zoom: 3, cx: 20, cy: 0 }), all(n)).capped).toBe(false);
  });

  it("does not draw a ring of fewer than three vertices", () => {
    const flat = outlineSet(Uint32Array.of(0, 1), Uint32Array.of(0, 2, 5), Float32Array.of(10, 10, 12, 10, 20, 20, 25, 20, 25, 25));
    expect(plain(flat, FIT, all(2)).polygons).toBe(1);
    const px = (u: number): number => (u - 50) * PX_PER_UNIT + 250;
    // the two-vertex ring has no inside, the triangle has
    expect(outlineHit(flat, FIT, all(2), px(11), px(10))).toBe(-1);
    expect(outlineHit(flat, FIT, all(2), px(24), px(21))).toBe(1);
  });

  it("is the same with the camera rotated or flipped: the polygons in view follow the panel", () => {
    // a cell at (90, 90) is out of the view at zoom 4 about (20, 20) turned by any angle, a cell at (20, 20) is in
    const turned = view({ ...fitCamera(BOUNDS), zoom: 4, cx: 20, cy: 20, rotation_degrees: 90 });
    const flipped = view({ ...fitCamera(BOUNDS), zoom: 4, cx: 20, cy: 20, flip_x: true });
    for (const v of [turned, flipped]) {
      const rings = plain(set, v, all(6)).groups.flatMap((g) => Array.from(g.polygons));
      expect(rings).toContain(4);
      expect(rings).not.toContain(5);
    }
  });
});

describe("the cell a click means (VIV-404)", () => {
  // one big cell and a small one, the camera as it comes: y grows down on the screen for a section
  const set = squares([[20, 20], [60, 60]], [11, 12], 20);
  const at = (x: number, y: number): [number, number] => [(x - 50) * PX_PER_UNIT + SIZE.width / 2, (y - 50) * PX_PER_UNIT + SIZE.height / 2];

  it("is the polygon the point is inside, by cell row, near the edge as well as at the centre", () => {
    const shown = all(13);
    const [cx, cy] = at(30, 30);
    expect(set.cell[outlineHit(set, FIT, shown, cx, cy)]).toBe(11);
    // a pixel inside the edge of the big cell, far from the centre of it
    const [ex, ey] = at(20.3, 39.7);
    expect(set.cell[outlineHit(set, FIT, shown, ex, ey)]).toBe(11);
    const [fx, fy] = at(75, 75);
    expect(set.cell[outlineHit(set, FIT, shown, fx, fy)]).toBe(12);
    // between the two
    const [gx, gy] = at(50, 50);
    expect(outlineHit(set, FIT, shown, gx, gy)).toBe(-1);
  });

  it("hits no cell that is not drawn, and nothing while the cells are too small", () => {
    const shown = all(13);
    shown[11] = 0;
    const [cx, cy] = at(30, 30);
    expect(outlineHit(set, FIT, shown, cx, cy)).toBe(-1);
    const tiny = squares([[20, 20]], [11], 0.5);
    const [tx, ty] = at(20.25, 20.25);
    expect(outlineHit(tiny, FIT, all(12), tx, ty)).toBe(-1);
  });

  it("finds the cell in a concave polygon and not in its notch", () => {
    // an L: the square 0..10 without the square 5..10 x 5..10
    const L = outlineSet(Uint32Array.of(3), Uint32Array.of(0, 6), Float32Array.of(40, 40, 50, 40, 50, 45, 45, 45, 45, 50, 40, 50));
    const shown = all(4);
    const [ax, ay] = at(42, 48);
    expect(L.cell[outlineHit(L, FIT, shown, ax, ay)]).toBe(3);
    const [bx, by] = at(48, 48);
    expect(outlineHit(L, FIT, shown, bx, by)).toBe(-1);
  });

  it("follows a turned and flipped camera", () => {
    const shown = all(13);
    const v = view({ ...fitCamera(BOUNDS), rotation_degrees: 90, flip_x: true });
    // find the panel pixel of the data point (30, 30) by the camera, then hit it
    const a = v.camera;
    const th = (a.rotation_degrees * Math.PI) / 180;
    const s = PX_PER_UNIT;
    const dx = 30 - a.cx;
    const dy = 30 - a.cy;
    const fx = a.flip_x ? -1 : 1;
    const fy = -1;
    const u = s * fx * Math.cos(th) * dx + -s * fy * Math.sin(th) * dy;
    const w = s * fx * Math.sin(th) * dx + s * fy * Math.cos(th) * dy;
    expect(set.cell[outlineHit(set, v, shown, SIZE.width / 2 + u, SIZE.height / 2 - w)]).toBe(11);
  });
});

describe("the vertex limit (VIV-405)", () => {
  it("shows a section of 3,000,000 vertices and none of 3,000,001", () => {
    expect(OUTLINE_MAX_VERTICES).toBe(3_000_000);
    expect(outlinesAllowed(3_000_000)).toBe(true);
    expect(outlinesAllowed(3_000_001)).toBe(false);
    expect(outlineLimitNotice("fov", 3_000_001)).toContain("3,000,001");
  });
});

describe("the triangles of a fill", () => {
  /** The area the triangles hold, and the polygon's own by the shoelace formula. */
  const areaOf = (xy: Float32Array, tri: Uint32Array): number => {
    let s = 0;
    for (let k = 0; k < tri.length; k += 3) {
      const [a, b, c] = [tri[k], tri[k + 1], tri[k + 2]].map((v) => (v as number) * 2) as [number, number, number];
      s += Math.abs(((xy[b] as number) - (xy[a] as number)) * ((xy[c + 1] as number) - (xy[a + 1] as number)) - ((xy[c] as number) - (xy[a] as number)) * ((xy[b + 1] as number) - (xy[a + 1] as number))) / 2;
    }
    return s;
  };
  const shoelace = (points: number[]): number => {
    let s = 0;
    for (let i = 0, j = points.length / 2 - 1; i < points.length / 2; j = i++) s += (points[2 * j] as number) * (points[2 * i + 1] as number) - (points[2 * i] as number) * (points[2 * j + 1] as number);
    return Math.abs(s) / 2;
  };

  const shapes: Record<string, number[]> = {
    square: [0, 0, 4, 0, 4, 4, 0, 4],
    "square, clockwise": [0, 0, 0, 4, 4, 4, 4, 0],
    "L, concave": [0, 0, 10, 0, 10, 5, 5, 5, 5, 10, 0, 10],
    "arrow, two reflex corners": [0, 0, 6, 2, 12, 0, 8, 6, 12, 12, 6, 10, 0, 12, 4, 6],
    "comb, many reflex corners": [0, 0, 12, 0, 12, 6, 10, 6, 10, 2, 8, 2, 8, 6, 6, 6, 6, 2, 4, 2, 4, 6, 2, 6, 2, 2, 0, 2],
    "ring closed twice": [0, 0, 4, 0, 4, 4, 0, 4, 0, 0],
  };
  for (const [name, points] of Object.entries(shapes)) {
    it(`covers a ${name} exactly once`, () => {
      const set = outlineSet(Uint32Array.of(0), Uint32Array.of(0, points.length / 2), Float32Array.from(points));
      const tri = trianglesOf(set, 0);
      const closed = name === "ring closed twice" ? points.slice(0, -2) : points;
      expect(tri.length % 3).toBe(0);
      expect(tri.length / 3).toBe(closed.length / 2 - 2);
      expect(areaOf(set.xy, tri)).toBeCloseTo(shoelace(closed), 4);
    });
  }

  it("keeps what it made, and joins the triangles of several polygons", () => {
    const set = squares([[0, 0], [10, 10]], [0, 1], 2);
    expect(trianglesOf(set, 1)).toBe(trianglesOf(set, 1));
    const both = fillTriangles(set, [0, 1]);
    expect(both.length).toBe(12);
    expect(Math.min(...Array.from(both.slice(6)))).toBe(4);
  });

  it("makes a closed outline: each vertex joined to the next, the last to the first", () => {
    const set = squares([[0, 0], [10, 10]], [0, 1], 2);
    expect(Array.from(sideSegments(set, [1]))).toEqual([4, 5, 5, 6, 6, 7, 7, 4]);
    expect(sideSegments(set, [0, 1]).length).toBe(16);
  });
});
