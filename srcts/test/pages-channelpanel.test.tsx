// @vitest-environment happy-dom
// VIV-14: the channel panel of a tiled picture as the reader meets it: a button that opens it, All and None and Reset, a
// row for each channel (tick, colour, histogram with the window, sliders, Auto, colour scale, range), the values under the
// pointer, and a list that makes only the rows in view (64 channels are a few rows).
import { act } from "preact/test-utils";
import { render } from "preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { channelStats, resolveChannels } from "@cnx/derive";
import type { ChannelPreset, ChannelStats } from "@cnx/derive";
import { initialState, setChannel } from "@cnx/state";
import type { ChannelPatch } from "@cnx/state";
import { ChannelPanel, LIST_HEIGHT, readoutText, ROW_HEIGHT } from "../src/pages/spatial/channelpanel";
import type { ChannelPanelProps } from "../src/pages/spatial/channelpanel";
import { ScaleBarView } from "../src/pages/spatial/channelhist";

let host: HTMLElement | null = null;
afterEach(() => {
  if (host !== null) render(null, host);
  host?.remove();
  host = null;
});

const preset = (n: number): ChannelPreset[] =>
  Array.from({ length: n }, (_, i) => ({ name: `Marker ${i}`, color: i % 2 === 0 ? "#00ff00" : "#ff0000", visible: i < 4, min: 100, max: 5000, colormap: null }));

const statsOf = (): ChannelStats => {
  const v = Uint16Array.from({ length: 256 }, (_, i) => (i < 100 ? 0 : 100 + i * 20));
  return channelStats({ width: 16, height: 16, tileW: 16, tileH: 16 }, "u16", () => ({ width: 16, height: 16, data: v })) as ChannelStats;
};

function mount(over: Partial<ChannelPanelProps> = {}): { calls: [readonly number[], ChannelPatch][]; props: ChannelPanelProps; root: HTMLElement } {
  const calls: [readonly number[], ChannelPatch][] = [];
  const props: ChannelPanelProps = {
    channels: resolveChannels(preset(5), undefined),
    dtype: "u16",
    statsOf: () => undefined,
    readout: null,
    onChange: (c, p) => void calls.push([c, p]),
    onReset: () => void calls.push([[], { visible: undefined }]),
    open: true,
    ...over,
  };
  host = document.createElement("div");
  document.body.append(host);
  act(() => render(<ChannelPanel {...props} />, host as HTMLElement));
  return { calls, props, root: host };
}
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
const input = (el: HTMLInputElement | HTMLSelectElement, value: string): void =>
  void act(() => {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });

describe("the panel", () => {
  it("is a button, closed until it is pressed, and tells the page when it opens and closes", () => {
    const onOpen = vi.fn();
    const { root } = mount({ open: false, onOpen });
    expect(qa(root, ".cnx-channels-panel")).toHaveLength(0);
    const toggle = button(root, "Channels");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    act(() => toggle.click());
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(qa(root, ".cnx-channels-panel")).toHaveLength(1);
    act(() => toggle.click());
    expect(onOpen.mock.calls).toEqual([[true], [false]]);
    expect(qa(root, ".cnx-channels-panel")).toHaveLength(0);
  });

  it("counts the channels and has All, None and Reset", () => {
    const { root, calls } = mount();
    expect(q(root, ".cnx-channels-title").textContent).toBe("5 channels");
    act(() => button(root, "All").click());
    act(() => button(root, "None").click());
    act(() => button(root, "Reset").click());
    expect(calls).toEqual([
      [[0, 1, 2, 3, 4], { visible: true }],
      [[0, 1, 2, 3, 4], { visible: false }],
      [[], { visible: undefined }],
    ]);
  });

  it("has a row for each channel: the tick follows the channel, the name and the colour are the channel's", () => {
    const { root } = mount();
    const rows = qa(root, ".cnx-channel-row");
    expect(rows).toHaveLength(5);
    expect(qa<HTMLInputElement>(root, ".cnx-channel-head input").map((b) => b.checked)).toEqual([true, true, true, true, false]);
    expect(qa(root, ".cnx-channel-name").map((n) => n.textContent)).toEqual(["Marker 0", "Marker 1", "Marker 2", "Marker 3", "Marker 4"]);
    expect(qa<HTMLInputElement>(root, ".cnx-channel-color").map((c) => c.value).slice(0, 2)).toEqual(["#00ff00", "#ff0000"]);
  });
});

