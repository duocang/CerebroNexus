// SP parity (VP-05, FP-01): the part of a section a view keeps (Sample, ROI, Split by), the projection beside the
// sections, the RGB channels apart, the outlines and names of the groups, the rings round the points, the thumbnails.
// The pure helpers are tested alone; the session on the tiny sample checks the numbers against the columns it read.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { PanelSpec, SpaceInput } from "@cnx/render";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import type { SectionImage } from "../src/pages/spatial/data";
import { SpatialDecor } from "../src/pages/spatial/decor";
import { convexHull, levelHulls, levelMiddles, ringOf } from "../src/pages/spatial/hulls";
import { SpatialSession } from "../src/pages/spatial/session";
import type { SpatialRenderer } from "../src/pages/spatial/session";
import { thumbPoints, thumbSize } from "../src/pages/spatial/thumbs";
import { channelOfPanel, embeddingKey, extentOf, imagesForRoi, isEmbedding, levelsPresent, panelKey, viewKey, viewOfPanel } from "../src/pages/spatial/views";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";
import { fakeTiles } from "./helpers/tile-port";

describe("the keys of the views", () => {
  it("name a view by what it keeps, and a panel by its view and channel", () => {
    expect(viewKey({ section: "000", sample: null, roi: null, split: null })).toBe("000");
    expect(viewKey({ section: "000", sample: 1, roi: 2, split: { column: "phase", level: 0 } })).toBe("000~s1~r2~x0");
    const k = panelKey("000~s1", 2);
    expect(k).toBe("000~s1#c2");
    expect(viewOfPanel(k)).toBe("000~s1");
    expect(channelOfPanel(k)).toBe(2);
    expect(channelOfPanel("000")).toBeNull();
    expect(isEmbedding(embeddingKey("umap"))).toBe(true);
    expect(isEmbedding("000")).toBe(false);
  });

  it("find the levels a set of cells has, and their extent", () => {
    const codes = [0, 2, 2, 1, 2];
    const rows = Uint32Array.from([1, 2, 4]);
    expect(levelsPresent(codes, rows, 3)).toEqual([2]);
    expect(levelsPresent(codes, Uint32Array.from([0, 1, 3]), 3)).toEqual([0, 1, 2]);
    expect(levelsPresent(codes, Uint32Array.from([0, 1, 3]), 3, (i) => i !== 1)).toEqual([0, 1]);
    const xy = Float32Array.from([0, 5, 2, 1, 4, 9]);
    expect(extentOf(xy)).toEqual([
      [0, 4],
      [1, 9],
    ]);
    expect(extentOf(xy, Uint8Array.from([0, 1, 0]))).toEqual([
      [2, 2],
      [1, 1],
    ]);
  });

  it("take the pictures of a ROI, and only those without a ROI when there is none", () => {
    const img = (id: string, roi: [number, number, number, number] | null) => ({ id, roi }) as unknown as SectionImage;
    const all = [img("a", [0, 10, 0, 10]), img("b", [20, 30, 0, 10]), img("c", null)];
    expect(imagesForRoi(all, [5, 5]).map((i) => i.id)).toEqual(["a", "c"]);
    expect(imagesForRoi(all, [25, 5]).map((i) => i.id)).toEqual(["b", "c"]);
    expect(imagesForRoi(all, null).map((i) => i.id)).toEqual(["c"]);
  });
});

describe("the outlines of the groups", () => {
  it("is the convex hull of the cells, or none for fewer than three corners", () => {
    const xy = Float32Array.from([0, 0, 4, 0, 4, 4, 0, 4, 2, 2, 1, 3]);
    const idx = Uint32Array.from([0, 1, 2, 3, 4, 5]);
    const h = convexHull(xy, idx);
    expect(h).not.toBeNull();
    expect((h as Float32Array).length / 2).toBe(4);
    // collinear, and two points: none
    expect(convexHull(Float32Array.from([0, 0, 1, 1, 2, 2]), Uint32Array.from([0, 1, 2]))).toBeNull();
    expect(convexHull(Float32Array.from([0, 0, 1, 1]), Uint32Array.from([0, 1]))).toBeNull();
    expect(Array.from(ringOf(3))).toEqual([0, 1, 1, 2, 2, 0]);
  });

  it("has one hull for each level that has three corners, and leaves out the cells that are not shown", () => {
    // level 0: a square; level 1: a line; level 2: three points but one is not shown
    const xy = Float32Array.from([0, 0, 2, 0, 2, 2, 0, 2, 5, 5, 6, 6, 7, 7, 10, 0, 11, 0, 10, 1]);
    const codes = Uint32Array.from([0, 0, 0, 0, 1, 1, 1, 2, 2, 2]);
    const hulls = levelHulls(xy, codes, 3, null);
    expect(hulls.map((h) => h.level)).toEqual([0, 2]);
    const shown = Uint8Array.from([1, 1, 1, 1, 1, 1, 1, 1, 1, 0]);
    expect(levelHulls(xy, codes, 3, shown).map((h) => h.level)).toEqual([0]);
  });

  it("puts a name where the middle of the cells of its level is", () => {
    const xy = Float32Array.from([0, 0, 2, 0, 1, 10, 3, 10, 2, 10]);
    const codes = Uint32Array.from([0, 0, 1, 1, 1]);
    const m = levelMiddles(xy, codes, 2, [
      [0, 3],
      [0, 10],
    ]);
    expect(m).toEqual([
      { level: 0, x: 2, y: 0 },
      { level: 1, x: 2, y: 10 },
    ]);
  });
});

