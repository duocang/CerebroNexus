// W-09: lasso, box and hover agree with the point-by-point definition, also
// through the worker; the timings of one million points are printed.
import { afterAll, describe, expect, it } from "vitest";
import { boxBitmap, buildGrid, createPicker, lassoBitmap, nearest, pointInPolygon, SUPERSEDED } from "@cnx/interact";
import { lassoGrid } from "../src/interact/pick";
import type { PointSet } from "@cnx/interact";
import { dataToPanel, fitCamera, projectAll } from "@cnx/state";
import { lcg, pickWorkerFactory } from "./helpers/pick-harness";

const factory = await pickWorkerFactory();
afterAll(() => factory.cleanup());

const bitOf = (words: Uint32Array, row: number): boolean => ((words[row >> 5] as number) & (1 << (row & 31))) !== 0;

function cloud(n: number, seed: number, w: number, h: number): Float32Array {
  const r = lcg(seed);
  const s = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    s[i * 2] = r() * w;
    s[i * 2 + 1] = r() * h;
  }
  return s;
}

/** A wobbly closed curve round `(cx, cy)`, concave in places. */
function blob(cx: number, cy: number, radius: number, vertices: number, seed: number): Float32Array {
  const r = lcg(seed);
  const p = new Float32Array(vertices * 2);
  for (let i = 0; i < vertices; i++) {
    const a = (i / vertices) * 2 * Math.PI;
    const rad = radius * (0.5 + r());
    p[i * 2] = cx + rad * Math.cos(a);
    p[i * 2 + 1] = cy + rad * Math.sin(a);
  }
  return p;
}

function reference(set: PointSet, poly: Float32Array): number[] {
  const out: number[] = [];
  const n = set.screen.length / 2;
  for (let p = 0; p < n; p++) {
    if (set.skip !== null && set.skip[p] === 1) continue;
    if (pointInPolygon(set.screen[p * 2] as number, set.screen[p * 2 + 1] as number, poly)) out.push(set.rows === null ? p : (set.rows[p] as number));
  }
  return out;
}

function rowsOf(words: Uint32Array, total: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < total; i++) if (bitOf(words, i)) out.push(i);
  return out;
}

describe("lasso", () => {
  it("is the even-odd rule: a square, a concave notch and a point on no edge", () => {
    const square = new Float32Array([0, 0, 10, 0, 10, 10, 0, 10]);
    expect(pointInPolygon(5, 5, square)).toBe(true);
    expect(pointInPolygon(11, 5, square)).toBe(false);
    const u = new Float32Array([0, 0, 10, 0, 10, 10, 6, 10, 6, 4, 4, 4, 4, 10, 0, 10]);
    expect(pointInPolygon(5, 7, u)).toBe(false);
    expect(pointInPolygon(2, 7, u)).toBe(true);
  });

  it("gives what the point-by-point test gives, for many polygons, with ties on integer coordinates", () => {
    const r = lcg(7);
    for (let t = 0; t < 40; t++) {
      const n = 3000;
      // integer coordinates make the points hit vertices and horizontal edges
      const screen = new Float32Array(n * 2);
      for (let i = 0; i < n * 2; i++) screen[i] = Math.floor(r() * 40);
      const m = 3 + Math.floor(r() * 30);
      const poly = new Float32Array(m * 2);
      for (let i = 0; i < m * 2; i++) poly[i] = Math.floor(r() * 40);
      const skip = t % 3 === 0 ? Uint8Array.from({ length: n }, (_, i) => (i % 7 === 0 ? 1 : 0)) : null;
      const rows = t % 2 === 0 ? Uint32Array.from({ length: n }, (_, i) => i * 2 + 1) : null;
      const set: PointSet = { screen, skip, rows, total: n * 2 + 2 };
      const got = lassoBitmap(set, poly);
      const want = reference(set, poly);
      expect(rowsOf(got.words, set.total)).toEqual(want);
      expect(got.count).toBe(want.length);
    }
  });

  it("selects nothing for fewer than three vertices", () => {
    const set: PointSet = { screen: new Float32Array([1, 1]), skip: null, rows: null, total: 1 };
    expect(lassoBitmap(set, new Float32Array([0, 0, 5, 5])).count).toBe(0);
  });

  it("equals the point-by-point test on one million points", () => {
    const n = 1_000_000;
    const screen = cloud(n, 11, 1200, 800);
    const poly = blob(600, 400, 300, 400, 5);
    const set: PointSet = { screen, skip: null, rows: null, total: n };
    const t0 = performance.now();
    const got = lassoBitmap(set, poly);
    const fast = performance.now() - t0;
    const t1 = performance.now();
    const want = reference(set, poly);
    const slow = performance.now() - t1;
    expect(got.count).toBe(want.length);
    expect(rowsOf(got.words, n)).toEqual(want);
    console.log(`lasso 1e6 points, 400 vertices: ${fast.toFixed(0)} ms (banded), ${slow.toFixed(0)} ms (point by point), ${want.length} inside`);
  });
});

