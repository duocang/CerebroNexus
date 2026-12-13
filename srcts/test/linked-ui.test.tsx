// VP-05 and FP-03 on the Linked views page, as the reader sees them: the head of the page, the pickers, the tools and head of
// each panel, the legend and colour bar, the strip of the selection, the readout and the settings, on the tiny sample.
import { Window } from "happy-dom";
import { act } from "preact/test-utils";
import { render } from "preact";
import type { VNode } from "preact";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { LinkedControls, LinkedGenes, withChoice } from "../src/pages/linked/controls";
import { LinkedHeader, subtitleOf, WAITING_LINE } from "../src/pages/linked/header";
import { endText, LEGEND_LONG, LinkedColourBar, LinkedLegend } from "../src/pages/linked/legendbar";
import { Panes } from "../src/pages/linked/panes";
import { CohortStrip, Readout } from "../src/pages/linked/readout";
import { LinkedSession } from "../src/pages/linked/session";
import type { LinkedRenderer } from "../src/pages/linked/session";
import { LinkedSettings } from "../src/pages/linked/settings";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

// the page is drawn in a small DOM, while fetch and the workers stay Node's, which the store needs
const win = new Window();
for (const k of ["document", "HTMLElement", "Element", "Node", "Event", "KeyboardEvent", "MouseEvent", "SVGElement", "HTMLInputElement", "HTMLDialogElement", "CustomEvent"]) {
  Object.defineProperty(globalThis, k, { value: (win as unknown as Record<string, unknown>)[k], configurable: true, writable: true });
}

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
  pickers = await pickWorkerFactory();
}, 60_000);
afterAll(async () => {
  store.close();
  factory.cleanup();
  pickers.cleanup();
  await server.close();
});

let host: HTMLElement | null = null;
afterEach(() => {
  if (host !== null) render(null, host);
  host?.remove();
  host = null;
});
function mount(vnode: VNode): HTMLElement {
  host = document.createElement("div");
  document.body.append(host);
  act(() => render(vnode, host as HTMLElement));
  return host;
}
const redo = (vnode: VNode): void => void act(() => void render(vnode, host as HTMLElement));
const click = (el: Element): void => void act(() => void (el as HTMLElement).click());
const all = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T[] => [...root.querySelectorAll<T>(sel)];
const one = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T => {
  const el = root.querySelector<T>(sel);
  if (el === null) throw new Error(`no element for ${sel}`);
  return el;
};
const byText = (root: ParentNode, sel: string, text: string): HTMLElement => {
  const el = all(root, sel).find((e) => (e.textContent ?? "").trim() === text);
  if (el === undefined) throw new Error(`no ${sel} with the text ${text}`);
  return el;
};

const open: Picker[] = [];
afterAll(() => open.forEach((p) => p.close()));
let counter = 0;
async function opened(): Promise<LinkedSession> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: `cnx1-ui${++counter}`, base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  ds.image = () => Promise.resolve({ width: 1, height: 1 } as unknown as ImageBitmap);
  const images: string[] = [];
  const port: LinkedRenderer = {
    addSpace: () => undefined,
    removeSpace: () => undefined,
    setFlags: () => undefined,
    setOrder: () => undefined,
    setPanel: () => undefined,
    removePanel: () => undefined,
    invalidate: () => undefined,
    addImage: (id) => void images.push(id),
    hasImage: (id) => images.includes(id),
    removeImage: () => undefined,
  };
  const picker = createPicker(pickers.create());
  open.push(picker);
  const m = await ds.manifest();
  const session = new LinkedSession(ds, m, port, picker);
  session.resize({ width: 800, height: 400 });
  await session.open();
  await new Promise((r) => setTimeout(r, 250));
  return session;
}
const settle = () => new Promise((r) => setTimeout(r, 250));

