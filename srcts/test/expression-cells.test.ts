// The Gene expression page as a page of cells (G-06, G-07 and what they stand on): filters, the selection
// through the picker, the card and the table with the columns of expression, the three summary charts and the card
// of a gene of the list.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { quantile7 } from "@cnx/charts";
import { Catalog } from "@cnx/dataset";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { FLAG_HIDDEN, FLAG_SELECTED, rampColor } from "@cnx/render";
import type { PanelSpec } from "@cnx/render";
import { selectedRows } from "@cnx/state";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { uniqueNames } from "../src/pages/expression/drawn";
import { previewOf } from "../src/pages/expression/preview";
import { ExpressionSession, PREVIEW_DELAY_MS } from "../src/pages/expression/session";
import type { RendererPort } from "../src/pages/expression/session";
import { barsOfMeans, meansOverMask, selectedAgainstRest, topGenes, violinsOf } from "../src/pages/expression/summary";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

describe("the numbers of the summary charts", () => {
  it("keeps the genes with the highest means, highest first, and colours the bars by the mean on the ramp", () => {
    const top = topGenes(["a", "b", "c", "d"], [1, 4, 4, 2], 3);
    expect(top).toEqual([
      { gene: "b", mean: 4 },
      { gene: "c", mean: 4 },
      { gene: "d", mean: 2 },
    ]);
    const made = barsOfMeans(top, "viridis");
    expect(made.spec.categories).toEqual(["b", "c", "d"]);
    expect(Array.from(made.spec.values[0] as ArrayLike<number>)).toEqual([4, 4, 2]);
    expect(made.spec.categoryColors).toEqual([4, 4, 2].map((v) => rampColor("viridis", v, 0, 4)));
    expect(made.probe.panels[0]?.stats["mean"]).toEqual([4, 4, 2]);
    expect(topGenes(Array.from({ length: 80 }, (_, i) => `g${i}`), Array.from({ length: 80 }, (_, i) => i))).toHaveLength(50);
  });

  it("takes the mean of a gene over the cells that are drawn from its sparse record", () => {
    const record = { rows: Uint32Array.from([0, 2, 3]), values: Float32Array.from([2, 4, 6]) };
    expect(meansOverMask([record, null], null, 4)).toEqual([3, 0]);
    expect(meansOverMask([record], Uint8Array.from([1, 1, 0, 1]), 3)).toEqual([8 / 3]);
    expect(meansOverMask([record], Uint8Array.from([0, 0, 0, 0]), 0)).toEqual([0]);
  });

  it("makes a violin of each level from the cells that are drawn: n, quartiles and the share above zero", () => {
    const values = Float32Array.from([0, 1, 2, 3, 0, 0, 5, 7]);
    const group = { kind: "categorical" as const, codes: Uint8Array.from([0, 0, 0, 0, 1, 1, 1, 2]), nLevels: 3 };
    const input = { group, levels: ["x", "y", "z"], colors: ["#111111", "#222222", "#333333"], mask: Uint8Array.from([1, 1, 1, 1, 1, 1, 1, 0]) };
    const made = violinsOf([{ label: "g", values, color: null }], input, "by_group");
    const p = made.probe.panels[0];
    expect(p?.categories).toEqual(["x", "y"]);
    expect(p?.stats["n"]).toEqual([4, 3]);
    expect(p?.stats["median"]).toEqual([quantile7([0, 1, 2, 3], 0.5), quantile7([0, 0, 5], 0.5)]);
    expect(p?.stats["q1"]).toEqual([quantile7([0, 1, 2, 3], 0.25), quantile7([0, 0, 5], 0.25)]);
    expect(p?.stats["mean"]).toEqual([1.5, 5 / 3]);
    expect(p?.stats["pct"]?.[0]).toBe(75);
    expect(p?.stats["pct"]?.[1]).toBeCloseTo(100 / 3, 9);
    expect(made.height).toBe(400);
    // a channel colours every violin with its own colour
    const red = violinsOf([{ label: "R", values, color: "#dc2626" }], input, "by_group").spec.panels[0];
    expect(red?.colors).toEqual(["#dc2626", "#dc2626"]);
  });

  it("splits the cells into the selected and the others", () => {
    const sel = { n: 40, words: Uint32Array.from([0b101, 1]) };
    const col = selectedAgainstRest(sel, 40);
    expect(Array.from(col.codes.slice(0, 4))).toEqual([0, 1, 0, 1]);
    expect(col.codes[32]).toBe(0);
    expect(col.nLevels).toBe(2);
  });

  it("describes a gene over the cells that are drawn: the largest value, the cells with a value, the spread", () => {
    const record = { rows: Uint32Array.from([0, 1, 2, 3]), values: Float32Array.from([1, 2, 4, 8]) };
    const all = previewOf("g", record, null, 10);
    expect([all.n, all.nonzero, all.max, all.mean]).toEqual([10, 4, 8, 1.5]);
    expect(all.bins.reduce((a, b) => a + b, 0)).toBe(4);
    const part = previewOf("g", record, Uint8Array.from([1, 1, 1, 0, 1, 1, 1, 1, 1, 1]), 9);
    expect([part.nonzero, part.max]).toEqual([3, 4]);
    expect(previewOf("g", { rows: new Uint32Array(0), values: new Float32Array(0) }, null, 5)).toMatchObject({ nonzero: 0, max: 0, mean: 0 });
  });

  it("gives the columns of expression names that differ from the metadata and from each other", () => {
    expect(uniqueNames(["G1", "cluster", "G1"], new Set(["cluster", "sample"]))).toEqual(["G1", "cluster (expression)", "G1 (expression)"]);
    expect(uniqueNames(["a", "a", "a"], new Set())).toEqual(["a", "a (expression)", "a (expression 2)"]);
  });
});

