// VIV-14: the choices for the channels go through the view state and come out as the same picture. A state with choices
// is written out as text, read back, turned into the channels of a tile layer, and drawn by the reference (one device pixel
// at a time, `helpers/tile-reference.ts`): the two pictures are the same bytes. The choices that change the window, the
// colour, the tick and the colour scale each change the picture as they should (the rule of the window: a sample at or
// below `min` adds nothing, at or above `max` is full).
import { describe, expect, it } from "vitest";
import { resolveChannels } from "@cnx/derive";
import type { ChannelPreset } from "@cnx/derive";
import type { TileChannel, TileKey, TileLayer } from "@cnx/render";
import { imageViewKey, initialState, resetImageView, restoreState, serializeState, setChannel, setChannels } from "@cnx/state";
import type { ViewState } from "@cnx/state";
import { fourChannelU16 } from "./helpers/tile-fixture";
import { renderReference } from "./helpers/tile-reference";
import type { Affine } from "./helpers/tile-reference";

const f = fourChannelU16();
const KEY = imageViewKey("sec", "mx");
const PRESET: ChannelPreset[] = f.layer.channels.map((c) => ({ name: `C${c.index}`, color: c.color, visible: c.visible, min: c.min, max: c.max, colormap: c.colormap }));
const tiles = new Map<string, ReturnType<typeof f.tile>>();
const lookup = (k: TileKey) => {
  const id = `${k.level}/${k.x}/${k.y}/${k.z}/${k.t}/${k.channel}`;
  let t = tiles.get(id);
  if (t === undefined) tiles.set(id, (t = f.tile(k)));
  return t;
};

function pictureOf(s: ViewState, view: Affine = [1, 0, 0, 1, 0, 0]): Uint8Array {
  const channels: TileChannel[] = resolveChannels(PRESET, s.imageViews[KEY]).map((c) => ({ index: c.index, visible: c.visible, color: c.color, min: c.min, max: c.max, colormap: c.colormap, side: c.side }));
  const layer: TileLayer = { ...f.layer, channels };
  return renderReference(layer, lookup, { width: 256, height: 192, panelFromSpace: view });
}

const differs = (a: Uint8Array, b: Uint8Array): number => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0);

const CHOSEN = (): ViewState => {
  let s = initialState("fp", "spatial");
  s = setChannel(s, KEY, 1, { visible: false });
  s = setChannel(s, KEY, 0, { color: "#ff8800", window: [1500.5, 31000] });
  s = setChannel(s, KEY, 2, { window: [8000, 60000], colormap: "magma" });
  return setChannels(s, KEY, [3], { visible: false });
};

describe("a state with choices for the channels", () => {
  it("draws the same picture after it is written out and read back, at several views", () => {
    const s = CHOSEN();
    const back = restoreState(serializeState(s));
    expect(back).toEqual(s);
    for (const view of [[1, 0, 0, 1, 0, 0], [2, 0, 0, 2, -50, -30], [0.7, 0.2, -0.2, 0.7, 10, 20]] as Affine[]) {
      const a = pictureOf(s, view);
      const b = pictureOf(back, view);
      expect(b).toEqual(a);
      expect(a.some((v) => v !== 0)).toBe(true);
    }
  });

  it("is a different picture from the author's, and the author's again after every choice is reset", () => {
    const s = CHOSEN();
    const author = pictureOf(initialState("fp", "spatial"));
    expect(differs(pictureOf(s), author)).toBeGreaterThan(1000);
    expect(pictureOf(resetImageView(s, KEY))).toEqual(author);
  });
});

describe("what each choice does to the picture", () => {
  const base = (): ViewState => {
    // one channel on its own, channel 0 (a ramp along x, 100 per pixel), white, so that the red of a pixel is its level
    let s = initialState("fp", "spatial");
    s = setChannels(s, KEY, [1, 2, 3], { visible: false });
    return setChannel(s, KEY, 0, { visible: true, color: "#ffffff", window: [0, 60000] });
  };
  const redAt = (rgba: Uint8Array, x: number, y = 10): number => rgba[(y * 256 + x) * 4] as number;

  it("the window: below its low end adds nothing, above its high end is full", () => {
    const s = setChannel(base(), KEY, 0, { window: [10000, 20000] });
    const p = pictureOf(s);
    expect(redAt(p, 50)).toBe(0); // x * 100 = 5000
    expect(redAt(p, 100)).toBe(0); // 10000 is the low end
    expect(redAt(p, 150)).toBe(128); // 15000: halfway
    expect(redAt(p, 200)).toBe(255); // 20000 is the high end
    expect(redAt(p, 250)).toBe(255);
  });

  it("pulling the high end down to half the data's range makes what is above it full", () => {
    const wide = pictureOf(setChannel(base(), KEY, 0, { window: [0, 25500] }));
    const half = pictureOf(setChannel(base(), KEY, 0, { window: [0, 12750] }));
    expect(redAt(wide, 100)).toBe(Math.floor((10000 / 25500) * 255 + 0.5));
    expect(redAt(half, 130)).toBe(255);
    expect(redAt(half, 100)).toBe(Math.floor((10000 / 12750) * 255 + 0.5));
  });

  it("the colour: only the channel's own colour changes", () => {
    const p = pictureOf(setChannel(base(), KEY, 0, { color: "#00ff00" }));
    expect([p[(10 * 256 + 200) * 4], p[(10 * 256 + 200) * 4 + 1], p[(10 * 256 + 200) * 4 + 2]]).toEqual([0, 85, 0]);
  });

  it("the tick: a channel that is not ticked adds nothing, and none ticked leaves the picture clear", () => {
    const off = pictureOf(setChannel(base(), KEY, 0, { visible: false }));
    expect(off.every((v) => v === 0)).toBe(true);
  });

  it("the colour scale: replaces the colour, and the channel's colour no longer matters", () => {
    const a = pictureOf(setChannel(base(), KEY, 0, { colormap: "greys", color: "#ff0000" }));
    const b = pictureOf(setChannel(base(), KEY, 0, { colormap: "greys", color: "#0000ff" }));
    expect(a).toEqual(b);
    expect(redAt(a, 200)).toBe(85);
    const v = pictureOf(setChannel(base(), KEY, 0, { colormap: "viridis" }));
    expect([v[(10 * 256 + 5) * 4], v[(10 * 256 + 5) * 4 + 1], v[(10 * 256 + 5) * 4 + 2]]).not.toEqual([5, 5, 5]);
  });
});