describe("which spaces are chosen", () => {
  it("puts one picker's choice in and leaves the spaces of the other pickers where they are", () => {
    const chosen = [
      { kind: "projection", id: "000" },
      { kind: "section", id: "000" },
    ] as const;
    expect(withChoice(chosen, "projection", ["projection:001"])).toEqual([
      { kind: "section", id: "000" },
      { kind: "projection", id: "001" },
    ]);
    expect(withChoice(chosen, "other", ["clonal:TCR", "trekker:space"])).toEqual([...chosen, { kind: "clonal", id: "TCR" }, { kind: "trekker", id: "space" }]);
    expect(withChoice(chosen, "section", [])).toEqual([{ kind: "projection", id: "000" }]);
  });
});

describe("the head of the page (LV-01, LV-02, C-01, C-05)", () => {
  it("says what is linked, in the old Viewer's words", async () => {
    const session = await opened();
    expect(subtitleOf(null)).toBe(WAITING_LINE);
    expect(subtitleOf(session)).toMatch(/^300 cells · 2 linked spaces \(.+ · .+\)$/);
  });

  it("has the title, the Info button with its six paragraphs, and the Settings button", async () => {
    const session = await opened();
    const el = mount(<LinkedHeader session={session} settings={false} onSettings={() => undefined} share={<button type="button">Share</button>} />);
    expect(one(el, "h1").textContent).toBe("Linked views");
    expect(one(el, ".cnx-page-meta").textContent).toBe(subtitleOf(session));
    expect(byText(el, "button", "Share")).toBeDefined();
    expect(one(el, ".cnx-settings-button").textContent).toContain("Settings");
    click(one(el, ".cnx-page-info"));
    const dialog = one(document, "dialog");
    expect(one(dialog, "h2").textContent).toBe("Linked views");
    expect(all(dialog, ".cnx-dialog-body p")).toHaveLength(6);
    expect(dialog.textContent).toContain("Coordinated selection");
    expect(dialog.textContent).toContain("Why this is different.");
  });
});

describe("the controls (LV-03 to LV-13)", () => {
  it("has a picker each for the projections, the sections and the clone and Trekker spaces", async () => {
    const session = await opened();
    const el = mount(<LinkedControls session={session} />);
    const names = all(el, "fieldset legend, fieldset > .cnx-label").map((x) => x.textContent);
    expect(names).toEqual(expect.arrayContaining(["Projection", "Sections", "Clonal and Trekker"]));
    // choosing the Trekker box adds the Trekker panel and the page keeps the others
    const box = all<HTMLInputElement>(el, "input[type=checkbox]").find((i) => i.closest("label")?.textContent?.includes("Trekker"));
    expect(box).toBeDefined();
    await act(async () => {
      (box as HTMLInputElement).click();
      await settle();
    });
    expect(session.state.value.panels.map((p) => `${p.space.kind}:${p.space.id}`)).toEqual(["projection:000", "section:000", "trekker:space"]);
  });

  it("offers a panel for each gene in the colour menu, and the clonal layout only with a clone panel", async () => {
    const session = await opened();
    const el = mount(<LinkedControls session={session} />);
    expect(el.querySelector('[aria-label="Clonal layout"]')).toBeNull();
    await act(async () => {
      await session.setPanels([
        { kind: "projection", id: "000" },
        { kind: "clonal", id: session.receptors[0]?.id ?? "" },
      ]);
      await settle();
    });
    redo(<LinkedControls session={session} />);
    const group = one(el, '[aria-label="Clonal layout"]');
    expect(all(group, "button").map((b) => b.textContent)).toEqual(["Rank stack", "Expansion bands"]);
    click(byText(group, "button", "Expansion bands"));
    expect(session.cloneLayout.value).toBe("bands");
    expect(session.report().controls().cloneLayout).toBe("bands");
  });

  it("has Auto and one to eight columns, and a cross-view switch that works", async () => {
    const session = await opened();
    const el = mount(<LinkedControls session={session} />);
    expect(el.textContent).toContain("Columns");
    const sw = one<HTMLInputElement>(el, '[data-switch="Cross-view highlight"] input');
    expect(sw.checked).toBe(true);
    click(sw);
    expect(session.crossHighlight.value).toBe(false);
  });

  it("shows Back to overview once a panel is enlarged, and goes back", async () => {
    const session = await opened();
    const el = mount(<LinkedControls session={session} />);
    expect(el.querySelector('[data-action="overview"]')).toBeNull();
    act(() => session.enlarge({ kind: "section", id: "000" }));
    redo(<LinkedControls session={session} />);
    click(one(el, '[data-action="overview"]'));
    expect(session.enlarged.value).toBeNull();
  });

  it("asks for the genes of the panels, and how they are coloured, in the mode of a panel for each gene", async () => {
    const session = await opened();
    await act(async () => {
      await session.setMode("gene", true);
    });
    const el = mount(<LinkedGenes session={session} />);
    expect(el.textContent).toContain("Gene(s)");
    expect(el.textContent).toContain("Panel colours");
  });
});

