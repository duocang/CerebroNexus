// VIV-13i, the rest: panels next to each other do not change each other's pixels (scissor), the GL state is what the
// next layer expects after every pass, the picture saved for a file holds what the screen shows (VIV-907), and
// `tileStats().waiting` says whether the tiles the views need have been given. Real Chrome (software WebGL2 and a 2D
// canvas); skipped when this machine has none.
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { bundlePage, openSession } from "./browser/harness";
import type * as Lib from "./browser/page-lib";
import type { OrderInput } from "./browser/tile-order";
import { BACKGROUND, camera, input, panel, PX, PY, SIZE, spaceOf } from "./helpers/tile-order-scene";
import type { Layers } from "./helpers/tile-order-scene";

declare const L: typeof Lib;

const script = await bundlePage();
const session = await openSession(script);
afterAll(async () => {
  await session?.browser.close();
}, 120_000);
const page = (): Page => (session as NonNullable<typeof session>).page;
const maybe = session === null ? it.skip : it;

/** Four panels that touch, four pixels in from the canvas's edge, each with a different mix of layers; the camera of two of them is wide enough that the picture spills over their edges. */
const CANVAS = { width: 4 + 2 * SIZE.width + 4, height: 4 + 2 * SIZE.height + 4 };
const SPILL = { ...camera, zoom: camera.zoom * 2.8 };
const AT = { a: { x: 4, y: 4 }, b: { x: 4 + SIZE.width, y: 4 }, c: { x: 4, y: 4 + SIZE.height }, d: { x: 4 + SIZE.width, y: 4 + SIZE.height } };
const rect = (k: keyof typeof AT) => ({ ...AT[k], ...SIZE });
const MIX: Array<[string, Layers]> = [
  ["a", { background: BACKGROUND, imageOpacity: 0.5, tileOpacity: 0.5 }],
  ["b", {}],
  ["c", { tileOpacity: 1, camera: SPILL }],
  ["d", { background: BACKGROUND, tileOpacity: 1, camera: SPILL, imageOpacity: 1, lineBelow: false }],
];
/** Points near the edges of the panels as well: a big point is cut at the edge, not drawn on the neighbour. */
const EDGE = [...spaceOf(250, 100), ...spaceOf(5, 100), ...spaceOf(128, 190), ...spaceOf(128, 2)];
const scene = (dpr: number): Omit<OrderInput, "backend"> =>
  input(
    MIX.map(([id, l]) => ({ ...panel(l, id, rect(id as keyof typeof AT)), points: { color: "#00a0ff", size: 24 } })),
    dpr,
    CANVAS,
    [PX, PY, ...EDGE],
  );

