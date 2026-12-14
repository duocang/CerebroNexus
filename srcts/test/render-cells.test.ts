// VIV-16: the cell passes of an overlay (`OverlayLayer.cells`) in a real Chrome, drawn by the WebGL2 renderer (software)
// and by the Canvas 2D renderer: a fill is under the points, an outline is under them, a ring in `over` is above them,
// a concave polygon is filled where it is a polygon and not in its notch. The numbers a pixel must have are worked out
// here from the colours and opacities and the order of the layers (spec 8.4), not read from either renderer. Skipped when
// this machine has no Chrome.
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { fillTriangles, outlineSet, sideSegments } from "@cnx/derive";
import { bundlePage, openSession } from "./browser/harness";
import type * as Lib from "./browser/page-lib";

declare const L: typeof Lib;

const script = await bundlePage();
const session = await openSession(script);
afterAll(async () => {
  await session?.browser.close();
}, 120_000);
const page = (): Page => (session as NonNullable<typeof session>).page;
const maybe = session === null ? it.skip : it;

// The panel: 120 x 100 CSS pixels at (10, 10) of a 140 x 120 canvas, the space 0..10 both ways with y down, zoom 1: 9 CSS
// pixels to a unit, the middle of the space (5, 5) at the canvas pixel (70, 60).
const px = (x: number, y: number): [number, number] => [Math.floor(70 + (x - 5) * 9), Math.floor(60 + (y - 5) * 9)];

// cell A: a square; cell B: an L whose notch is x 5..7, y 3..5; cell C: a square the ring is drawn round
const A = [1, 1, 3, 1, 3, 3, 1, 3];
const B = [5, 1, 9, 1, 9, 5, 7, 5, 7, 3, 5, 3];
const C = [5.5, 6.5, 8.5, 6.5, 8.5, 8.5, 5.5, 8.5];
const xy = [...A, ...B, ...C];
const set = outlineSet(Uint32Array.of(0, 1, 2), Uint32Array.of(0, 4, 10, 14), Float32Array.from(xy));
const passes = {
  xy,
  fillA: Array.from(fillTriangles(set, [0])),
  fillB: Array.from(fillTriangles(set, [1])),
  sidesA: Array.from(sideSegments(set, [0])),
  sidesC: Array.from(sideSegments(set, [2])),
};
// the points: one in the middle of A, one on the left side of C
const POINTS = [2, 2, 5.5, 7.5];

type Backend = "webgl2" | "canvas2d";

async function draw(backend: Backend, dpr: number, probes: Array<[number, number]>) {
  return page().evaluate(
    ({ backend, dpr, passes, points, probes }) => {
      const a = (v: number[]): Float32Array => Float32Array.from(v);
      const u = (v: number[]): Uint32Array => Uint32Array.from(v);
      const r = backend === "webgl2" ? L.mount(140, 120) : L.mount2d(140, 120);
      r.resize(140, 120, dpr);
      r.addSpace("s", { xy: a(points), rank: u([0, 1]), bounds: [[0, 10], [0, 10]], yDown: true });
      const xy = a(passes.xy);
      r.setPanel("p", {
        space: "s",
        rect: { x: 10, y: 10, width: 120, height: 100 },
        camera: { kind: "2d", cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "none", color: "#00ff00" },
        size: 14,
        opacity: 1,
        share: 1,
        background: "#ffffff",
        overlay: {
          cells: {
            xy,
            under: [
              { triangles: u(passes.fillA), color: "#ff0000", opacity: 0.5 },
              { segments: u(passes.sidesA), color: "#000000", opacity: 1, width: 3 },
              { triangles: u(passes.fillB), color: "#0000ff", opacity: 0.5 },
            ],
            over: [{ segments: u(passes.sidesC), color: "#ff00ff", opacity: 1, width: 3 }],
          },
        },
      });
      r.flush();
      const read = probes.map(([x, y]) => Array.from(L.pixel(r, x * dpr, y * dpr)));
      const whole = r.snapshot({ x: 0, y: 0, width: 140 * dpr, height: 120 * dpr });
      const out = { read, whole: Array.from(whole) };
      r.dispose();
      document.querySelectorAll("canvas").forEach((c) => c.remove());
      return out;
    },
    { backend, dpr, passes, points: POINTS, probes },
  );
}

const worst = (got: number[], want: number[]): number => Math.max(...got.map((v, k) => Math.abs(v - (want[k] as number))));

interface Probe {
  name: string;
  at: [number, number];
  want: number[];
}
const PROBES: Probe[] = [
  { name: "outside every cell", at: px(0.4, 9.6), want: [255, 255, 255, 255] },
  { name: "fill of A, away from its point", at: px(1.3, 1.3), want: [255, 127.5, 127.5, 255] },
  { name: "the point in A covers the fill", at: px(2, 2), want: [0, 255, 0, 255] },
  { name: "fill of the bar of B", at: px(6, 2), want: [127.5, 127.5, 255, 255] },
  { name: "fill of the column of B", at: px(8, 4), want: [127.5, 127.5, 255, 255] },
  { name: "the notch of B is not filled", at: px(6, 4), want: [255, 255, 255, 255] },
  { name: "outline of A, outside its fill", at: [33, 33 + 0], want: [0, 0, 0, 255] },
  { name: "outline of A, over its fill", at: [34, 33], want: [0, 0, 0, 255] },
  { name: "the ring of C is above the point it crosses", at: px(5.5, 7.5), want: [255, 0, 255, 255] },
  { name: "the point beside the ring is under nothing else", at: px(6.0, 7.5), want: [0, 255, 0, 255] },
];

describe("cell passes in a panel", () => {
  for (const backend of ["webgl2", "canvas2d"] as const) {
    maybe(`${backend}: each layer is where the order puts it, and what its colour and opacity make`, async () => {
      const got = await draw(backend, 1, PROBES.map((p) => p.at));
      PROBES.forEach((p, i) => expect(worst(got.read[i] as number[], p.want), `${p.name}: ${(got.read[i] as number[]).join(",")} should be ${p.want.join(",")}`).toBeLessThanOrEqual(2));
    });
  }

  for (const dpr of [1, 2]) {
    maybe(`the two renderers draw the whole panel alike at a pixel ratio of ${dpr}`, async () => {
      const a = await draw("webgl2", dpr, []);
      const b = await draw("canvas2d", dpr, []);
      let far = 0;
      for (let p = 0; p < a.whole.length; p += 4) {
        let most = 0;
        for (let k = 0; k < 4; k++) most = Math.max(most, Math.abs((a.whole[p + k] as number) - (b.whole[p + k] as number)));
        if (most > 64) far++;
      }
      const share = far / (a.whole.length / 4);
      console.log(`cells, dpr ${dpr}: ${(100 * share).toFixed(3)} % of the pixels are more than 64 apart`);
      expect(share).toBeLessThan(0.01);
    });
  }

  maybe("hands the passes over without changing any array it was given", async () => {
    const before = JSON.stringify(passes);
    await draw("webgl2", 1, []);
    expect(JSON.stringify(passes)).toBe(before);
  });
});
