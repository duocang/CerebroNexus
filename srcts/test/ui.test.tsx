// @vitest-environment happy-dom
// W-11: each control takes props and calls callbacks, and works from the keyboard.
import { act } from "preact/test-utils";
import { render } from "preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Box, Card, ColorPicker, CompositionCard, compositionAt, compositionFolded, PopMenu, Dialog, Drawer, drawerOffset, Icon, IconSprite, Legend, MultiSelect, nextEnabled, NumberRange, PageHeader, PaneBar, SelectionStatus, ShareButton, ShareDialog, Section, Select, SettingsButton, Slider, Switch, typeAhead, VirtualTable, visibleRange } from "@cnx/ui";
import type { Option } from "@cnx/ui";

let host: HTMLElement | null = null;
afterEach(() => {
  if (host !== null) render(null, host);
  host?.remove();
  host = null;
});

function mount(vnode: preact.VNode): HTMLElement {
  host = document.createElement("div");
  document.body.append(host);
  act(() => render(vnode, host as HTMLElement));
  return host;
}
function again(vnode: preact.VNode): void {
  act(() => render(vnode, host as HTMLElement));
}
function key(el: Element, k: string, init: KeyboardEventInit = {}): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));
  });
}
function click(el: Element): void {
  act(() => {
    (el as HTMLElement).click();
  });
}
const q = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T => {
  const el = root.querySelector<T>(sel);
  if (el === null) throw new Error(`no element for ${sel}`);
  return el;
};

const OPTS: Option[] = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta", disabled: true },
  { value: "c", label: "Gamma" },
  { value: "d", label: "Delta", hint: "many" },
];

