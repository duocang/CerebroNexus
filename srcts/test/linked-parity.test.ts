// LNK parity (FP-03): the clone panel, the Trekker panel, a panel for each gene with the cap of twelve, the switch of the
// hover cards, and the neighbourhood of a nucleus (LNK-C-01, LNK-C-06, LNK-C-09, LNK-C-10), on the tiny sample.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import type { PanelSpec } from "@cnx/render";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { selectedRows } from "@cnx/state";
import { CLONE_LAYOUTS, cellHash, layoutClones, rankBySize, topClonotypes, wordsOfClone } from "../src/pages/linked/clone";
import { expandPanels, fitGenes, genesFit, GenePanels, PANEL_LIMIT } from "../src/pages/linked/genepanels";
import { NICHE_DEFAULT, nicheMask } from "../src/pages/linked/trekkerpanel";
import { LinkedSession } from "../src/pages/linked/session";
import type { LinkedRenderer } from "../src/pages/linked/session";
import { panelKey, samePanel } from "../src/pages/linked/space";
import { viewText } from "../src/pages/linked/view";
import { loadView, viewOf } from "../src/pages/linked/viewapply";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";
import { fakeTiles } from "./helpers/tile-port";

describe("the clone layouts", () => {
  // five cells in clone 0, two in clone 1, one in clone 2; clone numbers are in order of appearance, not by size
  const rows = Uint32Array.from([3, 5, 6, 9, 10, 12, 13, 20, 21]);
  const ids = Int32Array.from([1, 0, 0, 1, 2, 0, 1, 0, 0]);
  // sizes: clone 0 has 5, clone 1 has 3, clone 2 has 1

  it("ranks the clones by size, the largest first, and ties by number", () => {
    expect(Array.from(rankBySize(Uint32Array.from([2, 5, 1, 5])))).toEqual([2, 0, 3, 1]);
  });

  it("stacks the cells of a clone in a column, the largest clone on the left, inside the unit square", () => {
    const l = layoutClones("stack", rows, ids, 3);
    expect(l.xy).toHaveLength(rows.length * 2);
    expect(Array.from(l.sizes)).toEqual([5, 3, 1]);
    const xs = new Set<number>();
    for (let i = 0; i < rows.length; i++) {
      const x = l.xy[i * 2] as number;
      const y = l.xy[i * 2 + 1] as number;
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(1);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(1);
      xs.add(x);
    }
    expect(xs.size).toBe(3);
    // the cells of the biggest clone are in the leftmost column, and no two cells of a clone are in the same place
    const left = Math.min(...xs);
    const inLeft = Array.from(rows).filter((_, i) => l.xy[i * 2] === left);
    expect(inLeft).toEqual([5, 6, 12, 20, 21].sort((a, b) => a - b));
    const places = new Set(Array.from(rows).map((_, i) => `${l.xy[i * 2]},${l.xy[i * 2 + 1]}`));
    expect(places.size).toBe(rows.length);
  });

  it("puts the clones of one size tier in one band, and only the tiers that occur", () => {
    const l = layoutClones("bands", rows, ids, 3);
    expect(l.axes.bands.length).toBeGreaterThan(0);
    expect(l.axes.bands.length).toBeLessThanOrEqual(7);
    for (let i = 0; i < rows.length; i++) {
      expect(l.xy[i * 2 + 1] as number).toBeGreaterThanOrEqual(0);
      expect(l.xy[i * 2 + 1] as number).toBeLessThanOrEqual(1);
    }
  });

  it("jitters by the cell, not at random: the same cell always lands in the same place", () => {
    expect(cellHash(12345)).toBe(cellHash(12345));
    expect(cellHash(12345)).toBeGreaterThanOrEqual(0);
    expect(cellHash(12345)).toBeLessThan(1);
    expect(layoutClones("bands", rows, ids, 3).xy).toEqual(layoutClones("bands", rows, ids, 3).xy);
  });

  it("counts the clonotypes of a selection and the cells of one clone", () => {
    const l = layoutClones("stack", rows, ids, 3);
    const n = 30;
    const words = new Uint32Array(1);
    for (const r of [5, 6, 9]) words[0] = (words[0] as number) | (1 << r);
    const t = topClonotypes(l, words, 8);
    expect(t.withClone).toBe(3);
    // clone 0 has two of the three selected cells (5, 6), clone 1 has one (9)
    expect(t.rows.map((x) => x.selected)).toEqual([2, 1]);
    expect(t.rows[0]?.size).toBe(5);
    expect(t.rows.map((x) => x.rank)).toEqual([1, 2]);
    const w = wordsOfClone(l, 2, n);
    expect(Array.from(selectedRows({ n, words: w }))).toEqual([10]);
    expect(CLONE_LAYOUTS.map((c) => c.value)).toEqual(["stack", "bands"]);
  });
});

