// VIV-15: what the user's choices of plane, divider and sides come to on the picture. A view state with them is turned
// into a tile layer the way the page does (`layerChoices`), drawn by the reference (one device pixel at a time,
// `helpers/tile-reference.ts`), and read back pixel by pixel: each side of the divider holds only its own channels, a drag
// moves the cut and nothing else, a plane shows the tiles of that plane, and a state written out and read back draws the
// same bytes. The tiles asked for follow the plane the state names.
import { describe, expect, it } from "vitest";
import { resolveChannels, splitLine, tickPatch } from "@cnx/derive";
import type { ChannelPreset, PicturePlace } from "@cnx/derive";
import type { TileLayer } from "@cnx/render";
import { axes2d, imageViewKey, initialState, restoreState, serializeState, setChannel, setChannels, setPlane, setSplit, setSplitX } from "@cnx/state";
import type { Camera2D, ViewState } from "@cnx/state";
import { layerChoices, overviewLayer } from "../src/pages/spatial/pictureview";
import type { PictureInfo } from "../src/pages/spatial/pictureview";
import { fourChannelU16 } from "./helpers/tile-fixture";
import { level255, renderReference } from "./helpers/tile-reference";
import type { Affine } from "./helpers/tile-reference";

const f = fourChannelU16();
const KEY = imageViewKey("sec", "mx");
const PRESET: ChannelPreset[] = f.layer.channels.map((c) => ({ name: `C${c.index}`, color: c.color, visible: c.visible, min: c.min, max: c.max, colormap: c.colormap }));
const IMAGE: PictureInfo = { channels: PRESET, dtype: "u16", size_z: 5, size_t: 3, rgb: false, physical_size: { z: 3, unit: "µm" }, width: 600 };
const BOUNDS = [[0, 600], [0, 400]] as const;
const RECT = { width: 256, height: 192 };
const camera = (over: Partial<Camera2D> = {}): Camera2D => ({ kind: "2d", cx: 300, cy: 200, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false, ...over });
const placeOf = (cam: Camera2D): PicturePlace => ({ matrix: [1, 0, 0, 1, 0, 0], width: 600, height: 400, camera: cam, bounds: BOUNDS, rect: RECT, yDown: true });

const cache = new Map<string, ReturnType<typeof f.tile>>();
const lookup = (k: Parameters<typeof f.tile>[0]) => {
  const id = `${k.level}/${k.x}/${k.y}/${k.z}/${k.t}/${k.channel}`;
  let t = cache.get(id);
  if (t === undefined) cache.set(id, (t = f.tile(k)));
  return t;
};

/** Space to device pixels for the camera (the same numbers the renderer's view matrix has). */
function panelFromSpace(cam: Camera2D): Affine {
  const a = axes2d(cam, BOUNDS, RECT, true);
  return [a.ux, -a.vx, a.uy, -a.vy, RECT.width / 2 - a.ux * cam.cx - a.uy * cam.cy, RECT.height / 2 + a.vx * cam.cx + a.vy * cam.cy];
}

interface Drawn {
  rgba: Uint8Array;
  layer: TileLayer;
  /** The divider's device x, with one. */
  line?: number;
}

function draw(s: ViewState, cam = camera()): Drawn {
  const choices = layerChoices(IMAGE, s.imageViews[KEY]);
  const layer: TileLayer = { ...f.layer, channels: choices.channels, plane: choices.plane, ...(choices.split === undefined ? {} : { split: choices.split }) };
  const share = s.imageViews[KEY]?.split?.x ?? 0.5;
  const line = choices.split === undefined ? undefined : splitLine(placeOf(cam), share).x;
  const rgba = renderReference(layer, lookup, { width: RECT.width, height: RECT.height, panelFromSpace: panelFromSpace(cam), ...(line === undefined ? {} : { splitX: line }) });
  return { rgba, layer, ...(line === undefined ? {} : { line }) };
}

/** Which channels are ticked, alone and for both sides (the others off), no divider. */
const only = (...ticked: number[]): ViewState => setChannels(setChannels(initialState("fp", "spatial"), KEY, [0, 1, 2, 3], { visible: false }), KEY, ticked, { visible: true });

/** The columns of a drawing whose pixels the line does not touch. */
function columns(rgba: Uint8Array, from: number, to: number): number[] {
  const out: number[] = [];
  for (let y = 0; y < RECT.height; y++) for (let x = from; x < to; x++) for (let k = 0; k < 4; k++) out.push(rgba[(y * RECT.width + x) * 4 + k] as number);
  return out;
}
const lit = (a: number[]): boolean => a.some((v) => v !== 0);

