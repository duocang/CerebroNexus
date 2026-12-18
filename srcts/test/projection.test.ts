// P-01: the colours of the levels, the author's starting choices, and the
// page's session: changing what is shown asks the store for what is missing and
// tells the renderer, and nothing else.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import { DEFAULT_PALETTE, extendPalette, levelColors } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import type { PanelSpec, SpaceInput } from "@cnx/render";
import { createPicker, pointInPolygon } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import { dataToPanel, restoreState, selectedRows, serializeState } from "@cnx/state";
import { decodeSelection } from "@cnx/bridge";
import type { Bridge, EncodedSelection } from "@cnx/bridge";
import type { Store } from "@cnx/store";
import { groupNames, initialChoice, warmProjection } from "../src/pages/projection/data";
import { ProjectionSession } from "../src/pages/projection/session";
import type { RendererPort } from "../src/pages/projection/session";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

describe("colours of the levels", () => {
  it("are the built-in palette up to 40, then each the farthest from the others, as the Builder makes them", () => {
    expect(extendPalette(DEFAULT_PALETTE, 3)).toEqual(["#FFC312", "#C4E538", "#12CBC4"]);
    // the values of R's eng_palette_extend(ENG_PALETTE_CEREBRO, 45)
    expect(extendPalette(DEFAULT_PALETTE, 45).slice(40)).toEqual(["#0000FF", "#00FF00", "#FF00FF", "#424D00", "#00FF90"]);
  });

  it("do not change when a level is added", () => {
    const a = extendPalette(DEFAULT_PALETTE, 41);
    const b = extendPalette(DEFAULT_PALETTE, 42);
    expect(b.slice(0, 41)).toEqual(a);
    expect(a).toHaveLength(41);
  });

  it("take the author's colours, then the user's choice, over the built-in ones", () => {
    expect(levelColors(3, null)).toEqual(DEFAULT_PALETTE.slice(0, 3));
    expect(levelColors(3, ["#112233", null, "#445566"])).toEqual(["#112233", DEFAULT_PALETTE[1], "#445566"]);
    expect(levelColors(3, ["#112233", null, "#445566"], ["#000000"])).toEqual(["#000000", DEFAULT_PALETTE[1], "#445566"]);
  });
});

const meta = (name: string, kind: string) => ({ name, kind });
function manifestOf(over: Record<string, unknown>): Manifest {
  return {
    n_cells: 10,
    meta: [meta("cluster", "categorical"), meta("cell_type", "categorical"), meta("nUMI", "numeric")],
    groups: { columns: ["cluster", "cell_type"], main_group: "cluster", cell_cycle: null },
    projections: [
      { id: "000", name: "umap" },
      { id: "001", name: "pca" },
    ],
    defaults: null,
    ...over,
  } as unknown as Manifest;
}

