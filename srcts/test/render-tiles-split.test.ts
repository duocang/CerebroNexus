// VIV-13g: the split line of a tiled picture, drawn by the WebGL2 renderer in a real browser (software WebGL2; the pixel
// tests skip when this machine has no Chrome). A channel on the `left` side is drawn only where the centre of a device
// pixel is left of the line, one on the `right` side only where it is not; the line is vertical on the screen and runs
// through the picture's point (split.x, height / 2) whatever the camera does. The reference is `renderReference`
// (test/helpers/tile-reference.ts) with `splitX`, and, away from the line, the pictures of one channel drawn alone.
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { viewMatrix } from "@cnx/render";
import type { TileLayer } from "@cnx/render";
import { bundlePage, openSession } from "./browser/harness";
import type * as Lib from "./browser/page-lib";
import { PANEL_AT } from "./browser/tile-scene";
import type { SceneResult } from "./browser/tile-scene";
import type { Affine } from "./helpers/tile-reference";
import { cameraOf, compare, FIXTURE, lineAt, panelFromSpace, plan, PANEL, BOUNDS, px, SHEAR, sides } from "./helpers/tile-plan";
import type { Plan, View } from "./helpers/tile-plan";
import { splitEdge } from "../src/render/tilesplit";

type L = typeof Lib;
declare const L: L;

const script = await bundlePage();
const session = await openSession(script);
afterAll(async () => {
  await session?.browser.close();
});
const page = (): Page => (session as NonNullable<typeof session>).page;
const maybe = session === null ? it.skip : it;

async function draw(p: Plan, name = "split"): Promise<SceneResult> {
  return page().evaluate(
    ({ name, input, keys }) => {
      L.openScene(name, { ...input, puts: keys.map((key) => ({ key })) });
      return L.drawScene(name);
    },
    { name, input: p.input, keys: p.keys },
  );
}