describe("the marks the Spatial page adds", () => {
  it("draws a ring on the points only when asked, and a light one on dark pictures", () => {
    const d = new SpatialDecor();
    expect(d.rim(false, 6)).toBeUndefined();
    d.border.value = true;
    expect(d.rim(false, 6)?.width).toBeCloseTo(0.7, 6);
    d.border.value = false;
    // on a dark picture the ring grows with the point: none at 2 px, whole at 8 px
    expect(d.rim(true, 2)).toBeUndefined();
    expect(d.rim(true, 8)?.width).toBeCloseTo(0.8, 6);
    expect(d.rim(true, 5)?.width).toBeCloseTo(0.4, 6);
    d.darkOutline.value = false;
    expect(d.rim(true, 8)).toBeUndefined();
  });

  it("takes the author's choices as the first state", () => {
    const d = new SpatialDecor();
    d.use({ group_labels: true, draw_border: true, keep_square: true, label_size: 14 });
    expect([d.labels.value, d.border.value, d.square.value, d.labelSize.value]).toEqual([true, true, true, 14]);
    d.use(null);
    expect(d.labelSize.value).toBe(14);
  });
});

describe("the small picture of a section", () => {
  it("fits the section's own shape in the box, and draws at most the cells it is allowed", () => {
    expect(thumbSize([[0, 10], [0, 5]], 100)).toEqual({ width: 100, height: 50 });
    const n = 50_000;
    const xy = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      xy[i * 2] = i % 100;
      xy[i * 2 + 1] = Math.floor(i / 100);
    }
    const p = thumbPoints({ n, xy, bounds: [[0, 99], [0, 499]], yDown: true }, 20_000, 100);
    expect(p.index.length).toBeLessThanOrEqual(20_000);
    expect(p.index.length).toBeGreaterThan(10_000);
    expect(p.width).toBe(20);
    expect(p.height).toBe(100);
    expect(p.xy[0]).toBe(0);
    // y up flips the picture
    const q = thumbPoints({ n: 1, xy: Float32Array.from([0, 0]), bounds: [[0, 1], [0, 1]], yDown: false }, 10, 10);
    expect(q.xy[1]).toBe(10);
  });
});

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
const open: Picker[] = [];
beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
  pickers = await pickWorkerFactory();
}, 60_000);
afterAll(async () => {
  open.forEach((p) => p.close());
  store.close();
  factory.cleanup();
  pickers.cleanup();
  await server.close();
});

interface Calls {
  spaces: { id: string; input: SpaceInput }[];
  panels: Record<string, PanelSpec>;
  removed: string[];
}

async function opened(): Promise<{ session: SpatialSession; calls: Calls }> {
  const calls: Calls = { spaces: [], panels: {}, removed: [] };
  const images: string[] = [];
  const port: SpatialRenderer = {
    addSpace: (id, input) => void calls.spaces.push({ id, input }),
    removeSpace: () => undefined,
    setFlags: () => undefined,
    setOrder: () => undefined,
    setPanel: (id, spec) => void (calls.panels[id] = spec),
    removePanel: (id) => void calls.removed.push(id),
    invalidate: () => undefined,
    addImage: (id) => void images.push(id),
    hasImage: (id) => images.includes(id),
    removeImage: () => undefined,
    ...fakeTiles(),
  };
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  ds.image = () => Promise.resolve({ width: 1, height: 1 } as unknown as ImageBitmap);
  const picker = createPicker(pickers.create());
  open.push(picker);
  const session = new SpatialSession(ds, await ds.manifest(), port, picker);
  session.resize({ width: 600, height: 400 });
  await session.open();
  return { session, calls };
}
const settle = () => new Promise((r) => setTimeout(r, 200));