describe("the starting choices", () => {
  it("only starts the author's two reads and respects a closed dataset", async () => {
    const m = manifestOf({
      defaults: { projection: "pca", color_by: "cell_type" },
      projections: [{ id: "000", name: "umap", res: "other" }, { id: "001", name: "pca", res: "coords" }],
      meta: [{ ...meta("cluster", "categorical"), res: "unused" }, { ...meta("cell_type", "categorical"), res: "codes" }],
    });
    const got: string[] = [];
    const dataset = { manifest: async () => m, closed: false, array: async (name: string) => got.push(name) };
    await warmProjection(dataset as unknown as Dataset);
    dataset.closed = true;
    await warmProjection(dataset as unknown as Dataset);
    expect(got).toEqual(["coords", "codes"]);
  });

  it("are the first projection and the main group when the author said nothing", () => {
    expect(initialChoice(manifestOf({}))).toEqual({ projection: "000", group: "cluster" });
  });

  it("are the author's projection and colour column when given", () => {
    const m = manifestOf({ defaults: { projection: "pca", color_by: "cell_type" } });
    expect(initialChoice(m)).toEqual({ projection: "001", group: "cell_type" });
  });

  it("ignore a default that is not there, and offer only grouping columns", () => {
    const m = manifestOf({ defaults: { projection: "nope", color_by: "nUMI" } });
    expect(initialChoice(m)).toEqual({ projection: "000", group: "cluster" });
    expect(groupNames(m)).toEqual(["cluster", "cell_type"]);
    // no registered groups: every categorical column
    expect(groupNames(manifestOf({ groups: { columns: [], main_group: null, cell_cycle: null } }))).toEqual(["cluster", "cell_type"]);
  });

  it("refuse a data set with no projection", () => {
    expect(() => initialChoice(manifestOf({ projections: [] }))).toThrow(/no projection/);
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
  spaces: { id: string; input: SpaceInput }[];
  panels: PanelSpec[];
  flags: Uint8Array[];
  invalidated: number;
}
function fakeRenderer(): { port: RendererPort; calls: Calls } {
  const calls: Calls = { spaces: [], panels: [], flags: [], invalidated: 0 };
  const port: RendererPort = {
    addSpace: (id, input) => void calls.spaces.push({ id, input }),
    removeSpace: () => undefined,
    setFlags: (_id, flags) => void calls.flags.push(flags),
    setOrder: () => undefined,
    setPanel: (_id, spec) => void calls.panels.push(spec),
    invalidate: () => void (calls.invalidated += 1),
  };
  return { port, calls };
}

const open: Picker[] = [];
afterAll(() => open.forEach((p) => p.close()));

async function opened(): Promise<{ ds: Dataset; session: ProjectionSession; calls: Calls }> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  const { port, calls } = fakeRenderer();
  const picker = createPicker(pickers.create());
  open.push(picker);
  const session = new ProjectionSession(ds, await ds.manifest(), port, picker);
  session.resize({ width: 600, height: 400 });
  await session.open();
  return { ds, session, calls };
}
const hits = (rel: string) => server.hits.get(`/tiny.cnx/${rel}`) ?? 0;

describe("the page's session", () => {
  it("opens on the author's projection and colour column and draws the cells", async () => {
    const { session, calls } = await opened();
    expect(session.status.value).toBe("ready");
    const panel = session.state.value.panels[0];
    expect(panel?.space).toEqual({ kind: "projection", id: "000" });
    expect(panel?.colorBy).toEqual({ kind: "meta", column: "cell_type" });
    expect(calls.spaces).toHaveLength(1);
    expect(calls.spaces[0]?.input.xy).toHaveLength(600);
    const spec = calls.panels.at(-1) as PanelSpec;
    expect(spec.coloring.kind).toBe("cat");
    expect(spec.size).toBe(4);
    expect(spec.opacity).toBeCloseTo(0.8);
    expect(spec.share).toBe(1);
    // the author's colours for cell_type
    expect(spec.coloring.kind === "cat" && spec.coloring.colors).toEqual(["#d95f02", "#7570b3", "#e7298a", "#1b9e77"]);
    expect(calls.flags.at(-1)?.every((f) => f === 0)).toBe(true);
  });

  it("starts with the point size, opacity and display choices the author preset in the Builder (B-17)", async () => {
    const catalog = new Catalog(store);
    catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
    const ds = catalog.select("tiny");
    const base = await ds.manifest();
    const manifest = {
      ...base,
      defaults: { ...base.defaults, point_size: 2.5, point_opacity: 0.35, display: { cell_percent: 60, spatial_cell_percent: 25, projection_group_labels: true, projection_draw_border: true, keep_square: true } },
    } as Manifest;
    const { port, calls } = fakeRenderer();
    const session = new ProjectionSession(ds, manifest, port, null);
    session.resize({ width: 600, height: 400 });
    await session.open();
    const spec = calls.panels.at(-1) as PanelSpec;
    expect(spec.size).toBe(2.5);
    expect(spec.opacity).toBe(0.35);
    expect(session.state.value.appearance.pct).toBe(60);
    session.setAppearance({ pct: 100 });
    expect(session.state.value.appearance.pct).toBe(100);
    // the page's own switches start where the author put them; the plain key is the fallback of the page's own
    expect([session.look.labels.value, session.look.border.value, session.look.square.value]).toEqual([true, true, true]);
  });

  it("changes colour column, point size, opacity and share without a new upload or a new request", async () => {
    const { session, calls } = await opened();
    await session.setColumn("sample");
    await session.setColumn("cluster"); // loads one more column
    const before = { sp: calls.spaces.length, h: hits("proj/000.f32") };
    const meta0 = hits("meta/001.u8");
    await session.setColumn("sample");
    session.setAppearance({ pointSize: 2.5 });
    session.setAppearance({ opacity: 0.4 });
    session.setAppearance({ pct: 50 });
    expect(calls.spaces).toHaveLength(before.sp);
    expect(hits("proj/000.f32")).toBe(before.h);
    expect(hits("meta/001.u8")).toBe(meta0);
    const spec = calls.panels.at(-1) as PanelSpec;
    expect(spec.size).toBe(10);
    expect(spec.opacity).toBe(0.4);
    expect(spec.share).toBe(0.5);
    expect(session.pointSize.value).toBe(10);
    expect(spec.coloring.kind === "cat" && spec.coloring.colors).toHaveLength(3);
  });

  it("uploads each projection's coordinates once, and gives a 3D one its z and a 3D camera", async () => {
    const { session, calls } = await opened();
    await session.setProjection("001");
    expect(session.state.value.panels[0]?.camera.kind).toBe("3d");
    expect(calls.spaces.at(-1)?.input.z).toHaveLength(300);
    expect(calls.spaces.at(-1)?.input.xy).toHaveLength(600);
    await session.setProjection("000");
    await session.setProjection("001");
    expect(session.uploads).toEqual(["000", "001"]);
    expect(session.state.value.panels[0]?.camera.kind).toBe("3d");
    await session.setProjection("002");
    expect(session.state.value.panels[0]?.camera.kind).toBe("2d");
  });

  it("keeps the last ask when two come at once, and says what went wrong", async () => {
    const { session } = await opened();
    const first = session.setProjection("002");
    const second = session.setProjection("000");
    await Promise.all([first, second]);
    expect(session.state.value.panels[0]?.space.id).toBe("000");
    expect(session.status.value).toBe("ready");
    await session.setColumn("not_a_column");
    expect(session.status.value).toBe("error");
    expect(session.error.value).toMatch(/not_a_column/);
  });
});

describe("the legend and hiding a level (P-02)", () => {
  const counts = (s: ProjectionSession) => s.legend.value.map((i) => i.count);

  it("counts the cells of each level, as the manifest does", async () => {
    const { session } = await opened();
    expect(session.legend.value.map((i) => i.label)).toEqual(["B cell", "Myeloid", "NK", "T cell"]);
    expect(counts(session)).toEqual([75, 75, 75, 75]);
    expect(session.legend.value.map((i) => i.color)).toEqual(["#d95f02", "#7570b3", "#e7298a", "#1b9e77"]);
    expect(session.shown.value).toBe(300);
  });

  it("hides a level: its points and its count go, the rest stay, and coordinates are not uploaded again", async () => {
    const { session, calls } = await opened();
    const uploads = calls.spaces.length;
    session.toggleLevel(1);
    expect(counts(session)).toEqual([75, 0, 75, 75]);
    expect(session.shown.value).toBe(225);
    expect(session.legend.value[1]?.hidden).toBe(true);
    // the flags of the hidden level's cells say hidden, nothing else does
    const codes = (session.group("cell_type") as { column: { codes: Uint8Array } }).column.codes;
    const flags = calls.flags.at(-1) as Uint8Array;
    for (let i = 0; i < 300; i++) expect(flags[i]).toBe(codes[i] === 1 ? 1 : 0);
    session.toggleLevel(1);
    expect(counts(session)).toEqual([75, 75, 75, 75]);
    expect(calls.spaces).toHaveLength(uploads);
  });

  it("isolates a level, and shows all again when it is already the only one", async () => {
    const { session } = await opened();
    session.isolateLevel(2);
    expect(counts(session)).toEqual([0, 0, 75, 0]);
    expect(session.shown.value).toBe(75);
    session.isolateLevel(2);
    expect(counts(session)).toEqual([75, 75, 75, 75]);
  });

  it("counts only the cells drawn when a share is shown", async () => {
    const { session } = await opened();
    session.setAppearance({ pct: 50 });
    expect(session.shown.value).toBe(150);
    expect(counts(session).reduce((a, b) => a + b, 0)).toBe(150);
    // the same cells stay when the share grows
    const small = [...counts(session)];
    session.setAppearance({ pct: 100 });
    expect(counts(session).every((c, i) => c >= (small[i] as number))).toBe(true);
  });

  it("a hidden level counts only while its column is the colour, and is still there when it comes back (CT-12)", async () => {
    const { session } = await opened();
    session.toggleLevel(0);
    expect(session.shown.value).toBe(225);
    await session.setColumn("sample");
    expect(counts(session)).toEqual([100, 100, 100]);
    expect(session.shown.value).toBe(300);
    expect(session.legend.value.map((i) => i.hidden)).toEqual([false, false, false]);
    await session.setColumn("cell_type");
    expect(session.shown.value).toBe(225);
    expect(session.legend.value[0]?.hidden).toBe(true);
  });
});


describe("selecting, moving and the selection's summary (P-03)", () => {
  /** The cells whose screen position is inside the polygon, by the CPU projection and the reference test. */
  async function expected(session: ProjectionSession, polygon: number[], drawn?: (i: number) => boolean): Promise<number[]> {
    const sp = (session as unknown as { spaces: Map<string, { xy: Float32Array; bounds: [[number, number], [number, number]] }> }).spaces.get("000") as { xy: Float32Array; bounds: [[number, number], [number, number]] };
    const cam = session.state.value.panels[0]?.camera;
    if (cam === undefined || cam.kind !== "2d") throw new Error("2D expected");
    const out: number[] = [];
    for (let i = 0; i < 300; i++) {
      const [px, py] = dataToPanel(cam, sp.bounds, { width: 600, height: 400 }, false, sp.xy[i * 2] as number, sp.xy[i * 2 + 1] as number);
      if ((drawn?.(i) ?? true) && pointInPolygon(px, py, polygon)) out.push(i);
    }
    return out;
  }
  const around = [150, 100, 450, 100, 450, 300, 150, 300];

  it("lasso selects the cells inside the polygon, as a hand count of the screen positions says", async () => {
    const { session } = await opened();
    const want = await expected(session, around);
    expect(want.length).toBeGreaterThan(20);
    expect(want.length).toBeLessThan(300);
    await session.lasso(Float32Array.from(around));
    const sel = session.state.value.selection;
    expect(sel).not.toBeNull();
    expect(selectedRows(sel as NonNullable<typeof sel>)).toEqual(want);
    expect(session.selected.value).toBe(want.length);
  });

  it("box selects the cells inside the rectangle", async () => {
    const { session } = await opened();
    await session.box({ x0: 150, y0: 100, x1: 450, y1: 300 });
    expect(selectedRows(session.state.value.selection as NonNullable<ReturnType<typeof session.state.peek>["selection"]>)).toEqual(await expected(session, around));
  });

  it("keeps the selection when the colour column, size or share changes, and clears it on request", async () => {
    const { session } = await opened();
    await session.lasso(Float32Array.from(around));
    const rows = selectedRows(session.state.value.selection as NonNullable<ReturnType<typeof session.state.peek>["selection"]>);
    await session.setColumn("sample");
    session.setAppearance({ pointSize: 2, opacity: 0.5 });
    expect(selectedRows(session.state.value.selection as NonNullable<ReturnType<typeof session.state.peek>["selection"]>)).toEqual(rows);
    session.clearSelection();
    expect(session.state.value.selection).toBeNull();
    expect(session.selected.value).toBe(0);
    expect(session.composition.value).toEqual([]);
  });

  it("does not pick cells that are hidden or not drawn, and does not count them as selected", async () => {
    const { session } = await opened();
    const codes = (session.group("cell_type") as { column: { codes: Uint8Array } }).column.codes;
    session.toggleLevel(3);
    await session.lasso(Float32Array.from(around));
    const want = await expected(session, around, (i) => codes[i] !== 3);
    expect(selectedRows(session.state.value.selection as NonNullable<ReturnType<typeof session.state.peek>["selection"]>)).toEqual(want);
    // showing the level again does not bring the cells back into a selection already made
    session.toggleLevel(3);
    expect(session.selected.value).toBe(want.length);
    // hiding a level after the selection leaves the selection and drops them from the count
    session.toggleLevel(0);
    const without = want.filter((i) => codes[i] !== 0);
    expect(session.selected.value).toBe(without.length);
  });

  it("sums the composition to the selection, with the biggest levels first", async () => {
    const { session } = await opened();
    await session.lasso(Float32Array.from(around));
    await new Promise((r) => setTimeout(r, 0));
    const rows = session.composition.value;
    expect(rows.reduce((a, r) => a + r.count, 0)).toBe(session.selected.value);
    expect(rows.map((r) => r.count)).toEqual([...rows.map((r) => r.count)].sort((a, b) => b - a));
    expect(rows.reduce((a, r) => a + r.percent, 0)).toBeCloseTo(100, 5);
    expect(session.compositionColumn).toBe("cell_type");
  });

  it("zooms about a point without moving it, resets, and focuses on the selection", async () => {
    const { session } = await opened();
    const cam0 = session.state.value.panels[0]?.camera;
    if (cam0?.kind !== "2d") throw new Error("2D expected");
    session.zoom(2, 100, 80);
    const cam1 = session.state.value.panels[0]?.camera;
    if (cam1?.kind !== "2d") throw new Error("2D expected");
    expect(cam1.zoom).toBeCloseTo(2);
    session.resetView();
    expect(session.state.value.panels[0]?.camera).toEqual(cam0);
    session.panPixels(30, 0);
    expect((session.state.value.panels[0]?.camera as { cx: number }).cx).not.toBe(cam0.cx);
    session.resetView();
    await session.box({ x0: 250, y0: 150, x1: 350, y1: 250 });
    session.focusSelection();
    const focused = session.state.value.panels[0]?.camera;
    expect(focused?.kind === "2d" && focused.zoom).toBeGreaterThan(1.5);
  });

  it("shows a selection but does not make one on a 3D view; there the picture is turned", async () => {
    const { session } = await opened();
    await session.setProjection("001");
    await session.lasso(Float32Array.from(around));
    expect(session.state.value.selection).toBeNull();
    const before = session.state.value.panels[0]?.camera;
    session.rotatePixels(40, 10);
    expect(session.state.value.panels[0]?.camera).not.toEqual(before);
  });
});

describe("filters (PRJ-126, PRJ-127)", () => {
  const root = path.resolve(import.meta.dirname, "../../tests/protocol-samples/tiny.cnx");
  let manifest: Manifest;
  beforeAll(async () => {
    manifest = await (await opened()).ds.manifest();
  });
  const column = (name: string) => manifest.meta.find((c) => c.name === name) as Manifest["meta"][number] & { res: { path: string; dtype: string } };
  const codes = (name: string) => new Uint8Array(readFileSync(path.join(root, column(name).res.path)));
  const numbers = (name: string) => {
    const b = readFileSync(path.join(root, column(name).res.path));
    return new Int32Array(b.buffer, b.byteOffset, b.byteLength / 4);
  };
  const count = (keep: (i: number) => boolean) => Array.from({ length: 300 }, (_, i) => i).filter(keep).length;

  it("lists the columns a filter may be put on, and starts with none", async () => {
    const { session } = await opened();
    expect(session.state.value.filters).toEqual([]);
    const names = session.filterable.map((c) => c.name);
    expect(names).toContain("sample");
    expect(names).toContain("nUMI");
    expect(names).not.toContain("barcode_label");
    expect(session.report().filters?.().active).toEqual([]);
  });

  it("keeps the cells of the levels it lists, and the status, legend and probe say the same", async () => {
    const { session } = await opened();
    await session.addFilter("sample");
    expect(session.shown.value).toBe(300);
    const sample = codes("sample");
    await session.changeFilter({ kind: "categorical", column: "sample", levels: [0] });
    expect(session.shown.value).toBe(count((i) => sample[i] === 0));
    expect(session.shown.value).toBeLessThan(300);
    expect(session.legend.value.reduce((a, r) => a + r.count, 0)).toBe(session.shown.value);
    expect(session.report().statusLine?.()).toEqual({ shown: session.shown.value, total: 300 });
    expect(session.report().filters?.().active).toEqual([{ kind: "categorical", column: "sample", levels: [session.levelsOf("sample")[0]] }]);
    expect(session.report().drawnRows?.(0)).toEqual(Array.from({ length: 300 }, (_, i) => i).filter((i) => sample[i] === 0));
  });

  it("stacks: a cell must pass every filter, a numeric bound is inclusive and an empty one is open", async () => {
    const { session } = await opened();
    const sample = codes("sample");
    const umi = numbers("nUMI");
    const cut = [...umi].sort((a, b) => a - b)[150] as number;
    await session.addFilter("sample");
    await session.changeFilter({ kind: "categorical", column: "sample", levels: [0, 1] });
    await session.addFilter("nUMI");
    expect(session.shown.value).toBe(count((i) => sample[i] !== 2));
    await session.changeFilter({ kind: "numeric", column: "nUMI", min: cut, max: null });
    expect(session.shown.value).toBe(count((i) => sample[i] !== 2 && (umi[i] as number) >= cut));
    await session.changeFilter({ kind: "numeric", column: "nUMI", min: cut, max: cut });
    expect(session.shown.value).toBe(count((i) => sample[i] !== 2 && umi[i] === cut));
    session.removeFilterOn("sample");
    expect(session.shown.value).toBe(count((i) => umi[i] === cut));
    session.removeFilterOn("nUMI");
    expect(session.shown.value).toBe(300);
    expect(session.state.value.filters).toEqual([]);
  });

  it("leaves no cell when nothing passes, says so, and recovers (PRJ-C-05)", async () => {
    const { session } = await opened();
    await session.addFilter("cluster");
    await session.changeFilter({ kind: "categorical", column: "cluster", levels: [] });
    expect(session.shown.value).toBe(0);
    const panel = session.report().panels()[0];
    expect(panel?.state).toBe("empty");
    expect(panel?.reason).toContain("No cells match these filters");
    expect(panel?.nVisible).toBe(0);
    await session.changeFilter({ kind: "categorical", column: "cluster", levels: [0] });
    expect(session.shown.value).toBeGreaterThan(0);
    expect(session.report().panels()[0]?.state).toBe("ready");
  });

  it("reads a column once, and a change of the filter asks for nothing more", async () => {
    const { session } = await opened();
    await session.addFilter("nUMI");
    const after = hits(column("nUMI").res.path);
    expect(after).toBe(1);
    await session.changeFilter({ kind: "numeric", column: "nUMI", min: 10, max: 5000 });
    await session.changeFilter({ kind: "numeric", column: "nUMI", min: null, max: null });
    session.removeFilterOn("nUMI");
    await session.addFilter("nUMI");
    expect(hits(column("nUMI").res.path)).toBe(after);
  });

  it("does not take a filter on a column that is not offered, or a second one on the same column", async () => {
    const { session } = await opened();
    await session.addFilter("barcode_label");
    await session.addFilter("not_a_column");
    expect(session.state.value.filters).toEqual([]);
    await session.addFilter("sample");
    await session.addFilter("sample");
    expect(session.state.value.filters).toHaveLength(1);
    await session.changeFilter({ kind: "numeric", column: "nUMI", min: 1, max: 2 });
    expect(session.state.value.filters).toHaveLength(1);
  });
});

describe("the card of a cell (PRJ-111 to PRJ-113)", () => {
  const root = path.resolve(import.meta.dirname, "../../tests/protocol-samples/tiny.cnx");
  let manifest: Manifest;
  beforeAll(async () => {
    manifest = await (await opened()).ds.manifest();
  });
  const fileOf = (name: string) => (manifest.meta.find((c) => c.name === name) as { res: { path: string } }).res.path;
  const codes = (name: string) => new Uint8Array(readFileSync(path.join(root, fileOf(name))));
  const names = () => readFileSync(path.join(root, (manifest.cells.names as { path: string }).path));

  /** Where a row is on the panel. */
  function pixel(session: ProjectionSession, row: number): [number, number] {
    const sp = (session as unknown as { spaces: Map<string, { xy: Float32Array; bounds: [[number, number], [number, number]] }> }).spaces.get("000") as { xy: Float32Array; bounds: [[number, number], [number, number]] };
    const cam = session.state.value.panels[0]?.camera;
    if (cam === undefined || cam.kind !== "2d") throw new Error("2D expected");
    return dataToPanel(cam, sp.bounds, { width: 600, height: 400 }, false, sp.xy[row * 2] as number, sp.xy[row * 2 + 1] as number) as [number, number];
  }
  const barcodes = async (ds: Dataset) => ds.cellNames();

  it("shows the barcode and the colour column's value of the point under the pointer, and nothing off the points", async () => {
    const { session, ds } = await opened();
    const [x, y] = pixel(session, 7);
    await session.hoverAt(x, y);
    const card = session.card.report();
    expect(card.stage).toBe("hover");
    expect(card.row).toBeGreaterThanOrEqual(0);
    const cellType = codes("cell_type");
    const levels = (manifest.meta.find((c) => c.name === "cell_type") as { levels: string[] }).levels;
    expect(card.title).toBe((await barcodes(ds))[card.row]);
    expect(Object.keys(card.values)[0]).toBe("cell_type");
    expect(card.values.cell_type).toBe(levels[cellType[card.row] as number]);
    expect(Object.keys(card.values).length).toBeLessThanOrEqual(6);
    expect(session.card.view.value.lead).toBe("Cell: ");
    await session.hoverAt(-500, -500);
    expect(session.card.report().stage).toBe("none");
  });

  it("is kept by a click, which also selects that cell; the pointer moving away changes nothing; Close keeps the selection", async () => {
    const { session } = await opened();
    const [x, y] = pixel(session, 11);
    await session.clickAt(x, y);
    const row = session.card.report().row;
    expect(session.card.report().stage).toBe("pinned");
    expect(selectedRows(session.state.value.selection as NonNullable<typeof session.state.value.selection>)).toEqual([row]);
    const [x2, y2] = pixel(session, (row + 40) % 300);
    await session.hoverAt(x2, y2);
    expect(session.card.report().row).toBe(row);
    session.card.close();
    expect(session.card.report().stage).toBe("none");
    expect(selectedRows(session.state.value.selection as NonNullable<typeof session.state.value.selection>)).toEqual([row]);
  });

  it("opens the whole record: the barcode, the position and every metadata column exactly as the files say", async () => {
    const { session } = await opened();
    const [x, y] = pixel(session, 21);
    await session.clickAt(x, y);
    await session.card.openDetails();
    const card = session.card.report();
    expect(card.stage).toBe("detail");
    const d = card.details as Record<string, string>;
    const row = card.row;
    expect(Object.keys(d).slice(0, 1)).toEqual(["Barcode"]);
    expect(d.Barcode).toBe(card.title);
    for (const c of manifest.meta) {
      if (c.kind === "categorical" && c.levels !== undefined) expect(d[c.name], c.name).toBe(c.levels[codes(c.name)[row] as number]);
    }
    const buf = readFileSync(path.join(root, fileOf("nUMI")));
    const umi = new Int32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
    expect(d.nUMI).toBe(String(umi[row]));
    const proj = manifest.projections[0] as { axes: string[]; res: { path: string } };
    const pb = readFileSync(path.join(root, proj.res.path));
    const xy = new Float32Array(pb.buffer, pb.byteOffset, pb.byteLength / 4);
    expect(d[proj.axes[0] as string]).toBe(String(Number((xy[row * 2] as number).toPrecision(7))));
    expect(d[proj.axes[1] as string]).toBe(String(Number((xy[row * 2 + 1] as number).toPrecision(7))));
    expect(names().length).toBeGreaterThan(0);
    const sections = session.card.view.value.sections as NonNullable<typeof session.card.view.value.sections>;
    expect(sections.map((s) => s.title)).toEqual(["Position", "Meta data"]);
    expect(sections.flatMap((s) => s.rows.map(([k]) => k))).toEqual(Object.keys(d).slice(1));
    session.card.closeDetails();
    expect(session.card.report().stage).toBe("none");
  });

  it("asks for the names once, however many cards are shown (CT-08)", async () => {
    const { session } = await opened();
    const before = hits((manifest.cells.names as { path: string }).path);
    for (const r of [3, 40, 90]) {
      const [x, y] = pixel(session, r);
      await session.hoverAt(x, y);
    }
    const [x, y] = pixel(session, 5);
    await session.clickAt(x, y);
    await session.card.openDetails();
    expect(hits((manifest.cells.names as { path: string }).path) - before).toBeLessThanOrEqual(1);
  });
});

describe("the colours of the levels (C-07)", () => {
  it("change the legend and the colours the renderer is given, and ask for nothing", async () => {
    const { session, calls } = await opened();
    const column = "cell_type";
    const before = session.legend.value.map((i) => i.color);
    const files = [...server.hits.entries()].reduce((a, [, n]) => a + n, 0);
    const chosen = before.map((_, i) => (i === 0 ? "#010203" : (before[i] as string)));
    session.usePalette({ [column]: chosen });
    expect(session.legend.value[0]?.color).toBe("#010203");
    expect(session.legend.value.slice(1).map((i) => i.color)).toEqual(before.slice(1));
    // the renderer is told the new colour for the level
    const spec = calls.panels.at(-1) as PanelSpec;
    expect((spec.coloring as unknown as { colors: string[] }).colors[0]).toBe("#010203");
    expect(session.state.value.palette[column]).toEqual(chosen);
    expect([...server.hits.entries()].reduce((a, [, n]) => a + n, 0)).toBe(files);
    // back to the data set's colours
    session.usePalette({});
    expect(session.legend.value.map((i) => i.color)).toEqual(before);
    // the same choice again changes nothing and draws nothing
    const drawn = calls.panels.length;
    session.usePalette({});
    expect(calls.panels.length).toBe(drawn);
  });

  it("are used by a session that opens after the choice was made", async () => {
    const catalog = new Catalog(store);
    catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
    const ds = catalog.select("tiny");
    const { port } = fakeRenderer();
    const session = new ProjectionSession(ds, await ds.manifest(), port, null);
    session.resize({ width: 600, height: 400 });
    session.usePalette({ cell_type: ["#0a0b0c"] });
    await session.open();
    expect(session.legend.value[0]?.color).toBe("#0a0b0c");
  });
});

describe("the appearance settings (C-05)", () => {
  it("are part of the view state, so a saved view brings them back", async () => {
    const { session } = await opened();
    session.setAppearance({ pointSize: 1.5, opacity: 0.4, pct: 60 });
    const back = restoreState(serializeState(session.state.value));
    expect(back.appearance).toEqual(session.state.value.appearance);
    expect(back.appearance).toMatchObject({ pointSize: 1.5, opacity: 0.4, pct: 60 });
    // and a session that takes the restored state draws as the first did
    const other = await opened();
    other.session.state.value = back;
    expect(other.session.state.value.appearance.pct).toBe(60);
  });
});

describe("the table of the selected cells (PRJ-006, PRJ-007)", () => {
  const root = path.resolve(import.meta.dirname, "../../tests/protocol-samples/tiny.cnx");
  let manifest: Manifest;
  beforeAll(async () => {
    manifest = await (await opened()).ds.manifest();
  });
  const fileOf = (name: string) => (manifest.meta.find((c) => c.name === name) as { res: { path: string } }).res.path;
  const around = [100, 80, 500, 80, 500, 320, 100, 320];

  it("lists the selected cells and the chosen columns with the values the files hold, reading a column only when it is chosen", async () => {
    const { session, ds } = await opened();
    await session.lasso(Float32Array.from(around));
    const rows = selectedRows(session.state.value.selection as NonNullable<typeof session.state.value.selection>);
    expect(rows.length).toBeGreaterThan(5);
    const before = hits(fileOf("nUMI"));
    await session.table.show();
    expect(session.table.rows()).toEqual(Uint32Array.from(rows));
    expect(hits(fileOf("nUMI"))).toBe(before);
    await session.table.choose(["@cell", "cell_type", "nUMI"]);
    expect(session.table.cell(0, 2)).not.toBe("");
    const buf = readFileSync(path.join(root, fileOf("nUMI")));
    const umi = new Int32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
    const types = new Uint8Array(readFileSync(path.join(root, fileOf("cell_type"))));
    const levels = (manifest.meta.find((c) => c.name === "cell_type") as { levels: string[] }).levels;
    const names = await ds.cellNames();
    rows.forEach((row, r) => {
      expect(session.table.cell(r, 0)).toBe(names[row]);
      expect(session.table.cell(r, 1)).toBe(levels[types[row] as number]);
      expect(session.table.cell(r, 2)).toBe(String(umi[row]));
    });
    const probe = session.table.report();
    expect(probe.nRows).toBe(rows.length);
    expect(probe.columns).toEqual(["@cell", "cell_type", "nUMI"]);
    expect(probe.loading).toBe(false);
    expect(session.report().tableCells?.([0])[0]).toEqual([names[rows[0] as number], levels[types[rows[0] as number] as number], String(umi[rows[0] as number])]);
  });

  it("is the cells that are drawn: a filter takes cells out of the table and out of the file", async () => {
    const { session } = await opened();
    await session.lasso(Float32Array.from(around));
    const all = selectedRows(session.state.value.selection as NonNullable<typeof session.state.value.selection>).length;
    await session.addFilter("sample");
    const keep = session.levelsOf("sample")[0] as string;
    await session.changeFilter({ kind: "categorical", column: "sample", levels: [session.levelsOf("sample").indexOf(keep)] });
    expect(session.table.rows().length).toBe(session.selected.value);
    expect(session.table.rows().length).toBeLessThan(all);
  });

  it("asks R for a file of the same cells and columns, and hands the answer to the browser", async () => {
    const { session } = await opened();
    await session.lasso(Float32Array.from(around));
    const asked: Array<{ fingerprint: string; kind: string; params: Record<string, unknown> }> = [];
    const saved: string[][] = [];
    session.table.saver = (url, name) => saved.push([url, name]);
    const bridge = {
      derive: async (r: (typeof asked)[number]) => {
        asked.push(r);
        return { url: "cnx-x/derived/f/h.csv", name: "selection_n_cells.csv" };
      },
    } as unknown as Bridge;
    await session.table.choose(["@cell", "cluster"]);
    await session.table.download("csv", bridge);
    expect(asked).toHaveLength(1);
    expect(asked[0]?.kind).toBe("selection_table");
    expect(asked[0]?.params.columns).toEqual(["@cell", "cluster"]);
    expect(asked[0]?.params.format).toBe("csv");
    const sent = decodeSelection(asked[0]?.params.selection as EncodedSelection);
    expect(selectedRows(sent)).toEqual(Array.from(session.table.rows()));
    expect(saved).toEqual([["cnx-x/derived/f/h.csv", "selection_n_cells.csv"]]);
    expect(session.lastExport.value).toEqual({ kind: "csv", file: "selection_n_cells.csv", url: "cnx-x/derived/f/h.csv", nRows: session.table.rows().length, columns: ["@cell", "cluster"] });
  });

  it("says so when R is away or nothing is selected, and asks nothing", async () => {
    const { session } = await opened();
    await session.table.download("csv", null);
    expect(session.table.error.value).toBe("R is not connected");
    const bridge = { derive: async () => ({}) } as unknown as Bridge;
    await session.table.download("csv", bridge);
    expect(session.table.error.value).toBe("nothing is selected");
    expect(session.lastExport.value).toBeNull();
  });
});

it("keeps cell flags and selection summaries on camera-only moves", async () => {
  const { session, calls } = await opened();
  const flags = calls.flags.length;
  const panel = calls.panels.at(-1);
  const legend = session.legend.value;
  session.panPixels(12, 4);
  session.zoom(1.2);
  expect(calls.panels.at(-1)?.camera).not.toEqual(panel?.camera);
  expect(calls.flags).toHaveLength(flags);
  expect(session.legend.value).toBe(legend);
});
