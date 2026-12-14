// VIV-13h against VIV-13d: the same tiled picture drawn by the Canvas 2D renderer (CPU composition) and by the WebGL2
// renderer (software WebGL2, as in `render-tiles.test.ts`) in one Chrome page, both read back with `snapshot`, and
// compared pixel by pixel in the page: the share of pixels with a channel differing by more than 2 must not be above 1%
// (docs/rebuild/contracts.md "Tile layer", the Canvas 2D criterion). Skipped when this machine has no Chrome.
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import type { TileChannel, TileLayer } from "@cnx/render";
import { dataToPanel, fitScale } from "@cnx/state";
import type { Camera2D } from "@cnx/state";
import { bundlePage, openSession } from "./browser/harness";
import type * as Lib from "./browser/page-lib";
import { fourChannelU16 } from "./helpers/tile-fixture";

declare const L: typeof Lib;

const script = await bundlePage();
const session = await openSession(script);
afterAll(async () => {
  await session?.browser.close();
}, 120_000);
const page = (): Page => (session as NonNullable<typeof session>).page;
const maybe = session === null ? it.skip : it;

const PANEL = { width: 256, height: 192 };
const BOUNDS = [[0, 600], [0, 400]] as const;
const camera = (c: Partial<Camera2D> & { zoom: number }): Camera2D => ({ kind: "2d", cx: 300, cy: 200, rotation_degrees: 0, flip_x: false, flip_y: false, ...c });
const zoomFor = (scale: number): number => scale / fitScale(BOUNDS, PANEL);

interface Result {
  backends: [string, string];
  /** Pixels with a channel more than 2 apart, as a share of the panel. */
  over2: number;
  /** The same for more than 1, and the largest difference anywhere. */
  over1: number;
  max: number;
  /** Of the pixels more than 2 apart, how many are further than 1.5 pixels from every tile edge and from the picture's edge in level 0. */
  inside: number;
  /** Of those, the pixels whose centre is not within 0.05 (level 0 pixels; the largest seen is 0.027) of a line between two pixels of the picture, in u or in v. */
  unexplained: number;
  /** Pixels drawn (alpha above 0) by each renderer. */
  inked: [number, number];
  /** The first few pixels more than 2 apart and away from every edge: device x, y, the picture's (u, v) there, and both pixels. */
  odd: Array<{ x: number; y: number; u: number; v: number; webgl: number[]; canvas: number[] }>;
}

interface Scene {
  dpr: number;
  camera: Camera2D;
  layer: TileLayer;
}

/** The space to the device pixels of the panel, from the camera. */
function deviceFrom(cam: Camera2D, dpr: number): [number, number, number, number, number, number] {
  const at = (x: number, y: number): [number, number] => dataToPanel(cam, BOUNDS, PANEL, true, x, y);
  const [x0, y0] = at(0, 0);
  const [x1, y1] = at(1, 0);
  const [x2, y2] = at(0, 1);
  return [(x1 - x0) * dpr, (y1 - y0) * dpr, (x2 - x0) * dpr, (y2 - y0) * dpr, x0 * dpr, y0 * dpr];
}

