// @vitest-environment happy-dom
// B-11: the metadata of a data set is configured from R's file of its columns
// and the recipe: every control is one change of the recipe, what the page
// shows is the recipe where it says something and R's default where it does
// not, and a data set of a thousand columns draws a screenful of them.
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import type { Store } from "@cnx/store";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { choiceOf, editColor, editExclude, editGroup, editLevelMove, editLevelOrder, editRename, levelColors, MetaError, orderedLevels, parseMetaView, previewColors, usedAs } from "../src/builder/metaview";
import type { MetaColumn, MetaView } from "../src/builder/metaview";
import { COLUMN_LIST_HEIGHT, COLUMN_ROW } from "../src/builder/metapanel";
import { FakeBuilderPort, statePayload } from "./helpers/builder-port";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const running: Started[] = [];
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
});

const levels = (names: string[], over: Partial<{ colors: Array<string | null>; na: number | null }> = {}) => ({ names, counts: names.map((_, i) => 10 + i), colors: over.colors ?? names.map(() => null), na: over.na ?? null });
const group = (name: string, names: string[], over: Parameters<typeof levels>[1] = {}): MetaColumn => ({ name, kind: "categorical", group: true, why: null, n_levels: names.length, levels: levels(names, over) });
const number = (name: string): MetaColumn => ({ name, kind: "numeric", group: false, why: "a number, kept as metadata", n_levels: null, levels: null });

/** The file R writes, for the columns given. */
function metaFile(columns: MetaColumn[], over: Partial<MetaView> = {}): MetaView {
  return {
    n_cells: 80,
    columns,
    defaults: { groups: ["cluster", "sample"], main_group: "cluster", palette: "cerebro", roles: { nUMI: "nCount_RNA", nGene: "nFeature_RNA", cell_cycle: [] } },
    options: { nUMI: ["nCount_RNA"], nGene: ["nFeature_RNA"], sample: ["sample", "cluster"], cell_cycle: [] },
    palettes: { cerebro: ["#FFC312", "#C4E538", "#12CBC4", "#FDA7DF"], distinct: ["#1F78C8", "#FF0000", "#33A02C", "#6A33C2"], okabe_ito: ["#E69F00", "#56B4E9", "#009E73", "#F0E442"], hue: { "1": ["#F8766D"], "2": ["#F8766D", "#00BFC4"], "3": ["#F8766D", "#00BA38", "#619CFF"] } },
    own_colors: false,
    left_out: [],
    ...over,
  };
}

const small = (): MetaView => metaFile([group("cluster", ["0", "1", "2"]), group("sample", ["s1", "s2"]), number("nCount_RNA"), number("nFeature_RNA"), group("batch", ["a", "b"], { na: 1 })]);

function fakeStore(files: Record<string, unknown>): Store {
  const get = async (task: { url: string }): Promise<unknown> => {
    const key = Object.keys(files).find((k) => task.url.endsWith(k));
    if (key === undefined) throw new Error(`no file ${task.url}`);
    return files[key];
  };
  return { get, stats: () => ({ entries: 0, bytes: 0, started: 0, shared: 0, evictions: 0 }), clear: () => undefined, close: () => undefined } as unknown as Store;
}

type DatasetMeta = Record<string, unknown> | undefined;

/** A page with one data set whose values are written, the file of its columns in the store, and the recipe's `meta` as given. */
async function open(view: unknown, meta: DatasetMeta = undefined, over: { values?: "pending" | "ready" } = {}): Promise<{ port: FakeBuilderPort; started: Started }> {
  document.body.innerHTML = '<div id="bld-app"></div>';
  const port = new FakeBuilderPort();
  const started = startBuilder({ doc: document, boot: { name: "Builder" }, port, store: fakeStore({ "d01-aaaaaaaaaa.meta.json": view }) });
  running.push(started);
  port.connect();
  const payload = statePayload({ names: ["PBMC"], datasets: [{ id: "d01", name: "PBMC", status: "configurable", detail: null, values: over.values ?? "ready", columns: [{ name: "cluster", type: "factor" }], reductions: [], meta: { url: "bld-preview-x/d01-aaaaaaaaaa.meta.json", fingerprint: "k1" } }] });
  const recipe = JSON.parse(payload.recipe as string) as { datasets: Array<Record<string, unknown>> };
  if (meta !== undefined) recipe.datasets[0]!.meta = meta;
  payload.recipe = JSON.stringify(recipe);
  port.receive("bld_state", payload);
  await flush();
  await flush();
  return { port, started };
}