describe("Select", () => {
  it("steps over disabled options and types ahead", () => {
    expect(nextEnabled(OPTS, 0, 1)).toBe(2);
    expect(nextEnabled(OPTS, 0, -1)).toBe(0);
    expect(nextEnabled(OPTS, 3, 1)).toBe(3);
    expect(typeAhead(OPTS, 0, "d")).toBe(3);
    expect(typeAhead(OPTS, 0, "b")).toBe(-1);
  });

  it("opens, moves with the arrows, and chooses with Enter", () => {
    const onChange = vi.fn();
    const root = mount(<Select label="Colour by" options={OPTS} value="a" onChange={onChange} />);
    const button = q(root, "button");
    expect(button.textContent).toBe("Alpha");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(root.querySelector("[role=listbox]")).toBeNull();
    key(button, "ArrowDown");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const options = [...root.querySelectorAll("[role=option]")];
    expect(options).toHaveLength(4);
    expect(options[0]?.getAttribute("aria-selected")).toBe("true");
    key(button, "ArrowDown");
    // Beta is disabled: the next one is Gamma
    expect(button.getAttribute("aria-activedescendant")).toBe(options[2]?.id);
    key(button, "Enter");
    expect(onChange).toHaveBeenCalledWith("c");
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes on Escape without a change, and chooses by typing", () => {
    const onChange = vi.fn();
    const root = mount(<Select label="x" options={OPTS} value={null} onChange={onChange} placeholder="pick" />);
    const button = q(root, "button");
    expect(button.textContent).toBe("pick");
    key(button, "Enter");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    key(button, "Escape");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(onChange).not.toHaveBeenCalled();
    key(button, "d");
    key(button, "Enter");
    expect(onChange).toHaveBeenCalledWith("d");
  });

  it("does not choose a disabled option with the mouse", () => {
    const onChange = vi.fn();
    const root = mount(<Select label="x" options={OPTS} value="a" onChange={onChange} />);
    click(q(root, "button"));
    const beta = root.querySelectorAll("[role=option]")[1] as HTMLElement;
    expect(beta.getAttribute("aria-disabled")).toBe("true");
    act(() => {
      beta.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("MultiSelect", () => {
  it("adds and removes values, honours the maximum, and has All and None", () => {
    const onChange = vi.fn();
    const root = mount(<MultiSelect label="Genes" options={OPTS} values={["a"]} onChange={onChange} max={2} />);
    const boxes = [...root.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
    expect(boxes.map((b) => b.checked)).toEqual([true, false, false, false]);
    click(boxes[2] as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith(["a", "c"]);
    click(boxes[0] as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith([]);
    again(<MultiSelect label="Genes" options={OPTS} values={["a", "c"]} onChange={onChange} max={2} />);
    const full = [...root.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
    expect(full[3]?.disabled).toBe(true);
    expect(full[0]?.disabled).toBe(false);
    const [all, none] = [...root.querySelectorAll("button")];
    click(all as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith(["a", "c"]);
    click(none as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("moves the focus with the arrows", () => {
    const root = mount(<MultiSelect label="Genes" options={OPTS} values={[]} onChange={() => undefined} />);
    const boxes = [...root.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
    (boxes[0] as HTMLElement).focus();
    key(boxes[0] as HTMLElement, "ArrowDown");
    // the second option is disabled: the focus steps over it
    expect(document.activeElement).toBe(boxes[2]);
    key(boxes[2] as HTMLElement, "End");
    expect(document.activeElement).toBe(boxes[3]);
    expect(boxes.map((b) => b.tabIndex)).toEqual([-1, -1, -1, 0]);
    key(boxes[3] as HTMLElement, "Home");
    expect(document.activeElement).toBe(boxes[0]);
  });
});

describe("Slider", () => {
  it("sends the number, kept inside its ends, and writes it with the format", () => {
    const onChange = vi.fn();
    const root = mount(<Slider label="Opacity" min={0} max={1} step={0.1} value={0.5} onChange={onChange} format={(v) => `${Math.round(v * 100)} %`} />);
    const input = q<HTMLInputElement>(root, "input");
    expect(input.getAttribute("aria-valuetext")).toBe("50 %");
    expect(q(root, "output").textContent).toBe("50 %");
    expect(q(root, "label").getAttribute("for")).toBe(input.id);
    act(() => {
      input.value = "0.8";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onChange).toHaveBeenLastCalledWith(0.8);
  });
});

describe("NumberRange", () => {
  const change = (el: HTMLInputElement, text: string) =>
    act(() => {
      el.value = text;
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });

  it("shows the range of the column in an empty box, and a bound in a box that has one", () => {
    const el = mount(<NumberRange label="nUMI" low={3} high={90} min={null} max={20} onChange={() => undefined} />);
    const [from, to] = [...el.querySelectorAll<HTMLInputElement>("input")] as [HTMLInputElement, HTMLInputElement];
    expect(from.placeholder).toBe("3");
    expect(from.value).toBe("");
    expect(to.value).toBe("20");
    expect(from.getAttribute("aria-label")).toBe("nUMI from");
  });

  it("reports a number, and an empty box as no bound", () => {
    const seen: Array<{ min: number | null; max: number | null }> = [];
    const el = mount(<NumberRange label="x" low={null} high={null} min={1} max={5} onChange={(r) => seen.push(r)} />);
    const [from, to] = [...el.querySelectorAll<HTMLInputElement>("input")] as [HTMLInputElement, HTMLInputElement];
    change(from, "2.5");
    change(to, "");
    expect(seen).toEqual([
      { min: 2.5, max: 5 },
      { min: 1, max: null },
    ]);
  });
});

describe("ColorPicker", () => {
  const swatches = ["#e41a1c", "#377eb8", "#4daf4a"];

  it("picks a swatch, moves with the arrows and marks the current one", () => {
    const onChange = vi.fn();
    const root = mount(<ColorPicker label="Fill" value="#377eb8" swatches={swatches} onChange={onChange} />);
    const sw = [...root.querySelectorAll<HTMLButtonElement>(".cnx-swatch")];
    expect(sw.map((s) => s.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
    expect(sw.map((s) => s.tabIndex)).toEqual([-1, 0, -1]);
    (sw[1] as HTMLElement).focus();
    key(sw[1] as HTMLElement, "ArrowRight");
    expect(document.activeElement).toBe(sw[2]);
    key(sw[2] as HTMLElement, "ArrowRight");
    expect(document.activeElement).toBe(sw[0]);
    click(sw[2] as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith("#4daf4a");
  });

  it("sends only a complete hex code, in lower case", () => {
    const onChange = vi.fn();
    const root = mount(<ColorPicker label="Fill" value="#377eb8" swatches={swatches} onChange={onChange} />);
    const input = q<HTMLInputElement>(root, "input");
    const type = (t: string) =>
      act(() => {
        input.value = t;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    type("#12ab");
    expect(onChange).not.toHaveBeenCalled();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    type("#12ABcd");
    expect(onChange).toHaveBeenLastCalledWith("#12abcd");
    expect(input.getAttribute("aria-invalid")).toBe("false");
  });
});

describe("Legend", () => {
  it("toggles on a click, isolates on a double click, and shows counts", () => {
    const onToggle = vi.fn();
    const onIsolate = vi.fn();
    const items = [
      { label: "T cells", color: "#e41a1c", count: 12345, hidden: false },
      { label: "B cells", color: "#377eb8", count: 7, hidden: true },
    ];
    const root = mount(<Legend title="Cell type" items={items} onToggle={onToggle} onIsolate={onIsolate} />);
    const buttons = [...root.querySelectorAll("button")];
    expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    expect(buttons[0]?.textContent).toContain("(12,345)");
    expect(root.querySelector("h4")?.textContent).toBe("Cell type:");
    click(buttons[1] as HTMLElement);
    expect(onToggle).toHaveBeenLastCalledWith(1);
    act(() => {
      (buttons[0] as HTMLElement).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    expect(onIsolate).toHaveBeenLastCalledWith(0);
    key(buttons[1] as HTMLElement, "i");
    expect(onIsolate).toHaveBeenLastCalledWith(1);
  });
});

describe("Legend when long", () => {
  it("keeps three rows with a button that opens the rest, and writes no count for a single level", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ label: `L${i}`, color: "#000000", count: i, hidden: false }));
    const root = mount(<Legend title="Cluster" items={many} onToggle={() => undefined} onIsolate={() => undefined} />);
    const more = q(root, ".cnx-legend-more");
    expect(more.textContent).toBe("Show all 30");
    expect(q(root, "section").classList.contains("cnx-legend-open")).toBe(false);
    click(more);
    expect(more.textContent).toBe("Show less");
    expect(q(root, "section").classList.contains("cnx-legend-open")).toBe(true);
    const one = mount(<Legend title="Cluster" items={[many[0] as (typeof many)[number]]} onToggle={() => undefined} onIsolate={() => undefined} />);
    expect(one.querySelector(".cnx-legend-count")).toBeNull();
    expect(one.querySelector(".cnx-legend-more")).toBeNull();
  });
});

describe("Card", () => {
  it("folds its body away when it can", () => {
    const root = mount(
      <Card title="Filters" collapsible collapsed>
        <p>body</p>
      </Card>,
    );
    const button = q(root, "button");
    const body = q(root, "[id$=-body]");
    expect(body.hidden).toBe(true);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    click(button);
    expect(body.hidden).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(q(root, "section").getAttribute("aria-labelledby")).toBe(q(root, "h3").id);
  });
});

/** A window as wide as `width` for the media query of the drawer. */
function windowOf(width: number): void {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("max-width") ? width <= 900 : query.includes("min-width: 1400") && width >= 1400, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
}

describe("Drawer", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("draws nothing when closed, takes the focus when opened and gives it back", () => {
    windowOf(1400);
    const outer = document.createElement("button");
    document.body.append(outer);
    outer.focus();
    const onClose = vi.fn();
    const root = mount(<Drawer open={false} title="Settings" onClose={onClose} />);
    expect(root.querySelector("[role=dialog]")).toBeNull();
    again(
      <Drawer open title="Settings" onClose={onClose}>
        <input id="one" />
        <button id="two">ok</button>
      </Drawer>,
    );
    const dialog = q(root, "[role=dialog]");
    // a wide window leaves the page in use
    expect(dialog.getAttribute("aria-modal")).toBe("false");
    expect(root.querySelector(".cnx-drawer-scrim")).toBeNull();
    expect(dialog.getAttribute("aria-label")).toBe("Settings");
    expect(document.activeElement).toBe(dialog);
    key(dialog, "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
    again(<Drawer open={false} title="Settings" onClose={onClose} />);
    expect(document.activeElement).toBe(outer);
    outer.remove();
  });

  it("makes room for itself on a window of 1400 px and more, and only while it sits at the edge", () => {
    windowOf(1500);
    const root = mount(<Drawer open movable title="Settings" onClose={() => undefined} />);
    expect(document.documentElement.classList.contains("cnx-drawer-docked")).toBe(true);
    again(<Drawer open={false} movable title="Settings" onClose={() => undefined} />);
    expect(document.documentElement.classList.contains("cnx-drawer-docked")).toBe(false);
    windowOf(1200);
    mount(<Drawer open movable title="Settings" onClose={() => undefined} />);
    expect(document.documentElement.classList.contains("cnx-drawer-docked")).toBe(false);
    void root;
  });

  it("closes on Escape pressed anywhere on a wide window", () => {
    windowOf(1400);
    const onClose = vi.fn();
    mount(<Drawer open title="Settings" onClose={onClose} />);
    key(document.body, "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps Tab inside on a narrow window", () => {
    windowOf(600);
    const root = mount(
      <Drawer open title="Settings" onClose={() => undefined}>
        <input id="one" />
        <button id="two">ok</button>
      </Drawer>,
    );
    expect(q(root, "[role=dialog]").getAttribute("aria-modal")).toBe("true");
    const items = [...root.querySelectorAll<HTMLElement>("button, input")];
    const last = items[items.length - 1] as HTMLElement;
    last.focus();
    key(last, "Tab");
    expect(document.activeElement).toBe(items[0]);
    key(items[0] as HTMLElement, "Tab", { shiftKey: true });
    expect(document.activeElement).toBe(last);
  });
});

describe("Drawer, covered and moved", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    drawerOffset.value = 0;
  });

  it("covers the page on a narrow window, and a click there closes it", () => {
    windowOf(600);
    const onClose = vi.fn();
    const root = mount(<Drawer open title="Settings" onClose={onClose} />);
    click(q(root, ".cnx-drawer-scrim"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("moves sideways with the arrow keys, and stays where it was put for the next one", () => {
    windowOf(1400);
    Object.defineProperty(document.documentElement, "clientWidth", { value: 1400, configurable: true });
    drawerOffset.value = 0;
    const root = mount(<Drawer open title="Settings" movable onClose={() => undefined} />);
    const handle = q(root, "button.cnx-drawer-handle");
    expect(handle.getAttribute("aria-label")).toBe("Move the panel sideways");
    key(handle, "End");
    expect(drawerOffset.value).toBe(0);
    key(handle, "Home");
    // the room is the width of the window less the width of the drawer (none in the test: the whole width)
    expect(drawerOffset.value).toBe(1);
    key(handle, "ArrowRight");
    expect(drawerOffset.value).toBeLessThan(1);
    // another drawer of the same kind opens where this one was left
    const second = mount(<Drawer open title="Again" movable onClose={() => undefined} />);
    expect(q(second, "[role=dialog]").style.getPropertyValue("--cnx-drawer-right")).not.toBe("0px");
    // a drawer that cannot be moved has no handle
    const fixed = mount(<Drawer open title="Fixed" onClose={() => undefined} />);
    expect(fixed.querySelector(".cnx-drawer-handle")).toBeNull();
    expect(q(fixed, "[role=dialog]").style.getPropertyValue("--cnx-drawer-right")).toBe("0px");
  });
});

describe("CompositionCard (CP-08)", () => {
  const rows = [
    { label: "T", color: "#112233", count: 1234, percent: 61.7 },
    { label: "B", color: "#445566", count: 766, percent: 38.3 },
  ];
  afterEach(() => {
    compositionAt.value = null;
    compositionFolded.value = false;
  });

  it("says n / total, what the groups are of, and a bar with 'count · percent' for each group", () => {
    const root = mount(<CompositionCard rows={rows} selected={2000} total={50000} column="cell_type" />);
    expect(q(root, "h4").textContent).toBe("Composition");
    expect(q(root, ".cnx-compcard-count").textContent).toBe("2,000 / 50,000");
    expect(q(root, ".cnx-compcard-sub").textContent).toBe("Selected cells · by cell_type");
    expect(Array.from(root.querySelectorAll(".cnx-compcard-value"), (e) => e.textContent)).toEqual(["1,234 · 62%", "766 · 38%"]);
    expect(q(root, ".cnx-compcard-track > span").getAttribute("style")).toContain("61.7%");
  });
  it("folds to its title and opens again", () => {
    const root = mount(<CompositionCard rows={rows} selected={2000} total={50000} column={null} />);
    expect(q(root, ".cnx-compcard-sub").textContent).toBe("Selected cells");
    click(q(root, ".cnx-compcard-fold"));
    expect(root.querySelector("ul")).toBeNull();
    expect(q(root, ".cnx-compcard-fold").getAttribute("aria-expanded")).toBe("false");
    click(q(root, ".cnx-compcard-fold"));
    expect(root.querySelector("ul")).not.toBeNull();
  });
  it("moves with the arrow keys on its handle and keeps its place", () => {
    const root = mount(<CompositionCard rows={rows} selected={1} total={2} column="x" />);
    key(q(root, ".cnx-compcard-handle"), "ArrowRight");
    key(q(root, ".cnx-compcard-handle"), "ArrowDown");
    expect(compositionAt.value).toEqual({ x: 0, y: 0 });
    expect(q(root, ".cnx-compcard").getAttribute("style")).toContain("left: 0px");
  });
});

describe("PopMenu", () => {
  const menu = (): preact.VNode => <PopMenu trigger={(t) => <button type="button" aria-haspopup="true" aria-expanded={t.open} onClick={t.toggle}>Open</button>}>{(close) => <button type="button" class="item" onClick={close}>Item</button>}</PopMenu>;

  it("opens under its button, closes on a choice, on a press outside and on Escape that goes no further", () => {
    const root = mount(menu());
    const outer = vi.fn();
    document.addEventListener("keydown", outer);
    expect(root.querySelector(".cnx-popmenu-list")).toBeNull();
    click(q(root, "[aria-haspopup]"));
    expect(root.querySelector(".cnx-popmenu-list")).not.toBeNull();
    click(q(root, ".item"));
    expect(root.querySelector(".cnx-popmenu-list")).toBeNull();
    click(q(root, "[aria-haspopup]"));
    act(() => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(root.querySelector(".cnx-popmenu-list")).toBeNull();
    click(q(root, "[aria-haspopup]"));
    key(document.body, "Escape");
    expect(root.querySelector(".cnx-popmenu-list")).toBeNull();
    expect(outer).not.toHaveBeenCalled();
    document.removeEventListener("keydown", outer);
  });
});

describe("Section", () => {
  it("shows its text in a dialog when the info button is pressed, and the dialog closes", () => {
    const root = mount(
      <Section title="Data" info={"How many cells are drawn.\n\nA second paragraph."}>
        <p id="inside">x</p>
      </Section>,
    );
    const button = q(root, ".cnx-info-button");
    expect(button.textContent).toBe("info");
    expect(button.getAttribute("aria-label")).toBe("About Data");
    expect(root.querySelector("dialog")).toBeNull();
    click(button);
    const dialog = q(root, "dialog.cnx-dialog");
    expect(q(dialog, "h2").textContent).toBe("Data");
    expect([...dialog.querySelectorAll("p")].map((p) => p.textContent)).toEqual(["How many cells are drawn.", "A second paragraph."]);
    click(q(dialog, ".cnx-dialog-close"));
    expect(root.querySelector("dialog")).toBeNull();
    expect(q(root, "#inside")).not.toBeNull();
  });
});

describe("Dialog", () => {
  it("closes on Escape without the key reaching what is under it", () => {
    const onClose = vi.fn();
    const outer = vi.fn();
    const root = mount(
      <div onKeyDown={outer}>
        <Dialog open title="Hello" onClose={onClose}>
          <p>body</p>
        </Dialog>
      </div>,
    );
    key(q(root, "dialog"), "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
    again(<Dialog open={false} title="Hello" onClose={onClose} />);
    expect(document.querySelector("dialog")).toBeNull();
  });
});

describe("Switch", () => {
  it("reports the new state and shows its help in a bubble on a click of the i", () => {
    const onChange = vi.fn();
    const root = mount(<Switch label="Cell tooltips" checked={false} onChange={onChange} help="Shows a cell's details on hover." />);
    const input = q<HTMLInputElement>(root, "input[role=switch]");
    expect(q(root, "label").textContent).toBe("Cell tooltips");
    click(input);
    expect(onChange).toHaveBeenCalledWith(true);
    const info = q(root, ".cnx-switch-info");
    expect(info.getAttribute("aria-expanded")).toBe("false");
    click(info);
    expect(info.getAttribute("aria-expanded")).toBe("true");
    expect(q(root, ".cnx-switch-tip").textContent).toBe("Shows a cell's details on hover.");
    expect(input.getAttribute("aria-describedby")).toBe(q(root, ".cnx-switch-tip").id);
  });
});

describe("Box, PageHeader, SettingsButton, Icon", () => {
  it("folds a box, and gives it an info button that opens a dialog", () => {
    const root = mount(
      <Box title="Composition" info="About the box.">
        <p id="in">x</p>
      </Box>,
    );
    const tool = q(root, ".cnx-box-tool");
    expect(tool.getAttribute("aria-expanded")).toBe("true");
    click(tool);
    expect(tool.getAttribute("aria-expanded")).toBe("false");
    expect(q(root, "#in").parentElement?.hidden).toBe(true);
    click(q(root, ".cnx-info-button"));
    expect(q(root, "dialog h2").textContent).toBe("Composition");
  });

  it("writes the heading of a page with its subtitle and an Info button", () => {
    const root = mount(<PageHeader title="Groups" subtitle="Compare groups." info={{ title: "Groups", body: "Text." }} />);
    expect(q(root, "h1").textContent).toBe("Groups");
    expect(q(root, ".cnx-page-meta").textContent).toBe("Compare groups.");
    click(q(root, ".cnx-page-info"));
    expect(q(root, "dialog p").textContent).toBe("Text.");
  });

  it("has a Settings button that tells whether its drawer is open, and icons that draw only when they are known", () => {
    const onClick = vi.fn();
    const root = mount(<SettingsButton open={false} onClick={onClick} controls="drawer" />);
    const button = q(root, "button");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.textContent).toBe("Settings");
    click(button);
    expect(onClick).toHaveBeenCalled();
    const icons = mount(
      <div>
        <Icon name="tag" />
        <Icon name="no-such-icon" />
        <IconSprite />
      </div>,
    );
    expect(icons.querySelectorAll("svg.cnx-icon")).toHaveLength(1);
    expect(q(icons, "symbol#cnx-icon-tag path").getAttribute("d")).toBe(q(icons, "svg.cnx-icon path").getAttribute("d"));
  });
});

describe("VirtualTable", () => {
  const columns = [
    { key: "id", title: "Cell", width: 120 },
    { key: "n", title: "Genes", width: 80 },
  ];
  const cell = (r: number, c: number) => (c === 0 ? `AAAC-${r}` : String(r * 3));

  it("tells which rows to draw for a scroll position", () => {
    expect(visibleRange(0, 240, 24, 1000, 4)).toEqual([0, 14]);
    expect(visibleRange(2400, 240, 24, 1000, 4)).toEqual([96, 114]);
    expect(visibleRange(1e9, 240, 24, 1000, 4)[1]).toBe(1000);
    expect(visibleRange(-5, 240, 24, 3, 4)).toEqual([0, 3]);
  });

  it("draws a window of a million rows and follows the scroll", () => {
    const root = mount(<VirtualTable label="Selected cells" columns={columns} rowCount={1_000_000} cell={cell} height={240} />);
    const grid = q(root, "[role=grid]");
    expect(grid.getAttribute("aria-rowcount")).toBe("1000001");
    const drawn = () => root.querySelectorAll("[role=row].cnx-row").length;
    expect(drawn()).toBe(14);
    expect(q(root, ".cnx-row").textContent).toContain("AAAC-0");
    const body = q(root, ".cnx-body");
    act(() => {
      body.scrollTop = 24 * 500000;
      body.dispatchEvent(new Event("scroll", { bubbles: true }));
    });
    expect(drawn()).toBeLessThanOrEqual(18);
    expect(root.textContent).toContain("AAAC-500000");
    expect(root.textContent).not.toContain("AAAC-3 ");
  });

  it("moves the active row with the keys and scrolls it into view", () => {
    const seen: number[] = [];
    const root = mount(<VirtualTable label="t" columns={columns} rowCount={100} cell={cell} height={240} onActiveRow={(r) => seen.push(r)} />);
    const body = q(root, ".cnx-body");
    key(body, "ArrowDown");
    key(body, "ArrowDown");
    expect(seen).toEqual([1, 2]);
    key(body, "End");
    expect(seen[seen.length - 1]).toBe(99);
    expect(root.textContent).toContain("AAAC-99");
    expect(q(root, "[aria-selected=true]").textContent).toContain("AAAC-99");
    key(body, "Home");
    expect(seen[seen.length - 1]).toBe(0);
    key(body, "ArrowUp");
    expect(seen[seen.length - 1]).toBe(0);
    key(body, "PageDown");
    expect(seen[seen.length - 1]).toBe(9);
  });
});

describe("PaneBar, SelectionStatus and Share", () => {
  it("draws one icon button for each tool, skips a hidden one, and reports pressed", () => {
    const done: string[] = [];
    const root = mount(
      <PaneBar
        tools={[
          { icon: "vector-square", label: "Box select", pressed: true, onClick: () => done.push("box") },
          { icon: "eraser", label: "Clear selection", hidden: true, onClick: () => done.push("clear") },
          { icon: "download", label: "Download PNG", onClick: () => done.push("png") },
        ]}
      />,
    );
    const buttons = root.querySelectorAll("button");
    expect([...buttons].map((b) => b.getAttribute("aria-label"))).toEqual(["Box select", "Download PNG"]);
    expect(buttons[0]?.getAttribute("aria-pressed")).toBe("true");
    expect(buttons[0]?.querySelector("svg.cnx-icon")).not.toBeNull();
    click(buttons[1] as Element);
    expect(done).toEqual(["png"]);
  });

  it("says Selection workspace with no cells and Active cohort with the buttons for them", () => {
    const done: string[] = [];
    const root = mount(<SelectionStatus count={0} onFocus={() => done.push("focus")} onClear={() => done.push("clear")} />);
    expect(root.textContent).toContain("Selection workspace");
    expect(root.querySelector("button")).toBeNull();
    again(<SelectionStatus count={1234} total={50000} onFocus={() => done.push("focus")} onClear={() => done.push("clear")} />);
    expect(root.textContent).toContain("Active cohort");
    expect(root.textContent).toContain("Selected 1,234 / 50,000 cells");
    click(q(root, ".cnx-selection-focus"));
    click(q(root, ".cnx-selection-clear"));
    expect(done).toEqual(["focus", "clear"]);
  });

  it("opens the Share dialog with only the parts a page can do", () => {
    const done: string[] = [];
    const root = mount(
      <>
        <ShareButton onClick={() => done.push("open")} />
        <ShareDialog open onClose={() => done.push("close")} onPng={() => done.push("png")} />
      </>,
    );
    click(q(root, ".cnx-share-button"));
    expect(root.textContent).toContain("Download the current view as an image.");
    expect(root.textContent).not.toContain("View JSON");
    click([...root.querySelectorAll("button")].find((b) => b.textContent === "Download PNG") as Element);
    expect(done).toEqual(["open", "png"]);
  });
});
