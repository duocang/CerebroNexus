// @vitest-environment happy-dom
// VIV-15: the controls of the Z/T, overview and split features as the reader meets them: the sliders and the Split and
// Overview buttons of the channel panel, the second tick on each channel while the divider is up, the divider's strip and
// the overview's box, which a pointer drags. Each only shows what it is given and says what the user did.
import { act } from "preact/test-utils";
import { render } from "preact";
import { signal } from "@preact/signals";
import { afterEach, describe, expect, it, vi } from "vitest";
import { overviewOf, pointerOnPicture, resolveChannels, splitFromPointer, splitLine } from "@cnx/derive";
import type { ChannelPreset, PicturePlace } from "@cnx/derive";
import { imageViewKey, initialState, setSplitX } from "@cnx/state";
import type { Camera2D } from "@cnx/state";
import { ChannelControl } from "../src/pages/spatial/channelcontrol";
import type { ControlImage } from "../src/pages/spatial/channelcontrol";
import { ChannelPanel } from "../src/pages/spatial/channelpanel";
import type { ChannelPanelProps } from "../src/pages/spatial/channelpanel";
import { ChannelReader, PointerReadout } from "../src/pages/spatial/channelstats";
import { Overview } from "../src/pages/spatial/overview";
import { PlaneSliders } from "../src/pages/spatial/planesliders";
import { SplitHandle } from "../src/pages/spatial/splithandle";

let host: HTMLElement | null = null;
afterEach(() => {
  if (host !== null) render(null, host);
  host?.remove();
  host = null;
});