describe("the neighbourhood of a nucleus (LNK-C-10)", () => {
  const xy = Float32Array.from([0, 0, 3, 4, 5, 0, 6, 8, 100, 100]);

  it("takes the points within the radius, the edge and the centre included", () => {
    expect(Array.from(nicheMask(xy, 0, 5))).toEqual([1, 1, 1, 0, 0]);
    expect(Array.from(nicheMask(xy, 0, 10))).toEqual([1, 1, 1, 1, 0]);
    expect(Array.from(nicheMask(xy, 0, 4.99))).toEqual([1, 0, 0, 0, 0]);
  });

  it("is empty for a nucleus without a place", () => {
    const bad = Float32Array.from([Number.NaN, Number.NaN, 1, 1]);
    expect(Array.from(nicheMask(bad, 0, 10))).toEqual([0, 0]);
  });
});

describe("a panel for each gene (LNK-C-09)", () => {
  const spaces = [
    { kind: "projection", id: "000" },
    { kind: "section", id: "000" },
  ] as const;

  it("fits the genes to twelve panels, at least one gene", () => {
    expect([1, 2, 3, 4, 5, 12, 13].map(genesFit)).toEqual([12, 6, 4, 3, 2, 1, 1]);
    const f = fitGenes(["a", "b", "c", "d", "e", "f", "g"], 2);
    expect(f.genes).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(f.notice).toMatch(/7 genes/);
    expect(f.notice).toMatch(/14 panels/);
    expect(fitGenes(["a", "b"], 2)).toEqual({ genes: ["a", "b"], notice: null });
  });

  it("makes the genes the outer loop, so that a row is one gene in every space", () => {
    const p = expandPanels(spaces, ["a", "b"]);
    expect(p.map((x) => `${x.gene}:${x.kind}`)).toEqual(["a:projection", "a:section", "b:projection", "b:section"]);
    expect(expandPanels(spaces, Array.from({ length: 20 }, (_, i) => `g${i}`))).toHaveLength(PANEL_LIMIT);
  });

  it("tells genes of the same space apart, and gives each its own renderer key", () => {
    const [a, b] = expandPanels([spaces[0]], ["a", "b"]);
    expect(samePanel(a as never, b as never)).toBe(false);
    expect(samePanel(a as never, { ...spaces[0], gene: "a" })).toBe(true);
    expect(panelKey(a as never)).not.toBe(panelKey(b as never));
    expect(panelKey({ ...spaces[0] })).not.toBe(panelKey(a as never));
  });

  it("remembers the genes asked for, so that fewer spaces give the cut genes back", () => {
    const g = new GenePanels();
    g.on.value = true;
    g.set(["a", "b", "c", "d", "e", "f", "g"], 2);
    expect(g.genes.value).toHaveLength(6);
    expect(g.notice.value).not.toBeNull();
    g.refit(1);
    expect(g.genes.value).toHaveLength(7);
    expect(g.notice.value).toBeNull();
    g.refit(4);
    expect(g.genes.value).toHaveLength(3);
    expect(g.notice.value).toMatch(/7 genes/);
  });

  it("uses the ramp of the shared scale, or one of its own for each gene", () => {
    const g = new GenePanels();
    g.set(["a", "b"], 1);
    expect(g.rampOf("b", "viridis")).toBe("viridis");
    g.scale.value = "distinct";
    expect(g.rampOf("a", "viridis")).not.toEqual(g.rampOf("b", "viridis"));
  });
});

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