describe("panels, state and the saved picture (WebGL2 and Canvas 2D)", { timeout: 240_000 }, () => {
  for (const backend of ["webgl2", "canvas2d"] as const) {
    for (const dpr of [1, 2]) {
      maybe(`${backend}, DPR ${dpr}: a panel is the same next to others as alone, and draws nothing outside its rectangle`, async () => {
        const r = await page().evaluate((i) => L.isolation(i), { ...scene(dpr), backend });
        for (const [id] of MIX) expect(r.perPanel[id], `panel ${id} next to the others`).toBe(0);
        expect(r.outside, "the canvas outside the panels").toBe(0);
      });
    }
  }

  for (const dpr of [1, 2]) {
    maybe(`WebGL2, DPR ${dpr}: every point, line and polygon draw sees the state it expects (no framebuffer, blend, no depth, the panel's scissor)`, async () => {
      const seen = await page().evaluate((i) => L.stateAtDraws(i), scene(dpr));
      // a point draw for each panel and one more for the overlay points; the lines of a device pixel are GL lines, wider ones are drawn in another way, so the rest depends on the density
      expect(seen.filter((s) => s.mode === 0).length, "point draws: the four panels, and the overlay's points of the last").toBe(MIX.length + 1);
      expect(seen.length).toBeGreaterThanOrEqual(MIX.length * 2);
      const ones = [1, 771, 1, 771];
      for (const s of seen) {
        const at = `mode ${s.mode}`;
        expect(s.framebuffer, at).toBe(false);
        expect(s.blend, at).toBe(true);
        expect(s.blendFunc, at).toEqual(ones);
        expect(s.depthTest, at).toBe(false);
        expect(s.scissorTest, at).toBe(true);
        expect(s.colorMask, at).toEqual([true, true, true, true]);
        expect(s.depthMask, at).toBe(true);
        expect(s.scissor, at).toEqual(s.viewport);
      }
      // the viewport is the rectangle of one of the panels, in device pixels from the bottom
      const boxes = MIX.map(([id]) => {
        const r = rect(id as keyof typeof AT);
        return [r.x * dpr, (CANVAS.height - r.y - r.height) * dpr, r.width * dpr, r.height * dpr];
      });
      for (const s of seen) expect(boxes.some((b) => b.every((v, k) => v === s.viewport[k])), `viewport ${s.viewport.join(",")}`).toBe(true);
      // the draws come panel by panel: the viewports of the records change only at a new panel and none comes back
      const order: string[] = [];
      for (const s of seen) if (order[order.length - 1] !== s.viewport.join(",")) order.push(s.viewport.join(","));
      expect(new Set(order).size, "no panel is drawn in two pieces").toBe(order.length);
    });
  }

  for (const backend of ["webgl2", "canvas2d"] as const) {
    for (const dpr of [1, 2]) {
      for (const [name, id] of [["half-opaque layers over an opaque background", "a"], ["tiles that spill over the panel", "c"], ["everything, the line over the points", "d"]] as const) {
        maybe(`${backend}, DPR ${dpr}: the PNG of ${name} is what the canvas shows`, async () => {
          const r = await page().evaluate(({ i, id }) => L.exportPanel(i, id, [250, 245, 235]), { i: { ...scene(dpr), backend }, id });
          expect(r.width).toBe(SIZE.width * dpr);
          expect(r.height).toBe(SIZE.height * dpr);
          // the rectangle read off the canvas as the page does it is the renderer's own snapshot
          expect(r.cropped).toBeLessThanOrEqual(1);
          // (a panel whose pixels are all opaque is read back to the byte)
          if (id === "a") expect(r.cropped).toBe(0);
          // and the file, over its background colour, is that rectangle
          expect(r.png).toBeLessThanOrEqual(2);
          expect(r.inked).toBeGreaterThan(SIZE.width * SIZE.height * dpr * dpr * 0.2);
        });
      }
    }
  }

  for (const backend of ["webgl2", "canvas2d"] as const) {
    maybe(`${backend}: tileStats().waiting counts the tiles the views need and have not been given`, async () => {
      const panels = [panel({ tileOpacity: 1, full: false }, "a")];
      const r = await page().evaluate((i) => L.waitingSeries(i), { ...input(panels, 1), backend });
      expect(r.shown, "the view needs some tiles").toBeGreaterThan(0);
      expect(r.keys).toBe((r.shown as number) * 4);
      expect(r.initial).toBe(r.keys);
      // a second panel of the same picture and view waits for the same tiles
      expect(r.twoPanels).toBe(r.initial);
      expect(r.oneChannel).toBe(r.shown);
      expect(r.noChannel).toBe(0);
      // a tile of a level the view does not use does not count; a tile the file has not does count as given
      expect(r.afterOtherLevel).toBe(r.initial);
      expect(r.afterOneAbsent).toBe((r.initial as number) - 1);
      expect(r.afterHalf).toBeGreaterThan(0);
      expect(r.afterHalf).toBeLessThan((r.initial as number) - 1);
      expect(r.final).toBe(0);
      // tiles taken away are waited for again
      expect(r.afterDrop).toBe(r.initial);
    });
  }
});
