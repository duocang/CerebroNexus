// @vitest-environment happy-dom
// VP-05b: the parts the picture pages share: the colour bar, the head of a panel, the row of the Split by column in a
// legend, what the Share dialog takes from a page, and the icons the Viewer draws.
import { act } from "preact/test-utils";
import { render } from "preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ColourBar, colourBarText, gradientOf, ICON_PATHS, Legend, MiniRamp, PaneHead, ShareDialog } from "@cnx/ui";
import { createRenderer, canvas2dOnly, setCanvas2dOnly } from "@cnx/render";

let host: HTMLElement | null = null;
afterEach(() => {
  if (host !== null) render(null, host);
  host?.remove();
  host = null;
  setCanvas2dOnly(false);
});
function mount(vnode: preact.VNode): HTMLElement {
  host = document.createElement("div");
  document.body.append(host);
  act(() => render(vnode, host as HTMLElement));
  return host;
}
const RAMP = ["#440154", "#21918c", "#fde725"];

describe("ColourBar", () => {
  it("writes the low end, the gradient, the high end and what it is of, one decimal as the old Viewer does", () => {
    const el = mount(<ColourBar ramp={RAMP} min={0} max={5.234} label="KLK3 (log-normalised)" />);
    const spans = [...el.querySelectorAll(".cnx-colorbar > span")].map((s) => s.textContent);
    expect(spans).toEqual(["0.0", "", "5.2", "KLK3 (log-normalised)"]);
    expect((el.querySelector(".cnx-ramp") as HTMLElement).style.background).toContain("linear-gradient");
    expect(gradientOf(RAMP)).toBe("linear-gradient(to right, #440154, #21918c, #fde725)");
  });

  it("says expression when it is of nothing in particular", () => {
    const el = mount(<ColourBar ramp={RAMP} min={0} max={1} />);
    expect(el.querySelector(".cnx-cbar-note")?.textContent).toBe("expression");
  });

  it("puts ≤ and ≥ against the ends of a clipped range, without a space", () => {
    const el = mount(<ColourBar ramp={RAMP} min={0} max={8} clipped />);
    const ends = [...el.querySelectorAll(".cnx-colorbar > span")].map((s) => s.textContent);
    expect(ends[0]).toBe("≤0.0");
    expect(ends[2]).toBe("≥8.0");
    expect(el.querySelector(".cnx-colorbar")?.getAttribute("aria-label")).toBe("expression: colour scale ≤0.0 to ≥8.0");
  });

  it("gives a range under 1 two significant digits when asked (Linked views)", () => {
    expect(colourBarText(0.1234, 0, 0.5)).toBe("0.1");
    expect(colourBarText(0.1234, 0, 0.5, "significant")).toBe("0.12");
    expect(colourBarText(2.345, 0, 5, "significant")).toBe("2.3");
  });

  it("writes only the range, in words, for genes that share one", () => {
    const el = mount(<ColourBar ramp={RAMP} min={0} max={6.04} label="Shared expression range" shared />);
    expect(el.querySelector(".cnx-ramp")).toBeNull();
    expect(el.textContent).toBe("Shared expression range: 0.0–6.0");
  });

  it("has a small gradient for a panel of its own colour", () => {
    const el = mount(<MiniRamp ramp={RAMP} />);
    expect((el.querySelector(".cnx-mini-ramp") as HTMLElement).style.background).toContain("linear-gradient");
  });
});

describe("PaneHead", () => {
  it("writes the name, then the cells in a lighter type", () => {
    const el = mount(<PaneHead title="umap" count={6914} />);
    expect(el.querySelector(".cnx-pane-title")?.textContent).toBe("umap");
    expect(el.querySelector(".cnx-pane-count")?.textContent).toBe(" · 6,914 cells");
    expect(el.querySelector(".cnx-pane-enlarge")).toBeNull();
  });

  it("has a dot for a colour channel, a gradient for its own colour and a badge slot", () => {
    const el = mount(<PaneHead title="Red: CD3E" dot="#ff0000" ramp={RAMP} badge="focus" />);
    expect((el.querySelector(".cnx-dot") as HTMLElement).style.background).toBe("#ff0000");
    expect(el.querySelector(".cnx-mini-ramp")).not.toBeNull();
    expect(el.querySelector(".cnx-pane-badge")?.textContent).toBe("focus");
  });

  it("enlarges and restores with the button, which says which it is", () => {
    const toggle = vi.fn();
    const el = mount(<PaneHead title="a" enlarge={{ enlarged: false, onToggle: toggle }} />);
    const button = el.querySelector(".cnx-pane-enlarge") as HTMLElement;
    expect(button.textContent).toBe("Enlarge");
    expect(button.querySelector("svg")?.getAttribute("data-icon")).toBe("expand");
    act(() => button.click());
    expect(toggle).toHaveBeenCalledTimes(1);
    act(() => render(<PaneHead title="a" enlarge={{ enlarged: true, onToggle: toggle }} />, host as HTMLElement));
    expect(button.textContent).toBe("Restore");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.querySelector("svg")?.getAttribute("data-icon")).toBe("compress");
  });
});