describe("a row", () => {
  it("shows a channel with a tick, and a colour, and tells what the user changed", () => {
    const { root, calls } = mount();
    const row = qa(root, ".cnx-channel-row")[4] as HTMLElement;
    act(() => q<HTMLInputElement>(row, ".cnx-channel-head input").click());
    input(q<HTMLInputElement>(row, ".cnx-channel-color"), "#123456");
    expect(calls).toEqual([
      [[4], { visible: true }],
      [[4], { color: "#123456" }],
    ]);
  });

  it("moves the window with its two sliders and never lets the low end pass the high end", () => {
    const { root, calls } = mount();
    const [lo, hi] = qa<HTMLInputElement>(q(root, ".cnx-channel-sliders"), "input");
    expect([lo?.value, hi?.value]).toEqual(["100", "5000"]);
    expect([lo?.min, lo?.max]).toEqual(["0", "65535"]);
    input(lo as HTMLInputElement, "2000");
    input(lo as HTMLInputElement, "9000");
    input(hi as HTMLInputElement, "50");
    expect(calls.map((c) => c[1])).toEqual([{ window: [2000, 5000] }, { window: [4999, 5000] }, { window: [100, 101] }]);
    expect(q(root, ".cnx-channel-window").textContent).toBe("100–5000");
  });

  it("sets the window from the data with Auto, once the data is there", () => {
    const stats = statsOf();
    const first = mount();
    expect(button(first.root, "Auto").disabled).toBe(true);
    render(null, first.root);
    first.root.remove();
    const { root, calls } = mount({ statsOf: (c) => (c === 0 ? stats : undefined) });
    const autos = qa<HTMLButtonElement>(root, ".cnx-channel-auto");
    expect(autos.map((a) => a.disabled)).toEqual([false, true, true, true, true]);
    act(() => (autos[0] as HTMLButtonElement).click());
    expect(calls).toEqual([[[0], { window: stats.auto }]]);
    // with the data read, the sliders span the data (0 to 5200, the zeros of the picture count)
    const hi = qa<HTMLInputElement>(root, ".cnx-channel-sliders input")[1] as HTMLInputElement;
    expect([hi.min, hi.max]).toEqual(["0", "5200"]);
  });

  it("draws the histogram with the two ends of the window on it", () => {
    const { root } = mount({ statsOf: () => statsOf() });
    const svg = q(root, ".cnx-channel-hist");
    expect(qa(svg, "line")).toHaveLength(2);
    expect(q(svg, ".cnx-channel-bars").getAttribute("d")?.split("M").length).toBe(65);
    expect((q(svg, "line[data-edge=min]")).getAttribute("style")).toMatch(/stroke/);
    // the sliders' two ends are not drawn without the data
    const bare = mount();
    expect(qa(q(bare.root, ".cnx-channel-hist"), "path")).toHaveLength(0);
  });

  it("has a colour scale to choose, which stops the colour, and a range of the sliders to switch", () => {
    const channels = resolveChannels(preset(2), setChannel(initialState("fp", "p"), "a/b", 1, { colormap: "viridis", range: "full" }).imageViews["a/b"]);
    const { root, calls } = mount({ channels });
    const [first, second] = qa(root, ".cnx-channel-row");
    const map = q<HTMLSelectElement>(first as HTMLElement, ".cnx-channel-map");
    expect(qa(map, "option").map((o) => o.textContent)).toEqual(["Colour", "viridis", "magma", "inferno", "plasma", "hot", "jet", "bone", "copper", "greys"]);
    expect(map.value).toBe("");
    expect(q<HTMLInputElement>(first as HTMLElement, ".cnx-channel-color").disabled).toBe(false);
    expect(q<HTMLSelectElement>(second as HTMLElement, ".cnx-channel-map").value).toBe("viridis");
    expect(q<HTMLInputElement>(second as HTMLElement, ".cnx-channel-color").disabled).toBe(true);
    input(map, "jet");
    input(q<HTMLSelectElement>(second as HTMLElement, ".cnx-channel-map"), "");
    act(() => q(first as HTMLElement, ".cnx-channel-range").click());
    act(() => q(second as HTMLElement, ".cnx-channel-range").click());
    expect(calls).toEqual([
      [[0], { colormap: "jet" }],
      [[1], { colormap: null }],
      [[0], { range: "full" }],
      [[1], { range: "data" }],
    ]);
    expect(q(first as HTMLElement, ".cnx-channel-range").textContent).toBe("Range: data");
    expect(q(second as HTMLElement, ".cnx-channel-range").textContent).toBe("Range: full");
    expect(q<HTMLInputElement>(second as HTMLElement, ".cnx-channel-sliders input").max).toBe("65535");
  });
});

describe("the values under the pointer", () => {
  it("are written with the channel's name, an ellipsis for one that has not been read", () => {
    const channels = resolveChannels(preset(3), undefined);
    expect(readoutText(channels, null)).toBe("");
    expect(readoutText(channels, [{ channel: 0, value: 1234.56789 }, { channel: 2, value: null }, { channel: 9, value: 4 }])).toBe("Marker 0 1234.57  ·  Marker 2 …  ·  9 4");
    const { root } = mount({ channels, readout: [{ channel: 1, value: 42 }] });
    expect(q(root, ".cnx-channels-probe").textContent).toBe("Marker 1 42");
  });
});