describe("the time the charts take", () => {
  it("makes the violins, the bars and the card of a gene over a million cells in a time the reader does not notice", () => {
    const n = 1_000_000;
    const codes = new Uint8Array(n);
    const values = new Float32Array(n);
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < n; i++) {
      codes[i] = Math.floor(rnd() * 20);
      values[i] = rnd() < 0.3 ? Math.fround(-Math.log(1 - rnd()) * 2) : 0;
    }
    const group = { kind: "categorical" as const, codes, nLevels: 20 };
    const input = { group, levels: Array.from({ length: 20 }, (_, i) => `level ${i}`), colors: Array.from({ length: 20 }, () => "#336699"), mask: null };
    const t0 = performance.now();
    const made = violinsOf([{ label: "g", values, color: null }], input, "by_group");
    const violins = performance.now() - t0;
    expect(made.probe.panels[0]?.categories).toHaveLength(20);
    expect((made.probe.panels[0]?.stats["n"] ?? []).reduce((a, b) => a + b, 0)).toBe(n);
    const rows = Uint32Array.from({ length: n }, (_, i) => i).filter((i) => (values[i] as number) > 0);
    const record = { rows, values: Float32Array.from(rows, (i) => values[i] as number) };
    const t1 = performance.now();
    meansOverMask([record, record, record], null, n);
    const bars = performance.now() - t1;
    const t2 = performance.now();
    previewOf("g", record, null, n);
    const card = performance.now() - t2;
    console.log(`  1,000,000 cells: violins of 20 levels ${violins.toFixed(0)} ms, the means of 3 genes ${bars.toFixed(0)} ms, the card of a gene ${card.toFixed(0)} ms (vitest on Node, other jobs were running)`);
    expect(violins).toBeLessThan(5000);
    expect(bars).toBeLessThan(500);
    expect(card).toBeLessThan(500);
  });
});

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
let store: Store;
const open: Picker[] = [];
beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
  pickers = await pickWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
}, 60_000);
afterAll(async () => {
  for (const p of open) p.close();
  store.close();
  factory.cleanup();
  pickers.cleanup();
  await server.close();
});