const preset = (n: number): ChannelPreset[] => Array.from({ length: n }, (_, i) => ({ name: `Marker ${i}`, color: "#00ff00", visible: true, min: 100, max: 5000, colormap: null }));
const q = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T => {
  const el = root.querySelector<T>(sel);
  if (el === null) throw new Error(`no element for ${sel}`);
  return el;
};
const qa = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T[] => [...root.querySelectorAll<T>(sel)];
const button = (root: ParentNode, text: string): HTMLButtonElement => {
  const b = qa<HTMLButtonElement>(root, "button").find((x) => (x.textContent ?? "").trim() === text);
  if (b === undefined) throw new Error(`no button ${text}`);
  return b;
};
const mountInto = (node: preact.VNode): HTMLElement => {
  host = document.createElement("div");
  document.body.append(host);
  act(() => render(node, host as HTMLElement));
  return host;
};
const input = (el: HTMLInputElement, value: string): void =>
  void act(() => {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
/** A pointer event with the fields the handlers read (happy-dom's own constructor may leave them out). */
const pointer = (target: Element, type: string, x: number, y = 0, button = 0): void =>
  void act(() => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(e, { clientX: x, clientY: y, pointerId: 1, button });
    target.dispatchEvent(e);
  });
const boxAt = (el: Element, left: number, top: number, width: number, height: number): void => {
  el.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
};

describe("the Z and T sliders", () => {
  const sliders = [
    { axis: "z" as const, name: "Z" as const, size: 11, at: 4, text: "5 / 11 · 12 µm" },
    { axis: "t" as const, name: "T" as const, size: 3, at: 0, text: "1 / 3" },
  ];

  it("are a row for each, a slider from 1 to the number of planes, and the plane written beside it", () => {
    const root = mountInto(<PlaneSliders sliders={sliders} onChange={() => undefined} />);
    const rows = qa(root, ".cnx-channel-plane");
    expect(rows.map((r) => q(r, ".cnx-channel-plane-name").textContent)).toEqual(["Z", "T"]);
    expect(rows.map((r) => q(r, ".cnx-channel-plane-at").textContent)).toEqual(["5 / 11 · 12 µm", "1 / 3"]);
    const z = q<HTMLInputElement>(rows[0] as HTMLElement, "input");
    expect([z.min, z.max, z.step, z.value]).toEqual(["1", "11", "1", "5"]);
    expect(z.getAttribute("aria-label")).toBe("Z plane");
  });

  it("say which axis moved and to which plane, 0-based, kept inside the picture", () => {
    const calls: [string, number][] = [];
    const root = mountInto(<PlaneSliders sliders={sliders} onChange={(a, at) => void calls.push([a, at])} />);
    const [z, t] = qa<HTMLInputElement>(root, "input");
    input(z as HTMLInputElement, "1");
    input(z as HTMLInputElement, "11");
    input(t as HTMLInputElement, "2");
    input(z as HTMLInputElement, "40");
    expect(calls).toEqual([["z", 0], ["z", 10], ["t", 1], ["z", 10]]);
  });
});

describe("the channel panel with the new controls", () => {
  function mount(over: Partial<ChannelPanelProps> = {}): { calls: [readonly number[], unknown][]; root: HTMLElement } {
    const calls: [readonly number[], unknown][] = [];
    const root = mountInto(
      <ChannelPanel channels={resolveChannels(preset(3), undefined)} dtype="u16" statsOf={() => undefined} readout={null} onChange={(c, p) => void calls.push([c, p])} onReset={() => undefined} open {...over} />,
    );
    return { calls, root };
  }

  it("has no Split or Overview button, and no sliders, unless the page gives them", () => {
    const { root } = mount();
    expect(qa(root, ".cnx-channels-toggle, .cnx-channels-bar button").map((b) => b.textContent)).toEqual(["Channels", "All", "None", "Reset"]);
    expect(qa(root, ".cnx-channel-stack")).toHaveLength(0);
    expect(qa(root, ".cnx-channel-right")).toHaveLength(0);
  });

  it("has Split next to All and None, pressed while the divider is up, and says what the user wants", () => {
    const onSplit = vi.fn();
    const { root } = mount({ onSplit, split: false });
    expect(qa(root, ".cnx-channels-bar button").map((b) => b.textContent)).toEqual(["All", "None", "Split", "Reset"]);
    const split = button(root, "Split");
    expect(split.getAttribute("aria-pressed")).toBe("false");
    act(() => split.click());
    expect(onSplit).toHaveBeenCalledWith(true);
    act(() => render(null, root));
    const again = mount({ onSplit, split: true });
    expect(button(again.root, "Split").getAttribute("aria-pressed")).toBe("true");
    act(() => button(again.root, "Split").click());
    expect(onSplit).toHaveBeenLastCalledWith(false);
  });

  it("has Overview, pressed unless the user put it away", () => {
    const onOverview = vi.fn();
    const a = mount({ onOverview, overview: true });
    expect(button(a.root, "Overview").getAttribute("aria-pressed")).toBe("true");
    act(() => button(a.root, "Overview").click());
    expect(onOverview).toHaveBeenLastCalledWith(false);
    act(() => render(null, a.root));
    const b = mount({ onOverview, overview: false });
    expect(button(b.root, "Overview").getAttribute("aria-pressed")).toBe("false");
    act(() => button(b.root, "Overview").click());
    expect(onOverview).toHaveBeenLastCalledWith(true);
  });

  it("puts the sliders between the bar and the values under the pointer", () => {
    const onPlane = vi.fn();
    const { root } = mount({ sliders: [{ axis: "z", name: "Z", size: 5, at: 1, text: "2 / 5 · 3 µm" }], onPlane });
    const panel = q(root, ".cnx-channels-panel");
    expect([...panel.children].map((c) => c.className)).toEqual(["cnx-channels-bar", "cnx-channel-stack", "cnx-channels-probe", "cnx-channels-list"]);
    input(q<HTMLInputElement>(root, ".cnx-channel-plane input"), "4");
    expect(onPlane).toHaveBeenCalledWith("z", 3);
  });

  it("gives each channel a second tick for the right of the divider while it is up, and each tick changes its own side", () => {
    const channels = resolveChannels(preset(3), undefined);
    const a = mount({ channels, split: true, onSplit: () => undefined });
    const ticks = qa<HTMLInputElement>(a.root, ".cnx-channel-head input");
    expect(ticks).toHaveLength(6);
    expect(qa(a.root, ".cnx-channel-right")).toHaveLength(3);
    // the right tick of the first channel off: it stays on the left
    act(() => (qa<HTMLInputElement>(a.root, ".cnx-channel-right")[0] as HTMLInputElement).click());
    expect(a.calls.at(-1)).toEqual([[0], { visible: true, side: "left" }]);
    // the left tick of the second off: the right is all that is left
    act(() => (qa<HTMLInputElement>(a.root, ".cnx-channel-head input:not(.cnx-channel-right)")[1] as HTMLInputElement).click());
    expect(a.calls.at(-1)).toEqual([[1], { visible: true, side: "right" }]);
  });

  it("All and None put every channel on both sides, or take it off both", () => {
    const { root, calls } = mount({ split: true, onSplit: () => undefined });
    act(() => button(root, "All").click());
    act(() => button(root, "None").click());
    expect(calls).toEqual([
      [[0, 1, 2], { visible: true, side: undefined }],
      [[0, 1, 2], { visible: false, side: undefined }],
    ]);
  });
});

describe("the panel joined to the state", () => {
  const IMAGE: ControlImage = { channels: preset(3), dtype: "u16", size_z: 11, size_t: 3, rgb: false, physical_size: { z: 3, unit: "µm" } };
  const KEY = imageViewKey("sec", "mx");
  function rig(image: ControlImage = IMAGE) {
    const state = signal(initialState("fp", "spatial"));
    const reader = new ChannelReader({ levels: [{ width: 16, height: 16, tileW: 16, tileH: 16 }], dtype: "u16", decoded: () => Promise.resolve(null), has: () => false, changed: () => undefined });
    const root = mountInto(<ChannelControl image={image} viewKey={KEY} state={state} reader={reader} readout={new PointerReadout(reader)} open />);
    return { state, root };
  }

  it("moves the Z slider into the state, and shows the depth of the plane", () => {
    const { state, root } = rig();
    expect(qa(root, ".cnx-channel-plane-at").map((n) => n.textContent)).toEqual(["1 / 11 · 0 µm", "1 / 3"]);
    input(qa<HTMLInputElement>(root, ".cnx-channel-plane input")[0] as HTMLInputElement, "5");
    expect(state.value.imageViews[KEY]).toEqual({ channels: {}, z: 4 });
    expect(qa(root, ".cnx-channel-plane-at")[0]?.textContent).toBe("5 / 11 · 12 µm");
    input(qa<HTMLInputElement>(root, ".cnx-channel-plane input")[1] as HTMLInputElement, "3");
    expect(state.value.imageViews[KEY]).toEqual({ channels: {}, z: 4, t: 2 });
    // back to the first plane leaves nothing in the state
    input(qa<HTMLInputElement>(root, ".cnx-channel-plane input")[0] as HTMLInputElement, "1");
    input(qa<HTMLInputElement>(root, ".cnx-channel-plane input")[1] as HTMLInputElement, "1");
    expect(state.value.imageViews).toEqual({});
  });

  it("puts the divider up and down, ticks the sides, and Reset takes the channels back but not the plane or the divider", () => {
    const { state, root } = rig();
    act(() => button(root, "Split").click());
    expect(state.value.imageViews[KEY]?.split).toEqual({ on: true, x: 0.5 });
    expect(qa(root, ".cnx-channel-right")).toHaveLength(3);
    act(() => (qa<HTMLInputElement>(root, ".cnx-channel-right")[2] as HTMLInputElement).click());
    expect(state.value.imageViews[KEY]?.channels["2"]).toEqual({ visible: true, side: "left" });
    input(qa<HTMLInputElement>(root, ".cnx-channel-plane input")[0] as HTMLInputElement, "2");
    act(() => button(root, "Reset").click());
    expect(state.value.imageViews[KEY]).toEqual({ channels: {}, z: 1, split: { on: true, x: 0.5 } });
    act(() => button(root, "Split").click());
    expect(state.value.imageViews[KEY]).toEqual({ channels: {}, z: 1 });
    expect(qa(root, ".cnx-channel-right")).toHaveLength(0);
  });

  it("puts the overview away and brings it back", () => {
    const { state, root } = rig();
    act(() => button(root, "Overview").click());
    expect(state.value.imageViews[KEY]).toEqual({ channels: {}, overview: false });
    expect(button(root, "Overview").getAttribute("aria-pressed")).toBe("false");
    act(() => button(root, "Overview").click());
    expect(state.value.imageViews).toEqual({});
  });

  it("has no Split and no sliders for a colour picture, and no sliders for a single plane", () => {
    const rgb = rig({ ...IMAGE, rgb: true });
    expect(qa(rgb.root, "button").map((b) => b.textContent)).not.toContain("Split");
    expect(qa(rgb.root, ".cnx-channel-stack")).toHaveLength(0);
    act(() => render(null, rgb.root));
    const flat = rig({ ...IMAGE, size_z: 1, size_t: 1 });
    expect(qa(flat.root, ".cnx-channel-stack")).toHaveLength(0);
    expect(qa(flat.root, "button").map((b) => b.textContent)).toContain("Split");
  });

  it("draws a state that names a plane the picture lacks as an error, not as another plane", () => {
    const state = signal(initialState("fp", "spatial"));
    state.value = { ...state.value, imageViews: { [KEY]: { channels: {}, z: 40 } } };
    const reader = new ChannelReader({ levels: [{ width: 16, height: 16, tileW: 16, tileH: 16 }], dtype: "u16", decoded: () => Promise.resolve(null), has: () => false, changed: () => undefined });
    const readout = new PointerReadout(reader);
    expect(() => mountInto(<ChannelControl image={IMAGE} viewKey={KEY} state={state} reader={reader} readout={readout} open />)).toThrow(/Z plane 41 and the picture has 11/);
  });
});

describe("the divider's strip", () => {
  const BOUNDS = [[0, 600], [0, 400]] as const;
  const camera: Camera2D = { kind: "2d", cx: 300, cy: 200, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false };
  const place: PicturePlace = { matrix: [1, 0, 0, 1, 0, 0], width: 600, height: 400, camera, bounds: BOUNDS, rect: { width: 256, height: 192 }, yDown: true };

  it("is nothing without a divider, and otherwise a strip as wide as the grip, round the line, from the top to the bottom", () => {
    const root = mountInto(<SplitHandle line={null} onDrag={() => undefined} />);
    expect(root.children).toHaveLength(0);
    const line = splitLine(place, 0.25);
    act(() => render(<SplitHandle line={line} onDrag={() => undefined} />, root));
    const strip = q(root, ".cnx-split");
    expect(parseFloat(strip.style.left)).toBeCloseTo(line.x - 9, 9);
    expect(strip.style.height).toBe("192px");
    expect(q(strip, "svg line").getAttribute("x1")).toBe("9");
    expect(q(strip, "svg circle").getAttribute("cy")).toBe(String(line.y));
    expect(q(strip, "svg circle").getAttribute("r")).toBe("9");
  });

  it("reports where the pointer is in the panel while it is dragged, without a jump when it takes hold off the middle of the line", () => {
    const drags: number[] = [];
    const panel = document.createElement("div");
    document.body.append(panel);
    boxAt(panel, 100, 0, 256, 192);
    host = panel;
    const line = splitLine(place, 0.5);
    act(() => render(<SplitHandle line={line} onDrag={(px) => void drags.push(px)} />, panel));
    const strip = q(panel, ".cnx-split");
    // the pointer takes hold 4 pixels right of the line (the panel starts at 100 on the screen)
    pointer(strip, "pointerdown", 100 + line.x + 4);
    pointer(strip, "pointermove", 100 + line.x + 4 + 30);
    pointer(strip, "pointermove", 100 + line.x + 4 - 20);
    pointer(strip, "pointerup", 100 + line.x);
    pointer(strip, "pointermove", 100 + line.x + 90);
    expect(drags.map((d) => +d.toFixed(6))).toEqual([+(line.x + 30).toFixed(6), +(line.x - 20).toFixed(6)]);
  });

  it("is moved by a drag to the share the pointer is at (the page's own conversion)", () => {
    const key = imageViewKey("a", "b");
    let s = setSplitX(initialState("fp", "spatial"), key, 0.5);
    const panel = document.createElement("div");
    document.body.append(panel);
    boxAt(panel, 0, 0, 256, 192);
    host = panel;
    const redraw = (): void => {
      const share = s.imageViews[key]?.split?.x ?? 0.5;
      act(() => render(<SplitHandle line={splitLine(place, share)} onDrag={(px) => void (s = setSplitX(s, key, splitFromPointer(place, px) as number))} />, panel));
    };
    redraw();
    const start = splitLine(place, 0.5).x;
    const strip = q(panel, ".cnx-split");
    pointer(strip, "pointerdown", start);
    const target = splitLine(place, 0.3).x;
    pointer(strip, "pointermove", target);
    expect(s.imageViews[key]?.split?.x).toBeCloseTo(0.3, 9);
    redraw();
    expect(parseFloat(q(panel, ".cnx-split").style.left)).toBeCloseTo(target - 9, 9);
  });

  it("shows a stationary line with an explanation when the image middle row runs vertically", () => {
    const panel = document.createElement("div");
    document.body.append(panel);
    host = panel;
    const drags: number[] = [];
    act(() => render(<SplitHandle locked line={splitLine(place, 0.5)} onDrag={(px) => void drags.push(px)} />, panel));
    const strip = q(panel, ".cnx-split");
    expect(strip.getAttribute("aria-disabled")).toBe("true");
    expect(strip.getAttribute("title")).toContain("Rotate");
    expect(strip.querySelector("circle")).toBeNull();
    expect(strip.querySelector("line")).not.toBeNull();
    pointer(strip, "pointerdown", 128);
    pointer(strip, "pointermove", 145);
    expect(drags).toEqual([]);
  });

  it("ignores a button that is not the main one", () => {
    const drags: number[] = [];
    const panel = document.createElement("div");
    document.body.append(panel);
    boxAt(panel, 0, 0, 256, 192);
    host = panel;
    act(() => render(<SplitHandle line={splitLine(place, 0.5)} onDrag={(px) => void drags.push(px)} />, panel));
    const strip = q(panel, ".cnx-split");
    pointer(strip, "pointerdown", 128, 50, 2);
    pointer(strip, "pointermove", 150);
    expect(drags).toEqual([]);
  });
});

describe("the overview's box", () => {
  const BOUNDS = [[0, 600], [0, 400]] as const;
  const rect = { width: 256, height: 192 };
  const zoomed: Camera2D = { kind: "2d", cx: 450, cy: 100, zoom: 4, rotation_degrees: 0, flip_x: false, flip_y: false };
  const placeFor = (camera: Camera2D): PicturePlace => ({ matrix: [1, 0, 0, 1, 0, 0], width: 600, height: 400, camera, bounds: BOUNDS, rect, yDown: true });

  it("has the overview's size, and a frame as a polygon with four corners over a halo", () => {
    const p = placeFor(zoomed);
    const ov = overviewOf(p) as NonNullable<ReturnType<typeof overviewOf>>;
    const root = mountInto(<Overview place={p} overview={ov} onCamera={() => undefined} />);
    const box = q(root, ".cnx-overview");
    expect([box.style.width, box.style.height]).toEqual(["132px", "88px"]);
    expect(qa(root, "polygon").map((n) => n.getAttribute("class"))).toEqual(["cnx-overview-halo", "cnx-overview-frame"]);
    for (const poly of qa(root, "polygon")) expect((poly.getAttribute("points") ?? "").split(" ")).toHaveLength(4);
  });

  it("puts the view where a click lands, and follows a drag, until the pointer is let go", () => {
    let p = placeFor(zoomed);
    const ov = overviewOf(p) as NonNullable<ReturnType<typeof overviewOf>>;
    const cameras: Camera2D[] = [];
    const root = mountInto(<Overview place={p} overview={ov} onCamera={(c) => void cameras.push(c)} />);
    const box = q(root, ".cnx-overview");
    boxAt(box, 500, 300, 132, 88);
    // the lower left of the overview, a few pixels in
    pointer(box, "pointerdown", 500 + 6, 300 + 82);
    expect(cameras).toHaveLength(1);
    p = placeFor(cameras[0] as Camera2D);
    const at = pointerOnPicture(p, 128, 96) as { u: number; v: number };
    expect(at.u).toBeLessThan(0.1);
    expect(at.v).toBeGreaterThan(0.9);
    // dragged to the upper right
    pointer(box, "pointermove", 500 + 120, 300 + 10);
    expect(cameras).toHaveLength(2);
    const there = pointerOnPicture(placeFor(cameras[1] as Camera2D), 128, 96) as { u: number; v: number };
    expect(there.u).toBeGreaterThan(0.9);
    expect(there.v).toBeLessThan(0.1);
    pointer(box, "pointerup", 500 + 120, 300 + 10);
    pointer(box, "pointermove", 500 + 60, 300 + 40);
    expect(cameras).toHaveLength(2);
  });

  it("keeps the clicks to itself, so that the panel under it does not select or zoom", () => {
    const p = placeFor(zoomed);
    const ov = overviewOf(p) as NonNullable<ReturnType<typeof overviewOf>>;
    const outer = vi.fn();
    const root = mountInto(
      <div onMouseDown={outer} onClick={outer} onDblClick={outer} onPointerDown={outer}>
        <Overview place={p} overview={ov} onCamera={() => undefined} />
      </div>,
    );
    const box = q(root, ".cnx-overview");
    boxAt(box, 0, 0, 132, 88);
    pointer(box, "pointerdown", 10, 10);
    for (const type of ["mousedown", "click", "dblclick"]) act(() => void box.dispatchEvent(new Event(type, { bubbles: true })));
    expect(outer).not.toHaveBeenCalled();
  });

  it("does nothing when the box has no size on the screen yet", () => {
    const p = placeFor(zoomed);
    const ov = overviewOf(p) as NonNullable<ReturnType<typeof overviewOf>>;
    const onCamera = vi.fn();
    const root = mountInto(<Overview place={p} overview={ov} onCamera={onCamera} />);
    pointer(q(root, ".cnx-overview"), "pointerdown", 10, 10);
    expect(onCamera).not.toHaveBeenCalled();
  });
});
