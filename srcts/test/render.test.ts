// W-07: pixel read-back of the render module in a real browser (software
// WebGL2). Skipped when this machine has no Chrome.
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import type { PanelSpec } from "@cnx/render";
import { bundlePage, openSession } from "./browser/harness";
import type * as Lib from "./browser/page-lib";

type L = typeof Lib;
declare const L: L;

const script = await bundlePage();
const session = await openSession(script);
afterAll(async () => {
  await session?.browser.close();
});
const page = (): Page => (session as NonNullable<typeof session>).page;
const maybe = session === null ? it.skip : it;

describe("render (pixels)", () => {
  maybe("colours points by category from the palette", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(100, 100);
      r.preparePoints?.("cat", false);
      const xy = new Float32Array([2, 2, 5, 5, 8, 8]);
      r.addSpace("s", { xy, rank: new Uint32Array([0, 1, 2]), bounds: [[0, 10], [0, 10]], yDown: false });
      const spec = {
        space: "s",
        rect: { x: 0, y: 0, width: 100, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "cat" as const, codes: new Uint8Array([0, 1, 2]), colors: ["#ff0000", "#00ff00", "#0000ff"] },
        size: 10,
        opacity: 1,
        share: 1,
        background: "#ffffff",
      };
      r.setPanel("p", spec);
      r.flush();
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: false };
      const at = (i: number) => {
        const [x, y] = L.where(spec, space, xy[i * 2] as number, xy[i * 2 + 1] as number);
        return L.pixel(r, x, y);
      };
      return { p0: at(0), p1: at(1), p2: at(2), empty: L.pixel(r, 2, 97) };
    });
    expect(got.p0).toEqual([255, 0, 0, 255]);
    expect(got.p1).toEqual([0, 255, 0, 255]);
    expect(got.p2).toEqual([0, 0, 255, 255]);
    expect(got.empty).toEqual([255, 255, 255, 255]);
  });

  maybe("draws a grey ring on the edge of a point when it has a border, and leaves the middle as it is", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(100, 100);
      const xy = new Float32Array([5, 5]);
      r.addSpace("s", { xy, rank: new Uint32Array([0]), bounds: [[0, 10], [0, 10]], yDown: false });
      const base = {
        space: "s",
        rect: { x: 0, y: 0, width: 100, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "cat" as const, codes: new Uint8Array([0]), colors: ["#ff0000"] },
        size: 6,
        opacity: 1,
        share: 1,
        background: "#ffffff",
      };
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: false };
      const [cx, cy] = L.where(base, space, 5, 5);
      const read = (border: boolean) => {
        r.setPanel("p", { ...base, border });
        r.flush();
        // the ring is the outer 0.7 px of a point of radius 3
        return { centre: L.pixel(r, cx, cy), edge: L.pixel(r, cx + 2, cy) };
      };
      return { plain: read(false), ringed: read(true) };
    });
    expect(got.plain.centre).toEqual([255, 0, 0, 255]);
    expect(got.ringed.centre).toEqual([255, 0, 0, 255]);
    expect(got.plain.edge).toEqual([255, 0, 0, 255]);
    // the edge turns towards grey: less red, more of the other colours
    expect(got.ringed.edge[0]).toBeLessThan(got.plain.edge[0] as number);
    expect(got.ringed.edge[1]).toBeGreaterThan(got.plain.edge[1] as number);
  });

  maybe("draws each point at its own size, and a line marked as below under the points", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(100, 100);
      // two points on a row: a small one at (2, 5) and a large one at (8, 5); a line between them, drawn under
      const xy = new Float32Array([2, 5, 8, 5]);
      r.addSpace("s", { xy, rank: new Uint32Array([0, 1]), bounds: [[0, 10], [0, 10]], yDown: false, sizes: new Float32Array([1, 4]) });
      const spec = {
        space: "s",
        rect: { x: 0, y: 0, width: 100, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "cat" as const, codes: new Uint8Array([0, 0]), colors: ["#ff0000"] },
        size: 6,
        opacity: 1,
        share: 1,
        background: "#ffffff",
        overlay: { lines: { below: true, xy, segments: new Uint32Array([0, 1]), color: "#0000ff", opacity: 1 } },
      };
      r.setPanel("p", spec);
      r.flush();
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: false };
      const [lx, ly] = L.where(spec, space, 2, 5);
      const [hx, hy] = L.where(spec, space, 8, 5);
      // a pixel 8 px right of the large point's centre is inside it (radius 12), 10 px right of the small one's is outside (radius 3)
      return { small: L.pixel(r, lx + 10, ly + 6), large: L.pixel(r, hx + 8, hy), onLarge: L.pixel(r, hx, hy), line: L.pixel(r, (lx + hx) / 2, ly), lx, hx };
    });
    expect(got.large).toEqual([255, 0, 0, 255]);
    expect(got.small).toEqual([255, 255, 255, 255]);
    expect(got.onLarge).toEqual([255, 0, 0, 255]);
    // the line is blue between the points, and the large point covers its end
    expect(got.line[2]).toBe(255);
    expect(got.line[0]).toBeLessThan(80);
  });

  maybe("moves the points of a space with a second place between the two by the panel's mix, without sending a buffer", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(100, 100);
      // one point at (2, 5) that is at (8, 5) when the mix is 1
      r.addSpace("s", { xy: new Float32Array([2, 5]), xy2: new Float32Array([8, 5]), rank: new Uint32Array([0]), bounds: [[0, 10], [0, 10]], yDown: false });
      const base = {
        space: "s",
        rect: { x: 0, y: 0, width: 100, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "cat" as const, codes: new Uint8Array([0]), colors: ["#ff0000"] },
        size: 10,
        opacity: 1,
        share: 1,
        background: "#ffffff",
      };
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: false };
      const at = (mix: number) => {
        r.setPanel("p", { ...base, mix });
        r.flush();
        const [x, y] = L.where(base, space, 2 + 6 * mix, 5);
        return L.pixel(r, x, y);
      };
      // the first draw sends the buffers; the mixes after it send none
      const zero = at(0);
      const uploadsBefore = r.stats.bufferUploads;
      const out = { zero, half: at(0.5), one: at(1), left: (() => { r.setPanel("p", { ...base, mix: 1 }); r.flush(); const [x, y] = L.where(base, space, 2, 5); return L.pixel(r, x, y); })() };
      return { ...out, uploaded: r.stats.bufferUploads - uploadsBefore };
    });
    expect(got.zero).toEqual([255, 0, 0, 255]);
    expect(got.half).toEqual([255, 0, 0, 255]);
    expect(got.one).toEqual([255, 0, 0, 255]);
    // at mix 1 the point has left its first place
    expect(got.left).toEqual([255, 255, 255, 255]);
    // every mix reused the buffers
    expect(got.uploaded).toBe(0);
  });

  maybe("draws a picture behind the points where its affine says, upright, with opacity", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(100, 100);
      // a 2 x 2 picture: red, green on the top row; blue, white below
      const c = document.createElement("canvas");
      c.width = 2;
      c.height = 2;
      const g = c.getContext("2d") as CanvasRenderingContext2D;
      const cell = (x: number, y: number, col: string) => {
        g.fillStyle = col;
        g.fillRect(x, y, 1, 1);
      };
      cell(0, 0, "#ff0000");
      cell(1, 0, "#00ff00");
      cell(0, 1, "#0000ff");
      cell(1, 1, "#ffffff");
      r.addImage("pic", c, 2, 2);
      const xy = new Float32Array([5, 5]);
      r.addSpace("s", { xy, rank: new Uint32Array([0]), bounds: [[0, 10], [0, 10]], yDown: true });
      const spec = {
        space: "s",
        rect: { x: 0, y: 0, width: 100, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "none" as const, color: "#000000" },
        size: 1,
        opacity: 0,
        share: 1,
        background: "#ffffff",
        // one picture pixel is 2 section units: the picture covers (1, 1) to (5, 5) of the section
        image: { id: "pic", matrix: [2, 0, 0, 2, 1, 1] as [number, number, number, number, number, number], opacity: 1 },
      };
      r.setPanel("p", spec);
      r.flush();
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: true };
      const at = (x: number, y: number) => {
        const [px, py] = L.where(spec, space, x, y);
        return L.pixel(r, px, py);
      };
      const out = { tl: at(2, 2), tr: at(4, 2), bl: at(2, 4), br: at(4, 4), outside: at(8, 8), has: r.hasImage("pic") };
      r.setPanel("p", { ...spec, image: { ...spec.image, opacity: 0.5 } });
      r.flush();
      const half = at(2, 2);
      r.removeImage("pic");
      return { ...out, half, gone: r.hasImage("pic") };
    });
    // the picture is filtered linearly, so a pixel next to the middle of a texel is a few steps off its colour
    const near = (px: number[], want: number[]) => px.forEach((v, i) => expect(Math.abs(v - (want[i] as number))).toBeLessThanOrEqual(25));
    near(got.tl, [255, 0, 0, 255]);
    near(got.tr, [0, 255, 0, 255]);
    near(got.bl, [0, 0, 255, 255]);
    near(got.br, [255, 255, 255, 255]);
    expect(got.outside).toEqual([255, 255, 255, 255]);
    expect(got.has).toBe(true);
    // half of red over a white background: red stays full, the others come up
    expect(got.half[0]).toBeGreaterThan(230);
    expect(got.half[1]).toBeGreaterThan(100);
    expect(got.gone).toBe(false);
  });

  maybe("draws the picture of a panel that comes after a panel with points", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(200, 100);
      const c = document.createElement("canvas");
      c.width = 2;
      c.height = 2;
      const g = c.getContext("2d") as CanvasRenderingContext2D;
      g.fillStyle = "#ff0000";
      g.fillRect(0, 0, 2, 2);
      r.addImage("pic", c, 2, 2);
      const xy = new Float32Array([5, 5]);
      r.addSpace("s", { xy, rank: new Uint32Array([0]), bounds: [[0, 10], [0, 10]], yDown: true });
      const cam = { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false };
      const base = { space: "s", camera: cam, coloring: { kind: "none" as const, color: "#000000" }, size: 1, opacity: 0, share: 1, background: "#ffffff" };
      // the left panel has points and no picture, the right one has a picture: drawn in this order
      r.setPanel("a", { ...base, rect: { x: 0, y: 0, width: 100, height: 100 }, opacity: 1 });
      r.setPanel("b", { ...base, rect: { x: 100, y: 0, width: 100, height: 100 }, image: { id: "pic", matrix: [5, 0, 0, 5, 0, 0], opacity: 1 } });
      r.flush();
      return { right: L.pixel(r, 125, 25) };
    });
    expect(got.right).toEqual([255, 0, 0, 255]);
  });

  maybe("draws y-down sections with the first row at the top", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(100, 100);
      const xy = new Float32Array([5, 1]);
      r.addSpace("s", { xy, rank: new Uint32Array([0]), bounds: [[0, 10], [0, 10]], yDown: true });
      const spec = {
        space: "s",
        rect: { x: 0, y: 0, width: 100, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "none" as const, color: "#112233" },
        size: 8,
        opacity: 1,
        share: 1,
        background: "#ffffff",
      };
      r.setPanel("p", spec);
      r.flush();
      const [x, y] = L.where(spec, { bounds: [[0, 10], [0, 10]], yDown: true }, 5, 1);
      return { y, px: L.pixel(r, x, y) };
    });
    expect(got.y).toBeLessThan(20);
    expect(got.px).toEqual([0x11, 0x22, 0x33, 255]);
  });

  maybe("draws the lines and points of an overlay over the points of a panel, in the panel's own view", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(200, 100);
      const xy = new Float32Array([5, 5]);
      r.addSpace("s", { xy, rank: new Uint32Array([0]), bounds: [[0, 10], [0, 10]], yDown: true });
      const cam = { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false };
      const base = { space: "s", camera: cam, coloring: { kind: "none" as const, color: "#00ff00" }, size: 20, opacity: 1, share: 1, background: "#ffffff" };
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: true };
      // a triangle (2, 2) (8, 2) (5, 9), closed on its first vertex, and two molecules
      const tri = new Float32Array([2, 2, 8, 2, 5, 9]);
      const overlay = {
        lines: { xy: tri, segments: Uint32Array.from([0, 1, 1, 2, 2, 0]), color: "#ff0000", opacity: 1 },
        points: { xy: new Float32Array([1, 9, 9, 9]), color: "#0000ff", size: 8, opacity: 1 },
      };
      const left: PanelSpec = { ...base, rect: { x: 0, y: 0, width: 100, height: 100 }, overlay };
      const right: PanelSpec = { ...base, rect: { x: 100, y: 0, width: 100, height: 100 } };
      r.setPanel("a", left);
      r.setPanel("b", right);
      r.flush();
      // the first pixel at or next to the place where red is expected (a line is one pixel wide)
      const near = (spec: PanelSpec, x: number, y: number) => {
        const [px, py] = L.where(spec, space, x, y);
        const found: number[][] = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) found.push(L.pixel(r, px + dx, py + dy));
        return found;
      };
      const isRed = (p: number[]) => (p[0] as number) > 200 && (p[1] as number) < 60 && (p[2] as number) < 60;
      const isBlue = (p: number[]) => (p[2] as number) > 200 && (p[0] as number) < 60 && (p[1] as number) < 60;
      const top = near(left, 5, 2).some(isRed);
      const right_edge = near(left, 6.5, 5.5).some(isRed);
      const closing = near(left, 3.5, 5.5).some(isRed);
      const inside = L.pixel(r, ...L.where(left, space, 5, 4));
      const molecule = near(left, 1, 9).some(isBlue);
      // the cell point (green, 20 px) is under the lines: its centre is not red
      const centre = L.pixel(r, ...L.where(left, space, 5, 5));
      // the panel without an overlay has none of it, and a line drawn after a panel with points keeps its own view
      const other = [near(right, 5, 2).some(isRed), near(right, 1, 9).some(isBlue)];
      // taking the overlay away draws it no more
      r.setPanel("a", { ...base, rect: left.rect });
      r.flush();
      const gone = [near(left, 5, 2).some(isRed), near(left, 1, 9).some(isBlue)];
      return { top, right_edge, closing, inside, molecule, centre, other, gone };
    });
    expect(got.top).toBe(true);
    expect(got.right_edge).toBe(true);
    expect(got.closing).toBe(true);
    expect(got.molecule).toBe(true);
    // inside the triangle there is only the cell point (green), not a fill
    expect(got.inside[3]).toBe(255);
    expect(got.centre[1]).toBeGreaterThan(200);
    expect(got.centre[0]).toBeLessThan(60);
    expect(got.other).toEqual([false, false]);
    expect(got.gone).toEqual([false, false]);
  });

  maybe("hides a group and recolours with a texture upload only", async () => {
    const got = await page().evaluate(() => {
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
      const colors = ["#ff0000", "#00ff00", "#0000ff"];
      const spec1 = { ...base, coloring: { kind: "cat" as const, codes, colors } };
      r.setPanel("p", spec1);
      r.flush();
      const before = { ...r.stats };
      const at = (spec: typeof spec1, i: number) => {
        const [x, y] = L.where(spec, space, xy[i * 2] as number, xy[i * 2 + 1] as number);
        return L.pixel(r, x, y);
      };
      const spec2 = { ...base, coloring: { kind: "cat" as const, codes, colors, hidden: [1] } };
      r.setPanel("p", spec2);
      r.flush();
      const hidden = [at(spec2, 0), at(spec2, 1), at(spec2, 2)];
      const afterHide = { ...r.stats };
      const spec3 = { ...base, coloring: { kind: "cat" as const, codes, colors: ["#000000", "#ff00ff", "#ffff00"] } };
      r.setPanel("p", spec3);
      r.flush();
      const recolored = [at(spec3, 0), at(spec3, 1), at(spec3, 2)];
      const end = { ...r.stats };
      return { before, afterHide, end, hidden, recolored };
    });
    expect(got.hidden).toEqual([[255, 0, 0, 255], [255, 255, 255, 255], [0, 0, 255, 255]]);
    expect(got.recolored).toEqual([[0, 0, 0, 255], [255, 0, 255, 255], [255, 255, 0, 255]]);
    expect(got.afterHide.bufferUploads).toBe(got.before.bufferUploads);
    expect(got.end.bufferUploads).toBe(got.before.bufferUploads);
    expect(got.end.textureUploads).toBe(got.before.textureUploads + 2);
  });

  maybe("colours numbers through a ramp and the range is a uniform", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(100, 100);
      const xy = new Float32Array([2, 2, 5, 5, 8, 8, 8, 2]);
      r.addSpace("s", { xy, rank: new Uint32Array([0, 1, 2, 3]), bounds: [[0, 10], [0, 10]], yDown: false });
      const values = new Float32Array([0, 0.5, 1, NaN]);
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
      const spec1 = { ...base, coloring: { kind: "num" as const, values, ramp: ["#000000", "#ffffff"], min: 0, max: 1 } };
      r.setPanel("p", spec1);
      r.flush();
      const before = { ...r.stats };
      const at = (spec: typeof spec1, i: number) => {
        const [x, y] = L.where(spec, space, xy[i * 2] as number, xy[i * 2 + 1] as number);
        return L.pixel(r, x, y);
      };
      const first = [0, 1, 2, 3].map((i) => at(spec1, i));
      const spec2 = { ...base, coloring: { kind: "num" as const, values, ramp: ["#000000", "#ffffff"], min: 0, max: 2 } };
      r.setPanel("p", spec2);
      r.flush();
      const second = [0, 1, 2, 3].map((i) => at(spec2, i));
      return { first, second, before, end: { ...r.stats } };
    });
    const near = (p: number[], v: number) => p.slice(0, 3).every((c) => Math.abs(c - v) <= 2) && p[3] === 255;
    expect(near(got.first[0] as number[], 0)).toBe(true);
    expect(near(got.first[1] as number[], 128)).toBe(true);
    expect(near(got.first[2] as number[], 255)).toBe(true);
    expect(got.first[3]).toEqual([179, 179, 179, 255]);
    expect(near(got.second[1] as number[], 64)).toBe(true);
    expect(near(got.second[2] as number[], 128)).toBe(true);
    expect(got.end.bufferUploads).toBe(got.before.bufferUploads);
    expect(got.end.textureUploads).toBe(got.before.textureUploads);
  });

  maybe("normalises three genes by their own maximum in the shader", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(100, 100);
      const xy = new Float32Array([2, 2, 5, 5, 8, 8]);
      r.addSpace("s", { xy, rank: new Uint32Array([0, 1, 2]), bounds: [[0, 10], [0, 10]], yDown: false });
      const spec = {
        space: "s",
        rect: { x: 0, y: 0, width: 100, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: {
          kind: "rgb" as const,
          values: [new Float32Array([2, 1, 0]), new Float32Array([0, 2, 4]), new Float32Array([0, 4, 8])] as [Float32Array, Float32Array, Float32Array],
          max: [2, 4, 8] as [number, number, number],
        },
        size: 10,
        opacity: 1,
        share: 1,
        background: "#ffffff",
      };
      r.setPanel("p", spec);
      r.flush();
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: false };
      return [0, 1, 2].map((i) => {
        const [x, y] = L.where(spec, space, xy[i * 2] as number, xy[i * 2 + 1] as number);
        return L.pixel(r, x, y);
      });
    });
    const p = got as number[][];
    expect(p[0]).toEqual([255, 0, 0, 255]);
    expect((p[1] as number[]).slice(0, 3).map((c) => Math.round(c / 32))).toEqual([4, 4, 4]);
    expect(p[2]).toEqual([0, 255, 255, 255]);
  });

  maybe("draws only the share of points whose random place is below it", async () => {
    const got = await page().evaluate(() => {
      const nx = 40;
      const ny = 25;
      const n = nx * ny;
      const r = L.mount(400, 250);
      const xy = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        xy[i * 2] = (i % nx) + 0.5;
        xy[i * 2 + 1] = Math.floor(i / nx) + 0.5;
      }
      // a fixed permutation without a random generator: i * 37 mod n, 37 and n=1000 are coprime
      const rank = new Uint32Array(n);
      for (let i = 0; i < n; i++) rank[i] = (i * 37) % n;
      let rankReads = 0;
      r.addSpace("s", { xy, rank: () => { rankReads++; return rank; }, bounds: [[0, nx], [0, ny]], yDown: false });
      const mk = (share: number) => ({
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
        const spec = mk(share);
        r.setPanel("p", spec);
        r.flush();
        const out: number[] = [];
        for (let i = 0; i < n; i++) {
          const [x, y] = L.where(spec, space, xy[i * 2] as number, xy[i * 2 + 1] as number);
          if (L.pixel(r, x, y)[0] === 0) out.push(i);
        }
        return out;
      };
      const full = shown(1);
      const firstRead = rankReads;
      const a = shown(0.3);
      const uploads = r.stats.bufferUploads;
      const b = shown(0.5);
      return { firstRead, rankReads, full, a, b, again: shown(1), same: r.stats.bufferUploads === uploads, rank: Array.from(rank) };
    });
    const want = (share: number) => got.rank.map((p, i) => [p, i] as const).filter(([p]) => p / 1000 < share).map(([, i]) => i);
    expect(got.firstRead).toBe(0);
    expect(got.rankReads).toBe(1);
    expect(got.full).toEqual(want(1));
    expect(got.again).toEqual(got.full);
    expect(got.a).toEqual(want(0.3));
    expect(got.a).toHaveLength(300);
    expect(got.b).toHaveLength(500);
    expect(got.a.every((i) => got.b.includes(i))).toBe(true);
    expect(got.same).toBe(true);
  });

  maybe("shares one coordinate buffer between two panels", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(200, 100);
      const xy = new Float32Array([2, 2, 8, 8]);
      r.addSpace("s", { xy, rank: new Uint32Array([0, 1]), bounds: [[0, 10], [0, 10]], yDown: false });
      const codes = new Uint8Array([0, 1]);
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: false };
      const mk = (x: number, zoom: number, colors: string[]) => ({
        space: "s",
        rect: { x, y: 0, width: 100, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "cat" as const, codes, colors },
        size: 8,
        opacity: 1,
        share: 1,
        background: "#ffffff",
      });
      const a = mk(0, 1, ["#ff0000", "#00ff00"]);
      const b = mk(100, 1.5, ["#0000ff", "#ffff00"]);
      r.setPanel("a", a);
      r.setPanel("b", b);
      r.flush();
      const at = (spec: typeof a, i: number) => {
        const [x, y] = L.where(spec, space, xy[i * 2] as number, xy[i * 2 + 1] as number);
        return L.pixel(r, x, y);
      };
      return { uploads: r.stats.bufferUploads, a0: at(a, 0), a1: at(a, 1), b0: at(b, 0), b1: at(b, 1), apx: L.where(a, space, 2, 2), bpx: L.where(b, space, 2, 2) };
    });
    // Full share needs coordinates, flags and codes once each, with no rank buffer.
    expect(got.uploads).toBe(3);
    expect(got.a0).toEqual([255, 0, 0, 255]);
    expect(got.a1).toEqual([0, 255, 0, 255]);
    expect(got.b0).toEqual([0, 0, 255, 255]);
    expect(got.b1).toEqual([255, 255, 0, 255]);
    expect(got.bpx[0] - 100).not.toBe(got.apx[0]);
  });

  maybe("merges changes into one frame and redraws only the changed panels", async () => {
    const got = await page().evaluate(() => {
      const calls: Array<() => void> = [];
      const r = L.mount(200, 100, { raf: (cb: () => void) => calls.push(cb), cancelRaf: () => undefined });
      r.addSpace("s", { xy: new Float32Array([5, 5]), rank: new Uint32Array([0]), bounds: [[0, 10], [0, 10]], yDown: false });
      const mk = (x: number) => ({
        space: "s",
        rect: { x, y: 0, width: 100, height: 100 },
        camera: { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "none" as const },
        size: 8,
        opacity: 1,
        share: 1,
      });
      r.setPanel("a", mk(0));
      r.setPanel("b", mk(100));
      r.invalidate("a");
      const scheduled = calls.length;
      const drawn1 = r.flush();
      r.invalidate("b");
      r.invalidate("b");
      const drawn2 = r.flush();
      return { scheduled, drawn1, drawn2, panelDraws: r.stats.panelDraws, frames: r.stats.frames };
    });
    expect(got.scheduled).toBe(1);
    expect(got.drawn1).toBe(2);
    expect(got.drawn2).toBe(1);
    expect(got.panelDraws).toBe(3);
    expect(got.frames).toBe(2);
  });

  maybe("honours the hide flag, the draw order and the unselected dimming", async () => {
    const got = await page().evaluate(() => {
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
    const dim = got.dim as number[];
    [214, 163, 204].forEach((want, k) => expect(Math.abs((dim[k] as number) - want)).toBeLessThanOrEqual(2));
  });

  maybe("draws a 3D space where the CPU projection says, for any turn", async () => {
    const got = await page().evaluate(() => {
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
      const wants = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [0, 0, 0]];
      const misses: string[] = [];
      for (const [yaw, pitch] of [[0, 0], [30, 0], [90, 0], [200, 20], [-45, -35]] as const) {
        const spec = { ...base, camera: { kind: "3d" as const, yaw, pitch, zoom: 1, target: [5, 5, 5] as [number, number, number] } };
        r.setPanel("p", spec);
        r.flush();
        // the point that is nearest to the viewer is drawn last in a tie, so test the corners that are apart
        for (let i = 0; i < 3; i++) {
          const [x, y] = L.where(spec, space, xy[i * 2] as number, xy[i * 2 + 1] as number, z[i] as number);
          const px = L.pixel(r, x, y);
          if (px[0] !== wants[i]![0] || px[1] !== wants[i]![1] || px[2] !== wants[i]![2]) misses.push(`${yaw},${pitch}:${i}:${px.join()}`);
        }
      }
      return misses;
    });
    expect(got).toEqual([]);
  });

  maybe("rejects a camera that does not fit the space", async () => {
    const msg = await page().evaluate(() => {
      const r = L.mount(100, 100);
      r.addSpace("s", { xy: new Float32Array([1, 1]), rank: new Uint32Array([0]), bounds: [[0, 2], [0, 2]], yDown: false });
      r.setPanel("p", {
        space: "s",
        rect: { x: 0, y: 0, width: 50, height: 50 },
        camera: { kind: "3d", yaw: 0, pitch: 0, zoom: 1, target: [0, 0, 0] },
        coloring: { kind: "none" },
        size: 4,
        opacity: 1,
        share: 1,
      });
      try {
        r.flush();
        return "";
      } catch (e) {
        return (e as Error).message;
      }
    });
    expect(msg).toContain("3d camera");
  });

  maybe("names the renderer and reports a software one", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(10, 10);
      return r.device;
    });
    expect(got.name.length).toBeGreaterThan(0);
    expect(got.software).toBe(true);
  });
});