/** How many cells of a section the columns put in the given levels. */
function countOf(session: SpatialSession, section: string, wants: Array<[string, number]>): number {
  const base = session.bases.get(section);
  if (base === undefined) throw new Error("the section is not read");
  let n = 0;
  for (let i = 0; i < base.n; i++) {
    const row = base.rows[i] as number;
    if (wants.every(([c, l]) => session.scope.group(c)?.column.codes[row] === l)) n++;
  }
  return n;
}

describe("Sample, ROI and Split by (SPT-007 to SPT-009)", () => {
  it("shows the cells of one sample when one section is chosen, and none of the grid", async () => {
    const { session } = await opened();
    await settle();
    expect(session.scope.samples.value.length).toBeGreaterThan(1);
    expect(session.report().controls()).toMatchObject({ sample: null });
    await session.setSections(["000"]);
    await settle();
    const first = session.scope.sample.value as number;
    expect(first).toBe((session.scope.samples.value[0] as { code: number }).code);
    const sec = session.section(session.panelSections()[0] as string);
    expect(sec?.n).toBe(countOf(session, "000", [["sample", first]]));
    expect(session.report().panels()[0]?.nPoints).toBe(sec?.n);
    expect(session.report().panels()[0]?.section).toBe("000");
    // another sample: the cells of that one, in the same section when it has some
    const other = (session.scope.samples.value.find((l) => l.code !== first) as { code: number }).code;
    await session.setSample(other);
    await settle();
    const now = session.section(session.panelSections()[0] as string);
    const has = countOf(session, session.chosen.value[0] as string, [["sample", other]]);
    expect(now?.n).toBe(has);
    expect(has).toBeGreaterThan(0);
  });

  it("goes to a section that has the sample, and a chosen section takes the sample it has", async () => {
    const { session } = await opened();
    await settle();
    await session.setSections(["000"]);
    await settle();
    const mine = (session.scope.samples.value.filter((l) => countOf(session, "000", [["sample", l.code]]) === 0) as Array<{ code: number }>)[0];
    expect(mine).toBeDefined();
    if (mine === undefined) return;
    await session.setSample(mine.code);
    await settle();
    expect(session.chosen.value).toHaveLength(1);
    expect(session.chosen.value[0]).not.toBe("000");
    // choosing a section that lacks the current sample changes the sample, not the section
    await session.setSections(["000"]);
    await settle();
    expect(session.chosen.value).toEqual(["000"]);
    expect(countOf(session, "000", [["sample", session.scope.sample.value as number]])).toBeGreaterThan(0);
  });

  it("makes one panel for each ROI when they are separate, with the cells of that ROI", async () => {
    const { session } = await opened();
    await settle();
    await session.setSections(["000"]);
    await settle();
    // the ROIs of tiny sit inside one sample each, so the samples are taken together to have more than one
    session.scope.sample.value = null;
    session.scope.setRois(session.bases.get("000"), true);
    const rois = session.scope.rois.value;
    expect(rois.length).toBeGreaterThan(1);
    await session.setRoi("separate");
    await settle();
    expect(session.defs).toHaveLength(rois.length);
    const sample = session.scope.sample.value;
    const counts = session.report().panels().map((p) => p.nPoints);
    const want = rois.map((r) => countOf(session, "000", [...(sample === null ? [] : ([["sample", sample]] as Array<[string, number]>)), ["roi", r.code]]));
    expect(counts).toEqual(want);
    expect(session.defs.map((d) => d.label)).toEqual(rois.map((r) => r.name));
  });

  it("splits the section by the levels of a column, and the split of two keys is two views", async () => {
    const { session } = await opened();
    await settle();
    await session.setSections(["000"]);
    await settle();
    expect(session.scope.splitChoices).toContain("phase");
    expect(session.scope.splitChoices).not.toContain("sample");
    await session.setSplit("phase");
    await settle();
    expect(session.defs.length).toBeGreaterThan(1);
    expect(new Set(session.defs.map((d) => d.key)).size).toBe(session.defs.length);
    const total = session.report().panels().reduce((a, p) => a + p.nPoints, 0);
    const sample = session.scope.sample.value;
    expect(total).toBe(countOf(session, "000", sample === null ? [] : [["sample", sample]]));
    await session.setSplit(null);
    await settle();
    expect(session.defs).toHaveLength(1);
  });
});