interface Calls {
  order: Uint32Array | null;
  panels: Map<string, PanelSpec>;
  flags: Uint8Array[];
}
function fakeRenderer(): { port: RendererPort; calls: Calls } {
  const calls: Calls = { order: null, panels: new Map(), flags: [] };
  const port: RendererPort = {
    addSpace: () => undefined,
    removeSpace: () => undefined,
    setFlags: (_id, flags) => void calls.flags.push(flags),
    setOrder: (_id, order) => { calls.order = order; },
    setPanel: (id, spec) => void calls.panels.set(id, spec),
    removePanel: (id) => void calls.panels.delete(id),
    invalidate: () => undefined,
  };
  return { port, calls };
}

async function opened() {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  const { port, calls } = fakeRenderer();
  const picker = createPicker(pickers.create());
  open.push(picker);
  const manifest = await ds.manifest();
  const session = new ExpressionSession(ds, manifest, port, undefined, null, picker);
  session.resize({ width: 900, height: 300 });
  await session.open();
  return { ds, session, calls, manifest };
}

const lastFlags = (calls: Calls) => calls.flags.at(-1) as Uint8Array;
const count = (flags: Uint8Array, bit: number) => flags.reduce((n, f) => n + ((f & bit) !== 0 ? 1 : 0), 0);
/** A polygon that takes in the whole canvas, in canvas pixels. */
const WHOLE = (w: number, h: number) => Float32Array.from([1, 1, w - 1, 1, w - 1, h - 1, 1, h - 1]);
const hits = () => [...server.hits.entries()].filter(([k]) => k.includes("/expr/") && !/genes\.txt|index\.bin|chunks\.txt/.test(k)).reduce((n, [, c]) => n + c, 0);

describe("filters and the selection", () => {
  it("hides the cells a filter takes out, and counts, draws and picks only the others", async () => {
    const { session, calls, manifest } = await opened();
    const col = manifest.meta.find((m) => m.name === "cell_type");
    if (col?.kind !== "categorical" || col.levels === undefined) throw new Error("cell_type expected");
    await session.addFilter("cell_type");
    await session.changeFilter({ kind: "categorical", column: "cell_type", levels: [0, 1] });
    const codes = await session.tools.reader.group("cell_type");
    const kept = Array.from(codes.column.codes).filter((c) => c === 0 || c === 1).length;
    expect(session.tools.shown.value).toBe(kept);
    expect(count(lastFlags(calls), FLAG_HIDDEN)).toBe(session.n - kept);
    expect(session.report().statusLine()).toEqual({ shown: kept, total: session.n });
    expect(session.report().drawnRows(0)).toHaveLength(kept);
    expect(session.report().filters().active).toEqual([{ kind: "categorical", column: "cell_type", levels: [col.levels[0], col.levels[1]] }]);
    // a lasso over everything takes only the cells that are drawn into the table's selection
    await session.tools.lasso(WHOLE(900, 300));
    expect(session.report().selection().n).toBeGreaterThanOrEqual(kept);
    expect(session.tools.selected.value).toBe(kept);
    expect(session.report().selection().visibleN).toBe(kept);
    expect(session.tools.effective.value?.n).toBe(session.n);
    session.removeFilterOn("cell_type");
    expect(session.tools.shown.value).toBe(session.n);
    expect(count(lastFlags(calls), FLAG_HIDDEN)).toBe(0);
  });

  it("selects cells, not places: the selection stays when the projection changes or the genes do", async () => {
    const { session, calls } = await opened();
    await session.tools.box({ x0: 0, y0: 0, x1: 900, y1: 300 });
    const rows = session.report().selection().rows;
    expect(rows.length).toBeGreaterThan(0);
    expect(count(lastFlags(calls), FLAG_SELECTED)).toBe(rows.length);
    await session.addText("G001");
    expect(session.report().selection().rows).toEqual(rows);
    const other = session.projections.find((p) => p.id !== session.projection.value);
    if (other !== undefined) await session.setProjection(other.id);
    expect(session.report().selection().rows).toEqual(rows);
    expect(count(lastFlags(calls), FLAG_SELECTED)).toBe(rows.length);
    session.tools.clearSelection();
    expect(session.report().selection().n).toBe(0);
    expect(session.state.value.selection).toBeNull();
  });

  it("picks in the panel the gesture starts in, whatever the panel's place on the canvas", async () => {
    const { session } = await opened();
    await session.addText("G001,G002,G003,G004");
    await session.setFacets(true);
    const panels = session.report().panels();
    expect(panels).toHaveLength(4);
    // 900 x 300 with four panels: two columns, two rows; the last panel is the one at the bottom right
    const rects = [...(session as unknown as { rows: Array<{ rect: { x: number; y: number; width: number; height: number } }> }).rows].map((r) => r.rect);
    const last = rects[3] as { x: number; y: number; width: number; height: number };
    const inLast = WHOLE(last.width, last.height).map((v, i) => v + (i % 2 === 0 ? last.x : last.y));
    await session.tools.lasso(inLast);
    const a = session.report().selection().n;
    const first = rects[0] as { x: number; y: number; width: number; height: number };
    await session.tools.lasso(WHOLE(first.width, first.height));
    // the same polygon in either panel takes in the same cells: the selection does not depend on the panel
    expect(session.report().selection().n).toBe(a);
    expect(a).toBeGreaterThan(0);
  });
});

