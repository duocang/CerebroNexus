// VIV-15: the Z plane, the time point, the overview and the divider of a picture are part of the view state, next to its
// channels: the changes leave the state they were given alone, the defaults are not kept, and a saved view with them reads
// back the same (or says which field is wrong).
import { describe, expect, it } from "vitest";
import { clampSplit, imageViewKey, initialState, resetChannels, resetImageView, restoreState, serializeState, setChannel, setOverview, setPlane, setSplit, setSplitX, SPLIT_MAX, SPLIT_MIN, StateError } from "@cnx/state";
import type { ViewState } from "@cnx/state";

const KEY = imageViewKey("sec1", "he");

function frozen<T>(x: T): T {
  if (x !== null && typeof x === "object") {
    for (const v of Object.values(x)) frozen(v);
    Object.freeze(x);
  }
  return x;
}

const round = (s: ViewState): ViewState => restoreState(serializeState(s));

describe("the plane", () => {
  it("is not kept at the first plane, and a change leaves the state it was given alone", () => {
    const s0 = frozen(initialState("fp", "spatial"));
    expect(setPlane(s0, KEY, { z: 0, t: 0 })).toBe(s0);
    const s1 = setPlane(s0, KEY, { z: 4 });
    expect(s1.imageViews[KEY]).toEqual({ channels: {}, z: 4 });
    expect(s0.imageViews).toEqual({});
    const s2 = setPlane(frozen(s1), KEY, { t: 2 });
    expect(s2.imageViews[KEY]).toEqual({ channels: {}, z: 4, t: 2 });
    expect(setPlane(s2, KEY, { z: 4, t: 2 })).toBe(s2);
    expect(setPlane(s2, KEY, {})).toBe(s2);
    // back to the first plane: the field goes, and the picture with it when nothing else is left
    expect(setPlane(setPlane(s2, KEY, { z: 0 }), KEY, { t: 0 }).imageViews).toEqual({});
  });

  it("is a whole number from 0 up", () => {
    const s = initialState("fp", "spatial");
    for (const bad of [-1, 1.5, Number.NaN, Infinity]) expect(() => setPlane(s, KEY, { z: bad })).toThrow(StateError);
    expect(() => setPlane(s, KEY, { t: -2 })).toThrow(/not a plane number/);
  });

  it("goes with the channels, which a plane change leaves as they are", () => {
    let s = setChannel(initialState("fp", "spatial"), KEY, 1, { visible: false });
    const channels = s.imageViews[KEY]?.channels;
    s = setPlane(s, KEY, { z: 3 });
    expect(s.imageViews[KEY]?.channels).toBe(channels);
    s = setChannel(s, KEY, 1, { visible: undefined });
    expect(s.imageViews[KEY]).toEqual({ channels: {}, z: 3 });
  });
});

describe("the overview", () => {
  it("is shown unless the user put it away, and is not kept when shown", () => {
    const s0 = initialState("fp", "spatial");
    expect(setOverview(s0, KEY, true)).toBe(s0);
    const hidden = setOverview(s0, KEY, false);
    expect(hidden.imageViews[KEY]).toEqual({ channels: {}, overview: false });
    expect(setOverview(hidden, KEY, false)).toBe(hidden);
    expect(setOverview(hidden, KEY, true).imageViews).toEqual({});
  });
});

describe("the divider", () => {
  it("comes up in the middle, goes down, and comes back where it was left", () => {
    const s0 = frozen(initialState("fp", "spatial"));
    expect(setSplit(s0, KEY, false)).toBe(s0);
    const up = setSplit(s0, KEY, true);
    expect(up.imageViews[KEY]?.split).toEqual({ on: true, x: 0.5 });
    expect(setSplit(up, KEY, true)).toBe(up);
    const moved = setSplitX(frozen(up), KEY, 0.3);
    expect(moved.imageViews[KEY]?.split).toEqual({ on: true, x: 0.3 });
    const down = setSplit(moved, KEY, false);
    expect(down.imageViews[KEY]?.split).toEqual({ on: false, x: 0.3 });
    expect(setSplit(down, KEY, true).imageViews[KEY]?.split).toEqual({ on: true, x: 0.3 });
    // a divider that went down in the middle leaves nothing behind
    expect(setSplit(up, KEY, false).imageViews).toEqual({});
  });

  it("is kept between 0.01 and 0.99 of the width, and is a number", () => {
    const up = setSplit(initialState("fp", "spatial"), KEY, true);
    expect(setSplitX(up, KEY, -4).imageViews[KEY]?.split?.x).toBe(SPLIT_MIN);
    expect(setSplitX(up, KEY, 7).imageViews[KEY]?.split?.x).toBe(SPLIT_MAX);
    expect(clampSplit(0.42)).toBe(0.42);
    expect(() => setSplitX(up, KEY, Number.NaN)).toThrow(StateError);
    expect(setSplitX(up, KEY, 0.5)).toBe(up);
  });

  it("puts a channel on a side without touching the other channels", () => {
    let s = setChannel(initialState("fp", "spatial"), KEY, 0, { side: "left" });
    s = setChannel(s, KEY, 2, { visible: true, side: "right" });
    expect(s.imageViews[KEY]?.channels).toEqual({ "0": { side: "left" }, "2": { visible: true, side: "right" } });
    expect(() => setChannel(s, KEY, 1, { side: "up" as unknown as "left" })).toThrow(/side must be/);
  });
});