describe("a picture of 64 channels", () => {
  it("makes only the rows in view, and the others when the list is scrolled to them", () => {
    const { root } = mount({ channels: resolveChannels(preset(64), undefined) });
    expect(q(root, ".cnx-channels-title").textContent).toBe("64 channels");
    const first = qa(root, ".cnx-channel-row");
    expect(first.length).toBeLessThanOrEqual(Math.ceil(LIST_HEIGHT / ROW_HEIGHT) + 4);
    expect(first.length).toBeGreaterThanOrEqual(Math.floor(LIST_HEIGHT / ROW_HEIGHT));
    expect(first[0]?.getAttribute("data-channel")).toBe("0");
    expect(q(root, ".cnx-channels-rows").style.height).toBe(`${64 * ROW_HEIGHT}px`);
    const list = q(root, ".cnx-channels-list");
    act(() => {
      list.scrollTop = 40 * ROW_HEIGHT;
      list.dispatchEvent(new Event("scroll"));
    });
    const later = qa(root, ".cnx-channel-row").map((r) => Number(r.getAttribute("data-channel")));
    expect(later[0]).toBeGreaterThanOrEqual(38);
    expect(later[later.length - 1]).toBeLessThanOrEqual(63);
    expect(later.length).toBeLessThanOrEqual(first.length + 2);
    expect(qa(root, ".cnx-channels-slot").map((s) => s.style.top)[0]).toBe(`${later[0]! * ROW_HEIGHT}px`);
  });

  it("is switched on and off by All and None in one change for all 64", () => {
    const { root, calls } = mount({ channels: resolveChannels(preset(64), undefined) });
    act(() => button(root, "None").click());
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toHaveLength(64);
    expect(calls[0]?.[1]).toEqual({ visible: false });
  });
});

describe("the scale bar", () => {
  it("is its label over a bar of the length given, and nothing without a scale", () => {
    host = document.createElement("div");
    document.body.append(host);
    act(() => render(<ScaleBarView bar={{ label: "200 µm", widthPx: 84 }} />, host as HTMLElement));
    expect(q(host, ".cnx-scale-bar span").textContent).toBe("200 µm");
    expect(q(host, ".cnx-scale-bar i").style.width).toBe("84px");
    act(() => render(<ScaleBarView bar={null} />, host as HTMLElement));
    expect(host.children).toHaveLength(0);
  });
});

describe("the panel joined to the page's state", () => {
  it("draws the preset, writes the user's changes into the view state, and draws again from it", async () => {
    const { signal } = await import("@preact/signals");
    const { ChannelControl } = await import("../src/pages/spatial/channelcontrol");
    const { ChannelReader, PointerReadout } = await import("../src/pages/spatial/channelstats");
    const { fourChannelU16 } = await import("./helpers/tile-fixture");
    const f = fourChannelU16();
    const state = signal(initialState("fp", "spatial"));
    const reader = new ChannelReader({ levels: f.layer.levels, dtype: "u16", decoded: () => Promise.resolve(null), has: () => false, changed: () => undefined });
    const readout = new PointerReadout(reader);
    const opened: boolean[] = [];
    host = document.createElement("div");
    document.body.append(host);
    act(() => render(<ChannelControl image={{ channels: preset(3), dtype: "u16", size_z: 1, size_t: 1, rgb: false, physical_size: null }} viewKey="sec/mx" state={state} reader={reader} readout={readout} open onOpen={(o) => void opened.push(o)} />, host as HTMLElement));
    expect(qa<HTMLInputElement>(host, ".cnx-channel-head input").map((b) => b.checked)).toEqual([true, true, true]);
    act(() => button(host as HTMLElement, "None").click());
    expect(state.value.imageViews["sec/mx"]?.channels).toEqual({ "0": { visible: false }, "1": { visible: false }, "2": { visible: false } });
    expect(qa<HTMLInputElement>(host, ".cnx-channel-head input").map((b) => b.checked)).toEqual([false, false, false]);
    act(() => button(host as HTMLElement, "Reset").click());
    expect(state.value.imageViews).toEqual({});
    expect(qa<HTMLInputElement>(host, ".cnx-channel-head input").map((b) => b.checked)).toEqual([true, true, true]);
    input(qa<HTMLSelectElement>(host, ".cnx-channel-map")[1] as HTMLSelectElement, "hot");
    expect(state.value.imageViews["sec/mx"]?.channels["1"]).toEqual({ colormap: "hot" });
    // the other pictures' choices are not touched
    state.value = { ...state.value, imageViews: { ...state.value.imageViews, "sec/other": { channels: { "0": { visible: false } } } } };
    act(() => button(host as HTMLElement, "Reset").click());
    expect(Object.keys(state.value.imageViews)).toEqual(["sec/other"]);
  });
});