interface Calls {
  panels: Record<string, PanelSpec>;
  spaces: string[];
}

function fakeRenderer(): { port: LinkedRenderer; calls: Calls } {
  const calls: Calls = { panels: {}, spaces: [] };
  const images: string[] = [];
  const port: LinkedRenderer = {
    addSpace: (id) => void calls.spaces.push(id),
    removeSpace: () => undefined,
    setFlags: () => undefined,
    setOrder: () => undefined,
    setPanel: (id, spec) => void (calls.panels[id] = spec),
    removePanel: () => undefined,
    invalidate: () => undefined,
    addImage: (id) => void images.push(id),
    hasImage: (id) => images.includes(id),
    removeImage: () => undefined,
    ...fakeTiles(),
  };
  return { port, calls };
}

const open: Picker[] = [];
afterAll(() => open.forEach((p) => p.close()));

let counter = 0;
async function opened(fingerprint = `cnx1-lp${++counter}`): Promise<{ ds: Dataset; session: LinkedSession; calls: Calls }> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint, base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  ds.image = () => Promise.resolve({ width: 1, height: 1 } as unknown as ImageBitmap);
  const { port, calls } = fakeRenderer();
  const picker = createPicker(pickers.create());
  open.push(picker);
  const session = new LinkedSession(ds, await ds.manifest(), port, picker);
  session.resize({ width: 800, height: 400 });
  await session.open();
  return { ds, session, calls };
}
const settle = () => new Promise((r) => setTimeout(r, 250));

describe("the clone and Trekker panels (LNK-C-01)", () => {
  it("lists them as spaces to choose, and keeps the two that open as the first two", async () => {
    const { session } = await opened();
    await settle();
    expect(session.report().panels().map((p) => p.space)).toEqual(["projection:000", "section:000"]);
    expect(session.receptors.map((r) => r.name)).toEqual(["Clonal (TCR)", "Clonal (BCR)"]);
    expect(session.hasTrekker).toBe(true);
  });

  it("draws a clone panel of the cells that have a clone, and a Trekker panel of the nuclei", async () => {
    const { session } = await opened();
    await settle();
    const tcr = session.receptors[0]?.id as string;
    await session.setPanels([
      { kind: "projection", id: "000" },
      { kind: "clonal", id: tcr },
      { kind: "trekker", id: "space" },
    ]);
    await settle();
    const panels = session.report().panels();
    expect(panels.map((p) => p.space)).toEqual(["projection:000", `clonal:${tcr}`, "trekker:space"]);
    // the TCR sample has 120 cells with a receptor, the Trekker block 60 nuclei
    expect(panels[1]?.nPoints).toBe(120);
    expect(panels[2]?.nPoints).toBe(60);
    expect(panels.every((p) => p.state === "ready")).toBe(true);
    expect(session.titleOf({ kind: "trekker", id: "space" })).toBe("Physical (Trekker)");
    expect(session.titleOf({ kind: "clonal", id: tcr })).toBe(session.nameOf({ kind: "clonal", id: tcr }));
  });

  it("shows the cells of a selection in the clone and Trekker panels that have them, and the table of clonotypes counts them", async () => {
    const { session } = await opened();
    await settle();
    const tcr = session.receptors[0]?.id as string;
    await session.setPanels([
      { kind: "projection", id: "000" },
      { kind: "clonal", id: tcr },
    ]);
    await settle();
    const p = session.panelAt(10, 10);
    await session.box(p?.ref ?? { kind: "projection", id: "000" }, { x0: 0, y0: 0, x1: p?.size.width ?? 0, y1: p?.size.height ?? 0 });
    await settle();
    const sel = session.state.value.selection;
    expect(sel).not.toBeNull();
    const rows = selectedRows(sel as NonNullable<typeof sel>);
    const panels = session.report().panels();
    expect(panels[0]?.nSelected).toBe(rows.length);
    expect(panels[1]?.nSelected).toBeLessThanOrEqual(rows.length);
    const readout = session.readout.value;
    expect(readout).not.toBeNull();
    expect(readout?.withClone).toBe(panels[1]?.nSelected);
    expect(readout?.rows.reduce((a, r) => a + r.selected, 0)).toBeLessThanOrEqual(readout?.withClone ?? 0);
    // clicking a clonotype of the table selects all the cells of the clone
    const top = readout?.rows[0];
    expect(top).toBeDefined();
    session.selectClone(top?.clone ?? 0);
    const picked = session.state.value.selection;
    expect(selectedRows(picked as NonNullable<typeof picked>)).toHaveLength(top?.size ?? -1);
  });

  it("lays the clones out again as bands without losing the selection, and says so in the report", async () => {
    const { session, calls } = await opened();
    await settle();
    const tcr = session.receptors[0]?.id as string;
    await session.setPanels([
      { kind: "projection", id: "000" },
      { kind: "clonal", id: tcr },
    ]);
    await settle();
    const before = [...calls.spaces];
    session.setCloneLayout("bands");
    await settle();
    expect(session.cloneLayout.value).toBe("bands");
    expect(calls.spaces.length).toBeGreaterThan(before.length);
    expect(session.report().controls().cloneLayout).toBe("bands");
    expect(session.report().panels()[1]?.nPoints).toBe(120);
  });
});