describe("Legend with a Split by row", () => {
  const items = [{ label: "T", color: "#111111", count: 10, hidden: false }];
  const levels = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `g${i}`, color: "#222222" }));

  it("writes the column and its levels on a row of its own", () => {
    const el = mount(<Legend title="cell_type" items={items} groups={{ title: "tissue", items: levels(3) }} onToggle={() => undefined} onIsolate={() => undefined} />);
    expect(el.querySelector(".cnx-legend-groups h4")?.textContent).toBe("tissue:");
    expect([...el.querySelectorAll(".cnx-legend-group")].map((s) => s.textContent)).toEqual(["g0", "g1", "g2"]);
    expect(el.querySelector(".cnx-legend-groups .cnx-legend-count")).toBeNull();
  });

  it("stops at 24 levels and counts the rest", () => {
    const el = mount(<Legend title="cell_type" items={items} groups={{ title: "section", items: levels(30) }} onToggle={() => undefined} onIsolate={() => undefined} />);
    expect(el.querySelectorAll(".cnx-legend-group")).toHaveLength(24);
    expect(el.querySelector(".cnx-legend-groups .cnx-legend-count")?.textContent).toBe("+6 more");
  });

  it("has no row without a Split by column", () => {
    const el = mount(<Legend title="cell_type" items={items} onToggle={() => undefined} onIsolate={() => undefined} />);
    expect(el.querySelector(".cnx-legend-groups")).toBeNull();
  });
});

describe("ShareDialog", () => {
  it("writes what the page puts in it after its own two sections", () => {
    mount(<ShareDialog open onClose={() => undefined} onPng={() => undefined} onDownloadJson={() => undefined}><button type="button" id="copy-link">Copy link</button></ShareDialog>);
    const dialog = document.querySelector("dialog") as HTMLElement;
    const sections = [...dialog.querySelectorAll("section, #copy-link")].map((c) => c.getAttribute("aria-label") ?? c.id);
    expect(sections).toEqual(["Image", "View JSON", "copy-link"]);
  });
});

describe("the icons", () => {
  it("has the glyphs the pages used characters or nothing for", () => {
    for (const name of ["link", "compress", "table-cells-large", "triangle-exclamation", "download"]) expect(ICON_PATHS[name], name).toBeDefined();
  });
});

describe("the drawing code", () => {
  it("takes a 2D canvas when GPU acceleration is off, whatever the page asks for", () => {
    const canvas = document.createElement("canvas");
    const getContext = vi.fn((kind: string) => (kind === "2d" ? ({} as CanvasRenderingContext2D) : null));
    canvas.getContext = getContext as unknown as typeof canvas.getContext;
    setCanvas2dOnly(true);
    expect(canvas2dOnly()).toBe(true);
    const r = createRenderer(canvas);
    expect(r.device.backend).toBe("canvas2d");
    expect(getContext.mock.calls.map((c) => c[0])).toEqual(["2d"]);
  });

  it("asks for WebGL2 first when it is on, and a page can still force the 2D canvas", () => {
    const canvas = document.createElement("canvas");
    const getContext = vi.fn((kind: string) => (kind === "2d" ? ({} as CanvasRenderingContext2D) : null));
    canvas.getContext = getContext as unknown as typeof canvas.getContext;
    expect(createRenderer(canvas).device.backend).toBe("canvas2d");
    expect(getContext.mock.calls.map((c) => c[0])).toEqual(["webgl2", "2d"]);
    getContext.mockClear();
    createRenderer(canvas, { forceCanvas2d: true });
    expect(getContext.mock.calls.map((c) => c[0])).toEqual(["2d"]);
  });
});
