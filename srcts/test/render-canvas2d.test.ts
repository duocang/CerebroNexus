// FP-11: the Canvas 2D renderer in a real browser. The first block draws the same scenes with it and with the WebGL2
// renderer (software WebGL2) and measures how far the pictures are apart; the second runs in a Chrome that has no
// WebGL at all, which is the case the renderer is for. Both skip when this machine has no Chrome.
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { bundlePage, openSession, openSessionWithoutWebgl } from "./browser/harness";
import type * as Lib from "./browser/page-lib";

type L = typeof Lib;
declare const L: L;

const script = await bundlePage();
const withGl = await openSession(script);
const without = await openSessionWithoutWebgl(script);
afterAll(async () => {
  await Promise.all([withGl?.browser.close(), without?.browser.close()]);
}, 120_000);
const glPage = (): Page => (withGl as NonNullable<typeof withGl>).page;
const noGlPage = (): Page => (without as NonNullable<typeof without>).page;
const maybeGl = withGl === null ? it.skip : it;
const maybe = without === null ? it.skip : it;

describe("canvas 2d renderer against the WebGL2 renderer", () => {
  maybeGl("draws every scene as a picture close to the WebGL2 one", async () => {
    const rows = await glPage().evaluate(() => {
      const out: Array<{ name: string; far: number }> = [];
      for (const scene of L.scenes()) {
        const a = L.mount(L.CANVAS.width, L.CANVAS.height);
        const b = L.mount2d(L.CANVAS.width, L.CANVAS.height);
        const picture = scene.picture === undefined ? undefined : L.gradientPicture();
        L.paint(a, scene, picture);
        L.paint(b, scene, picture);
        out.push({ name: scene.name, far: L.difference(a.snapshot(L.RECT), b.snapshot(L.RECT)).far });
        a.dispose();
        b.dispose();
        document.querySelectorAll("canvas").forEach((c) => c.remove());
      }
      return out;
    });
    expect(rows.length).toBeGreaterThan(10);
    // the edges of the points are not the same pixels (the shader's fade and the canvas's anti-aliasing are two things)
    for (const r of rows) expect(r.far, r.name).toBeLessThan(0.05);
  });

  maybeGl("puts an isolated point at the same place, with the same ink, under every camera", async () => {
    const rows = await glPage().evaluate(() => {
      const base = { cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false };
      const sphere = L.sphereOf(new Float32Array([2, 2, 8, 3.5, 4.5, 8]), new Float32Array([2, 8, 4]));
      const cams: Array<[string, Lib.PanelSpec["camera"], boolean]> = [
        ["plain", { kind: "2d", ...base }, false],
        ["zoomed, off centre", { kind: "2d", ...base, cx: 4, cy: 6, zoom: 2 }, false],
        ["rotated 40", { kind: "2d", ...base, rotation_degrees: 40 }, false],
        ["flipped", { kind: "2d", ...base, flip_x: true, flip_y: true }, false],
        ["3D", { kind: "3d", yaw: 35, pitch: 20, zoom: 1, target: [...sphere.center] }, true],
        ["3D, turned", { kind: "3d", yaw: -80, pitch: -40, zoom: 1.3, target: [...sphere.center] }, true],
      ];
      const out: Array<{ name: string; dx: number; dy: number; ratio: number }> = [];
      for (const [name, camera, withZ] of cams) {
        const scene = L.isolated(camera, withZ);
        const a = L.mount(L.CANVAS.width, L.CANVAS.height);
        const b = L.mount2d(L.CANVAS.width, L.CANVAS.height);
        L.paint(a, scene);
        L.paint(b, scene);
        for (let i = 0; i < 3; i++) {
          const [x, y] = L.centre(scene, i);
          const ga = L.inkCentre(a, x, y, 14);
          const gb = L.inkCentre(b, x, y, 14);
          out.push({ name: `${name} #${i}`, dx: Math.abs(ga.x - gb.x), dy: Math.abs(ga.y - gb.y), ratio: gb.mass / ga.mass });
        }
        a.dispose();
        b.dispose();
        document.querySelectorAll("canvas").forEach((c) => c.remove());
      }
      return out;
    });
    expect(rows.length).toBe(18);
    for (const r of rows) {
      expect(r.dx, r.name).toBeLessThan(0.3);
      expect(r.dy, r.name).toBeLessThan(0.3);
      expect(r.ratio, r.name).toBeGreaterThan(0.9);
      expect(r.ratio, r.name).toBeLessThan(1.1);
    }
  });
});