const q = <T extends Element = HTMLElement>(s: string): T => document.querySelector<T>(s)!;
const qa = (s: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(s)];
const edits = (port: FakeBuilderPort) => port.of("bld_edit").map((e) => ({ path: e.path, value: e.value }));
const click = (el: Element) => act(() => (el as HTMLElement).click());

describe("the file R writes", () => {
  it("is read as it is, and a file with a part missing is an error that says which", () => {
    const view = parseMetaView(JSON.parse(JSON.stringify(small())));
    expect(view.columns.map((c) => c.name)).toEqual(["cluster", "sample", "nCount_RNA", "nFeature_RNA", "batch"]);
    const broken = JSON.parse(JSON.stringify(small())) as Record<string, unknown>;
    delete broken.defaults;
    expect(() => parseMetaView(broken)).toThrow(MetaError);
    expect(() => parseMetaView(broken)).toThrow(/meta\.defaults/);
    const bad = JSON.parse(JSON.stringify(small())) as { columns: Array<Record<string, unknown>> };
    bad.columns[0]!.kind = "text";
    expect(() => parseMetaView(bad)).toThrow(/columns\[0\]\.kind/);
    const ragged = JSON.parse(JSON.stringify(small())) as { columns: Array<{ levels: { counts: number[] } }> };
    ragged.columns[0]!.levels.counts = [1];
    expect(() => parseMetaView(ragged)).toThrow(/different lengths/);
  });
});

describe("what the choice is", () => {
  const view = small();

  it("is R's default where the recipe says nothing, and the recipe where it does", () => {
    expect(choiceOf(undefined, view)).toMatchObject({ groups: ["cluster", "sample"], main: "cluster", palette: "cerebro", exclude: [], roles: { nUMI: "nCount_RNA", sample: null } });
    const set = choiceOf({ id: "d01", name: "x", source: { kind: "example", id: "e" }, meta: { groups: ["sample"], palette: "hue", roles: { sample: "sample" } } }, view);
    expect(set).toMatchObject({ groups: ["sample"], main: "sample", palette: "hue", roles: { nUMI: "nCount_RNA", sample: "sample" } });
  });

  it("colours a level from the palette by its place, leaves the level of missing values grey, and puts the user's colour over it", () => {
    const batch = view.columns[4]!;
    const cluster = view.columns[0]!;
    const base = choiceOf(undefined, view);
    expect(levelColors(view, base, cluster)).toEqual(["#FFC312", "#C4E538", "#12CBC4"]);
    // the level of missing values is not counted, and cannot be chosen
    expect(levelColors(view, base, batch)).toEqual(["#FFC312", "#898989"]);
    expect(levelColors(view, { ...base, palette: "hue" }, cluster)).toEqual(["#F8766D", "#00BA38", "#619CFF"]);
    expect(levelColors(view, { ...base, palette: "hue" }, batch)).toEqual(["#F8766D", "#898989"]);
    const mine = { ...base, colors: { cluster: { "1": "#112233" }, batch: { b: "#445566" } } };
    expect(levelColors(view, mine, cluster)).toEqual(["#FFC312", "#112233", "#12CBC4"]);
    expect(levelColors(view, mine, batch)[1]).toBe("#898989");
    expect(previewColors(view, mine, "cluster")).toEqual({ "0": "#FFC312", "1": "#112233", "2": "#12CBC4" });
    expect(previewColors(view, mine, "nCount_RNA")).toBeNull();
  });

  it("takes the data set's own colours for the palette `dataset`, and the Viewer's where a level has none", () => {
    const own = metaFile([group("cluster", ["0", "1", "2"], { colors: ["#AA0000", null, "#00BB00"] })], { own_colors: true });
    const c = choiceOf(undefined, own);
    expect(levelColors(own, { ...c, palette: "dataset" }, own.columns[0]!)).toEqual(["#AA0000", "#C4E538", "#00BB00"]);
  });

  it("says where a column is used, so it cannot be left out", () => {
    const c = choiceOf(undefined, view);
    expect(usedAs(c, "cluster")).toBe("a grouping column");
    expect(usedAs(c, "nCount_RNA")).toBe("the UMI column");
    expect(usedAs(c, "batch")).toBeNull();
  });
});