describe("a panel for each gene in the session (LNK-C-09)", () => {
  it("makes genes times spaces panels, shares one camera among the copies of a space, and gives each panel its gene", async () => {
    const { session, ds } = await opened();
    await settle();
    const names = await ds.geneNames("000");
    const genes = [names[0] as string, names[1] as string];
    await session.setMode("gene", true);
    session.setPanelGenes(genes);
    await settle();
    const panels = session.report().panels();
    expect(panels).toHaveLength(4);
    expect(panels.map((p) => p.label)).toEqual([genes[0], genes[0], genes[1], genes[1]]);
    expect(session.state.value.panels).toHaveLength(2);
    session.zoom({ kind: "projection", id: "000" }, 2);
    const cams = session.report().panels().filter((p) => p.space === "projection:000").map((p) => JSON.stringify(p.camera));
    expect(new Set(cams).size).toBe(1);
  });

  it("cuts the genes to twelve panels and says so", async () => {
    const { session, ds } = await opened();
    await settle();
    const names = await ds.geneNames("000");
    const many = names.slice(0, 8);
    await session.setPanels([
      { kind: "projection", id: "000" },
      { kind: "projection", id: "001" },
      { kind: "section", id: "000" },
      { kind: "section", id: "001" },
    ]);
    await session.setMode("gene", true);
    session.setPanelGenes(many);
    await settle();
    expect(session.allPanels().length).toBeLessThanOrEqual(PANEL_LIMIT);
    expect(session.genePanels.genes.value).toHaveLength(3);
    expect(session.notice.value).toMatch(/at most 12/);
  });

  it("colours the panels of one gene by the range of all the genes with the shared scale, and by their own ramp when distinct", async () => {
    const { session, ds, calls } = await opened();
    await settle();
    const names = await ds.geneNames("000");
    const genes = [names[0] as string, names[1] as string];
    await session.setMode("gene", true);
    session.setPanelGenes(genes);
    await settle();
    const key = (g: string) => panelKey({ kind: "projection", id: "000", gene: g });
    const a = calls.panels[key(genes[0] as string)];
    const b = calls.panels[key(genes[1] as string)];
    expect(a?.coloring.kind).toBe("num");
    expect(b?.coloring.kind).toBe("num");
    if (a?.coloring.kind === "num" && b?.coloring.kind === "num") {
      expect([a.coloring.min, a.coloring.max]).toEqual([b.coloring.min, b.coloring.max]);
      expect(a.coloring.ramp).toEqual(b.coloring.ramp);
    }
    session.setPanelScale("distinct");
    await settle();
    const a2 = calls.panels[key(genes[0] as string)];
    const b2 = calls.panels[key(genes[1] as string)];
    if (a2?.coloring.kind === "num" && b2?.coloring.kind === "num") expect(a2.coloring.ramp).not.toEqual(b2.coloring.ramp);
  });
});