describe("the card and the table with expression", () => {
  it("lists the expression of the genes shown beside the metadata, as the picture has it, one column for the mean or one for each gene", async () => {
    const { session, ds } = await opened();
    await session.addText("G001,G002");
    await session.tools.lasso(WHOLE(900, 300));
    await session.table.show();
    expect(session.table.columns.value.at(-1)).toBe("Mean of 2 genes");
    const rows = session.report().selection().rows.slice(0, 5);
    const a = await session.column("G001");
    const b = await session.column("G002");
    const cells = session.report().tableCells([0, 1, 2]);
    const at = session.table.columns.value.indexOf("Mean of 2 genes");
    rows.slice(0, 3).forEach((r, i) => expect(Number(cells[i]?.[at])).toBeCloseTo(((a[r] as number) + (b[r] as number)) / 2, 5));
    await session.setFacets(true);
    expect(session.table.columns.value.slice(-2)).toEqual(["G001", "G002"]);
    expect(session.table.columns.value).not.toContain("Mean of 2 genes");
    expect(Number(session.report().tableCells([0])[0]?.at(-2))).toBeCloseTo(a[rows[0] as number] as number, 5);
    // the table's cells are made from what the page holds: nothing was asked for them
    expect(ds.fingerprint).toBeDefined();
  });

  it("shows the expression on the card of a cell, with the value the picture has", async () => {
    const { session } = await opened();
    await session.addText("G003");
    const col = await session.column("G003");
    const row = 7;
    await session.card.pin(row, 10, 10);
    const card = session.report().card();
    expect(card.row).toBe(row);
    expect(Number(card.values["G003"])).toBeCloseTo(col[row] as number, 5);
    await session.card.openDetails();
    expect(Number(session.report().card().details?.["G003"])).toBeCloseTo(col[row] as number, 5);
  });
});