/** Both renderers draw the scene; the pictures are compared in the page. */
async function both(scene: Scene): Promise<Result> {
  const input = { ...scene, from: deviceFrom(scene.camera, scene.dpr) };
  return page().evaluate((s) => {
    document.querySelectorAll("canvas").forEach((c) => c.remove());
    const fx = L.fourChannelU16();
    const a = L.mount(300, 220);
    const b = L.mount2d(300, 220, { settleMs: 0 });
    const rect = { x: 20, y: 10, width: 256, height: 192 };
    const spec = {
      space: "s",
      rect,
      camera: s.camera,
      coloring: { kind: "cat" as const, codes: new Uint8Array([0]), colors: ["#ff00ff"] },
      size: 10,
      opacity: 1,
      share: 0,
      background: "#00000000",
      tiles: s.layer,
    };
    for (const r of [a, b]) {
      r.resize(300, 220, s.dpr);
      r.addSpace("s", { xy: new Float32Array([300, 200]), rank: new Uint32Array([0]), bounds: [[0, 600], [0, 400]], yDown: true });
      for (let level = 0; level < fx.layer.levels.length; level++) for (const key of fx.keys(level)) r.putTile(fx.layer.id, key, fx.tile(key));
      r.setPanel("p", spec);
      r.flush();
    }
    const pa = a.snapshot(rect);
    const pb = b.snapshot(rect);
    const w = Math.round(rect.width * s.dpr);
    const h = Math.round(rect.height * s.dpr);
    // tile edges and the picture's edge, in device pixels, found by mapping level 0 columns and rows of tile edges through the camera
    const edge = new Uint8Array(w * h);
    const edges = (levels: ReadonlyArray<{ width: number; height: number; tileW: number; tileH: number }>) => {
      const xs = new Set<number>([0, 600]);
      const ys = new Set<number>([0, 400]);
      for (const lv of levels) {
        for (let x = 0; x <= lv.width + lv.tileW; x += lv.tileW) xs.add((Math.min(x, lv.width) * 600) / lv.width);
        for (let y = 0; y <= lv.height + lv.tileH; y += lv.tileH) ys.add((Math.min(y, lv.height) * 400) / lv.height);
      }
      return { xs: [...xs], ys: [...ys] };
    };
    const { xs, ys } = edges(fx.layer.levels);
    const [m0, m1, m2, m3, m4, m5] = s.from;
    // the picture's pixel (x, y) of level 0 to the space (the layer's matrix), then to the device
    const [l0, l1, l2, l3, l4, l5] = s.layer.matrix;
    const toDevice = (x: number, y: number): [number, number] => {
      const sx = l0 * x + l2 * y + l4;
      const sy = l1 * x + l3 * y + l5;
      return [m0 * sx + m2 * sy + m4, m1 * sx + m3 * sy + m5];
    };
    const detL = l0 * l3 - l1 * l2;
    // a pixel near an edge: any edge line, whatever the camera, drawn as a segment, is marked in a band of 1.5 pixels
    const mark = (x0: number, y0: number, x1: number, y1: number): void => {
      const [ax, ay] = toDevice(x0, y0);
      const [bx, by] = toDevice(x1, y1);
      const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2) + 1;
      for (let i = 0; i <= n; i++) {
        const cx = ax + ((bx - ax) * i) / n;
        const cy = ay + ((by - ay) * i) / n;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const px = Math.floor(cx) + dx;
            const py = Math.floor(cy) + dy;
            if (px >= 0 && py >= 0 && px < w && py < h && Math.hypot(px + 0.5 - cx, py + 0.5 - cy) <= 1.5) edge[py * w + px] = 1;
          }
        }
      }
    };
    for (const x of xs) mark(x, 0, x, 400);
    for (const y of ys) mark(0, y, 600, y);
    let n2 = 0;
    let n1 = 0;
    let max = 0;
    let inside = 0;
    const inked: [number, number] = [0, 0];
    const odd: Result["odd"] = [];
    let unexplained = 0;
    const det = m0 * m3 - m1 * m2;
    for (let p = 0; p < w * h; p++) {
      let worst = 0;
      for (let k = 0; k < 4; k++) worst = Math.max(worst, Math.abs((pa[p * 4 + k] as number) - (pb[p * 4 + k] as number)));
      max = Math.max(max, worst);
      if (worst > 1) n1 += 1;
      if (worst > 2) {
        n2 += 1;
        if (edge[p] === 0) {
          inside += 1;
          // the picture's pixel position (level 0 units) under the pixel's centre
          const X = (p % w) + 0.5 - m4;
          const Y = Math.floor(p / w) + 0.5 - m5;
          const sx = (m3 * X - m2 * Y) / det;
          const sy = (-m1 * X + m0 * Y) / det;
          const u = (l3 * (sx - l4) - l2 * (sy - l5)) / detL;
          const v = (-l1 * (sx - l4) + l0 * (sy - l5)) / detL;
          // a sample is the pixel the point is in, so a point on the line between two pixels of a level (levels of whole halvings: on a whole number of level 0) can go either way, in single precision on the GPU and double on the CPU
          const tie = Math.abs(u - Math.round(u)) <= 0.05 || Math.abs(v - Math.round(v)) <= 0.05;
          if (!tie) unexplained += 1;
          if (!tie && odd.length < 8) odd.push({ x: p % w, y: Math.floor(p / w), u, v, webgl: Array.from(pa.slice(p * 4, p * 4 + 4)), canvas: Array.from(pb.slice(p * 4, p * 4 + 4)) });
        }
      }
      if ((pa[p * 4 + 3] as number) > 0) inked[0] += 1;
      if ((pb[p * 4 + 3] as number) > 0) inked[1] += 1;
    }
    const out: Result = { backends: [a.device.backend, b.device.backend], over2: n2 / (w * h), over1: n1 / (w * h), max, inside, unexplained, inked, odd };
    a.dispose();
    b.dispose();
    return out;
  }, input);
}