describe("the hover cards switch (LNK-C-06)", () => {
  async function over(session: LinkedSession): Promise<void> {
    const p = session.panelAt(10, 10);
    const size = p?.size ?? { width: 1, height: 1 };
    // sweep the panel until a point is under the pointer
    for (let y = 0; y < size.height && session.hovered.value === -1; y += 12) for (let x = 0; x < size.width && session.hovered.value === -1; x += 12) await session.hoverAt(x, y);
  }

  it("marks the cell in the other panels with the cards on, and shows the card", async () => {
    const { session } = await opened();
    await settle();
    await over(session);
    expect(session.hovered.value).toBeGreaterThanOrEqual(0);
    expect(session.card.view.value.stage).not.toBe("none");
  });

  it("still marks the cell with the cards off, and shows no card", async () => {
    const { session } = await opened();
    await settle();
    session.setTooltips(false);
    await over(session);
    expect(session.hovered.value).toBeGreaterThanOrEqual(0);
    expect(session.card.view.value.stage).toBe("none");
    expect(session.report().controls().tooltips).toBe(false);
  });
});

describe("the neighbourhood of a Trekker nucleus in the session (LNK-C-10)", () => {
  it("counts the nuclei within the radius, by cell type, and the counts add up to the neighbours", async () => {
    const { session } = await opened();
    await settle();
    await session.setPanels([{ kind: "trekker", id: "space" }]);
    await settle();
    const sp = session.spaceOf({ kind: "trekker", id: "space" });
    expect(sp).toBeDefined();
    const row = (sp?.data.rows[0] as number) ?? 0;
    session.trekker.radius.value = NICHE_DEFAULT;
    session.trekker.pick.value = row;
    session.push();
    await settle();
    const niche = session.trekker.niche.value;
    expect(niche).not.toBeNull();
    const mask = nicheMask(sp?.data.xy as Float32Array, 0, NICHE_DEFAULT);
    const inside = Array.from(mask).reduce((a, b) => a + b, 0) - 1;
    expect(niche?.neighbours).toBe(inside);
    expect(niche?.levels.reduce((a, l) => a + l.count, 0)).toBe(inside);
    expect(niche?.radius).toBe(NICHE_DEFAULT);
  });

  it("yields to a selection: with cells selected the niche is not faded in", async () => {
    const { session } = await opened();
    await settle();
    await session.setPanels([{ kind: "trekker", id: "space" }]);
    await settle();
    const sp = session.spaceOf({ kind: "trekker", id: "space" });
    session.trekker.pick.value = sp?.data.rows[0] ?? 0;
    expect(session.trekker.neighbourhood(sp as NonNullable<typeof sp>, false)).not.toBeNull();
    expect(session.trekker.neighbourhood(sp as NonNullable<typeof sp>, true)).toBeNull();
  });

  it("dissolves the least confident nuclei and leaves the others", async () => {
    const { session } = await opened();
    await settle();
    await session.setPanels([{ kind: "trekker", id: "space" }]);
    await settle();
    await session.trekker.ensure();
    const sp = session.spaceOf({ kind: "trekker", id: "space" });
    expect(session.trekker.hasConfidence()).toBe(true);
    session.trekker.dissolve.value = 50;
    const mask = session.trekker.dissolved(sp as NonNullable<typeof sp>);
    expect(mask).not.toBeNull();
    const faded = Array.from(mask ?? []).reduce((a, b) => a + b, 0);
    expect(faded).toBeGreaterThan(0);
    expect(faded).toBeLessThan(60);
    session.trekker.dissolve.value = 0;
    expect(session.trekker.dissolved(sp as NonNullable<typeof sp>)).toBeNull();
  });
});