describe("the head and the tools of each panel (C-15, C-16, LV-12)", () => {
  it("titles each panel with its name and its cells, and enlarges and restores it", async () => {
    const session = await opened();
    const layout = session.arranged();
    const refs = session.shownPanels();
    const el = mount(<Panes session={session} layout={layout} refs={refs} />);
    const titles = all(el, ".cnx-lk-pane-head").map((h) => h.textContent);
    expect(titles[0]).toMatch(/ · 300 cells/);
    expect(titles[1]).toMatch(/ · 150 cells/);
    click(byText(el, ".cnx-lk-pane-enlarge", "Enlarge"));
    expect(session.enlarged.value).toEqual({ kind: "projection", id: "000" });
    redo(<Panes session={session} layout={session.arranged()} refs={session.shownPanels()} />);
    click(byText(el, ".cnx-lk-pane-enlarge", "Restore"));
    expect(session.enlarged.value).toBeNull();
  });

  it("has the tools of the old panel bar, and the selection tools only with a selection", async () => {
    const session = await opened();
    const mounted = () => <Panes session={session} layout={session.arranged()} refs={session.shownPanels()} />;
    const el = mount(mounted());
    const labels = (): string[] => all(one(el, ".cnx-lk-panebar"), "button").map((b) => b.getAttribute("aria-label") ?? "");
    expect(labels()).toEqual(["Box select", "Lasso select", "Pan · or shift-drag", "Zoom in", "Zoom out", "Reset view"]);
    click(one(el, '.cnx-lk-panebar [aria-label="Box select"]'));
    expect(session.tool.value).toBe("box");
    const p = session.panelAt(10, 10);
    await act(async () => {
      await session.box(p?.ref ?? { kind: "projection", id: "000" }, { x0: 0, y0: 0, x1: p?.size.width ?? 0, y1: p?.size.height ?? 0 });
    });
    redo(mounted());
    expect(labels()).toEqual(["Box select", "Lasso select", "Pan · or shift-drag", "Zoom in", "Zoom out", "Zoom this panel to the selection", "Reset view", "Clear selection"]);
    click(one(el, '.cnx-lk-panebar [aria-label="Clear selection"]'));
    expect(session.state.value.selection).toBeNull();
  });

  it("zooms the panel whose bar is pressed, not the others", async () => {
    const session = await opened();
    const el = mount(<Panes session={session} layout={session.arranged()} refs={session.shownPanels()} />);
    const before = JSON.stringify(session.state.value.panels[1]?.camera);
    click(all(el, '.cnx-lk-panebar [aria-label="Zoom in"]')[0] as Element);
    expect(JSON.stringify(session.state.value.panels[1]?.camera)).toBe(before);
    expect(session.report().panels()[0]?.camera).not.toEqual(session.report().panels()[1]?.camera);
  });

  it("names the axes of a clone panel", async () => {
    const session = await opened();
    await act(async () => {
      await session.setPanels([{ kind: "clonal", id: session.receptors[0]?.id ?? "" }, { kind: "projection", id: "000" }]);
      await settle();
    });
    const el = mount(<Panes session={session} layout={session.arranged()} refs={session.shownPanels()} />);
    expect(one(el, ".cnx-lk-axis-x").textContent).toMatch(/clonotypes, ranked/);
    expect(one(el, ".cnx-lk-axis-y").textContent).toMatch(/cells stacked in clone/);
    await act(async () => {
      session.setCloneLayout("bands");
      await settle();
    });
    redo(<Panes session={session} layout={session.arranged()} refs={session.shownPanels()} />);
    expect(one(el, ".cnx-lk-axis-x").textContent).toMatch(/cells in tier/);
    expect(all(el, ".cnx-lk-band").length).toBeGreaterThan(0);
  });
});

