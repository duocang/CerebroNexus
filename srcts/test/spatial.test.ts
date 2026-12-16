// SP-01 to SP-03, SP-07: the sections of a data set drawn as panels on their pictures. The gathering of cell values
// onto the points of a section, the placement of a picture, and the session that reads a section only when it is in
// view, draws the cells and tells the renderer.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { applySpatialDraft } from "../src/builder/spatialdraft";
import type { Bridge } from "@cnx/bridge";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import type { PanelSpec, SpaceInput } from "@cnx/render";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { selectedRows } from "@cnx/state";
import { chooseLevel, gatherCodes, gatherFlags, gatherFloats, imageMatrix, NO_ALIGN, pointOf } from "../src/pages/spatial/data";
import type { SectionImage } from "../src/pages/spatial/data";
import { SpatialSession } from "../src/pages/spatial/session";
import type { SpatialRenderer } from "../src/pages/spatial/session";
import { sectionValues } from "../src/pages/spatial/genes";
import { words } from "../src/pages/spatial/moran";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";
import { fakeTiles } from "./helpers/tile-port";

const image = (affine: number[], widths: number[]): SectionImage =>
  ({
    id: "000",
    label: "he",
    kind: "rgb",
    affine,
    levels: widths.map((w, k) => ({ width: w, height: w / 2, res: { path: `l${k}.png`, dtype: "png", bytes: 1, hash: "", codec: "none" } })),
    roi: null,
  }) as unknown as SectionImage;

describe("the cells of a section", () => {
  it("are found by row, and a row that is not there is -1", () => {
    const rows = Uint32Array.from([2, 5, 9, 40]);
    expect([2, 5, 9, 40].map((r) => pointOf(rows, r))).toEqual([0, 1, 2, 3]);
    expect([0, 3, 10, 41].map((r) => pointOf(rows, r))).toEqual([-1, -1, -1, -1]);
  });

  it("take the codes, the values and the flags of their own row", () => {
    const rows = Uint32Array.from([1, 3]);
    expect(Array.from(gatherCodes(Uint8Array.from([7, 8, 9, 10]), rows))).toEqual([8, 10]);
    expect(gatherCodes(Uint16Array.from([7, 8, 9, 10]), rows)).toBeInstanceOf(Uint16Array);
    expect(Array.from(gatherFloats([0.5, 1.5, 2.5, 3.5], rows))).toEqual([1.5, 3.5]);
    // row 1 is hidden, row 3 is selected
    const shown = Uint8Array.from([1, 0, 1, 1]);
    const words = Uint32Array.from([1 << 3]);
    expect(Array.from(gatherFlags(shown, words, rows, 1, 2))).toEqual([1, 2]);
    expect(Array.from(gatherFlags(shown, null, rows, 1, 2))).toEqual([1, 0]);
  });
});