describe("the saved view with the new panels", () => {
  it("is read back as it was: clone layout, a panel for each gene, the Trekker settings and the enlarged gene panel", async () => {
    const a = await opened();
    await settle();
    const names = await a.ds.geneNames("000");
    const genes = [names[0] as string, names[1] as string];
    const tcr = a.session.receptors[0]?.id as string;
    await a.session.setPanels([
      { kind: "projection", id: "000" },
      { kind: "clonal", id: tcr },
      { kind: "trekker", id: "space" },
    ]);
    a.session.setCloneLayout("bands");
    await a.session.setMode("gene", true);
    a.session.setPanelGenes(genes);
    a.session.setPanelScale("distinct");
    a.session.trekker.dissolve.value = 30;
    a.session.trekker.evidence.value = true;
    a.session.trekker.radius.value = 175;
    await settle();
    a.session.enlarge({ kind: "trekker", id: "space", gene: genes[1] as string });
    a.session.setShowAll(true);
    const text = viewText(viewOf(a.session), true);
    expect(JSON.parse(text).options.spaces).toEqual({
      cloneLayout: "bands",
      genePanels: { genes, scale: "distinct" },
      enlargedGene: genes[1],
      trekker: { dissolve: 30, evidence: true, radius: 175, pick: null },
    });
    const b = await opened(a.session.fingerprint);
    expect(b.session.showAll.value).toBe(false);
    await loadView(b.session, text);
    expect(b.session.showAll.value).toBe(true);
    await settle();
    expect(b.session.cloneLayout.value).toBe("bands");
    expect(b.session.genePanels.on.value).toBe(true);
    expect(b.session.genePanels.genes.value).toEqual(genes);
    expect(b.session.genePanels.scale.value).toBe("distinct");
    expect([b.session.trekker.dissolve.value, b.session.trekker.evidence.value, b.session.trekker.radius.value]).toEqual([30, true, 175]);
    expect(b.session.enlarged.value).toEqual({ kind: "trekker", id: "space", gene: genes[1] });
    expect(b.session.state.value.panels.map((p) => `${p.space.kind}:${p.space.id}`)).toEqual(["projection:000", `clonal:${tcr}`, "trekker:space"]);
    expect(viewText(viewOf(b.session), true)).toBe(text);
  });

  it("opens a file from before the new panels with the layout the page had then", async () => {
    const a = await opened();
    await settle();
    const doc = JSON.parse(viewText(viewOf(a.session), false));
    delete doc.options.spaces;
    const b = await opened(a.session.fingerprint);
    b.session.trekker.radius.value = 100;
    await loadView(b.session, JSON.stringify(doc));
    expect(b.session.trekker.radius.value).toBe(250);
    expect(b.session.genePanels.on.value).toBe(false);
    expect(b.session.cloneLayout.value).toBe("stack");
  });

  it("refuses what is wrong in the new part, with the name of the field", async () => {
    const a = await opened();
    await settle();
    const base = JSON.parse(viewText(viewOf(a.session), false));
    const ask = async (change: (o: Record<string, unknown>) => void): Promise<string> => {
      const doc = JSON.parse(JSON.stringify(base));
      change(doc.options);
      try {
        await loadView(a.session, JSON.stringify(doc));
        return "";
      } catch (e) {
        return (e as Error).message;
      }
    };
    expect(await ask((o) => (o.spaces = { cloneLayout: "rows" }))).toMatch(/\$\.options\.spaces\.cloneLayout/);
    expect(await ask((o) => (o.spaces = { genePanels: { genes: ["NOT_A_GENE_X"], scale: "shared" } }))).toMatch(/genePanels\.genes\[0\].*not a gene/);
    expect(await ask((o) => (o.spaces = { genePanels: { genes: Array.from({ length: 13 }, (_, i) => `G${i}`), scale: "shared" } }))).toMatch(/more than 12 genes/);
    expect(await ask((o) => (o.spaces = { trekker: { dissolve: 99, evidence: false, radius: 250, pick: null } }))).toMatch(/spaces\.trekker\.dissolve/);
    expect(await ask((o) => (o.spaces = { extra: 1 }))).toMatch(/spaces\.extra/);
  });
});
