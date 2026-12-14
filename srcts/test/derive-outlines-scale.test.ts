// VIV-16 at the size of the Xenium Prime 5K section: 63,162 cells and 1,577,979 vertices (todo VIV-16, features VIV-1102),
// built here as a ring of 24 or 25 vertices round each cell of a hexagonal packing. What is counted is compared with a
// brute-force count that tests every polygon's box against the view and shares no code with the module under test; the
// times are printed (a loaded machine, so they are not asserted beyond a loose bound). The real section is a measurement
// for the owner: its `bounds.bin` is not in the built `.cnx` files of this machine.
import { describe, expect, it } from "vitest";
import { mayBeWideEnough, OUTLINE_MAX_DRAW, outlineHit, outlineSet, planOutlines, polygonsOf, sideSegments } from "@cnx/derive";
import type { OutlineSet, OutlineView } from "@cnx/derive";
import { fitCamera } from "@cnx/state";
import type { Bounds } from "@cnx/state";

const CELLS = 63_162;
const VERTICES = 1_577_979;
// the section's bounds as the Xenium Prime demo's manifest has them (units of the section)
const BOUNDS: Bounds = [[6.23616028, 7084.88477], [-5051.67432, -236.121536]];
const SIZE = { width: 1200, height: 800 };

function section(): { set: OutlineSet; centres: Float64Array } {
  const [x0, x1] = BOUNDS[0];
  const [y0, y1] = BOUNDS[1];
  const cols = Math.ceil(Math.sqrt((CELLS * (x1 - x0)) / (y1 - y0)));
  const pitch = (x1 - x0) / cols;
  const cell = new Uint32Array(CELLS);
  const start = new Uint32Array(CELLS + 1);
  const xy = new Float32Array(VERTICES * 2);
  const centres = new Float64Array(CELLS * 2);
  // 62,091 cells have 25 vertices and the rest 24: the total is the section's
  const long = VERTICES - CELLS * 24;
  let at = 0;
  for (let c = 0; c < CELLS; c++) {
    const row = Math.floor(c / cols);
    const cx = x0 + pitch * ((c % cols) + 0.5 + (row % 2) * 0.5);
    const cy = y0 + pitch * 0.866 * (row + 0.5);
    centres[2 * c] = cx;
    centres[2 * c + 1] = cy;
    const m = c < long ? 25 : 24;
    cell[c] = c;
    for (let k = 0; k < m; k++) {
      const a = (2 * Math.PI * k) / m;
      xy[2 * at] = cx + 0.45 * pitch * Math.cos(a);
      xy[2 * at + 1] = cy + 0.45 * pitch * Math.sin(a);
      at++;
    }
    start[c + 1] = at;
  }
  expect(at).toBe(VERTICES);
  return { set: outlineSet(cell, start, xy), centres };
}

const view = (zoom: number, cx: number, cy: number): OutlineView => ({ camera: { ...fitCamera(BOUNDS), zoom, cx, cy }, bounds: BOUNDS, size: SIZE, yDown: true });

describe("a section of 63,162 cells and 1,577,979 vertices", () => {
  const t0 = performance.now();
  const { set, centres } = section();
  const built = performance.now() - t0;
  const t1 = performance.now();
  const again = outlineSet(set.cell, set.start, set.xy);
  const indexed = performance.now() - t1;
  const shown = new Uint8Array(CELLS).fill(1);

  it("is indexed once, and says which cells could be wide enough before any of it is read", () => {
    console.log(`outlines of 63,162 cells and 1,577,979 vertices: set built in ${indexed.toFixed(0)} ms (building the section itself took ${built.toFixed(0)} ms)`);
    expect(again.n).toBe(CELLS);
    expect(set.start[CELLS]).toBe(VERTICES);
    // all of the section on a 1200 x 800 panel: a cell is about 3.5 pixels, no cell can reach 4: no file is needed
    expect(mayBeWideEnough(CELLS, view(1, 3545, -2644))).toBe(false);
    expect(mayBeWideEnough(CELLS, view(2, 3545, -2644))).toBe(true);
    expect(indexed).toBeLessThan(5000);
  });

  it("draws nothing at the view of the whole section, where a typical cell is under 4 pixels", () => {
    const whole = planOutlines({ set, view: view(1, 3545, -2644), shown, colorOf: () => 0, focus: null });
    expect(whole.reason).toBe("small");
    expect(whole.polygons).toBe(0);
  });

  for (const zoom of [6, 12, 40]) {
    it(`draws the polygons in view at zoom ${zoom} as the brute-force count says, to 30,000 at most`, () => {
      const cx = 3545;
      const cy = -2644;
      const v = view(zoom, cx, cy);
      const t = performance.now();
      const plan = planOutlines({ set, view: v, shown, colorOf: (row) => row % 7, focus: null });
      const took = performance.now() - t;
      // the view's own box, from the scale of the panel: 0.9 of the smaller of its two fits, `zoom` times
      const s = 0.9 * Math.min(SIZE.width / (BOUNDS[0][1] - BOUNDS[0][0]), SIZE.height / (BOUNDS[1][1] - BOUNDS[1][0])) * zoom;
      const hw = SIZE.width / 2 / s;
      const hh = SIZE.height / 2 / s;
      let want = 0;
      for (let p = 0; p < CELLS; p++) {
        if ((set.maxx[p] as number) >= cx - hw && (set.minx[p] as number) <= cx + hw && (set.maxy[p] as number) >= cy - hh && (set.miny[p] as number) <= cy + hh) want++;
      }
      const t2 = performance.now();
      const sides = plan.groups.reduce((n, g) => n + sideSegments(set, g.polygons).length / 2, 0);
      const segmented = performance.now() - t2;
      console.log(`zoom ${zoom}: ${plan.polygons} polygons (${want} in view), ${plan.vertices} vertices, plan ${took.toFixed(1)} ms, sides ${segmented.toFixed(1)} ms, capped ${plan.capped}`);
      expect(plan.reason).toBe("ready");
      expect(plan.polygons).toBe(Math.min(want, OUTLINE_MAX_DRAW));
      expect(plan.capped).toBe(want > OUTLINE_MAX_DRAW);
      expect(sides).toBe(plan.vertices);
      expect(plan.groups.reduce((n, g) => n + g.polygons.length, 0)).toBe(plan.polygons);
    });
  }

  it("finds, for the middle of each of 200 cells in view, the row of the cell the file holds", () => {
    const cx = 3545;
    const cy = -2644;
    const v = view(12, cx, cy);
    const s = 0.9 * Math.min(SIZE.width / (BOUNDS[0][1] - BOUNDS[0][0]), SIZE.height / (BOUNDS[1][1] - BOUNDS[1][0])) * 12;
    let tried = 0;
    let right = 0;
    const t = performance.now();
    for (let c = 0; c < CELLS && tried < 200; c++) {
      const px = SIZE.width / 2 + ((centres[2 * c] as number) - cx) * s;
      const py = SIZE.height / 2 + ((centres[2 * c + 1] as number) - cy) * s;
      if (px < 0 || py < 0 || px > SIZE.width || py > SIZE.height) continue;
      tried++;
      const p = outlineHit(set, v, shown, px, py);
      if (p >= 0 && set.cell[p] === c) right++;
    }
    console.log(`${tried} clicks, ${(performance.now() - t).toFixed(1)} ms in all`);
    expect(tried).toBe(200);
    expect(right).toBe(200);
    expect(polygonsOf(set, 7)).toEqual([7]);
  });
});