describe("canvas 2d renderer in a browser without WebGL", () => {
  maybe("is what createRenderer gives when WebGL2 cannot be made, and says so", async () => {
    const got = await noGlPage().evaluate(() => {
      const probe = document.createElement("canvas");
      const r = L.mount(100, 100);
      return { webgl: probe.getContext("webgl2") === null, device: r.device, gpu: L.gpuReport(r) };
    });
    expect(got.webgl).toBe(true);
    expect(got.device).toEqual({ name: "Canvas 2D", software: true, backend: "canvas2d" });
    expect(got.gpu).toEqual({ webgl2: false, software: true, backend: "canvas2d", capped: 0 });
  });

  maybe("colours points by category, hides a level, recolours, and leaves the rest of the panel alone", async () => {
    const got = await noGlPage().evaluate(() => {
      const r = L.mount(100, 100);
      const xy = new Float32Array([2, 2, 5, 5, 8, 8]);
      r.addSpace("s", { xy, rank: new Uint32Array([0, 1, 2]), bounds: [[0, 10], [0, 10]], yDown: false });
      const codes = new Uint8Array([0, 1, 2]);
      const base = {
        space: "s",
        rect: { x: 0, y: 0, width: 100, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        size: 10,
        opacity: 1,
        share: 1,
        background: "#ffffff",
      };
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: false };
      const at = (spec: Lib.PanelSpec, i: number) => {
        const [x, y] = L.where(spec, space, xy[i * 2] as number, xy[i * 2 + 1] as number);
        return L.pixel(r, x, y);
      };
      const one = { ...base, coloring: { kind: "cat" as const, codes, colors: ["#ff0000", "#00ff00", "#0000ff"] } };
      r.setPanel("p", one);
      r.flush();
      const plain = [0, 1, 2].map((i) => at(one, i));
      const two = { ...base, coloring: { kind: "cat" as const, codes, colors: ["#ff0000", "#00ff00", "#0000ff"], hidden: [1] } };
      r.setPanel("p", two);
      r.flush();
      const hidden = [0, 1, 2].map((i) => at(two, i));
      const three = { ...base, coloring: { kind: "cat" as const, codes, colors: ["#000000", "#ff00ff", "#ffff00"] } };
      r.setPanel("p", three);
      r.flush();
      return { plain, hidden, recolored: [0, 1, 2].map((i) => at(three, i)), empty: L.pixel(r, 2, 97), stats: { ...r.stats } };
    });
    expect(got.plain).toEqual([[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]]);
    expect(got.hidden).toEqual([[255, 0, 0, 255], [255, 255, 255, 255], [0, 0, 255, 255]]);
    expect(got.recolored).toEqual([[0, 0, 0, 255], [255, 0, 255, 255], [255, 255, 0, 255]]);
    expect(got.empty).toEqual([255, 255, 255, 255]);
    expect(got.stats.frames).toBe(3);
    expect(got.stats.panelDraws).toBe(3);
  });

  maybe("colours numbers through a ramp (a missing one grey) and three genes by their own maxima", async () => {
    const got = await noGlPage().evaluate(() => {
      const r = L.mount(100, 100);
      const xy = new Float32Array([2, 2, 5, 5, 8, 8, 8, 2]);
      r.addSpace("s", { xy, rank: new Uint32Array([0, 1, 2, 3]), bounds: [[0, 10], [0, 10]], yDown: false });
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: false };
      const base = {
        space: "s",
        rect: { x: 0, y: 0, width: 100, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        size: 10,
        opacity: 1,
        share: 1,
        background: "#ffffff",
      };
      const read = (spec: typeof base & { coloring: Lib.Coloring }) => {
        r.setPanel("p", spec);
        r.flush();
        return [0, 1, 2, 3].map((i) => L.pixel(r, ...L.where(spec, space, xy[i * 2] as number, xy[i * 2 + 1] as number)));
      };
      const values = new Float32Array([0, 0.5, 1, NaN]);
      const ramp = (max: number) => read({ ...base, coloring: { kind: "num", values, ramp: ["#000000", "#ffffff"], min: 0, max } });
      const rgb = read({
        ...base,
        coloring: { kind: "rgb", values: [new Float32Array([2, 1, 0, NaN]), new Float32Array([0, 2, 4, 0]), new Float32Array([0, 4, 8, 0])], max: [2, 4, 8] },
      });
      return { first: ramp(1), second: ramp(2), rgb };
    });
    const near = (p: number[], v: number) => p.slice(0, 3).every((c) => Math.abs(c - v) <= 2) && p[3] === 255;
    expect(near(got.first[0] as number[], 0)).toBe(true);
    expect(near(got.first[1] as number[], 128)).toBe(true);
    expect(near(got.first[2] as number[], 255)).toBe(true);
    expect(got.first[3]).toEqual([179, 179, 179, 255]);
    expect(near(got.second[1] as number[], 64)).toBe(true);
    expect(near(got.second[2] as number[], 128)).toBe(true);
    expect(got.rgb[0]).toEqual([255, 0, 0, 255]);
    expect(got.rgb[1]).toEqual([128, 128, 128, 255]);
    expect(got.rgb[2]).toEqual([0, 255, 255, 255]);
    expect(got.rgb[3]).toEqual([179, 179, 179, 255]);
  });

  maybe("honours the hide flag, the draw order and the dimming of what is not selected", async () => {
    const got = await noGlPage().evaluate(() => {
      const r = L.mount(100, 100);
      const xy = new Float32Array([5, 5, 5, 5, 2, 2]);
      r.addSpace("s", { xy, rank: new Uint32Array([0, 1, 2]), bounds: [[0, 10], [0, 10]], yDown: false });
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: false };
      const spec = {
        space: "s",
        rect: { x: 0, y: 0, width: 100, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "cat" as const, codes: new Uint8Array([0, 1, 0]), colors: ["#ff0000", "#0000ff"] },
        size: 10,
        opacity: 1,
        share: 1,
        background: "#ffffff",
      };
      r.setPanel("p", spec);
      const [cx, cy] = L.where(spec, space, 5, 5);
      const [lx, ly] = L.where(spec, space, 2, 2);
      r.flush();
      const stored = L.pixel(r, cx, cy);
      r.setOrder("s", new Uint32Array([1, 0, 2]));
      r.flush();
      const reordered = L.pixel(r, cx, cy);
      r.setFlags("s", new Uint8Array([L.FLAG_HIDDEN, 0, 0]));
      r.flush();
      const afterHide = L.pixel(r, cx, cy);
      r.setFlags("s", new Uint8Array([0, 0, L.FLAG_SELECTED]));
      r.setPanel("p", { ...spec, dimUnselected: true });
      r.flush();
      return { stored, reordered, afterHide, selected: L.pixel(r, lx, ly), dim: L.pixel(r, cx, cy) };
    });
    expect(got.stored).toEqual([0, 0, 255, 255]);
    expect(got.reordered).toEqual([255, 0, 0, 255]);
    expect(got.afterHide).toEqual([0, 0, 255, 255]);
    expect(got.selected).toEqual([255, 0, 0, 255]);
    // both unselected: blue at 20 % over white, then red at 20 % on top (the order is [1, 0, 2])
    [214, 163, 204].forEach((want, k) => expect(Math.abs(((got.dim as number[])[k] as number) - want)).toBeLessThanOrEqual(2));
  });

  maybe("draws only the share of points whose random place is below it", async () => {
    const got = await noGlPage().evaluate(() => {
      const nx = 40;
      const ny = 25;
      const n = nx * ny;
      const r = L.mount(400, 250);
      const xy = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        xy[i * 2] = (i % nx) + 0.5;
        xy[i * 2 + 1] = Math.floor(i / nx) + 0.5;
      }
      const rank = new Uint32Array(n);
      for (let i = 0; i < n; i++) rank[i] = (i * 37) % n;
      r.addSpace("s", { xy, rank, bounds: [[0, nx], [0, ny]], yDown: false });
      const spec = (share: number) => ({
        space: "s",
        rect: { x: 0, y: 0, width: 400, height: 250 },
        camera: { kind: "2d" as const, cx: nx / 2, cy: ny / 2, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "none" as const, color: "#000000" },
        size: 4,
        opacity: 1,
        share,
        background: "#ffffff",
      });
      const space = { bounds: [[0, nx], [0, ny]] as [[number, number], [number, number]], yDown: false };
      const shown = (share: number): number[] => {
        const s = spec(share);
        r.setPanel("p", s);
        r.flush();
        const out: number[] = [];
        for (let i = 0; i < n; i++) if (L.pixel(r, ...L.where(s, space, xy[i * 2] as number, xy[i * 2 + 1] as number))[0] === 0) out.push(i);
        return out;
      };
      return { rank: Array.from(rank), half: shown(0.5), tenth: shown(0.1), all: shown(1).length };
    });
    const want = (share: number): number[] => got.rank.map((rk, i) => [rk, i] as const).filter(([rk]) => rk < share * 1000).map(([, i]) => i);
    expect(got.half).toEqual(want(0.5));
    expect(got.tenth).toEqual(want(0.1));
    expect(got.all).toBe(1000);
  });

  maybe("draws a 3D space where the CPU projection says, for any turn", async () => {
    const misses = await noGlPage().evaluate(() => {
      const r = L.mount(100, 100);
      const xy = new Float32Array([0, 0, 10, 2, 1, 10, 5, 5]);
      const z = new Float32Array([0, 1, 10, 5]);
      r.addSpace("s", { xy, z, rank: new Uint32Array([0, 1, 2, 3]), bounds: [[0, 10], [0, 10]], yDown: false });
      const sphere = L.sphereOf(xy, z);
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: false, sphere };
      const base = {
        space: "s",
        rect: { x: 0, y: 0, width: 100, height: 100 },
        coloring: { kind: "cat" as const, codes: new Uint8Array([0, 1, 2, 3]), colors: ["#ff0000", "#00ff00", "#0000ff", "#000000"] },
        size: 6,
        opacity: 1,
        share: 1,
        background: "#ffffff",
      };
      const wants = [[255, 0, 0], [0, 255, 0], [0, 0, 255]];
      const out: string[] = [];
      for (const [yaw, pitch] of [[0, 0], [30, 0], [90, 0], [200, 20], [-45, -35]] as const) {
        const spec = { ...base, camera: { kind: "3d" as const, yaw, pitch, zoom: 1, target: [5, 5, 5] as [number, number, number] } };
        r.setPanel("p", spec);
        r.flush();
        for (let i = 0; i < 3; i++) {
          const [x, y] = L.where(spec, space, xy[i * 2] as number, xy[i * 2 + 1] as number, z[i] as number);
          const px = L.pixel(r, x, y);
          if (px[0] !== (wants[i] as number[])[0] || px[1] !== (wants[i] as number[])[1] || px[2] !== (wants[i] as number[])[2]) out.push(`${yaw},${pitch}:${i}:${px.join()}`);
        }
      }
      return out;
    });
    expect(misses).toEqual([]);
  });

  maybe("rejects a camera that does not fit the space and a panel of a space that is not there", async () => {
    const got = await noGlPage().evaluate(() => {
      const r = L.mount(100, 100);
      r.addSpace("s", { xy: new Float32Array([1, 1]), rank: new Uint32Array([0]), bounds: [[0, 2], [0, 2]], yDown: false });
      const spec = { space: "s", rect: { x: 0, y: 0, width: 50, height: 50 }, coloring: { kind: "none" as const }, size: 4, opacity: 1, share: 1 };
      const message = (go: () => void): string => {
        try {
          go();
          return "";
        } catch (e) {
          return (e as Error).message;
        }
      };
      r.setPanel("p", { ...spec, camera: { kind: "3d", yaw: 0, pitch: 0, zoom: 1, target: [0, 0, 0] } });
      const camera = message(() => r.flush());
      r.removePanel("p");
      r.setPanel("q", { ...spec, space: "nowhere", camera: { kind: "2d", cx: 1, cy: 1, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false } });
      return { camera, space: message(() => r.flush()), length: message(() => r.setFlags("s", new Uint8Array(3))) };
    });
    expect(got.camera).toContain("3d camera");
    expect(got.space).toContain("nowhere");
    expect(got.length).toContain("flags has 3 values for 1 points");
  });

  maybe("places a picture by its affine matrix, with its opacity, and forgets it when it is removed", async () => {
    const got = await noGlPage().evaluate(() => {
      const r = L.mount(100, 100);
      const c = document.createElement("canvas");
      c.width = 2;
      c.height = 2;
      const g = c.getContext("2d") as CanvasRenderingContext2D;
      [["#ff0000", 0, 0], ["#00ff00", 1, 0], ["#0000ff", 0, 1], ["#ffffff", 1, 1]].forEach(([col, x, y]) => {
        g.fillStyle = col as string;
        g.fillRect(x as number, y as number, 1, 1);
      });
      r.addImage("pic", c, 2, 2);
      r.addSpace("s", { xy: new Float32Array([9, 9]), rank: new Uint32Array([0]), bounds: [[0, 10], [0, 10]], yDown: true });
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: true };
      const spec = (matrix: [number, number, number, number, number, number], opacity = 1) => ({
        space: "s",
        rect: { x: 0, y: 0, width: 100, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "none" as const, color: "#000000" },
        size: 1,
        opacity: 0,
        share: 1,
        background: "#ffffff",
        image: { id: "pic", matrix, opacity },
      });
      const read = (s: ReturnType<typeof spec>, at: Array<[number, number]>) => {
        r.setPanel("p", s);
        r.flush();
        return at.map(([x, y]) => L.pixel(r, ...L.where(s, space, x, y)));
      };
      // one picture pixel is 2 units: the picture covers (1, 1) to (5, 5)
      const upright = read(spec([2, 0, 0, 2, 1, 1]), [[2, 2], [4, 2], [2, 4], [4, 4], [8, 8]]);
      // turned a quarter: (x, y) -> (-2y + 5, 2x + 1)
      const turned = read(spec([0, 2, -2, 0, 5, 1]), [[4, 2], [4, 4], [2, 2], [2, 4]]);
      const half = read(spec([2, 0, 0, 2, 1, 1], 0.5), [[2, 2]]);
      const had = r.hasImage("pic");
      r.removeImage("pic");
      r.setPanel("p", spec([2, 0, 0, 2, 1, 1]));
      r.flush();
      return { upright, turned, half, had, gone: r.hasImage("pic"), after: L.pixel(r, ...L.where(spec([2, 0, 0, 2, 1, 1]), space, 2, 2)) };
    });
    const near = (px: number[], want: number[]) => px.forEach((v, i) => expect(Math.abs(v - (want[i] as number))).toBeLessThanOrEqual(25));
    near(got.upright[0] as number[], [255, 0, 0, 255]);
    near(got.upright[1] as number[], [0, 255, 0, 255]);
    near(got.upright[2] as number[], [0, 0, 255, 255]);
    near(got.upright[3] as number[], [255, 255, 255, 255]);
    expect(got.upright[4]).toEqual([255, 255, 255, 255]);
    near(got.turned[0] as number[], [255, 0, 0, 255]);
    near(got.turned[1] as number[], [0, 255, 0, 255]);
    near(got.turned[2] as number[], [0, 0, 255, 255]);
    near(got.turned[3] as number[], [255, 255, 255, 255]);
    expect((got.half[0] as number[])[0]).toBeGreaterThan(230);
    expect((got.half[0] as number[])[1]).toBeGreaterThan(100);
    expect(got.had).toBe(true);
    expect(got.gone).toBe(false);
    expect(got.after).toEqual([255, 255, 255, 255]);
  });

  maybe("draws lines (thick and thin), a filled polygon and points of an overlay, and a ring round each point", async () => {
    const got = await noGlPage().evaluate(() => {
      const r = L.mount(100, 100);
      r.addSpace("s", { xy: new Float32Array([5, 5]), rank: new Uint32Array([0]), bounds: [[0, 10], [0, 10]], yDown: true });
      const cam = { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false };
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: true };
      const base = { space: "s", rect: { x: 0, y: 0, width: 100, height: 100 }, camera: cam, coloring: { kind: "none" as const, color: "#00ff00" }, size: 4, opacity: 1, share: 1, background: "#ffffff" };
      const red = (p: number[]) => (p[0] as number) > 200 && (p[1] as number) < 60 && (p[2] as number) < 60;
      const rowsOf = (spec: Lib.PanelSpec): number => {
        r.setPanel("p", spec);
        r.flush();
        const [px, py] = L.where(spec, space, 5, 8);
        let n = 0;
        for (let dy = -8; dy <= 8; dy++) if (red(L.pixel(r, px, py + dy))) n++;
        return n;
      };
      const line = (width: number): Lib.PanelSpec => ({ ...base, overlay: { lines: { xy: new Float32Array([2, 8, 8, 8]), segments: Uint32Array.from([0, 1]), color: "#ff0000", opacity: 1, width } } });
      const thick = rowsOf(line(6));
      const thin = rowsOf(line(1));
      const poly: Lib.PanelSpec = {
        ...base,
        size: 20,
        overlay: {
          polygons: [{ xy: new Float32Array([1, 1, 9, 1, 9, 9, 1, 9]), ring: Uint32Array.from([0, 1, 1, 2, 2, 3, 3, 0]), fill: "#0000ff", fillOpacity: 1, line: "#ff0000", lineOpacity: 1, lineWidth: 2 }],
          points: { xy: new Float32Array([2, 8]), color: "#ffff00", size: 10, opacity: 1 },
        },
      };
      r.setPanel("p", poly);
      r.flush();
      const at = (x: number, y: number) => L.pixel(r, ...L.where(poly, space, x, y));
      const shapes = { inside: at(3, 3), cell: at(5, 5), dot: at(2, 8), outside: L.pixel(r, 2, 2) };
      const ringed: Lib.PanelSpec = { ...base, size: 40, rim: { color: "#ff0000ff", width: 4 } };
      r.setPanel("p", ringed);
      r.flush();
      return { thick, thin, shapes, ring: { middle: L.pixel(r, 50, 50), edge: L.pixel(r, 50 + 17, 50) } };
    });
    expect(got.thick).toBeGreaterThanOrEqual(5);
    expect(got.thick).toBeLessThanOrEqual(7);
    expect(got.thin).toBeLessThanOrEqual(2);
    expect(got.shapes.inside[2]).toBeGreaterThan(200);
    expect(got.shapes.inside[0]).toBeLessThan(60);
    // the points are over the fill
    expect(got.shapes.cell[1]).toBeGreaterThan(200);
    expect(got.shapes.dot).toEqual([255, 255, 0, 255]);
    expect(got.shapes.outside).toEqual([255, 255, 255, 255]);
    expect(got.ring.middle[1]).toBeGreaterThan(200);
    expect(got.ring.middle[0]).toBeLessThan(60);
    expect(got.ring.edge[0]).toBeGreaterThan(150);
  });

  maybe("gives snapshot pixels multiplied by their alpha, at the device resolution, and empties what a panel leaves", async () => {
    const got = await noGlPage().evaluate(() => {
      const r = L.mount(100, 100);
      r.addSpace("s", { xy: new Float32Array([5, 5]), rank: new Uint32Array([0]), bounds: [[0, 10], [0, 10]], yDown: false });
      const spec = (x: number, background: string) => ({
        space: "s",
        rect: { x, y: 0, width: 50, height: 50 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "none" as const, color: "#000000" },
        size: 10,
        opacity: 1,
        share: 1,
        background,
      });
      r.setPanel("p", spec(0, "#ff000080"));
      r.flush();
      const faint = L.pixel(r, 2, 2);
      // the panel moves: where it was is empty again, and the new place has it
      r.setPanel("p", spec(50, "#ff000080"));
      r.flush();
      const left = L.pixel(r, 2, 2);
      r.removePanel("p");
      const gone = L.pixel(r, 52, 2);
      r.resize(100, 100, 2);
      r.setPanel("p", spec(0, "#ffffff"));
      r.flush();
      const sharp = r.snapshot({ x: 0, y: 0, width: 50, height: 50 });
      return { faint, left, gone, length: sharp.length, centre: Array.from(sharp.subarray((50 * 100 + 50) * 4, (50 * 100 + 50) * 4 + 4)), corner: Array.from(sharp.subarray(0, 4)) };
    });
    expect(got.faint).toEqual([128, 0, 0, 128]);
    expect(got.left).toEqual([0, 0, 0, 0]);
    expect(got.gone).toEqual([0, 0, 0, 0]);
    expect(got.length).toBe(100 * 100 * 4);
    expect(got.centre).toEqual([0, 0, 0, 255]);
    expect(got.corner).toEqual([255, 255, 255, 255]);
  });

  maybe("draws at most the limit, the first of the random order, says so, and draws more once the camera is still", async () => {
    const got = await noGlPage().evaluate(async () => {
      const r = L.mount2d(320, 100, { maxPoints: 10, movingPoints: 4, settleMs: 60 });
      const n = 40;
      const xy = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        xy[i * 2] = 1 + (i % 8) * 1.1;
        xy[i * 2 + 1] = 4 + Math.floor(i / 8);
      }
      const rank = Uint32Array.from({ length: n }, (_, i) => (i * 7) % n);
      r.addSpace("s", { xy, rank, bounds: [[0, 10], [0, 10]], yDown: false });
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: false };
      const spec = {
        space: "s",
        rect: { x: 0, y: 0, width: 320, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "none" as const, color: "#000000" },
        size: 4,
        opacity: 1,
        share: 1,
        background: "#ffffff",
      };
      const inked = (s: typeof spec): number[] => {
        const out: number[] = [];
        for (let i = 0; i < n; i++) if (L.pixel(r, ...L.where(s, space, xy[i * 2] as number, xy[i * 2 + 1] as number))[0] === 0) out.push(i);
        return out;
      };
      const capped = () => (r.stats as unknown as { capped: Record<string, { drawn: number; of: number }> }).capped.p;
      const notice = (): boolean => {
        // the words at the bottom right, below the points: some dark pixel in the strip
        const d = r.snapshot({ x: 120, y: 82, width: 200, height: 18 });
        for (let k = 0; k < d.length; k += 4) if ((d[k] as number) < 120) return true;
        return false;
      };
      r.setPanel("p", spec);
      r.flush();
      const still = { drawn: inked(spec), capped: capped(), notice: notice() };
      // two of the points that would be drawn are hidden: the next ones in the random order take their places
      const flags = new Uint8Array(n);
      for (let i = 0; i < n; i++) if ((rank[i] as number) < 2) flags[i] = L.FLAG_HIDDEN;
      r.setFlags("s", flags);
      r.flush();
      const hiding = { drawn: inked(spec), capped: capped() };
      r.setFlags("s", new Uint8Array(n));
      // the camera moves a little: fewer points now, and more again once it has been still for a moment
      const moved = { ...spec, camera: { ...spec.camera, cx: 5.01 } };
      r.setPanel("p", moved);
      r.flush();
      const moving = { drawn: inked(moved).length, capped: capped() };
      await new Promise((done) => setTimeout(done, 400));
      r.flush();
      const settled = { drawn: inked(moved).length, capped: capped() };
      r.setPanel("p", { ...moved, share: 0.1 });
      r.flush();
      const small = { capped: (r.stats as unknown as { capped: Record<string, unknown> }).capped.p ?? null, gpu: L.gpuReport(r) };
      return { rank: Array.from(rank), still, hiding, moving, settled, small };
    });
    const ranks = (idx: number[]): number[] => idx.map((i) => got.rank[i] as number).sort((a, b) => a - b);
    expect(ranks(got.still.drawn)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(got.still.capped).toEqual({ drawn: 10, of: 40 });
    expect(got.still.notice).toBe(true);
    expect(ranks(got.hiding.drawn)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11].slice(0, 10));
    expect(got.hiding.capped).toEqual({ drawn: 10, of: 38 });
    expect(got.moving).toEqual({ drawn: 4, capped: { drawn: 4, of: 40 } });
    expect(got.settled).toEqual({ drawn: 10, capped: { drawn: 10, of: 40 } });
    // a share that leaves fewer points than the limit is not a cut
    expect(got.small.capped).toBeNull();
    expect(got.small.gpu.capped).toBe(0);
  });
});