describe("the edits", () => {
  const view = small();
  const base = choiceOf(undefined, view);

  it("take a column into the groups or out of them in one change, and the main group moves when it leaves", () => {
    expect(editGroup("d01", undefined, base, "batch", true)).toEqual({ path: ["datasets", "d01", "meta"], value: { groups: ["cluster", "sample", "batch"], main_group: "cluster" } });
    expect(editGroup("d01", undefined, base, "cluster", false)).toEqual({ path: ["datasets", "d01", "meta"], value: { groups: ["sample"], main_group: "sample" } });
    // the rest of what the recipe says stays
    const set = { id: "d01", name: "x", source: { kind: "example" as const, id: "e" }, meta: { palette: "hue" as const, exclude: ["batch"] } };
    expect(editGroup("d01", set, choiceOf(set, view), "sample", false)?.value).toEqual({ palette: "hue", exclude: ["batch"], groups: ["cluster"], main_group: "cluster" });
    // the last one cannot leave
    expect(editGroup("d01", undefined, choiceOf({ ...set, meta: { groups: ["sample"] } }, view), "sample", false)).toBeNull();
  });

  it("leave out, rename and colour by the paths the recipe has", () => {
    expect(editExclude("d01", base, "batch", true)).toEqual({ path: ["datasets", "d01", "meta", "exclude"], value: ["batch"] });
    expect(editExclude("d01", { ...base, exclude: ["batch"] }, "batch", false).value).toBeNull();
    expect(editRename("d01", "cluster", "Cell type")).toEqual({ path: ["datasets", "d01", "meta", "rename", "cluster"], value: "Cell type" });
    expect(editRename("d01", "cluster", "cluster").value).toBeNull();
    expect(editRename("d01", "cluster", "  ").value).toBeNull();
    expect(editColor("d01", "cluster", "1", "#aabbcc")).toEqual({ path: ["datasets", "d01", "meta", "colors", "cluster", "1"], value: "#AABBCC" });
    expect(editColor("d01", "cluster", "1", null)?.value).toBeNull();
    expect(editColor("d01", "cluster", "1", "red")).toBeNull();
  });
});

describe("the order of the levels", () => {
  const view = small();
  const cluster = view.columns[0] as MetaColumn;
  const batch = view.columns[4] as MetaColumn;
  const base = choiceOf(undefined, view);

  it("is the file's until the user gives one, and the level of missing values is never in it", () => {
    expect(orderedLevels(base, cluster)).toEqual(["0", "1", "2"]);
    expect(orderedLevels(base, batch)).toEqual(["a"]);
    expect(orderedLevels({ ...base, levelOrder: { cluster: ["2", "0", "1"] } }, cluster)).toEqual(["2", "0", "1"]);
    // a level the order does not name comes after the ones it does; one that is not there is not shown
    expect(orderedLevels({ ...base, levelOrder: { cluster: ["2", "zz"] } }, cluster)).toEqual(["2", "0", "1"]);
  });

  it("is one change of the recipe for a level moved, and none is kept where it is the file's order again", () => {
    expect(editLevelMove("d01", base, cluster, "2", -1)).toEqual({ path: ["datasets", "d01", "meta", "level_order", "cluster"], value: ["0", "2", "1"] });
    expect(editLevelMove("d01", base, cluster, "0", 1)?.value).toEqual(["1", "0", "2"]);
    // not past the ends
    expect(editLevelMove("d01", base, cluster, "0", -1)).toBeNull();
    expect(editLevelMove("d01", base, cluster, "2", 1)).toBeNull();
    expect(editLevelMove("d01", base, cluster, "nope", 1)).toBeNull();
    // back to the file's order takes the entry away
    const moved = { ...base, levelOrder: { cluster: ["0", "2", "1"] } };
    expect(editLevelMove("d01", moved, cluster, "1", -1)?.value).toBeNull();
    expect(editLevelOrder("d01", cluster, ["0", "1", "2"]).value).toBeNull();
  });
});