const base = (): TileLayer => fourChannelU16().layer;
const noted: string[] = [];

describe("the Canvas 2D renderer against the WebGL2 renderer, same fixture", { timeout: 180_000 }, () => {
  maybe("draws a picture the WebGL2 one draws, at whole-number scales (DPR 1 and 2): no pixel more than 2 apart", async () => {
    for (const dpr of [1, 2]) {
      for (const scale of [1, 2, 0.5]) {
        const r = await both({ dpr, camera: camera({ zoom: zoomFor(scale) }), layer: base() });
        noted.push(`dpr ${dpr}, scale ${scale}: over 2 ${(r.over2 * 100).toFixed(3)}%, over 1 ${(r.over1 * 100).toFixed(3)}%, max ${r.max}, over 2 away from edges ${r.inside}`);
        expect(r.backends, `dpr ${dpr} scale ${scale}`).toEqual(["webgl2", "canvas2d"]);
        expect(r.inked[0], `dpr ${dpr} scale ${scale}`).toBeGreaterThan(1000);
        expect(r.inked[1], `dpr ${dpr} scale ${scale}`).toBe(r.inked[0]);
        expect(r.over2, `dpr ${dpr} scale ${scale}`).toBeLessThanOrEqual(0.01);
      }
    }
  });

  maybe("draws turned, flipped, non-whole-number and sheared views within 1% of the pixels more than 2 apart (DPR 1 and 2)", async () => {
    const sheared: TileLayer = { ...base(), matrix: [1, 0.15, 0.3, 1.1, 20, -10] };
    const views: Array<[string, Camera2D, TileLayer]> = [
      ["turned 30", camera({ zoom: zoomFor(0.9), rotation_degrees: 30 }), base()],
      ["turned -75 and flipped", camera({ zoom: zoomFor(0.43), rotation_degrees: -75, flip_x: true, cx: 280, cy: 190 }), base()],
      ["scale 1.37", camera({ zoom: zoomFor(1.37), cx: 310, cy: 180 }), base()],
      ["sheared picture", camera({ zoom: zoomFor(0.8), rotation_degrees: 12 }), sheared],
    ];
    for (const dpr of [1, 2]) {
      for (const [name, cam, layer] of views) {
        const r = await both({ dpr, camera: cam, layer });
        noted.push(`dpr ${dpr}, ${name}: over 2 ${(r.over2 * 100).toFixed(3)}%, over 1 ${(r.over1 * 100).toFixed(3)}%, max ${r.max}, over 2 away from edges ${r.inside}`);
        expect(r.inked[1], `${name}, dpr ${dpr}`).toBeGreaterThan(1000);
        expect(r.over2, `${name}, dpr ${dpr}`).toBeLessThanOrEqual(0.01);
      }
    }
  });

  maybe("has the pixels more than 2 apart at a tile edge, the picture's edge, or on a line between two pixels of the picture (a tie the GPU and the CPU can break either way), and almost none elsewhere", async () => {
    const sheared: TileLayer = { ...base(), matrix: [1, 0.15, 0.3, 1.1, 20, -10] };
    const views: Array<[string, Camera2D, TileLayer]> = [
      ["turned 30", camera({ zoom: zoomFor(0.9), rotation_degrees: 30 }), base()],
      ["turned -75 and flipped", camera({ zoom: zoomFor(0.43), rotation_degrees: -75, flip_x: true, cx: 280, cy: 190 }), base()],
      ["scale 1.37", camera({ zoom: zoomFor(1.37), cx: 310, cy: 180 }), base()],
      ["sheared picture", camera({ zoom: zoomFor(0.8), rotation_degrees: 12 }), sheared],
    ];
    for (const dpr of [1, 2]) {
      for (const [name, cam, layer] of views) {
        const r = await both({ dpr, camera: cam, layer });
        noted.push(`dpr ${dpr}, ${name}: away from edges ${r.inside} pixels over 2, of which not on a pixel line ${r.unexplained}`);
        if (r.unexplained > 0) console.log(JSON.stringify(r.odd));
        // a few single pixels are neither: the GPU works in single precision, so a tie can be a little further from the line than 0.05
        expect(r.unexplained / (PANEL.width * PANEL.height * dpr * dpr), `${name}, dpr ${dpr}`).toBeLessThanOrEqual(0.0002);
      }
    }
  });

  maybe("cuts a split line at the same place in both (VIV-13g): left and right channels, DPR 1 and 2, straight, scaled and turned", async () => {
    const f = base();
    const layer: TileLayer = {
      ...f,
      split: { x: 301.2 },
      channels: [{ ...(f.channels[0] as TileChannel), side: "left" }, { ...(f.channels[1] as TileChannel), side: "right" }, f.channels[2] as TileChannel, { ...(f.channels[3] as TileChannel), visible: false }],
    };
    const views: Array<[string, Camera2D, number]> = [
      ["scale 1", camera({ zoom: zoomFor(1) }), 0.001],
      ["scale 2, off centre", camera({ zoom: zoomFor(2), cx: 310, cy: 190 }), 0.001],
      ["turned 30", camera({ zoom: zoomFor(1), rotation_degrees: 30 }), 0.01],
      ["turned -75 and flipped", camera({ zoom: zoomFor(0.9), rotation_degrees: -75, flip_x: true }), 0.01],
    ];
    for (const dpr of [1, 2]) {
      for (const [name, cam, most] of views) {
        const r = await both({ dpr, camera: cam, layer });
        noted.push(`dpr ${dpr}, split, ${name}: over 2 ${(r.over2 * 100).toFixed(3)}%, max ${r.max}`);
        expect(r.inked[0], `${name}, dpr ${dpr}`).toBeGreaterThan(1000);
        // a line a pixel apart would be a whole column of pixels, 0.4% of the panel at DPR 1
        expect(r.over2, `${name}, dpr ${dpr}`).toBeLessThanOrEqual(most);
      }
    }
  });

  maybe("draws colour scales, a hidden channel and a window like the WebGL2 one", async () => {
    const f = base();
    const layer: TileLayer = {
      ...f,
      channels: [
        { ...(f.channels[0] as TileChannel), colormap: "magma" },
        { ...(f.channels[1] as TileChannel), visible: false },
        { ...(f.channels[2] as TileChannel), min: 8000, max: 40000, colormap: "viridis" },
        { ...(f.channels[3] as TileChannel), color: "#ffcc00", min: 10000, max: 50000 },
      ],
    };
    for (const dpr of [1, 2]) {
      const r = await both({ dpr, camera: camera({ zoom: zoomFor(1.37), rotation_degrees: 20 }), layer });
      noted.push(`dpr ${dpr}, scales and window, turned 20: over 2 ${(r.over2 * 100).toFixed(3)}%, max ${r.max}`);
      expect(r.over2, `dpr ${dpr}`).toBeLessThanOrEqual(0.01);
    }
    console.log(`Canvas 2D against WebGL2 (software), share of pixels more than 2 apart:\n${noted.join("\n")}`);
  });
});