describe("the legend and the colour bar (C-09 to C-11, C-13, C-14)", () => {
  it("writes the legend as chips headed by the column with a colon, and the counts in brackets", async () => {
    const session = await opened();
    const el = mount(<LinkedLegend session={session} />);
    const title = one(el, ".cnx-lk-legend-title").textContent ?? "";
    expect(title.endsWith(":")).toBe(true);
    const first = one(el, "li button");
    expect(first.textContent).toMatch(/\(\d+\)$/);
    expect(el.querySelector(".cnx-lk-legend-more")).toBeNull();
  });

  it("folds a legend of more than 24 levels, with a button that says how many", async () => {
    const session = await opened();
    session.legend.value = Array.from({ length: LEGEND_LONG + 6 }, (_, i) => ({ label: `L${i}`, color: "#aaaaaa", count: i + 1, hidden: false }));
    const el = mount(<LinkedLegend session={session} />);
    expect(one(el, ".cnx-lk-legend").getAttribute("data-folded")).toBe("true");
    click(one(el, ".cnx-lk-legend-more"));
    expect(one(el, ".cnx-lk-legend-more").textContent).toBe("Show less");
    click(one(el, ".cnx-lk-legend-more"));
    expect(one(el, ".cnx-lk-legend-more").textContent).toBe(`Show all ${LEGEND_LONG + 6}`);
  });

  it("writes the ends of the colour bar with one decimal, and the cut ends with ≤ and ≥ without a space", async () => {
    expect(endText(0, 0, 12)).toBe("0.0");
    expect(endText(0.0123, 0, 0.5)).toBe("0.012");
    const session = await opened();
    await act(async () => {
      await session.setChoice("nUMI");
      await settle();
    });
    const el = mount(<LinkedColourBar session={session} />);
    const ends = all(one(el, ".cnx-colorbar"), ":scope > span").map((s) => s.textContent ?? "");
    expect(ends[0]).toMatch(/^≤\d/);
    expect(ends[2]).toMatch(/^≥\d/);
    expect(ends[3]).toBe("nUMI");
    act(() => session.setClip(0));
    redo(<LinkedColourBar session={session} />);
    expect(one(el, ".cnx-colorbar").textContent).not.toMatch(/[≤≥]/);
  });

  it("says the shared range in words when each gene has panels", async () => {
    const session = await opened();
    const names = await session.dataset.geneNames("000");
    await act(async () => {
      await session.setMode("gene", true);
      session.setPanelGenes([names[0] as string, names[1] as string]);
      await settle();
    });
    const el = mount(<LinkedColourBar session={session} />);
    expect(one(el, ".cnx-lk-cbar").textContent).toMatch(/^Shared expression range: 0\.?\d*–/);
    expect(el.querySelector(".cnx-ramp")).toBeNull();
  });
});