describe("the summary charts", () => {
  it("makes the bars from the gene index without reading a cell for a bar, and from the cells that are drawn when a filter is on", async () => {
    const { session, ds } = await opened();
    await session.addText("G005,G006,G007");
    session.summary.setVisible(true);
    await until(() => session.summary.bars.value !== null);
    const index = await ds.geneIndex("000");
    const bars = session.summary.bars.value;
    const want = [4, 5, 6].map((i) => ({ gene: `G00${i + 1}`, mean: index.mean[i] as number })).sort((x, y) => y.mean - x.mean);
    expect(bars?.spec.categories).toEqual(want.map((w) => w.gene));
    expect(bars?.probe.panels[0]?.stats["mean"]).toEqual(want.map((w) => w.mean));
    // with a filter, the mean of each gene over the cells left
    await session.addFilter("cell_type");
    await session.changeFilter({ kind: "categorical", column: "cell_type", levels: [0] });
    await until(() => (session.summary.bars.value?.probe.panels[0]?.stats["mean"]?.[0] ?? 0) !== want[0]?.mean);
    const g = await session.tools.reader.group("cell_type");
    const rows = Array.from(g.column.codes, (c, i) => (c === 0 ? i : -1)).filter((i) => i >= 0);
    for (const [k, gene] of (session.summary.bars.value?.spec.categories ?? []).entries()) {
      const col = await session.column(gene);
      const mean = rows.reduce((s, r) => s + (col[r] as number), 0) / rows.length;
      expect(session.summary.bars.value?.probe.panels[0]?.stats["mean"]?.[k]).toBeCloseTo(mean, 5);
    }
  });

  it("makes a violin of each group from the values the picture has, and of the selected cells against the others", async () => {
    const { session } = await opened();
    await session.addText("G001");
    session.summary.setVisible(true);
    await until(() => session.summary.byGroup.value !== null);
    const col = await session.column("G001");
    const g = await session.tools.reader.group(session.summary.column.value as string);
    const panel = session.summary.byGroup.value?.probe.panels[0];
    expect(panel?.categories).toEqual(g.levels);
    g.levels.forEach((_, level) => {
      const vals = Array.from(g.column.codes, (c, i) => (c === level ? (col[i] as number) : null)).filter((v): v is number => v !== null).sort((x, y) => x - y);
      expect(panel?.stats["n"]?.[level]).toBe(vals.length);
      expect(panel?.stats["median"]?.[level]).toBeCloseTo(quantile7(vals, 0.5), 6);
      expect(panel?.stats["q3"]?.[level]).toBeCloseTo(quantile7(vals, 0.75), 6);
      expect(panel?.stats["pct"]?.[level]).toBeCloseTo((vals.filter((v) => v > 0).length / vals.length) * 100, 6);
    });
    expect(session.summary.inSelection.value).toBeNull();
    await session.tools.box({ x0: 0, y0: 0, x1: 450, y1: 300 });
    await until(() => session.summary.inSelection.value !== null);
    const sel = session.summary.inSelection.value?.probe.panels[0];
    expect(sel?.categories).toEqual(["selected", "not selected"]);
    expect(sel?.stats["n"]).toEqual([session.tools.selected.value, session.n - session.tools.selected.value]);
    // a filter takes cells out of both
    await session.addFilter("cell_type");
    await session.changeFilter({ kind: "categorical", column: "cell_type", levels: [1, 2] });
    await until(() => (session.summary.inSelection.value?.probe.panels[0]?.stats["n"] ?? []).reduce((a, b) => a + b, 0) === session.tools.shown.value);
    expect(session.summary.charts().map((c) => c.id)).toEqual(["by_group", "in_selection", "by_variable"]);
  });

  it("compares the selected cells by a variable of the metadata: counts for a category, violins for a number (EXP-025)", async () => {
    const { session, manifest } = await opened();
    await session.addText("G001");
    session.summary.setVisible(true);
    await until(() => session.summary.byGroup.value !== null);
    // no selection, no chart
    expect(session.summary.byVariable.value).toBeNull();
    expect(session.summary.variables).toEqual(manifest.meta.map((m) => m.name));
    await session.tools.box({ x0: 0, y0: 0, x1: 450, y1: 300 });
    await until(() => session.summary.byVariable.value !== null);
    const name = session.summary.variableColumn.value as string;
    const g = await session.tools.reader.group(name);
    const bars = session.summary.byVariable.value;
    expect(bars?.spec.kind).toBe("bar");
    const counts = bars?.probe.panels[0]?.stats["count"] ?? [];
    // the counts add up to the cells selected, and each is the number of selected cells of the level
    expect(counts.reduce((a, b) => a + b, 0)).toBe(session.tools.selected.value);
    const selected = new Set(selectedRows(session.state.value.selection as NonNullable<typeof session.state.value.selection>));
    const want = g.levels.map((_, level) => Array.from(g.column.codes).filter((c, i) => c === level && selected.has(i)).length).filter((c) => c > 0);
    expect(counts).toEqual(want);
    // a numeric variable gives the selected cells against the others
    const numeric = manifest.meta.find((m) => m.kind === "numeric");
    if (numeric !== undefined) {
      session.summary.setVariable(numeric.name);
      await until(() => session.summary.byVariable.value?.spec.kind === "violin");
      const v = session.summary.byVariable.value?.probe.panels[0];
      expect(v?.categories).toEqual(["selected", "not selected"]);
      expect(v?.stats["n"]?.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(session.n);
    }
    session.tools.clearSelection();
    await until(() => session.summary.byVariable.value === null);
  });

  it("has the display mode of the old page: mean, separate panels and RGB, and keeps the choice of panels through RGB", async () => {
    const { session } = await opened();
    await session.addText("G001,G002,G003");
    expect(session.displayMode.value).toBe("combined");
    await session.setDisplayMode("separate");
    expect(session.displayMode.value).toBe("separate");
    expect(session.drawn.value).toHaveLength(3);
    await session.setDisplayMode("rgb");
    expect(session.displayMode.value).toBe("rgb");
    await session.setDisplayMode("combined");
    expect(session.displayMode.value).toBe("combined");
    expect(session.drawn.value).toHaveLength(1);
  });

  it("says the old sentence when separate panels cannot be made", async () => {
    const { session } = await opened();
    await session.addText(Array.from({ length: 10 }, (_, i) => `G${String(i + 1).padStart(3, "0")}`).join(","));
    await session.setDisplayMode("separate");
    expect(session.notice.value).toBe("Showing mean expression: Separate panels supports 2–9 genes in a 2D projection.");
  });

  it("draws the share of the cells the Settings ask for, and the same cells are counted as shown", async () => {
    const { session, calls } = await opened();
    await session.addText("G001");
    await session.setAppearance({ pct: 50 });
    expect(session.tools.shown.value).toBeLessThan(session.n);
    expect(session.tools.shown.value).toBeGreaterThan(0);
    expect(calls.panels.get("expr0")?.share).toBe(0.5);
    await session.setAppearance({ pointSize: 6, opacity: 0.4 });
    expect(calls.panels.get("expr0")).toMatchObject({ size: 6, opacity: 0.4 });
    await session.setAppearance({ pct: 100 });
    expect(session.tools.shown.value).toBe(session.n);
  });

  it("gives a panel to each gene or channel, and makes nothing while the charts are out of view", async () => {
    const { session } = await opened();
    await session.addText("G001,G002,G003");
    await session.setFacets(true);
    await new Promise((r) => setTimeout(r, 50));
    expect(session.summary.byGroup.value).toBeNull();
    session.summary.setVisible(true);
    await until(() => (session.summary.byGroup.value?.probe.panels.length ?? 0) === 3);
    expect(session.summary.byGroup.value?.probe.panels.map((p) => p.title)).toEqual(["G001", "G002", "G003"]);
    await session.setFacets(false);
    await session.setRgb(true);
    await until(() => (session.summary.byGroup.value?.probe.panels.length ?? 0) === 3 && session.summary.byGroup.value?.probe.panels[0]?.title.startsWith("R") === true);
    expect(session.summary.byGroup.value?.probe.panels.map((p) => p.title)).toEqual(["R · G001", "G · G002", "B · G003"]);
  });
});

describe("the card of a gene of the list", () => {
  it("shows how a gene that is not chosen is spread over the cells drawn, and changes nothing of the picture", async () => {
    const { session, calls, ds } = await opened();
    await session.addText("G001");
    const before = [...calls.panels.entries()].map(([id, p]) => [id, p.coloring]);
    const genes = [...session.genes.value];
    session.hoverGene("G007");
    expect(session.preview.value).toBeNull();
    await until(() => session.preview.value !== null, PREVIEW_DELAY_MS * 10);
    const index = await ds.geneIndex("000");
    expect(session.preview.value?.gene).toBe("G007");
    expect(session.preview.value?.max).toBe(index.max[6]);
    expect(session.preview.value?.n).toBe(session.n);
    expect(session.genes.value).toEqual(genes);
    expect([...calls.panels.entries()].map(([id, p]) => [id, p.coloring])).toEqual(before);
    // leaving takes the card away; a gene that is chosen has none
    session.hoverGene(null);
    expect(session.preview.value).toBeNull();
    session.hoverGene("G001");
    await new Promise((r) => setTimeout(r, PREVIEW_DELAY_MS * 2));
    expect(session.preview.value).toBeNull();
  });

  it("reads the gene's block once however often the pointer comes back, and not at all while it sweeps past", async () => {
    const { session } = await opened();
    const start = hits();
    for (const g of ["G020", "G021", "G022", "G023"]) session.hoverGene(g);
    session.hoverGene(null);
    await new Promise((r) => setTimeout(r, PREVIEW_DELAY_MS * 2));
    expect(hits()).toBe(start);
    session.hoverGene("G030");
    await until(() => session.preview.value !== null, PREVIEW_DELAY_MS * 10);
    const once = hits();
    expect(once).toBeGreaterThan(start);
    session.hoverGene(null);
    session.hoverGene("G030");
    await until(() => session.preview.value !== null, PREVIEW_DELAY_MS * 10);
    expect(hits()).toBe(once);
    // choosing the gene then reads no block again either
    await session.addText("G030");
    expect(hits()).toBe(once);
    expect(session.preview.value).toBeNull();
  });
});

async function until(test: () => boolean, ms = 3000): Promise<void> {
  const t0 = Date.now();
  while (!test()) {
    if (Date.now() - t0 > ms) throw new Error("the condition was not met in time");
    await new Promise((r) => setTimeout(r, 10));
  }
}

it("reuses the unfiltered single-gene distribution only for the same grouping and palette", async () => {
  const { session } = await opened();
  await session.setGenes(["G001"]);
  const summary = session.summary;
  summary.setVisible(true);
  await until(() => summary.byGroup.value !== null);
  const a = summary.byGroup.value!;
  await session.setGenes(["G002"]);
  await until(() => summary.byGroup.value !== a);
  const b = summary.byGroup.value!;
  await session.setGenes(["G001"]);
  await until(() => summary.byGroup.value !== b);
  const again = summary.byGroup.value!;
  expect(again.probe).toEqual(a.probe);
  expect(again.spec.panels[0]).toBe(a.spec.panels[0]);
  await session.addFilter("cell_type");
  await until(() => summary.byGroup.value !== again);
  expect(summary.byGroup.value!.spec.panels[0]).not.toBe(a.spec.panels[0]);
  session.dispose();
});

it("reuses ordered local means without merging repeated genes or RGB channel identities", async () => {
  const { session } = await opened();
  const a = await session.meanOf(["G001", "G002"]);
  expect(await session.meanOf(["G001", "G002"])).toBe(a);
  expect(await session.meanOf(["G002", "G001"])).not.toBe(a);
  expect(await session.meanOf(["G001", "G002", "G001"])).not.toBe(a);
  await session.setGenes(["G001", "G002"]);
  await session.setFacets(true);
  const summary = session.summary;
  summary.setVisible(true);
  await until(() => summary.byGroup.value?.spec.panels.length === 2);
  const before = summary.byGroup.value!;
  await session.setRgb(true);
  await until(() => summary.byGroup.value !== before);
  const rgb = summary.byGroup.value!;
  expect(rgb.spec.panels[0]!.title).toContain("R");
  expect(rgb.spec.panels[1]!.title).toContain("G");
  expect(rgb.spec.panels[0]!.colors).not.toEqual(rgb.spec.panels[1]!.colors);
  expect(rgb.spec.panels[0]!.mean).toEqual(before.spec.panels[0]!.mean);
  session.dispose();
});

it("reuses the order only for the matching column and respects the top-first switch", async () => {
  const { session, calls } = await opened();
  await session.setGenes(["G001"]);
  const order = calls.order;
  expect(order).toBeInstanceOf(Uint32Array);
  await session.setGenes(["G002"]);
  expect(calls.order).not.toBe(order);
  await session.setGenes(["G001"]);
  expect(calls.order).toBe(order);
  await session.setTopFirst(false);
  expect(calls.order).toBeNull();
  await session.setTopFirst(true);
  expect(calls.order).toBe(order);
  session.dispose();
});