describe("box", () => {
  it("takes the edges and accepts the corners in any order", () => {
    const screen = new Float32Array([0, 0, 5, 5, 10, 10, 11, 5]);
    const set: PointSet = { screen, skip: Uint8Array.from([0, 0, 1, 0]), rows: null, total: 4 };
    const a = boxBitmap(set, { x0: 10, y0: 10, x1: 0, y1: 0 });
    expect(rowsOf(a.words, 4)).toEqual([0, 1]);
    expect(a.count).toBe(2);
  });
});

describe("hover", () => {
  it("finds the nearest point within the radius, as a scan of all points does", () => {
    const n = 20000;
    const screen = cloud(n, 3, 300, 200);
    const grid = buildGrid(screen, null, 300, 200, 8);
    const r = lcg(99);
    for (let t = 0; t < 400; t++) {
      const x = r() * 300;
      const y = r() * 200;
      let best = -1;
      let bestD = 64;
      for (let p = 0; p < n; p++) {
        const dx = (screen[p * 2] as number) - x;
        const dy = (screen[p * 2 + 1] as number) - y;
        const d = dx * dx + dy * dy;
        if (d < bestD || (d === bestD && best >= 0)) {
          best = p;
          bestD = d;
        }
      }
      expect(nearest(grid, screen, x, y, 8)).toBe(best);
    }
  });

  it("leaves out points that are not drawn and points outside the panel", () => {
    const screen = new Float32Array([5, 5, 5.5, 5, -3, 5]);
    const grid = buildGrid(screen, Uint8Array.from([0, 1, 0]), 20, 20, 8);
    expect(nearest(grid, screen, 5.4, 5, 4)).toBe(0);
    expect(nearest(grid, screen, -3, 5, 4)).toBe(-1);
  });
});