describe("the divider", () => {
  const SPLIT = (): ViewState => {
    let s = setChannels(initialState("fp", "spatial"), KEY, [0, 1, 2, 3], { visible: false });
    s = setChannel(s, KEY, 0, { visible: true, side: "left" });
    s = setChannel(s, KEY, 1, { visible: true, side: "right" });
    return setSplit(s, KEY, true);
  };

  it("puts each side's own channels on each side of the line, and nothing of the other's", () => {
    for (const cam of [camera(), camera({ zoom: 2.2, cx: 260, cy: 150 })]) {
      const s = SPLIT();
      const both = draw(s, cam);
      const line = both.line as number;
      const left = draw(only(0), cam).rgba;
      const right = draw(only(1), cam).rgba;
      const l = Math.floor(line) - 1;
      const r = Math.ceil(line) + 1;
      expect(lit(columns(both.rgba, 0, l))).toBe(true);
      expect(columns(both.rgba, 0, l)).toEqual(columns(left, 0, l));
      expect(columns(both.rgba, r, RECT.width)).toEqual(columns(right, r, RECT.width));
      expect(lit(columns(both.rgba, r, RECT.width))).toBe(true);
      // and the two are not the same picture
      expect(columns(left, r, RECT.width)).not.toEqual(columns(right, r, RECT.width));
    }
  });

  it("paints every pixel of a channel that is on both sides, whichever side", () => {
    let s = SPLIT();
    s = setChannel(s, KEY, 2, { visible: true });
    const both = draw(s);
    const line = both.line as number;
    const blue = draw(only(2));
    // the blue channel's value is in the blue byte of every pixel, left and right
    const bluest = (rgba: Uint8Array, x: number, y: number): number => rgba[(y * RECT.width + x) * 4 + 2] as number;
    for (const [x, y] of [[40, 50], [90, 120], [Math.ceil(line) + 20, 60], [Math.ceil(line) + 60, 100]] as const) expect(bluest(both.rgba, x, y)).toBe(bluest(blue.rgba, x, y));
  });

  it("moves the cut with a drag, and nothing else changes in the picture's pixels away from both lines", () => {
    const s = SPLIT();
    const a = draw(s);
    const moved = draw(setSplitX(s, KEY, 0.3));
    expect(moved.line as number).toBeLessThan(a.line as number);
    const ml = Math.floor(moved.line as number) - 1;
    const mr = Math.ceil(moved.line as number) + 1;
    expect(columns(moved.rgba, 0, ml)).toEqual(columns(draw(only(0)).rgba, 0, ml));
    expect(columns(moved.rgba, mr, RECT.width)).toEqual(columns(draw(only(1)).rgba, mr, RECT.width));
    // between the two lines the picture is the right one's (it is right of the new line, left of the old)
    const mid = columns(moved.rgba, mr, Math.floor(a.line as number) - 1);
    expect(mid).toEqual(columns(draw(only(1)).rgba, mr, Math.floor(a.line as number) - 1));
    // a drag to the same place again is no change at all
    expect(setSplitX(setSplitX(s, KEY, 0.3), KEY, 0.3)).toEqual(setSplitX(s, KEY, 0.3));
  });

  it("stays at the same place of the picture when the camera zooms and moves", () => {
    const s = setSplitX(SPLIT(), KEY, 0.25);
    for (const cam of [camera(), camera({ zoom: 3, cx: 100, cy: 100 }), camera({ rotation_degrees: 20, zoom: 1.5 }), camera({ flip_x: true })]) {
      const drawn = draw(s, cam);
      const line = drawn.line as number;
      // the pixel just inside the picture on the line's two sides carries the two sides' channels: probe the picture's middle row
      const row = Math.round(splitLine(placeOf(cam), 0.25).y);
      const px = (x: number): number[] => Array.from(drawn.rgba.slice((row * RECT.width + x) * 4, (row * RECT.width + x) * 4 + 4));
      const x1 = Math.floor(line) - 2;
      const x2 = Math.ceil(line) + 2;
      if (x1 > 0 && x2 < RECT.width) {
        // channel 0 is red and channel 1 is green: left of the line there is no green; right of it, no red
        expect(px(x1)[1]).toBe(0);
        expect(px(x2)[0]).toBe(0);
      }
    }
  });

  it("draws the same bytes after the state is written out and read back", () => {
    const s = setSplitX(SPLIT(), KEY, 0.4);
    const back = restoreState(serializeState(s));
    expect(back).toEqual(s);
    expect(draw(back).rgba).toEqual(draw(s).rgba);
    expect(draw(back, camera({ zoom: 2, cx: 200 })).rgba).toEqual(draw(s, camera({ zoom: 2, cx: 200 })).rgba);
  });

  it("with the divider taken down, shows the left ticks over the whole picture and the right-only channels not at all (as the old Viewer)", () => {
    const s = setSplit(SPLIT(), KEY, false);
    const drawn = draw(s);
    expect(drawn.line).toBeUndefined();
    expect(drawn.rgba).toEqual(draw(only(0)).rgba);
  });
});