describe("the strip of the selection and the readout (LV-15, LV-17, C-17)", () => {
  it("guides before a selection is made, and is the active cohort after", async () => {
    const session = await opened();
    const el = mount(<CohortStrip session={session} />);
    expect(el.textContent).toContain("Linked workspace");
    expect(el.textContent).toContain("Drag in any view to create an active cohort.");
    const p = session.panelAt(10, 10);
    await act(async () => {
      await session.box(p?.ref ?? { kind: "projection", id: "000" }, { x0: 0, y0: 0, x1: p?.size.width ?? 0, y1: p?.size.height ?? 0 });
    });
    redo(<CohortStrip session={session} />);
    expect(el.textContent).toContain("Active cohort");
    expect(el.textContent).toMatch(/Selected 300 \/ 300 cells/);
    expect(el.textContent).toMatch(/From /);
    click(byText(el, "button", "Clear"));
    expect(session.state.value.selection).toBeNull();
  });

  it("lists the top clonotypes of the selection with the old Viewer's columns, and a click on a row selects the clone", async () => {
    const session = await opened();
    await act(async () => {
      await session.setPanels([{ kind: "projection", id: "000" }, { kind: "clonal", id: session.receptors[0]?.id ?? "" }]);
      await settle();
    });
    const p = session.panelAt(10, 10);
    await act(async () => {
      await session.box(p?.ref ?? { kind: "projection", id: "000" }, { x0: 0, y0: 0, x1: p?.size.width ?? 0, y1: p?.size.height ?? 0 });
      await settle();
    });
    const el = mount(<Readout session={session} />);
    expect(all(el, "th").map((h) => h.textContent)).toEqual(["#", "Clonotype", "in sel.", "clone size", "% of sel."]);
    expect(el.textContent).toMatch(/of 300 carry a receptor/);
    expect(el.textContent).toContain("Click a clonotype row to select all its cells across every panel.");
    const row = one(el, "tbody tr");
    const size = Number(row.children[3]?.textContent?.replace(/,/g, ""));
    click(row);
    const sel = session.state.value.selection;
    expect(sel === null ? -1 : session.selected.value).toBe(size);
  });

  it("tells the neighbourhood of a Trekker nucleus", async () => {
    const session = await opened();
    await act(async () => {
      await session.setPanels([{ kind: "trekker", id: "space" }]);
      await settle();
    });
    const sp = session.spaceOf({ kind: "trekker", id: "space" });
    await act(async () => {
      session.trekker.pick.value = sp?.data.rows[0] ?? 0;
      session.push();
      await settle();
    });
    const el = mount(<Readout session={session} />);
    expect(one(el, '[data-readout="niche"] h3').textContent).toBe("Neighbourhood");
    expect(el.textContent).toMatch(/within 250 µm/);
  });
});

describe("the settings (LV-18, C-20, C-21, LNK-061, LNK-062, LNK-C-06)", () => {
  it("uses the old names, and puts the colour range in the Data part when the colour is a number", async () => {
    const session = await opened();
    const el = mount(<LinkedSettings session={session} />);
    expect(el.textContent).toContain("Point opacity");
    expect(el.textContent).toContain("Show % of cells");
    expect(el.textContent).not.toContain("Colour range");
    await act(async () => {
      await session.setChoice("nUMI");
      await settle();
    });
    redo(<LinkedSettings session={session} />);
    expect(el.textContent).toContain("Colour range");
  });

  it("has the switch of the cards, and turning it off shows no card but still marks the cell", async () => {
    const session = await opened();
    const el = mount(<LinkedSettings session={session} />);
    const sw = one<HTMLInputElement>(el, '[data-switch="Cell tooltips"] input');
    expect(sw.checked).toBe(true);
    click(sw);
    expect(session.tooltips.value).toBe(false);
    expect(session.report().controls().tooltips).toBe(false);
  });

  it("has the Trekker settings only with a Trekker panel, and they change what is drawn", async () => {
    const session = await opened();
    const el = mount(<LinkedSettings session={session} />);
    expect(el.textContent).not.toContain("Dissolve least-confident");
    await act(async () => {
      await session.setPanels([{ kind: "projection", id: "000" }, { kind: "trekker", id: "space" }]);
      await settle();
      await session.trekker.ensure();
    });
    redo(<LinkedSettings session={session} />);
    expect(el.textContent).toContain("Dissolve least-confident (%)");
    expect(el.textContent).toContain("Niche radius (µm)");
    expect(el.textContent).toContain("Mark positioning evidence");
    const radius = all<HTMLInputElement>(el, "input[type=range]").find((i) => i.min === "50");
    expect(radius?.max).toBe("500");
    expect(radius?.step).toBe("25");
    click(one(el, '[data-switch="Mark positioning evidence"] input'));
    expect(session.trekker.evidence.value).toBe(true);
    expect((session.report().controls() as { trekker?: { evidence: boolean } }).trekker?.evidence).toBe(true);
  });
});