describe("the picking worker", () => {
  const bounds = [[0, 100], [0, 100]] as const;
  const size = { width: 500, height: 400 };

  function setup(n: number, seed: number) {
    const r = lcg(seed);
    const xy = new Float32Array(n * 2);
    for (let i = 0; i < n * 2; i++) xy[i] = r() * 100;
    const picker = createPicker(factory.create());
    picker.setSpace({ id: "s", xy: xy.slice(), z: null, rows: null, total: n, bounds, yDown: false });
    return { picker, xy };
  }

  it("answers a lasso like the main thread does with the same camera", async () => {
    const n = 50000;
    const { picker, xy } = setup(n, 21);
    const camera = { ...fitCamera(bounds), zoom: 1.7, rotation_degrees: 25, cx: 40, cy: 55 };
    const poly = blob(250, 200, 150, 60, 8);
    const sel = await picker.lasso("s", { camera, size }, poly);
    const screen = projectAll(camera, size, xy, null, bounds, null, false);
    const want = reference({ screen, skip: null, rows: null, total: n }, poly);
    expect(sel.n).toBe(n);
    expect(rowsOf(sel.words, n)).toEqual(want);
    expect(sel.count).toBe(want.length);
    // the pixel of a point is the pixel the camera function gives
    const [px, py] = dataToPanel(camera, bounds, size, false, xy[0] as number, xy[1] as number);
    expect(Math.abs(px - (screen[0] as number))).toBeLessThan(1e-3);
    expect(Math.abs(py - (screen[1] as number))).toBeLessThan(1e-3);
    picker.close();
  });

  it("does not pick points that are marked not drawn", async () => {
    const n = 1000;
    const { picker } = setup(n, 4);
    const camera = fitCamera(bounds);
    const all = [0, 0, 500, 0, 500, 400, 0, 400];
    const poly = new Float32Array(all);
    const before = await picker.lasso("s", { camera, size }, poly);
    picker.setSkip("s", Uint8Array.from({ length: n }, (_, i) => (i < 100 ? 1 : 0)));
    const after = await picker.lasso("s", { camera, size }, poly);
    expect(before.count).toBe(n);
    expect(after.count).toBe(n - 100);
    expect(bitOf(after.words, 5)).toBe(false);
    picker.close();
  });

  it("answers hover with the row, keeps only the newest question, and rejects an unknown space", async () => {
    const n = 2000;
    const { picker, xy } = setup(n, 31);
    const camera = fitCamera(bounds);
    const [px, py] = dataToPanel(camera, bounds, size, false, xy[10 * 2] as number, xy[10 * 2 + 1] as number);
    expect(await picker.hover("s", { camera, size }, px, py, 6)).toBe(10);
    const old = picker.hover("s", { camera, size }, px, py, 6);
    const fresh = picker.hover("s", { camera, size }, px + 1000, py, 6);
    expect(await old).toBe(SUPERSEDED);
    expect(await fresh).toBe(-1);
    await expect(picker.lasso("nope", { camera, size }, new Float32Array(6))).rejects.toMatchObject({ name: "PickError" });
    picker.close();
  });

  it("maps points to data set rows", async () => {
    const xy = new Float32Array([10, 10, 50, 50, 90, 90]);
    const picker = createPicker(factory.create());
    picker.setSpace({ id: "s", xy, z: null, rows: new Uint32Array([7, 3, 40]), total: 64, bounds, yDown: false });
    const camera = fitCamera(bounds);
    const sel = await picker.box("s", { camera, size }, { x0: 0, y0: 0, x1: 500, y1: 400 });
    expect(rowsOf(sel.words, 64)).toEqual([3, 7, 40]);
    const [px, py] = dataToPanel(camera, bounds, size, false, 90, 90);
    expect(await picker.hover("s", { camera, size }, px, py, 5)).toBe(40);
    picker.close();
  });

  it("times one million points through the worker", async () => {
    const n = 1_000_000;
    const { picker } = setup(n, 77);
    const camera = fitCamera(bounds);
    const poly = blob(250, 200, 150, 400, 9);
    await picker.lasso("s", { camera, size }, poly); // the first call also projects
    const t0 = performance.now();
    const again = await picker.lasso("s", { camera, size }, blob(240, 190, 140, 400, 10));
    const warm = performance.now() - t0;
    const moved = { ...camera, cx: 51 };
    const t1 = performance.now();
    await picker.lasso("s", { camera: moved, size }, poly);
    const reprojected = performance.now() - t1;
    const t2 = performance.now();
    await picker.hover("s", { camera, size }, 250, 200, 8);
    const hoverFirst = performance.now() - t2;
    const t3 = performance.now();
    await picker.hover("s", { camera, size }, 251, 200, 8);
    const hoverNext = performance.now() - t3;
    console.log(
      `worker, 1e6 points: lasso (same camera) ${warm.toFixed(0)} ms, lasso (camera moved: project again) ${reprojected.toFixed(0)} ms, hover first (build grid) ${hoverFirst.toFixed(0)} ms, hover next ${hoverNext.toFixed(1)} ms, ${again.count} inside`,
    );
    expect(again.count).toBeGreaterThan(0);
    picker.close();
  }, 60000);
});

it("reuses the hover grid without changing any selection bits", () => {
  const n = 90000;
  const screen = cloud(n, 733, 512, 512);
  screen.set([0, 0, 8, 8, 16, 16, 128, 128, 256, 256, 511, 511, 512, 32, -4, 20]);
  const skip = Uint8Array.from({ length: n }, (_, i) => +(i % 5 === 4));
  const rows = Uint32Array.from({ length: n }, (_, i) => n - i - 1);
  const grid = buildGrid(screen, skip, 512, 512, 8);
  const set = { screen, skip, rows, total: n };
  const polygons = [
    [0, 0, 256, 0, 256, 256, 0, 256],
    [0, 0, 511, 511, 0, 511, 511, 0],
    [8, 8, 8, 8, 8, 400, 500, 300, 128, 128],
    [-10, 0, 530, 20, -8, 511],
    [0, 10, 1, 10, 4, 10],
  ];
  for (const polygon of polygons) {
    const poly = Float32Array.from(polygon);
    expect(lassoGrid(set, poly, grid, 512, 512)).toEqual(lassoBitmap(set, poly));
  }
});