describe("the two ticks of a channel", () => {
  const tick = (s: ViewState, index: number, which: "left" | "right", on: boolean): ViewState => {
    const split = s.imageViews[KEY]?.split?.on === true;
    const channel = resolveChannels(PRESET, s.imageViews[KEY])[index] as ReturnType<typeof resolveChannels>[number];
    return setChannel(s, KEY, index, tickPatch(channel, which, on, split));
  };
  const sides = (s: ViewState): string[] => resolveChannels(PRESET, s.imageViews[KEY]).map((c) => `${c.left ? "L" : "-"}${c.right ? "R" : "-"}`);

  it("are both the author's tick at first, and each side changes alone with the divider up", () => {
    let s = setSplit(initialState("fp", "spatial"), KEY, true);
    expect(sides(s)).toEqual(["LR", "LR", "LR", "LR"]);
    s = tick(s, 0, "right", false);
    expect(sides(s)).toEqual(["L-", "LR", "LR", "LR"]);
    s = tick(s, 1, "left", false);
    expect(sides(s)).toEqual(["L-", "-R", "LR", "LR"]);
    s = tick(s, 0, "left", false);
    expect(sides(s)).toEqual(["--", "-R", "LR", "LR"]);
    expect(s.imageViews[KEY]?.channels["0"]).toEqual({ visible: false });
    s = tick(s, 0, "right", true);
    expect(sides(s)).toEqual(["-R", "-R", "LR", "LR"]);
    s = tick(s, 0, "left", true);
    expect(sides(s)).toEqual(["LR", "-R", "LR", "LR"]);
    expect(s.imageViews[KEY]?.channels["0"]).toEqual({ visible: true });
  });

  it("changes the side that was pressed and leaves the other as it was, whichever is on", () => {
    let s = setSplit(initialState("fp", "spatial"), KEY, true);
    s = tick(s, 0, "right", false);
    expect(sides(s)[0]).toBe("L-");
    s = tick(s, 0, "right", true);
    expect(sides(s)[0]).toBe("LR");
    s = tick(s, 1, "left", false);
    expect(sides(s)[1]).toBe("-R");
    s = tick(s, 1, "right", false);
    expect(sides(s)[1]).toBe("--");
    s = tick(s, 1, "left", true);
    expect(sides(s)[1]).toBe("L-");
    s = tick(s, 1, "left", false);
    s = tick(s, 1, "right", true);
    expect(sides(s)[1]).toBe("-R");
    s = tick(s, 1, "left", true);
    expect(sides(s)[1]).toBe("LR");
  });

  it("is one tick for the whole picture without the divider", () => {
    let s = initialState("fp", "spatial");
    s = tick(s, 2, "left", false);
    expect(sides(s)).toEqual(["LR", "LR", "--", "LR"]);
    expect(resolveChannels(PRESET, s.imageViews[KEY]).map((c) => c.visible)).toEqual([true, true, false, true]);
    s = tick(s, 2, "left", true);
    expect(sides(s)).toEqual(["LR", "LR", "LR", "LR"]);
    // the tick is written as the user's (a choice that happens to be the author's), not as a side
    expect(s.imageViews[KEY]?.channels["2"]).toEqual({ visible: true });
  });

  it("the divider coming down leaves only what was ticked on the left", () => {
    let s = setSplit(initialState("fp", "spatial"), KEY, true);
    s = tick(tick(s, 0, "left", false), 3, "right", false);
    s = setSplit(s, KEY, false);
    expect(resolveChannels(PRESET, s.imageViews[KEY]).map((c) => c.visible)).toEqual([false, true, true, true]);
    expect(layerChoices(IMAGE, s.imageViews[KEY]).channels.map((c) => [c.visible, c.side])).toEqual([[false, "both"], [true, "both"], [true, "both"], [true, "both"]]);
    expect(layerChoices(IMAGE, s.imageViews[KEY]).split).toBeUndefined();
  });
});