describe("the split line (WebGL2)", { timeout: 120_000 }, () => {
  // DPR 1 and 2, the view straight and the view turned 30 degrees with shear and a mirror: the line stays vertical on the screen
  const VIEWS: Array<[string, View, boolean]> = [
    ["DPR 1, scale 1:1", { dpr: 1, scale: 1, center: [330.3, 200.2] }, true],
    ["DPR 2, scale 2:1", { dpr: 2, scale: 2, center: [330.3, 200.2] }, true],
    ["DPR 1, rotated 30 degrees, sheared", { dpr: 1, scale: 1, center: [330.3, 200.2], rotation: 30, matrix: SHEAR }, false],
    ["DPR 2, rotated 30 degrees, sheared, mirrored", { dpr: 2, scale: 1, center: [330.3, 200.2], rotation: 30, flipX: true, matrix: SHEAR }, false],
  ];
  for (const [what, view, exact] of VIEWS) {
    maybe(`draws the left channel left of the line and the right channel right of it, each as if drawn alone: ${what}`, async () => {
      const split = { x: 300.37 };
      const p = plan(view, { channels: sides("left", "right"), split });
      const got = await draw(p);
      const width = PANEL.width * view.dpr;
      const line = lineAt(p.layer, p.camera, view.dpr, split.x);
      // the line is inside the panel and the picture is on both sides of it
      expect(line).toBeGreaterThan(width * 0.2);
      expect(line).toBeLessThan(width * 0.8);
      const alone = (index: number): Uint8Array => {
        const l: TileLayer = { ...p.layer, channels: p.layer.channels.map((c) => ({ ...c, visible: c.index === index, side: "both" as const })) };
        delete l.split;
        return p.reference(l);
      };
      const awayFromLine = (x: number): boolean => Math.abs(x + 0.5 - line) > 1.5;
      const left = compare(got.pixels, alone(0), width, (x) => x + 0.5 < line && awayFromLine(x));
      const right = compare(got.pixels, alone(1), width, (x) => x + 0.5 > line && awayFromLine(x));
      for (const d of [left, right]) {
        expect(d.total).toBeGreaterThan(width * 40);
        if (exact) expect(d.max).toBeLessThanOrEqual(1);
        else expect(d.over2 / d.total).toBeLessThanOrEqual(0.005);
      }
      // and not a pixel of the other channel: no green left of the line, no red right of it (channel 0 is red, 1 green)
      let redRight = 0;
      let greenLeft = 0;
      let redLeft = 0;
      let greenRight = 0;
      for (let y = 0; y < PANEL.height * view.dpr; y++) {
        for (let x = 0; x < width; x++) {
          const [r, g, , a] = px(got.pixels, width, x, y) as [number, number, number, number];
          if (a === 0) continue;
          if (x + 0.5 < line) {
            if (g > 0) greenLeft += 1;
            if (r > 0) redLeft += 1;
          } else {
            if (r > 0) redRight += 1;
            if (g > 0) greenRight += 1;
          }
        }
      }
      expect({ greenLeft, redRight }).toEqual({ greenLeft: 0, redRight: 0 });
      expect(redLeft).toBeGreaterThan(1000);
      expect(greenRight).toBeGreaterThan(1000);
      // the whole panel agrees with the reference that has the line
      const whole = compare(got.pixels, p.reference(p.layer, line), width, awayFromLine);
      if (exact) expect(whole.max).toBeLessThanOrEqual(1);
      else expect(whole.over2 / whole.total).toBeLessThanOrEqual(0.005);
    });
  }

  maybe("cuts only the channels that name a side: a channel of both sides and a hidden channel are as without a line", async () => {
    const split = { x: 280.5 };
    const p = plan({ dpr: 1, scale: 1, center: [330.3, 200.2] }, { channels: sides("left", "right", "both", [true, true, true, false]), split });
    const got = await draw(p);
    const line = lineAt(p.layer, p.camera, 1, split.x);
    const diff = compare(got.pixels, p.reference(p.layer, line), PANEL.width, (x) => Math.abs(x + 0.5 - line) > 1.5);
    expect(diff.max).toBeLessThanOrEqual(1);
    // the blue checkerboard is on both sides
    let blueLeft = 0;
    let blueRight = 0;
    for (let y = 0; y < PANEL.height; y++) {
      for (let x = 0; x < PANEL.width; x++) {
        if (px(got.pixels, PANEL.width, x, y)[2] === 0) continue;
        if (x + 0.5 < line) blueLeft += 1;
        else blueRight += 1;
      }
    }
    expect(blueLeft).toBeGreaterThan(1000);
    expect(blueRight).toBeGreaterThan(1000);
  });

  maybe("ignores the sides when there is no line", async () => {
    const p = plan({ dpr: 1, scale: 1, center: [330.3, 200.2] }, { channels: sides("left", "right") });
    const got = await draw(p);
    expect(compare(got.pixels, p.reference(p.layer), PANEL.width).max).toBeLessThanOrEqual(1);
    // both channels are drawn all over: red and green both appear on both halves of the panel
    const half = PANEL.width / 2;
    let both = 0;
    for (let y = 0; y < PANEL.height; y++) for (const x of [10, half + 10]) {
      const [r, g] = px(got.pixels, PANEL.width, x, y) as [number, number];
      if (r > 0 && g > 0) both += 1;
    }
    expect(both).toBeGreaterThan(100);
  });

  maybe("composes off screen with an opacity and a background: the line is where it is on the canvas (the panel is not at its corner)", async () => {
    const split = { x: 300.37 };
    // the panel sits at (8, 6) of the canvas, so gl_FragCoord of the direct path and of the off-screen path differ by a lot
    expect(PANEL_AT.x).toBeGreaterThan(0);
    const results: Array<{ what: string; max: number }> = [];
    for (const dpr of [1, 2]) {
      for (const [what, opacity, background] of [["half over blue", 0.5, "#336699ff"], ["opaque over blue", 1, "#336699ff"], ["half over nothing", 0.5, undefined]] as const) {
        const p = plan({ dpr, scale: 1, center: [330.3, 200.2] }, { channels: sides("left", "right"), split, opacity }, background);
        const got = await draw(p, `off${dpr}`);
        const line = lineAt(p.layer, p.camera, dpr, split.x);
        const diff = compare(got.pixels, p.reference(p.layer, line), PANEL.width * dpr, (x) => Math.abs(x + 0.5 - line) > 1.5);
        results.push({ what: `${what}, DPR ${dpr}`, max: diff.max });
      }
    }
    for (const r of results) expect(r.max, r.what).toBeLessThanOrEqual(2);
  });

  // the line stays on one point of the picture while the view changes: scale 1, 2 and 4, the centre moved, DPR 1, 1.5 and 2
  maybe("stays at the same point of the picture when the view zooms, pans and turns", async () => {
    const split = { x: 301.2 };
    const views: View[] = [
      { dpr: 1, scale: 1, center: [330.3, 200.2] },
      { dpr: 1, scale: 2, center: [330.3, 200.2] },
      { dpr: 1, scale: 4, center: [310.1, 210.7] },
      { dpr: 1.5, scale: 2, center: [300.4, 190.2] },
      { dpr: 2, scale: 4, center: [305.2, 200.2] },
      { dpr: 1, scale: 2, center: [330.3, 200.2], rotation: 90 },
      { dpr: 1, scale: 2, center: [330.3, 200.2], rotation: 30, flipX: true },
    ];
    const seen: Array<{ line: number; width: number; wrong: number; red: number; green: number }> = [];
    for (const v of views) {
      const p = plan(v, { channels: sides("left", "right"), split });
      const got = await draw(p);
      const width = PANEL.width * v.dpr;
      const line = lineAt(p.layer, p.camera, v.dpr, split.x);
      let wrong = 0;
      let red = 0;
      let green = 0;
      for (let y = 0; y < PANEL.height * v.dpr; y++) {
        for (let x = 0; x < width; x++) {
          const [r, g, , a] = px(got.pixels, width, x, y) as [number, number, number, number];
          if (a === 0) continue;
          const isLeft = x + 0.5 < line;
          if (isLeft && g > 0) wrong += 1;
          if (!isLeft && r > 0) wrong += 1;
          if (isLeft && r > 0) red += 1;
          if (!isLeft && g > 0) green += 1;
        }
      }
      seen.push({ line, width, wrong, red, green });
    }
    for (const s of seen) {
      expect(s.line, JSON.stringify(s)).toBeGreaterThan(0);
      expect(s.line, JSON.stringify(s)).toBeLessThan(s.width);
      expect(s.wrong, JSON.stringify(s)).toBe(0);
      expect(s.red, JSON.stringify(s)).toBeGreaterThan(500);
      expect(s.green, JSON.stringify(s)).toBeGreaterThan(500);
    }
    // the view changed, and the line moved on the screen with the picture: a fixed screen position would give one number
    expect(new Set(seen.map((s) => (s.line / s.width).toFixed(3))).size).toBeGreaterThan(2);
  });

  maybe("with the line off the picture, a left channel is all there or not there, a right channel the other way", async () => {
    for (const x of [-200, 900]) {
      const p = plan({ dpr: 1, scale: 1, center: [300, 200] }, { channels: sides("left", "right"), split: { x } });
      const got = await draw(p);
      const line = lineAt(p.layer, p.camera, 1, x);
      const diff = compare(got.pixels, p.reference(p.layer, line), PANEL.width);
      expect(diff.max, `split ${x}`).toBeLessThanOrEqual(1);
      let green = 0;
      let red = 0;
      for (let i = 0; i < got.pixels.length; i += 4) {
        if ((got.pixels[i] as number) > 0) red += 1;
        if ((got.pixels[i + 1] as number) > 0) green += 1;
      }
      if (x < 0) expect({ red, green: green > 1000 }).toEqual({ red: 0, green: true });
      else expect({ red: red > 1000, green }).toEqual({ red: true, green: 0 });
    }
  });

  maybe("moving the line 100 times asks for no tile, uploads none and draws one frame each", async () => {
    const p = plan({ dpr: 1, scale: 1, center: [330.3, 200.2] }, { channels: sides("left", "right"), split: { x: 200.37 } });
    const run = await page().evaluate(
      ({ input, keys }) => {
        L.openScene("moving", { ...input, puts: keys.map((key) => ({ key })) });
        const first = L.drawScene("moving");
        const steps: SceneResult[] = [];
        for (let i = 0; i < 100; i++) steps.push(L.drawScene("moving", { layer: { split: { x: 200.37 + i * 2.5 } } }));
        return { first: { ...first, pixels: [] as number[] }, last: steps[99], steps: steps.map((s) => ({ flushed: s.flushed, frames: s.frames, tileUploads: s.tileUploads, textureUploads: s.textureUploads })) };
      },
      { input: p.input, keys: p.keys },
    );
    expect(run.steps.length).toBe(100);
    expect(run.steps.every((s) => s.tileUploads === run.first.tileUploads)).toBe(true);
    expect(run.steps.every((s) => s.textureUploads === run.first.textureUploads)).toBe(true);
    expect(run.steps.every((s) => s.flushed === 1 && s.frames === 1)).toBe(true);
    // and the last one is where it should be
    const last = { ...p.layer, split: { x: 200.37 + 99 * 2.5 } };
    const line = lineAt(last, p.camera, 1, last.split.x);
    const diff = compare((run.last as SceneResult).pixels, p.reference(last, line), PANEL.width, (x) => Math.abs(x + 0.5 - line) > 1.5);
    expect(diff.max).toBeLessThanOrEqual(1);
  });
});

