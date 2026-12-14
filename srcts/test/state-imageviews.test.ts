// VIV-14: what the user chose for the channels of a tiled picture is part of the view state: the changes leave the
// state they were given alone, put a field back to the preset by removing it, and a saved view with the choices
// reads back the same (or says which field is wrong).
import { describe, expect, it } from "vitest";
import { CHANNEL_COLORMAPS, imageViewKey, initialState, resetChannel, resetImageView, restoreState, serializeState, setChannel, setChannels, StateError } from "@cnx/state";
import type { ViewState } from "@cnx/state";
import { COLORMAP_NAMES } from "@cnx/render";

const KEY = imageViewKey("sec1", "he");

function frozen<T>(x: T): T {
  if (x !== null && typeof x === "object" && !ArrayBuffer.isView(x)) {
    for (const v of Object.values(x)) frozen(v);
    Object.freeze(x);
  }
  return x;
}

describe("the choices for the channels of a picture", () => {
  it("name the picture by its section and its id, and the colour scales are the renderer's nine", () => {
    expect(KEY).toBe("sec1/he");
    expect([...CHANNEL_COLORMAPS]).toEqual([...COLORMAP_NAMES]);
  });

  it("start empty, and a change makes a new state without touching the old one", () => {
    const s0 = frozen(initialState("fp", "spatial"));
    expect(s0.imageViews).toEqual({});
    const s1 = setChannel(s0, KEY, 2, { visible: false, color: "#00ff7f" });
    expect(s1.imageViews[KEY]).toEqual({ channels: { "2": { visible: false, color: "#00ff7f" } } });
    expect(s0.imageViews).toEqual({});
    const s2 = setChannel(frozen(s1), KEY, 2, { window: [10, 400], colormap: "magma" });
    expect(s2.imageViews[KEY]?.channels["2"]).toEqual({ visible: false, color: "#00ff7f", window: [10, 400], colormap: "magma" });
    expect(s1.imageViews[KEY]?.channels["2"]).toEqual({ visible: false, color: "#00ff7f" });
  });

  it("share what they did not change, and a change that changes nothing gives the same object", () => {
    const s1 = setChannel(initialState("fp", "spatial"), KEY, 0, { visible: true });
    const s2 = setChannel(s1, KEY, 1, { visible: false });
    expect(s2.imageViews[KEY]?.channels["0"]).toBe(s1.imageViews[KEY]?.channels["0"]);
    expect(setChannel(s2, KEY, 1, { visible: false })).toBe(s2);
    expect(setChannel(s2, KEY, 5, { color: undefined })).toBe(s2);
    expect(setChannels(s2, KEY, [], { visible: true })).toBe(s2);
  });

  it("put a field back to the preset by removing it, and drop what has nothing left", () => {
    let s = setChannels(initialState("fp", "spatial"), KEY, [0, 1, 2], { visible: true, colormap: "greys", range: "full" });
    s = setChannel(s, KEY, 1, { colormap: null });
    expect(s.imageViews[KEY]?.channels["1"]?.colormap).toBeNull();
    s = setChannel(s, KEY, 1, { colormap: undefined });
    expect(s.imageViews[KEY]?.channels["1"]).toEqual({ visible: true, range: "full" });
    s = resetChannel(s, KEY, 1);
    expect(Object.keys(s.imageViews[KEY]?.channels ?? {})).toEqual(["0", "2"]);
    s = resetChannel(resetChannel(s, KEY, 0), KEY, 2);
    expect(s.imageViews).toEqual({});
    expect(resetImageView(s, KEY)).toBe(s);
    const t = setChannels(setChannel(s, "sec1/other", 0, { visible: false }), KEY, [0], { visible: false });
    expect(Object.keys(resetImageView(t, KEY).imageViews)).toEqual(["sec1/other"]);
  });

  it("refuse a channel that is not a number, a colour that is not one, a window that is not a window", () => {
    const s = initialState("fp", "spatial");
    expect(() => setChannel(s, KEY, -1, { visible: true })).toThrow(StateError);
    expect(() => setChannel(s, KEY, 1.5, { visible: true })).toThrow(/channel 1.5/);
    expect(() => setChannel(s, KEY, 0, { color: "red" })).toThrow(/color must be a colour like/);
    expect(() => setChannel(s, KEY, 0, { window: [5, 5] })).toThrow(/low end below its high end/);
    expect(() => setChannel(s, KEY, 0, { window: [0, NaN] })).toThrow(/two numbers/);
    expect(() => setChannel(s, KEY, 0, { colormap: "rainbow" as never })).toThrow(/colormap must be/);
    expect(() => setChannel(s, KEY, 0, { range: "wide" as never })).toThrow(/range must be/);
  });
});

describe("a saved view with the choices", () => {
  const withChoices = (): ViewState => {
    let s = initialState("fp", "spatial");
    s = setChannel(s, KEY, 0, { visible: true, color: "#ff8800", window: [120.5, 3000] });
    s = setChannel(s, KEY, 3, { visible: false, colormap: "viridis", range: "full" });
    s = setChannel(s, KEY, 4, { colormap: null });
    return setChannel(s, "sec2/he", 1, { visible: true });
  };

  it("reads back the same state", () => {
    const s = withChoices();
    expect(restoreState(serializeState(s))).toEqual(s);
    expect(JSON.parse(serializeState(s)).imageViews[KEY].channels["4"]).toEqual({ colormap: null });
  });

  it("says which field is wrong", () => {
    type Doc = { imageViews: Record<string, { channels: Record<string, Record<string, unknown>>; [k: string]: unknown }> } & Record<string, unknown>;
    const text = (change: (o: Doc) => void): (() => unknown) => () => {
      const o = JSON.parse(serializeState(withChoices())) as Doc;
      change(o);
      return restoreState(JSON.stringify(o));
    };
    expect(text((o) => void delete (o as Record<string, unknown>)["imageViews"])).toThrow(/imageViews must be an object/);
    expect(text((o) => (o.imageViews[KEY]!.channels["x"] = {}))).toThrow(/channels\.x is not a channel number/);
    expect(text((o) => (o.imageViews[KEY]!.channels["0"]!["color"] = "red"))).toThrow(/imageViews\.sec1\/he\.channels\.0.*colour/);
    expect(text((o) => (o.imageViews[KEY]!.channels["0"]!["window"] = [4, 2]))).toThrow(/window/);
    expect(text((o) => (o.imageViews[KEY]!.channels["0"]!["window"] = [4]))).toThrow(/window/);
    expect(text((o) => (o.imageViews[KEY]!.channels["0"]!["gain"] = 2))).toThrow(/gain is not a field of a channel/);
    expect(text((o) => (o.imageViews[KEY]!["zoom"] = 2))).toThrow(/zoom is not a field/);
    expect(text((o) => (o.imageViews[KEY]!.channels["3"]!["colormap"] = "rainbow"))).toThrow(/colormap/);
  });
});