describe("the page of the metadata", () => {
  it("is not there while the values are being written: only the columns and their types are, and not to be changed", async () => {
    await open(small(), undefined, { values: "pending" });
    expect(document.querySelector('[data-field="meta"]')).toBeNull();
    expect(qa('[data-list="columns"] li')).toHaveLength(1);
  });

  it("lists the columns, with the groups ticked as R's defaults say, before the recipe says anything", async () => {
    await open(small());
    expect(qa(".bld-column")).toHaveLength(5);
    const ticked = qa(".bld-column").filter((r) => r.querySelector<HTMLInputElement>(".bld-column-group")!.checked);
    expect(ticked.map((r) => r.dataset.column)).toEqual(["cluster", "sample"]);
    expect(q<HTMLSelectElement>('[data-field="meta.main_group"]').value).toBe("cluster");
    expect(q<HTMLSelectElement>('[data-field="meta.palette"]').value).toBe("cerebro");
    expect(q<HTMLSelectElement>('[data-field="meta.roles.nUMI"]').value).toBe("nCount_RNA");
    // the palette `dataset` is not offered for a data set without colours of its own
    expect(qa('[data-field="meta.palette"] option').map((o) => o.getAttribute("value"))).not.toContain("dataset");
    // a column that cannot be a group has a box that says why
    const num = q<HTMLInputElement>('[data-column="nCount_RNA"] .bld-column-group');
    expect(num.disabled).toBe(true);
    expect(num.title).toMatch(/a number/);
  });

  it("sends one change for each control, and nothing else", async () => {
    const { port } = await open(small());
    await click(q('[data-column="batch"] .bld-column-group'));
    expect(edits(port).at(-1)).toEqual({ path: ["datasets", "d01", "meta"], value: { groups: ["cluster", "sample", "batch"], main_group: "cluster" } });
    await click(q('[data-column="batch"] .bld-column-out'));
    expect(edits(port).at(-1)).toEqual({ path: ["datasets", "d01", "meta", "exclude"], value: ["batch"] });
    const palette = q<HTMLSelectElement>('[data-field="meta.palette"]');
    palette.value = "okabe_ito";
    await act(() => void palette.dispatchEvent(new Event("change", { bubbles: true })));
    expect(edits(port).at(-1)).toEqual({ path: ["datasets", "d01", "meta", "palette"], value: "okabe_ito" });
    const sample = q<HTMLSelectElement>('[data-field="meta.roles.sample"]');
    sample.value = "sample";
    await act(() => void sample.dispatchEvent(new Event("change", { bubbles: true })));
    expect(edits(port).at(-1)).toEqual({ path: ["datasets", "d01", "meta", "roles", "sample"], value: "sample" });
    expect(edits(port)).toHaveLength(4);
    // nothing but edits goes to R: no action
    expect(port.of("bld_action").filter((a) => a.action !== "sync" && a.action !== "focus")).toEqual([]);
  });

  it("keeps a column that is used from being left out, and the last group from being taken away", async () => {
    await open(small(), { groups: ["cluster"] });
    expect(q<HTMLInputElement>('[data-column="cluster"] .bld-column-out').disabled).toBe(true);
    expect(q<HTMLInputElement>('[data-column="cluster"] .bld-column-out').title).toMatch(/grouping column/);
    expect(q<HTMLInputElement>('[data-column="cluster"] .bld-column-group').disabled).toBe(true);
    expect(q<HTMLInputElement>('[data-column="sample"] .bld-column-out').disabled).toBe(false);
    expect(q<HTMLInputElement>('[data-column="nCount_RNA"] .bld-column-out').disabled).toBe(true);
  });

  it("renames a column when the name is committed, and shows the name it will have", async () => {
    const { port } = await open(small(), { rename: { sample: "Patient" } });
    expect(q('[data-column="sample"] .bld-column-name').textContent).toContain("Patient");
    expect(q('[data-column="sample"] .bld-column-name').textContent).toContain("was sample");
    await click(q('[data-column="cluster"] .bld-column-name'));
    const box = q<HTMLInputElement>('[data-field="meta.rename"]');
    expect(box.value).toBe("cluster");
    box.value = "Cell type";
    await act(() => void box.dispatchEvent(new Event("input", { bubbles: true })));
    await act(() => void box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(edits(port).at(-1)).toEqual({ path: ["datasets", "d01", "meta", "rename", "cluster"], value: "Cell type" });
  });

  it("shows the levels of the column that is open with their cells and colours, and a colour chosen is one change in capitals", async () => {
    const { port } = await open(small(), { colors: { cluster: { "1": "#112233" } } });
    // the main group is open at first
    const rows = qa('[data-list="levels"] li');
    expect(rows.map((r) => r.dataset.level)).toEqual(["0", "1", "2"]);
    expect(rows[1]!.textContent).toContain("11 cells");
    expect(rows[1]!.textContent).toContain("#112233");
    expect(rows[0]!.textContent).toContain("#FFC312");
    // the one the user chose can be taken back; the others cannot
    expect(rows[1]!.querySelector('[data-action="color-reset"]')).not.toBeNull();
    expect(rows[0]!.querySelector('[data-action="color-reset"]')).toBeNull();
    await click(rows[1]!.querySelector('[data-action="color-reset"]')!);
    expect(edits(port).at(-1)).toEqual({ path: ["datasets", "d01", "meta", "colors", "cluster", "1"], value: null });
    // a swatch of the picker
    await click(rows[0]!.querySelector(".cnx-color-button")!);
    await click(rows[0]!.querySelector(".cnx-swatch")!);
    expect(edits(port).at(-1)?.path).toEqual(["datasets", "d01", "meta", "colors", "cluster", "0"]);
    expect(edits(port).at(-1)?.value).toMatch(/^#[0-9A-F]{6}$/);
    // the level of missing values is grey and not to be chosen
    await click(q('[data-column="batch"] .bld-column-name'));
    const batch = qa('[data-list="levels"] li');
    expect(batch[1]!.querySelector(".cnx-color-button")).toBeNull();
    expect(batch[1]!.textContent).toContain("b");
  });

  it("moves a level earlier or later with one change each, and takes the order back", async () => {
    const { port } = await open(small(), { level_order: { cluster: ["2", "0", "1"] } });
    const rows = () => qa('[data-list="levels"] li');
    // the page shows the order of the recipe, and the ends cannot go further
    expect(rows().map((r) => r.dataset.level)).toEqual(["2", "0", "1"]);
    expect(rows()[0]!.querySelector<HTMLButtonElement>('[data-action="level-earlier"]')!.disabled).toBe(true);
    expect(rows()[2]!.querySelector<HTMLButtonElement>('[data-action="level-later"]')!.disabled).toBe(true);
    // colours stay with their levels: the first of the palette is still the level "0"'s
    expect(rows()[1]!.textContent).toContain("#FFC312");
    await click(rows()[1]!.querySelector('[data-action="level-earlier"]')!);
    expect(edits(port).at(-1)).toEqual({ path: ["datasets", "d01", "meta", "level_order", "cluster"], value: ["0", "2", "1"] });
    await click(rows()[0]!.querySelector('[data-action="level-later"]')!);
    expect(edits(port).at(-1)?.value).toEqual(["0", "2", "1"]);
    await click(q('[data-action="order-reset"]'));
    expect(edits(port).at(-1)).toEqual({ path: ["datasets", "d01", "meta", "level_order", "cluster"], value: null });
    // no buttons for the level of missing values, and the page of a column with one level to put has none
    await click(q('[data-column="batch"] .bld-column-name'));
    expect(qa('[data-list="levels"] [data-action="level-earlier"]')).toHaveLength(0);
    expect(document.querySelector('[data-action="order-reset"]')).toBeNull();
  });

  it("offers the cell cycle columns R found, and the palette `dataset` when the data set has colours", async () => {
    const view = metaFile([group("cluster", ["0", "1"], { colors: ["#AA0000", "#00BB00"] }), group("Phase", ["G1", "S", "G2M"])], {
      options: { nUMI: [], nGene: [], sample: ["cluster"], cell_cycle: ["Phase"] },
      defaults: { groups: ["cluster"], main_group: "cluster", palette: "dataset", roles: { nUMI: null, nGene: null, cell_cycle: ["Phase"] } },
      own_colors: true,
    });
    const { port } = await open(view);
    expect(qa('[data-field="meta.palette"] option').map((o) => o.getAttribute("value"))).toContain("dataset");
    expect(q<HTMLSelectElement>('[data-field="meta.palette"]').value).toBe("dataset");
    const box = q<HTMLInputElement>('[data-field="meta.roles.cell_cycle.Phase"]');
    expect(box.checked).toBe(true);
    await click(box);
    expect(edits(port).at(-1)).toEqual({ path: ["datasets", "d01", "meta", "roles", "cell_cycle"], value: [] });
    // no column fits: the choice says so and cannot be changed
    expect(q<HTMLSelectElement>('[data-field="meta.roles.nUMI"]').disabled).toBe(true);
  });

  it("says why when the file of the columns cannot be read or does not fit", async () => {
    await open({ columns: [] });
    expect(q('[data-field="meta.error"]').textContent).toMatch(/could not be listed/);
    expect(document.querySelector(".bld-column")).toBeNull();
  });
});

describe("a data set of a thousand columns", () => {
  const many = (n: number): MetaView =>
    metaFile(
      Array.from({ length: n }, (_, i) => (i % 3 === 0 ? number(`num_${i}`) : group(`col_${String(i).padStart(4, "0")}`, ["a", "b", "c"]))),
      { defaults: { groups: ["col_0001"], main_group: "col_0001", palette: "cerebro", roles: { nUMI: null, nGene: null, cell_cycle: [] } }, options: { nUMI: [], nGene: [], sample: [], cell_cycle: [] } },
    );

  it("draws only the rows in view, and the other rows when it is scrolled", async () => {
    const t0 = performance.now();
    await open(many(1000));
    const ms = performance.now() - t0;
    const list = q('[data-field="meta.groups"]');
    expect(list.dataset.count).toBe("1000");
    const rendered = qa(".bld-column");
    // a screenful (and the few rows kept above and below it), not a thousand
    const inView = Math.ceil(COLUMN_LIST_HEIGHT / COLUMN_ROW);
    expect(rendered.length).toBeLessThanOrEqual(inView + 8);
    expect(rendered.length).toBeGreaterThan(0);
    expect(rendered[0]!.dataset.column).toBe("num_0");
    // the whole of the list is as tall as a thousand rows, so the scroll bar is true
    expect(q(".bld-vspace").style.height).toBe(`${1000 * COLUMN_ROW}px`);
    console.log(`[B-11] 1000 columns: ${rendered.length} rows drawn of 1000, page ready in ${ms.toFixed(0)} ms (happy-dom, under load)`);
    // scrolled to the end, the first rows are gone and the last are there
    list.scrollTop = 1000 * COLUMN_ROW - COLUMN_LIST_HEIGHT;
    await act(() => void list.dispatchEvent(new Event("scroll")));
    const after = qa(".bld-column").map((r) => r.dataset.column);
    expect(after.length).toBeLessThanOrEqual(inView + 8);
    expect(after).not.toContain("num_0");
    expect(after).toContain("num_999");
    expect(after).toContain("col_0998");
    expect(qa('[role="listitem"]').at(-1)!.getAttribute("aria-posinset")).toBe("1000");
  });

  it("narrows to the columns that have the text in their names", async () => {
    await open(many(1000));
    const box = q<HTMLInputElement>('[data-field="meta.filter"]');
    box.value = "col_099";
    await act(() => void box.dispatchEvent(new Event("input", { bubbles: true })));
    expect(q('[data-field="meta.groups"]').dataset.count).toBe("6");
    expect(qa(".bld-column").map((r) => r.dataset.column)).toEqual(["col_0991", "col_0992", "col_0994", "col_0995", "col_0997", "col_0998"]);
    box.value = "no such column";
    await act(() => void box.dispatchEvent(new Event("input", { bubbles: true })));
    expect(q('[data-field="meta.groups"]').dataset.count).toBe("0");
    expect(document.body.textContent).toContain("No column has that in its name.");
  });
});