describe("a projection among the sections, and RGB apart (SPT-004, SPT-014)", () => {
  it("is the first panel of a grid, with every cell and a point of one size at any zoom", async () => {
    const { session, calls } = await opened();
    await settle();
    expect(session.projections.map((p) => p.id)).toContain("000");
    const id = session.projections[0]?.id as string;
    session.setEmbedding(id);
    await settle();
    expect(session.panelSections()[0]).toBe(embeddingKey(id));
    expect(session.panelSections()).toHaveLength(3);
    const panel = session.report().panels()[0];
    expect(panel?.nPoints).toBe(300);
    const spec = calls.panels[`sec:${embeddingKey(id)}`] as PanelSpec | undefined;
    expect(spec?.size).toBe(session.base.pointSize * session.state.value.appearance.pointSize);
    // one section: no projection panel
    await session.setSections(["000"]);
    expect(session.panelSections()[0]).not.toBe(embeddingKey(id));
    session.setEmbedding(null);
    expect(session.report().controls()).toMatchObject({ embedding: null });
  });

  it("makes a panel for each channel, and each shows its own gene only", async () => {
    const { session, calls } = await opened();
    await settle();
    await session.setSections(["000"]);
    await session.setMode("rgb");
    session.genes.pickChannel(0, "G001");
    session.genes.pickChannel(1, "G002");
    session.genes.pickChannel(2, "G003");
    await settle();
    expect(session.defs).toHaveLength(1);
    session.setLayout("split");
    await settle();
    expect(session.defs.map((d) => d.channel)).toEqual([0, 1, 2]);
    expect(session.defs.map((d) => d.label?.slice(0, 5))).toEqual(["R: G0", "G: G0", "B: G0"]);
    // the three panels share one space and one set of cells
    expect(new Set(session.defs.map((d) => d.view.key)).size).toBe(1);
    const specs = session.defs.map((d) => calls.panels[`sec:${d.key}`] as PanelSpec);
    for (const [k, spec] of specs.entries()) {
      expect(spec.coloring.kind).toBe("rgb");
      if (spec.coloring.kind !== "rgb") continue;
      const others = [0, 1, 2].filter((c) => c !== k);
      for (const c of others) expect(spec.coloring.values[c as 0 | 1 | 2].every((v) => v === 0)).toBe(true);
    }
    expect(session.report().controls()).toMatchObject({ layout: "split" });
    session.setLayout("merged");
    await settle();
    expect(session.defs).toHaveLength(1);
  });
});

describe("the outlines and names of the groups on a section (SPT-016, SPT-017)", () => {
  it("counts the groups that have an outline, and gives each name a place inside its panel", async () => {
    const { session, calls } = await opened();
    await settle();
    await session.setSections(["000"]);
    await settle();
    expect(session.report().panels()[0]?.overlays?.hulls).toBe(0);
    session.decor.regions.value = true;
    session.decor.labels.value = true;
    session.push();
    const key = session.panelSections()[0] as string;
    const sec = session.section(key);
    const column = session.colorColumn() as string;
    const g = session.groupData.get(column);
    expect(sec).toBeDefined();
    expect(g).toBeDefined();
    if (sec === undefined || g === undefined) return;
    const codes = Uint32Array.from(sec.rows, (r) => g.column.codes[r] as number);
    const want = levelHulls(sec.xy, codes, g.levels.length, null).length;
    const probe = session.report().panels()[0]?.overlays;
    expect(probe?.hulls).toBe(want);
    expect(want).toBeGreaterThan(0);
    const spec = calls.panels[`sec:${key}`] as PanelSpec;
    expect(spec.overlay?.polygons).toHaveLength(want);
    expect(probe?.labels?.length).toBeGreaterThan(0);
    // hiding a level takes its outline and its name away
    session.toggleLevel(0);
    const after = session.report().panels()[0]?.overlays;
    expect(after?.hulls).toBeLessThan(want + 1);
    expect(after?.labels).not.toContain(g.levels[0]);
    // a grid has neither
    await session.setSections(["000", "001"]);
    await settle();
    expect(session.report().panels()[0]?.overlays?.hulls).toBe(0);
  });

  it("draws a ring on the points when the border is on", async () => {
    const { session, calls } = await opened();
    await settle();
    expect(calls.panels["sec:000"]?.rim).toBeUndefined();
    session.decor.border.value = true;
    session.push();
    expect(calls.panels["sec:000"]?.rim?.width).toBeCloseTo(0.7, 6);
  });
});

describe("memo", () => {
  it("makes a value again only when its dependencies are not the same values", async () => {
    const { Memo } = await import("../src/pages/spatial/memo");
    const memo = new Memo();
    let made = 0;
    const a = {};
    const make = () => ++made;
    expect(memo.get("x", [a, 1], make)).toBe(1);
    expect(memo.get("x", [a, 1], make)).toBe(1);
    expect(memo.get("x", [{}, 1], make)).toBe(2);
    expect(memo.get("x", [a], make)).toBe(3);
    expect(memo.get("y", [a], make)).toBe(4);
    memo.drop("x");
    expect(memo.get("x", [a], make)).toBe(5);
    expect(memo.get("y", [a], make)).toBe(4);
  });
});