describe("the place of the split line", () => {
  // the Canvas 2D renderer (canvas2dtiles.ts) takes the line as `a split.x + c height/2 + e` of the panel-from-space map
  // after the picture's matrix; the WebGL2 one takes it from the view matrix of its shader. Both are one number.
  it("is the same number in the WebGL2 and the Canvas 2D renderers, for rotated, sheared and mirrored views at DPR 1, 1.5 and 2", () => {
    const layer: TileLayer = { ...FIXTURE.layer, matrix: SHEAR, split: { x: 301.2 } };
    for (const dpr of [1, 1.5, 2]) {
      for (const [rotation, flipX, scale] of [[0, false, 1], [30, false, 2], [90, true, 0.7], [200, true, 3.1]] as const) {
        const camera = cameraOf({ dpr, scale, center: [330.3, 200.2], rotation, flipX });
        const canvas2d = (() => {
          // canvas2dtiles.ts: compose(from, layer.matrix), then a x + c y + e at (split.x, height / 2)
          const from = panelFromSpace(camera, dpr);
          const [a, , c, , e] = compose(from, layer.matrix);
          return a * (layer.split as { x: number }).x + c * (layer.height / 2) + e;
        })();
        const view = viewMatrix(camera, BOUNDS, PANEL, true).matrix;
        const webgl = splitEdge(layer, view, 0, PANEL.width * dpr, true) as number;
        expect(webgl).toBeCloseTo(canvas2d, 2);
        // straight on the canvas it is the panel's place on top
        expect(splitEdge(layer, view, 17, PANEL.width * dpr, false) as number).toBeCloseTo(canvas2d + 17, 2);
      }
    }
    const plain: TileLayer = { ...layer };
    delete plain.split;
    expect(splitEdge(plain, new Float32Array(9), 0, 100, false)).toBeNull();
  });
});

function compose(m: Affine, n: Affine): Affine {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
}