describe("the placement of a picture", () => {
  const img = image([2, 0, 0, 2, 10, 20], [1000, 500, 250]);

  it("takes a pixel of the first level by the author's affine", () => {
    expect(imageMatrix(img, 0, NO_ALIGN)).toEqual([2, 0, 0, 2, 10, 20]);
  });

  it("makes a pixel of a coarser level cover as many of the first as the level is smaller", () => {
    expect(imageMatrix(img, 1, NO_ALIGN)).toEqual([4, 0, 0, 4, 10, 20]);
    expect(imageMatrix(img, 2, NO_ALIGN)).toEqual([8, 0, 0, 8, 10, 20]);
  });

  it("moves, scales, turns and flips about the middle of the picture, and a move changes nothing else", () => {
    const [a, b, c, d, e, f] = imageMatrix(img, 0, { ...NO_ALIGN, dx: 5, dy: -3 });
    expect([a, b, c, d, e, f]).toEqual([2, 0, 0, 2, 15, 17]);
    // the middle of the picture stays where it was under a turn of 90 degrees
    const mid = (m: number[]): [number, number] => [(m[0] as number) * 500 + (m[2] as number) * 250 + (m[4] as number), (m[1] as number) * 500 + (m[3] as number) * 250 + (m[5] as number)];
    const turned = imageMatrix(img, 0, { ...NO_ALIGN, rotation: 90 });
    const m0 = mid([2, 0, 0, 2, 10, 20]);
    const m1 = mid(turned);
    expect(m1[0]).toBeCloseTo(m0[0], 6);
    expect(m1[1]).toBeCloseTo(m0[1], 6);
    // the first pixel column now runs down
    expect(turned[0]).toBeCloseTo(0, 6);
    expect(turned[1]).toBeCloseTo(2, 6);
    const flipped = imageMatrix(img, 0, { ...NO_ALIGN, flipX: true });
    expect(flipped[0]).toBe(-2);
    expect(mid(flipped)[0]).toBeCloseTo(m0[0], 6);
  });

  it("is read at the coarsest level that is not coarser than the screen", () => {
    expect(chooseLevel(img, 2000)).toBe(0);
    expect(chooseLevel(img, 1000)).toBe(0);
    expect(chooseLevel(img, 600)).toBe(0);
    expect(chooseLevel(img, 400)).toBe(1);
    expect(chooseLevel(img, 200)).toBe(2);
    expect(chooseLevel(img, 10)).toBe(2);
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
  panels: Record<string, PanelSpec>;
  removed: string[];
  flags: Record<string, Uint8Array>;
  images: string[];
}

function fakeRenderer(): { port: SpatialRenderer; calls: Calls } {
  const calls: Calls = { spaces: [], panels: {}, removed: [], flags: {}, images: [] };
  const port: SpatialRenderer = {
    addSpace: (id, input) => void calls.spaces.push({ id, input }),
    removeSpace: () => undefined,
    setFlags: (id, flags) => void (calls.flags[id] = flags),
    setOrder: () => undefined,
    setPanel: (id, spec) => void (calls.panels[id] = spec),
    removePanel: (id) => void calls.removed.push(id),
    invalidate: () => undefined,
    addImage: (id) => void calls.images.push(id),
    hasImage: (id) => calls.images.includes(id),
    removeImage: () => undefined,
    ...fakeTiles(),
  };
  return { port, calls };
}

const open: Picker[] = [];
afterAll(() => open.forEach((p) => p.close()));

async function opened(bridge: Bridge | null = null): Promise<{ ds: Dataset; session: SpatialSession; calls: Calls }> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  // the store's workers have no picture decoder here: a bitmap is stood in
  ds.image = () => Promise.resolve({ width: 1, height: 1 } as unknown as ImageBitmap);
  const { port, calls } = fakeRenderer();
  const picker = createPicker(pickers.create());
  open.push(picker);
  const session = new SpatialSession(ds, await ds.manifest(), port, picker, undefined, bridge);
  session.resize({ width: 600, height: 400 });
  await session.open();
  return { ds, session, calls };
}
const hits = (rel: string) => server.hits.get(`/tiny.cnx/${rel}`) ?? 0;
const settle = () => new Promise((r) => setTimeout(r, 150));

describe("the session of the Spatial page", () => {
  it("applies a Builder draft only to its own section and restores the original on reset", async () => {
    const { session, calls } = await opened();
    await vi.waitFor(() => expect(calls.panels["sec:000"]?.image).toBeDefined(), { timeout: 10000 });
    const first = session.sections.find((s) => s.id === "000");
    if (!first?.images[0]) throw new Error("missing test image");
    const label = first.images[0].label;
    const before = calls.panels["sec:000"] as PanelSpec;
    const other = session.state.value.panels[1]?.camera;
    const reads = [...session.images.asked];
    applySpatialDraft(session, {
      images: [{ section: first.name, label, align: { dy: 3, rotation: 30, flip_y: true, opacity: 0.6 } }],
      transform: { [first.name]: { rotation_degrees: 20 } },
      point: { [first.name]: { point_size: 7, point_opacity: 0.3 } },
      roi: { [first.name]: { R2: { point_size: 5 } } },
    });
    expect(session.images.draft.get(first.id)?.get(first.images[0].id)).toMatchObject({ dy: -3, rotation: -30, flipY: true });
    expect(session.looks.draft.get(first.id)?.rois?.["R2"]?.point_size).toBe(5);
    expect(calls.panels["sec:000"]).toMatchObject({ size: 7, opacity: 0.3, image: { opacity: 0.6 }, camera: { rotation_degrees: 20 } });
    expect(session.state.value.panels[1]?.camera).toEqual(other);
    applySpatialDraft(session, undefined);
    expect(calls.panels["sec:000"]?.image).toEqual(before.image);
    expect(calls.panels["sec:000"]?.camera).toEqual(before.camera);
    expect(session.images.asked).toEqual(reads);
  });

  it("opens as the author said (a grid here), reads the sections in view and draws each cell where its section says", async () => {
    const { session, calls } = await opened();
    await vi.waitFor(() => {
      expect([...session.uploads].sort()).toEqual(["000", "001"]);
      expect(session.report().panels().map((p) => p.nPoints)).toEqual([150, 150]);
    }, { timeout: 5000 });
    expect(session.status.value).toBe("ready");
    expect(session.chosen.value).toEqual(["000", "001"]);
    const a = calls.spaces.find((s) => s.id.endsWith("sec:000"));
    expect(a?.input.xy).toHaveLength(300);
    expect(a?.input.yDown).toBe(true);
    // the preset of the section: turned 90 degrees and flipped on x
    const cam = session.state.value.panels[0]?.camera;
    expect(cam?.kind === "2d" && cam.rotation_degrees).toBe(90);
    expect(cam?.kind === "2d" && cam.flip_x).toBe(true);
    const spec = calls.panels["sec:000"] as PanelSpec;
    expect(spec.coloring.kind).toBe("cat");
    expect(spec.coloring.kind === "cat" && spec.coloring.codes).toHaveLength(150);
    expect(spec.image?.id).toMatch(/:000:000:/);
    const probe = session.report();
    expect(probe.panels().map((p) => p.nPoints)).toEqual([150, 150]);
    expect(probe.coords(0, [0]).length).toBe(1);
  });

  it("reads only the sections that are in view, and the rest as the grid is scrolled", async () => {
    const { session } = await opened();
    // a narrow canvas puts one panel in a row and the second below the fold
    const catalog = new Catalog(store);
    catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-bbbb", base_url: `${server.url}/tiny.cnx` }]);
    const ds = catalog.select("tiny");
    ds.image = () => Promise.resolve({ width: 1, height: 1 } as unknown as ImageBitmap);
    const { port } = fakeRenderer();
    const manifest = await ds.manifest();
    const defaults = { ...manifest.defaults, display: { ...manifest.defaults?.display, cell_percent: 60, spatial_cell_percent: 25 } };
    const narrow = new SpatialSession(ds, { ...manifest, defaults } as typeof manifest, port, null);
    narrow.resize({ width: 300, height: 200 });
    await narrow.open();
    expect(narrow.state.value.appearance.pct).toBe(25);
    await settle();
    expect(narrow.uploads).toEqual(["000"]);
    const states = narrow.report().panels().map((p) => p.state);
    expect(states).toEqual(["ready", "loading"]);
    narrow.scroll(400);
    await settle();
    expect(narrow.uploads).toEqual(["000", "001"]);
    expect(session.status.value).toBe("ready");
  });

  it("asks for no picture that is not chosen, and takes the choice back without a request", async () => {
    const { session, ds } = await opened();
    await settle();
    // the first picture of the first section is shown by default; choose none, then the mask
    session.images.choose("000", null);
    expect(session.report().panels()[0]?.image).toBeUndefined();
    const asked = session.images.asked.length;
    session.images.choose("000", "001");
    await settle();
    expect(session.images.asked.length).toBeGreaterThan(asked);
    expect(session.report().panels()[0]?.image?.id).toBe("001");
    expect(ds.closed).toBe(false);
  });

  it("moves a picture without a request, keeps the change in the state and puts it back", async () => {
    const { session, calls } = await opened();
    await settle();
    const sec = session.section("000");
    expect(sec).toBeDefined();
    const before = session.images.asked.length;
    const matrix = (calls.panels["sec:000"] as PanelSpec).image?.matrix;
    session.images.setAlign(sec as NonNullable<typeof sec>, { dx: 10, sx: 2, opacity: 0.5 });
    const moved = (calls.panels["sec:000"] as PanelSpec).image;
    expect(moved?.matrix).not.toEqual(matrix);
    expect(moved?.opacity).toBe(0.5);
    expect(session.images.asked.length).toBe(before);
    expect(JSON.parse(JSON.stringify(session.images.align.value))).toEqual({ "000/000": { ...NO_ALIGN, dx: 10, sx: 2, opacity: 0.5 } });
    expect(session.report().panels()[0]?.image?.transform).toMatchObject({ dx: 10, sx: 2, opacity: 0.5 });
    session.images.reset(sec as NonNullable<typeof sec>);
    expect((calls.panels["sec:000"] as PanelSpec).image?.matrix).toEqual(matrix);
  });

  it("selects cells, not panel coordinates: a box in one panel marks those cells in the panel of every section that has them", async () => {
    const { session, calls } = await opened();
    await settle();
    const p = session.panelAt(10, 10);
    expect(p?.id).toBe("000");
    await session.box("000", { x0: 0, y0: 0, x1: (p?.size.width ?? 0), y1: (p?.size.height ?? 0) });
    await settle();
    const rows = selectedRows(session.state.value.selection as NonNullable<typeof session.state.value.selection>);
    expect(rows.length).toBeGreaterThan(0);
    const sec = session.section("000");
    // every selected row belongs to the section that was boxed (the other section has other cells)
    expect(rows.every((r) => pointOf((sec as NonNullable<typeof sec>).rows, r) >= 0)).toBe(true);
    expect(calls.flags[`cnx1-aaaa:sec:000`]?.some((f) => (f & 2) !== 0)).toBe(true);
    expect(session.selected.value).toBe(rows.length);
    session.clearSelection();
    expect(session.selected.value).toBe(0);
  });

  it("hides a level and filters the cells in every section, and the legend counts the cells of the sections in view", async () => {
    const { session, calls } = await opened();
    await settle();
    const total = session.legend.value.reduce((a, i) => a + i.count, 0);
    expect(total).toBe(300);
    session.toggleLevel(0);
    const hidden = calls.flags[`cnx1-aaaa:sec:000`]?.filter((f) => (f & 1) !== 0).length ?? 0;
    expect(hidden).toBeGreaterThan(0);
    expect(session.legend.value[0]?.hidden).toBe(true);
    await session.addFilter("sample");
    expect(session.state.value.filters).toHaveLength(1);
  });

  it("draws one section when one is chosen, and drops the panels that left", async () => {
    const { session, calls } = await opened();
    await settle();
    await session.setSections(["001"]);
    expect(session.chosen.value).toEqual(["001"]);
    expect(calls.removed).toContain("sec:000");
    const wide = session.layout();
    expect(wide.boxes).toHaveLength(1);
    expect(wide.boxes[0]?.rect.width).toBe(600);
    const uploads = hits("spatial/001/xy.f32");
    await session.setSections(["000", "001"]);
    await settle();
    expect(hits("spatial/001/xy.f32")).toBe(uploads);
  });

  it("starts a section that is chosen again at its full view, not at the camera of a new panel", async () => {
    const { session } = await opened();
    await settle();
    await session.setSections(["000"]);
    await session.setSections(["000", "001"]);
    const cam = session.state.value.panels[1]?.camera;
    const m = session.section("001");
    expect(cam?.kind === "2d" && cam.cx).toBeCloseTo(((m?.bounds[0][0] ?? 0) + (m?.bounds[0][1] ?? 0)) / 2, 3);
    expect(cam?.kind === "2d" && cam.zoom).toBe(1);
  });

  it("zooms the panels together when asked, and one panel alone otherwise", async () => {
    const { session } = await opened();
    await settle();
    const zoomOf = (i: number) => (session.state.value.panels[i]?.camera as { zoom: number }).zoom;
    session.zoom("000", 2);
    expect([zoomOf(0), zoomOf(1)]).toEqual([2, 1]);
    session.setSync(true);
    session.zoom("001", 2);
    expect([zoomOf(0), zoomOf(1)]).toEqual([4, 2]);
  });
});

describe("the values of a gene on the points of a section", () => {
  it("are the record's values on the cells the section has, and 0 on the rest", () => {
    const rows = Uint32Array.from([0, 1, 3, 5, 7]);
    const record = { rows: Uint32Array.from([1, 4, 7, 9]), values: Float32Array.from([1.5, 2.5, 3.5, 4.5]) };
    expect(Array.from(sectionValues(record, rows))).toEqual([0, 1.5, 0, 0, 3.5]);
    // a record that is not in order gives the same
    const shuffled = { rows: Uint32Array.from([9, 1, 7, 4]), values: Float32Array.from([4.5, 1.5, 3.5, 2.5]) };
    expect(Array.from(sectionValues(shuffled, rows))).toEqual([0, 1.5, 0, 0, 3.5]);
    expect(Array.from(sectionValues({ rows: new Uint32Array(0), values: new Float32Array(0) }, rows))).toEqual([0, 0, 0, 0, 0]);
  });
});

describe("colouring the sections by genes (SP-04)", () => {
  const chunkReads = () => [...server.hits.keys()].filter((k) => k.includes("/expr/") && !/genes\.txt|index\.bin|chunks\.txt/.test(k)).length;

  it("colours a section by the values of the gene on its own cells, on the scale of the whole space", async () => {
    const { session, calls, ds } = await opened();
    await settle();
    const before = chunkReads();
    await session.setMode("gene");
    session.genes.pickGene("g002");
    await vi.waitFor(() => {
      expect(calls.panels["sec:000"]?.coloring.kind).toBe("num");
    }, { timeout: 5000 });
    expect(session.genes.gene.value).toBe("G002");
    const a = session.section("000");
    const record = await ds.geneRecord("000", 1);
    const dense = new Float32Array(300);
    record.rows.forEach((r, i) => (dense[r] = record.values[i] as number));
    const spec = calls.panels["sec:000"] as PanelSpec;
    expect(spec.coloring.kind).toBe("num");
    if (spec.coloring.kind !== "num" || a === undefined) throw new Error("not a number colouring");
    expect(Array.from(spec.coloring.values)).toEqual(Array.from(a.rows, (r) => dense[r] as number));
    expect(spec.coloring.min).toBe(0);
    expect(spec.coloring.max).toBeCloseTo((await ds.geneIndex("000")).max[1] as number, 6);
    expect(chunkReads()).toBeGreaterThan(before);
    // what the probe says
    const panel = session.report().panels()[0];
    expect(panel?.colorBy).toEqual({ kind: "gene", genes: ["G002"] });
    expect(panel?.color?.ramp).toBe("viridis");
    expect(session.report().controls()).toMatchObject({ mode: "gene", gene: "G002" });
    // no group legend while a gene colours the points
    expect(session.report().legend()).toEqual([]);
    // the colour of a cell is read from the same values
    const row = a.rows[3] as number;
    expect(session.report().colorOf(0, [row])[0]).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("puts the highest values last, and nothing in the group mode", async () => {
    const { session } = await opened();
    await settle();
    await session.setMode("gene");
    session.genes.pickGene("G002");
    await settle();
    const first = session.report().drawOrder(0, 300);
    const a = session.section("000");
    expect(first).toHaveLength(150);
    session.genes.setTopFirst(false);
    expect(session.report().drawOrder(0, 300)).toEqual(Array.from(a?.rows ?? []));
    session.genes.setTopFirst(true);
    expect(session.report().drawOrder(0, 300)).toEqual(first);
  });

  it("takes three genes as the channels, and a name the data set lacks is told and changes nothing", async () => {
    const { session, calls } = await opened();
    await settle();
    await session.setMode("rgb");
    session.genes.pickChannel(0, "G001");
    session.genes.pickChannel(1, "NOT_A_GENE");
    expect(session.genes.missing.value).toEqual(["NOT_A_GENE"]);
    expect(session.genes.channels.value).toEqual(["G001", null, null]);
    session.genes.pickChannel(1, "G002");
    session.genes.pickChannel(2, "G003");
    await settle();
    const spec = calls.panels["sec:000"] as PanelSpec;
    expect(spec.coloring.kind).toBe("rgb");
    expect(session.report().panels()[0]?.colorBy).toEqual({ kind: "rgb", genes: ["G001", "G002", "G003"] });
    expect(session.state.value.panels[0]?.colorBy.kind).toBe("rgb");
    // back to the groups: the column of before colours again, with no more reading of genes
    const reads = chunkReads();
    await session.setMode("groups");
    expect((calls.panels["sec:000"] as PanelSpec).coloring.kind).toBe("cat");
    expect(chunkReads()).toBe(reads);
  });

  it("asks R for the Moran's I of the one section in view, once, and for none in a grid", async () => {
    const derive = vi.fn(() => Promise.resolve({ value: 0.123456, n: 2000, of: 5000 }));
    const { session } = await opened({ derive } as unknown as Bridge);
    await settle();
    await session.setMode("gene");
    session.genes.pickGene("G002");
    await settle();
    // two panels: a grid has no value
    expect(derive).not.toHaveBeenCalled();
    expect(session.moran.text.value).toBeNull();
    await session.setSections(["000"]);
    await settle();
    expect(derive).toHaveBeenCalledTimes(1);
    expect(derive).toHaveBeenCalledWith({ fingerprint: "cnx1-aaaa", kind: "morans_i", params: { section: "000", gene: "G002", only: [{ column: "sample", level: "s1" }] } });
    expect(session.moran.text.value).toBe("0.123 (2000-cell subsample)");
    expect(session.report().controls()).toMatchObject({ moran: "0.123 (2000-cell subsample)" });
    // the grid again, and the section again: the answer is kept
    await session.setSections(["000", "001"]);
    expect(session.moran.text.value).toBeNull();
    await session.setSections(["000"]);
    await settle();
    expect(session.moran.text.value).toBe("0.123 (2000-cell subsample)");
    expect(derive).toHaveBeenCalledTimes(1);
  });

  it("says what a Moran's I answer is in words", () => {
    expect(words({ value: -0.0004, n: 150, of: 150 })).toBe("-0.000");
    expect(words({ value: null, n: 4, of: 4 })).toBe("not enough cells");
    expect(words({ value: 0.5, n: 2000, of: 2001 })).toBe("0.500 (2000-cell subsample)");
  });
});