describe("Reset on the channel panel", () => {
  it("puts the channels back to the author's and leaves the plane, the overview and the divider", () => {
    let s = setChannel(initialState("fp", "spatial"), KEY, 3, { visible: false, side: "left" });
    s = setSplit(setOverview(setPlane(s, KEY, { z: 2, t: 1 }), KEY, false), KEY, true);
    const after = resetChannels(s, KEY);
    expect(after.imageViews[KEY]).toEqual({ channels: {}, z: 2, t: 1, overview: false, split: { on: true, x: 0.5 } });
    expect(resetChannels(after, KEY)).toBe(after);
    expect(resetChannels(initialState("fp", "spatial"), KEY).imageViews).toEqual({});
    // a picture with only channels is gone
    expect(resetChannels(setChannel(initialState("fp", "spatial"), KEY, 0, { visible: false }), KEY).imageViews).toEqual({});
    // the whole picture's reset takes the rest too
    expect(resetImageView(s, KEY).imageViews).toEqual({});
  });
});

describe("a saved view with them", () => {
  const FULL = (): ViewState => {
    let s = setChannel(initialState("fp", "spatial"), KEY, 1, { visible: true, color: "#00ff7f", side: "right", window: [10, 400] });
    s = setPlane(s, KEY, { z: 4, t: 2 });
    s = setOverview(s, KEY, false);
    return setSplitX(setSplit(s, KEY, true), KEY, 0.3125);
  };

  it("reads back to the same state", () => {
    const s = FULL();
    expect(round(s)).toEqual(s);
    expect(round(round(s))).toEqual(s);
    const down = setSplit(s, KEY, false);
    expect(round(down)).toEqual(down);
    expect(down.imageViews[KEY]?.split).toEqual({ on: false, x: 0.3125 });
  });

  const withImage = (view: unknown): string => {
    const s = initialState("fp", "spatial");
    return JSON.stringify({ ...s, imageViews: { [KEY]: view } });
  };
  const says = (view: unknown): string => {
    try {
      restoreState(withImage(view));
    } catch (e) {
      return (e as Error).message;
    }
    return "";
  };

  it("says which field is wrong", () => {
    expect(says({ channels: {}, z: -1 })).toMatch(/imageViews\.sec1\/he\.z must be a whole number from 0 up/);
    expect(says({ channels: {}, t: 1.5 })).toMatch(/imageViews\.sec1\/he\.t must be a whole number/);
    expect(says({ channels: {}, overview: "no" })).toMatch(/imageViews\.sec1\/he\.overview must be true or false/);
    expect(says({ channels: {}, split: { on: true } })).toMatch(/\.split\.x must be a number from 0\.01 to 0\.99/);
    expect(says({ channels: {}, split: { on: true, x: 1 } })).toMatch(/\.split\.x must be a number/);
    expect(says({ channels: {}, split: { on: 1, x: 0.5 } })).toMatch(/\.split\.on must be true or false/);
    expect(says({ channels: {}, split: { on: true, x: 0.5, y: 1 } })).toMatch(/\.split\.y is not a field of a split/);
    expect(says({ channels: { "0": { side: "middle" } } })).toMatch(/channels\.0.*side must be/);
    expect(says({ channels: {}, outline: true })).toMatch(/imageViews\.sec1\/he\.outline is not a field of a picture's view/);
    expect(says({ channels: {}, z: 2, split: { on: false, x: 0.2 } })).toBe("");
  });
});