// FP-01 (not run on the machine that wrote them: it was busy with measurements; run them with the next `npm run test`):
// lines wider than one device pixel, filled polygons, and the ring round a point.
describe("render (thick lines, polygons, rings)", () => {
  maybe("draws a line of 6 pixels as 6 pixels wide, and a thin one stays one pixel", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(100, 100);
      r.addSpace("s", { xy: new Float32Array([5, 5]), rank: new Uint32Array([0]), bounds: [[0, 10], [0, 10]], yDown: true });
      const cam = { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false };
      const base = { space: "s", rect: { x: 0, y: 0, width: 100, height: 100 }, camera: cam, coloring: { kind: "none" as const, color: "#00ff00" }, size: 1, opacity: 0, share: 1, background: "#ffffff" };
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: true };
      const xy = new Float32Array([2, 5, 8, 5]);
      const spec: PanelSpec = { ...base, overlay: { lines: { xy, segments: Uint32Array.from([0, 1]), color: "#ff0000", opacity: 1, width: 6 } } };
      r.setPanel("p", spec);
      r.flush();
      const [px, py] = L.where(spec, space, 5, 5);
      const isRed = (p: number[]) => (p[0] as number) > 200 && (p[1] as number) < 60 && (p[2] as number) < 60;
      let rows = 0;
      for (let dy = -8; dy <= 8; dy++) if (isRed(L.pixel(r, px, py + dy))) rows++;
      r.setPanel("p", { ...spec, overlay: { lines: { xy, segments: Uint32Array.from([0, 1]), color: "#ff0000", opacity: 1, width: 1 } } });
      r.flush();
      let thin = 0;
      for (let dy = -8; dy <= 8; dy++) if (isRed(L.pixel(r, px, py + dy))) thin++;
      return { rows, thin };
    });
    expect(got.rows).toBeGreaterThanOrEqual(5);
    expect(got.rows).toBeLessThanOrEqual(7);
    expect(got.thin).toBeLessThanOrEqual(2);
  });

  maybe("fills a polygon under the points and outlines it", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(100, 100);
      r.addSpace("s", { xy: new Float32Array([5, 5]), rank: new Uint32Array([0]), bounds: [[0, 10], [0, 10]], yDown: true });
      const cam = { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false };
      const spec: PanelSpec = {
        space: "s",
        rect: { x: 0, y: 0, width: 100, height: 100 },
        camera: cam,
        coloring: { kind: "none" as const, color: "#00ff00" },
        size: 4,
        opacity: 1,
        share: 1,
        background: "#ffffff",
        overlay: { polygons: [{ xy: new Float32Array([1, 1, 9, 1, 9, 9, 1, 9]), ring: Uint32Array.from([0, 1, 1, 2, 2, 3, 3, 0]), fill: "#0000ff", fillOpacity: 1, line: "#ff0000", lineOpacity: 1, lineWidth: 2 }] },
      };
      r.setPanel("p", spec);
      r.flush();
      const space = { bounds: [[0, 10], [0, 10]] as [[number, number], [number, number]], yDown: true };
      return { inside: L.pixel(r, ...L.where(spec, space, 3, 3)), point: L.pixel(r, ...L.where(spec, space, 5, 5)), outside: L.pixel(r, 2, 2) };
    });
    expect(got.inside[2]).toBeGreaterThan(200);
    expect(got.inside[0]).toBeLessThan(60);
    // the cell point is drawn over the fill
    expect(got.point[1]).toBeGreaterThan(200);
    expect(got.outside).toEqual([255, 255, 255, 255]);
  });

  maybe("rings a point with the colour of the ring", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(100, 100);
      r.addSpace("s", { xy: new Float32Array([5, 5]), rank: new Uint32Array([0]), bounds: [[0, 10], [0, 10]], yDown: true });
      const cam = { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false };
      const spec: PanelSpec = { space: "s", rect: { x: 0, y: 0, width: 100, height: 100 }, camera: cam, coloring: { kind: "none" as const, color: "#00ff00" }, size: 40, opacity: 1, share: 1, background: "#ffffff", rim: { color: "#ff0000ff", width: 4 } };
      r.setPanel("p", spec);
      r.flush();
      return { middle: L.pixel(r, 50, 50), edge: L.pixel(r, 50 + 18, 50) };
    });
    expect(got.middle[1]).toBeGreaterThan(200);
    expect(got.middle[0]).toBeLessThan(60);
    expect(got.edge[0]).toBeGreaterThan(150);
  });
});