describe("a plane", () => {
  const pixelAt = (rgba: Uint8Array, x: number, y: number): number[] => Array.from(rgba.slice((y * RECT.width + x) * 4, (y * RECT.width + x) * 4 + 4));

  it("shows the tiles of its own Z and T: the pixels are what the fixture holds in that plane", () => {
    const base = only(2, 3);
    const inv = (x: number, y: number): [number, number] => {
      // the picture's pixel under a device pixel, for the fitted camera
      const k = Math.min(256 / 600, 192 / 400) * 0.9;
      return [Math.floor((x + 0.5 - 128) / k + 300), Math.floor((y + 0.5 - 96) / k + 200)];
    };
    for (const [z, t] of [[0, 0], [3, 1], [4, 2], [1, 0]] as const) {
      const s = setPlane(base, KEY, { z, t });
      const rgba = draw(s).rgba;
      for (const [x, y] of [[60, 40], [90, 70], [128, 96], [150, 100], [200, 150], [75, 120]] as const) {
        const [u, v] = inv(x, y);
        if (!(u >= 0 && u < 600 && v >= 0 && v < 400)) continue;
        const blue = f.pixel({ level: 0, z, t, channel: 2 }, u, v)[0] as number;
        const white = f.pixel({ level: 0, z, t, channel: 3 }, u, v)[0] as number;
        const k2 = level255(blue, 0, 60000);
        const k3 = level255(white, 0, 60000);
        const got = pixelAt(rgba, x, y);
        // channel 2 adds to blue, channel 3 (white) to all three; each byte stops at 255
        expect(got, `z ${z} t ${t} at ${x},${y}`).toEqual([Math.min(255, k3), Math.min(255, k3), Math.min(255, k2 + k3), 255]);
      }
    }
  });

  it("differs from the first plane, and the first plane is the same bytes again after the way there and back", () => {
    const base = only(2, 3);
    const first = draw(base).rgba;
    const z3 = draw(setPlane(base, KEY, { z: 3 })).rgba;
    const t1 = draw(setPlane(base, KEY, { t: 1 })).rgba;
    expect(z3).not.toEqual(first);
    expect(t1).not.toEqual(first);
    expect(draw(setPlane(setPlane(base, KEY, { z: 3, t: 2 }), KEY, { z: 0, t: 0 })).rgba).toEqual(first);
  });

  it("draws the same bytes after the state is written out and read back", () => {
    const s = setPlane(only(1, 2, 3), KEY, { z: 4, t: 2 });
    expect(draw(restoreState(serializeState(s))).rgba).toEqual(draw(s).rgba);
  });

  it("is the plane the layer names, and a plane the picture does not have is an error", () => {
    expect(layerChoices(IMAGE, undefined).plane).toEqual({ z: 0, t: 0 });
    expect(layerChoices(IMAGE, setPlane(initialState("fp", "spatial"), KEY, { z: 4, t: 2 }).imageViews[KEY]).plane).toEqual({ z: 4, t: 2 });
    expect(() => layerChoices(IMAGE, setPlane(initialState("fp", "spatial"), KEY, { z: 5 }).imageViews[KEY])).toThrow(/Z plane 6 and the picture has 5/);
  });
});

describe("the layer", () => {
  it("has the divider in level 0's pixels, only for a picture of channels", () => {
    const s = setSplitX(setSplit(initialState("fp", "spatial"), KEY, true), KEY, 0.25);
    expect(layerChoices(IMAGE, s.imageViews[KEY]).split).toEqual({ x: 150 });
    expect(layerChoices({ ...IMAGE, rgb: true }, s.imageViews[KEY]).split).toBeUndefined();
    expect(layerChoices(IMAGE, setSplit(s, KEY, false).imageViews[KEY]).split).toBeUndefined();
  });

  it("is as the author set it when the user chose nothing", () => {
    const c = layerChoices(IMAGE, undefined);
    expect(c.channels).toEqual(f.layer.channels);
    expect(c.split).toBeUndefined();
  });

  it("for the overview shows the left ticks, whole and not faded, with no divider", () => {
    let s = setChannels(initialState("fp", "spatial"), KEY, [0, 1, 2, 3], { visible: true });
    s = setChannel(s, KEY, 1, { side: "right" });
    s = setChannel(s, KEY, 2, { visible: false });
    s = setSplitX(setSplit(s, KEY, true), KEY, 0.4);
    const c = layerChoices(IMAGE, s.imageViews[KEY]);
    const main: TileLayer = { ...f.layer, channels: c.channels, plane: c.plane, opacity: 0.5, ...(c.split === undefined ? {} : { split: c.split }) };
    expect(main.split).toEqual({ x: 240 });
    const ov = overviewLayer(main);
    expect(ov.split).toBeUndefined();
    expect(ov.opacity).toBe(1);
    expect(ov.channels.map((ch) => ch.visible)).toEqual([true, false, false, true]);
    expect(ov.channels.every((ch) => ch.side === "both")).toBe(true);
    expect(ov.id).toBe(main.id);
    expect(ov.plane).toEqual(main.plane);
  });
});
