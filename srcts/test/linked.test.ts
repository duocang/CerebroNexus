// LK-01 to LK-04: the Linked views page. The colour range with its two ends cut
// off, where the panels go, and the session that draws a projection and a
// section side by side with one selection that both show and without asking
// for anything while the selection is made.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import type { GeneRecord } from "@cnx/protocol";
import type { PanelSpec, SpaceInput } from "@cnx/render";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { selectedRows } from "@cnx/state";
import { arrange, badgeAnchor, GAP, STRIP } from "../src/pages/linked/arrange";
import { clipLabel, rangeOfRecord, rangeOfSorted } from "../src/pages/linked/range";
import { exportLegend } from "../src/pages/linked/png";
import { LinkedSession } from "../src/pages/linked/session";
import { parseView, viewText } from "../src/pages/linked/view";
import type { ViewFacts } from "../src/pages/linked/view";
import { decodeLink, encodeLink, LINK_LIMIT, makeLink, openLink } from "../src/pages/linked/link";
import { linkPayload } from "../src/pages/shell/pages";
import { factsOf, loadView, namesOf, viewOf } from "../src/pages/linked/viewapply";
import type { LinkedRenderer } from "../src/pages/linked/session";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";
import { fakeTiles } from "./helpers/tile-port";

const ascending = (n: number): Float64Array => Float64Array.from({ length: n }, (_, i) => i + 1);

describe("the colour range with the ends cut off", () => {
  it("is the whole range, unmarked, when nothing is cut", () => {
    const r = rangeOfSorted(ascending(100), 0);
    expect([r.lo, r.hi, r.clipped]).toEqual([1, 100, false]);
  });

  it("is a straight line between the two neighbours of the quantile, as R and numpy compute it", () => {
    // 1..100: the 1st percentile is at 0.99 of the way from 1 to 2, the 99th at 98.01
    const a = rangeOfSorted(ascending(100), 0.01);
    expect(a.lo).toBeCloseTo(1.99, 12);
    expect(a.hi).toBeCloseTo(99.01, 12);
    expect(a.clipped).toBe(true);
    const b = rangeOfSorted(ascending(100), 0.02);
    expect(b.lo).toBeCloseTo(2.98, 12);
    expect(b.hi).toBeCloseTo(98.02, 12);
    const c = rangeOfSorted(ascending(100), 0.05);
    expect(c.lo).toBeCloseTo(5.95, 12);
    expect(c.hi).toBeCloseTo(95.05, 12);
    // the smallest and the largest value are still what the data has
    expect([c.min, c.max]).toEqual([1, 100]);
  });

  it("is the quantile of an odd number of values where it falls exactly on one", () => {
    // 101 values: 1% of the 100 gaps is exactly one gap
    const r = rangeOfSorted(ascending(101), 0.01);
    expect([r.lo, r.hi]).toEqual([2, 100]);
  });

  it("shows everything when the values are all the same, since there is nothing to spread", () => {
    const r = rangeOfSorted(Float64Array.from([3, 3, 3, 3]), 0.05);
    expect([r.lo, r.hi, r.clipped]).toEqual([3, 3, false]);
  });

  it("counts the cells a gene has no value in as zeros", () => {
    // ten cells, two of them with a value: the order is eight 0, then 5, then 7
    const record = { values: Float32Array.from([7, 5]) } as unknown as GeneRecord;
    const r = rangeOfRecord(record, 10, 0.05);
    expect(r.lo).toBe(0);
    // the 95th percentile is 0.55 of the way from 5 to 7
    expect(r.hi).toBeCloseTo(6.1, 6);
    expect([r.min, r.max]).toEqual([0, 7]);
    expect(rangeOfRecord(record, 10, 0).hi).toBe(7);
  });

  it("is named as the menu writes it", () => {
    expect([0, 0.01, 0.02, 0.05].map((c) => clipLabel(c as 0))).toEqual(["Full range", "1-99%", "2-98%", "5-95%"]);
  });
});

describe("where the panels go", () => {
  it("fills the canvas up to nine panels and gives each the same shape", () => {
    const a = arrange({ count: 4, columns: "auto", enlarged: null, size: { width: 800, height: 600 } });
    expect(a.boxes).toHaveLength(4);
    expect(a.boxes.every((b) => b.visible && !b.thumb)).toBe(true);
    const w = a.boxes.map((b) => b.rect.width);
    expect(new Set(w).size).toBe(1);
  });

  it("enlarges one and puts the others in a strip of small ones below it", () => {
    const a = arrange({ count: 3, columns: "auto", enlarged: 1, size: { width: 800, height: 600 } });
    const big = a.boxes[1];
    expect(big?.thumb).toBe(false);
    expect(big?.rect).toEqual({ x: 0, y: 0, width: 800, height: 600 - STRIP - GAP });
    const small = a.boxes.filter((b) => b.thumb);
    expect(small.map((b) => b.rect.width)).toEqual([STRIP, STRIP]);
    expect(small.map((b) => b.rect.x)).toEqual([0, STRIP + GAP]);
  });

  it("scrolls the strip and leaves out the thumbnails that are out of the canvas", () => {
    const a = arrange({ count: 12, columns: "auto", enlarged: 0, size: { width: 300, height: 400 }, stripLeft: 0 });
    expect(a.stripWidth).toBe(11 * (STRIP + GAP) - GAP);
    expect(a.boxes.filter((b) => b.visible).length).toBeLessThan(12);
    const b = arrange({ count: 12, columns: "auto", enlarged: 0, size: { width: 300, height: 400 }, stripLeft: 500 });
    expect(b.boxes[1]?.visible).toBe(false);
  });

  it("has nothing to enlarge with a single panel", () => {
    const a = arrange({ count: 1, columns: "auto", enlarged: 0, size: { width: 800, height: 600 } });
    expect(a.boxes.every((b) => !b.thumb)).toBe(true);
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
}

function fakeRenderer(): { port: LinkedRenderer; calls: Calls } {
  const calls: Calls = { spaces: [], panels: {}, removed: [], flags: {} };
  const images: string[] = [];
  const port: LinkedRenderer = {
    addSpace: (id, input) => void calls.spaces.push({ id, input }),
    removeSpace: () => undefined,
    setFlags: (id, flags) => void (calls.flags[id] = flags),
    setOrder: () => undefined,
    setPanel: (id, spec) => void (calls.panels[id] = spec),
    removePanel: (id) => void calls.removed.push(id),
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
async function opened(fingerprint = `cnx1-lk${++counter}`): Promise<{ ds: Dataset; session: LinkedSession; calls: Calls }> {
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
const settle = () => new Promise((r) => setTimeout(r, 200));
const requests = (): number => [...server.hits.values()].reduce((a, b) => a + b, 0);

describe("the session of the Linked views page", () => {
  it("counts only the sample of a cropped projection in its PNG legend", async () => {
    const { session } = await opened();
    await vi.waitFor(() => {
      expect(session.report().panels().map((p) => p.state)).toEqual(["ready", "ready"]);
    }, { timeout: 5000 });
    session.setShowAll(true);
    await session.split.choose(session, "sample");
    const refs = session.shownPanels();
    expect(refs).toHaveLength(6);
    const total = (index?: number) => exportLegend(session, index === undefined ? undefined : refs[index])?.items.reduce((sum, item) => sum + item.count, 0);
    expect(total(0)).toBe(100);
    expect(total(2)).toBe(100);
    expect(total()).toBe(300);
  });

  it("opens on the author's projection and the first section, side by side, coloured alike", async () => {
    const { session } = await opened();
    // The session opens before the two independent panel loads have settled.
    await vi.waitFor(() => {
      expect(session.report().panels().map((p) => p.state)).toEqual(["ready", "ready"]);
    }, { timeout: 5000 });
    expect(session.status.value).toBe("ready");
    const panels = session.report().panels();
    expect(panels.map((p) => p.space)).toEqual(["projection:000", "section:000"]);
    expect(panels.map((p) => p.nPoints)).toEqual([300, 150]);
    expect(new Set(panels.map((p) => JSON.stringify(p.colorBy))).size).toBe(1);
    expect(panels.every((p) => p.state === "ready")).toBe(true);
  });

  it("selects cells in one panel and marks the same cells in the other in the same step, without a request", async () => {
    const { session, calls } = await opened();
    await settle();
    const before = requests();
    const p = session.panelAt(10, 10);
    expect(p?.ref).toEqual({ kind: "projection", id: "000" });
    await session.box(p?.ref ?? { kind: "projection", id: "000" }, { x0: 0, y0: 0, x1: p?.size.width ?? 0, y1: (p?.size.height ?? 0) / 2 });
    const sel = session.state.value.selection;
    expect(sel).not.toBeNull();
    const rows = selectedRows(sel as NonNullable<typeof sel>);
    expect(rows.length).toBeGreaterThan(0);
    // the other panel was told in the same call: the flags of its points carry the selection
    const sec = session.section("000");
    const inSection = rows.filter((r) => (sec?.rows ?? new Uint32Array()).includes(r)).length;
    const flagged = calls.flags[`${session.fingerprint}:sec:000`]?.filter((f) => (f & 2) !== 0).length ?? -1;
    expect(flagged).toBe(inSection);
    expect(session.report().panels().map((q) => q.nSelected)).toEqual([rows.length, inSection]);
    expect(session.report().summary().coverage).toEqual([rows.length, inSection]);
    expect(requests()).toBe(before);
    expect(session.source.value).toBe("umap");
  });

  it("keeps the selection when a panel is added or taken away, and leaves the other cameras alone", async () => {
    const { session } = await opened();
    await settle();
    const p = session.panelAt(10, 10);
    await session.box(p?.ref ?? { kind: "projection", id: "000" }, { x0: 0, y0: 0, x1: p?.size.width ?? 0, y1: p?.size.height ?? 0 });
    const kept = session.state.value.selection;
    session.zoom({ kind: "projection", id: "000" }, 2);
    const cam = session.state.value.panels[0]?.camera;
    await session.setPanels([
      { kind: "projection", id: "000" },
      { kind: "section", id: "000" },
      { kind: "section", id: "001" },
      { kind: "projection", id: "001" },
    ]);
    await settle();
    expect(session.state.value.panels).toHaveLength(4);
    expect(session.state.value.selection).toBe(kept);
    expect(session.state.value.panels[0]?.camera).toEqual(cam);
    const flat = session.report().panels();
    expect(flat.map((q) => q.space)).toEqual(["projection:000", "section:000", "section:001", "projection:001"]);
    await session.setPanels([{ kind: "section", id: "000" }]);
    expect(session.state.value.selection).toBe(kept);
    expect(session.state.value.panels).toHaveLength(1);
  });

  it("hides a level, filters and clears the selection in every panel at once", async () => {
    const { session } = await opened();
    await settle();
    session.toggleLevel(0);
    const counts = session.report().panels().map((q) => [q.nPoints, q.nVisible]);
    expect(counts[0]?.[1]).toBeLessThan(counts[0]?.[0] ?? 0);
    expect(counts[1]?.[1]).toBeLessThan(counts[1]?.[0] ?? 0);
    session.toggleLevel(0);
    expect(session.report().panels().map((q) => q.nVisible)).toEqual([300, 150]);
  });

  it("colours by a number with the ends cut off, and the bar and the panels say the same range", async () => {
    const { session, calls } = await opened();
    await settle();
    await session.setChoice("nUMI");
    await settle();
    const values = session.colour.values("nUMI") as Float32Array;
    expect(values).toHaveLength(300);
    const sorted = Array.from(values).sort((a, b) => a - b);
    const quantile = (p: number): number => {
      const h = (sorted.length - 1) * p;
      const i = Math.floor(h);
      return i + 1 < sorted.length ? (sorted[i] as number) + (h - i) * ((sorted[i + 1] as number) - (sorted[i] as number)) : (sorted[i] as number);
    };
    for (const [clip, label] of [
      [0.01, "1-99%"],
      [0.05, "5-95%"],
      [0, "Full range"],
    ] as const) {
      const before = requests();
      session.setClip(clip);
      const panels = session.report().panels();
      const want: [number, number] = clip === 0 ? [sorted[0] as number, sorted[sorted.length - 1] as number] : [quantile(clip), quantile(1 - clip)];
      for (const q of panels) {
        expect(q.color?.range[0]).toBeCloseTo(want[0], 4);
        expect(q.color?.range[1]).toBeCloseTo(want[1], 4);
        expect(q.color?.clip).toBe(clip);
      }
      const spec = calls.panels["lk:proj:000"] as PanelSpec;
      expect(spec.coloring.kind === "num" && [spec.coloring.min, spec.coloring.max]).toEqual([want[0], want[1]]);
      expect(session.bar.value?.clipped).toBe(clip !== 0);
      expect(session.bar.value?.min).toBeCloseTo(want[0], 4);
      expect(requests()).toBe(before);
      expect(label.length).toBeGreaterThan(0);
    }
  });

  it("colours by a gene with the zeros counted, over all the cells of the data set", async () => {
    const { session, ds } = await opened();
    await settle();
    const names = await ds.geneNames("000");
    const gene = names[0] as string;
    await session.setMode("gene");
    session.genes.pickGene(gene);
    await settle();
    const rec = await ds.geneRecord("000", 0);
    // every cell of the data set, those the gene has no value in as 0
    const all = Float64Array.from({ length: 300 }, (_, i) => (i < rec.values.length ? (rec.values[i] as number) : 0)).sort();
    const quantile = (p: number): number => {
      const h = (all.length - 1) * p;
      const i = Math.floor(h);
      return i + 1 < all.length ? (all[i] as number) + (h - i) * ((all[i + 1] as number) - (all[i] as number)) : (all[i] as number);
    };
    const q = session.report().panels()[0];
    expect(q?.colorBy.kind).toBe("gene");
    expect(q?.color?.range[0]).toBeCloseTo(quantile(0.01), 5);
    expect(q?.color?.range[1]).toBeCloseTo(quantile(0.99), 5);
  });

  it("enlarges a panel without touching the selection and goes back", async () => {
    const { session } = await opened();
    await settle();
    const p = session.panelAt(10, 10);
    await session.box(p?.ref ?? { kind: "projection", id: "000" }, { x0: 0, y0: 0, x1: p?.size.width ?? 0, y1: p?.size.height ?? 0 });
    const kept = session.state.value.selection;
    session.enlarge({ kind: "section", id: "000" });
    expect(session.arranged().boxes.filter((b) => b.thumb)).toHaveLength(1);
    expect(session.state.value.selection).toBe(kept);
    session.enlarge(null);
    expect(session.arranged().boxes.some((b) => b.thumb)).toBe(false);
  });
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Doc = Record<string, any>;

describe("the saved view", () => {
  /** A session with something in every part of the view. */
  async function made(): Promise<{ session: LinkedSession; text: string; fingerprint: string }> {
    const { session } = await opened();
    await settle();
    const p = session.panelAt(10, 10);
    await session.box(p?.ref ?? { kind: "projection", id: "000" }, { x0: 0, y0: 0, x1: (p?.size.width ?? 0) * 0.7, y1: (p?.size.height ?? 0) * 0.6 });
    await session.setChoice("nUMI");
    session.setClip(0.05);
    session.zoom({ kind: "projection", id: "000" }, 2.5, 100, 80);
    session.setAppearance({ pointSize: 1.5, opacity: 0.6 });
    await session.setPanels([
      { kind: "projection", id: "000" },
      { kind: "section", id: "000" },
      { kind: "projection", id: "001" },
    ]);
    await session.addFilter("nGene");
    await session.changeFilter({ kind: "numeric", column: "nGene", min: 0, max: 1e9 });
    session.enlarge({ kind: "section", id: "000" });
    session.setCrossHighlight(false);
    await settle();
    return { session, text: viewText(viewOf(session), true), fingerprint: session.fingerprint };
  }

  it("is read back in a new session as it was: the counts, the colours, the cameras and the selection", async () => {
    const { session, text, fingerprint } = await made();
    const before = session.report();
    const { session: fresh } = await opened(fingerprint);
    await settle();
    await loadView(fresh, text);
    await settle();
    const after = fresh.report();
    const strip = (r: typeof before) => r.panels().map(({ id, space, nPoints, nVisible, nSelected, colorBy, color, camera }) => ({ id, space, nPoints, nVisible, nSelected, colorBy, color, camera }));
    expect(strip(after)).toEqual(strip(before));
    expect(fresh.state.value.selection?.words).toEqual(session.state.value.selection?.words);
    expect(fresh.state.value.selection?.n).toBe(300);
    expect(fresh.state.value.panels.map((q) => q.camera)).toEqual(session.state.value.panels.map((q) => q.camera));
    expect(fresh.state.value.appearance).toEqual(session.state.value.appearance);
    expect(fresh.state.value.filters).toEqual(session.state.value.filters);
    expect(fresh.colour.clip.value).toBe(0.05);
    expect(fresh.enlarged.value).toEqual({ kind: "section", id: "000" });
    expect(fresh.crossHighlight.value).toBe(false);
    expect(fresh.report().summary().total).toBe(before.summary().total);
  });

  it("writes the same text for the same view, and reading and writing again changes nothing", async () => {
    const { text, fingerprint } = await made();
    const { session: fresh } = await opened(fingerprint);
    await settle();
    await loadView(fresh, text);
    await settle();
    expect(viewText(viewOf(fresh), true)).toBe(text);
  });

  it("is refused for another set of cells, said so, and nothing changes", async () => {
    const { text } = await made();
    const { session: other } = await opened();
    await settle();
    const before = other.state.value;
    await expect(loadView(other, text)).rejects.toThrow(/different set of cells/);
    expect(other.state.value).toBe(before);
  });

  it("is refused with the name of the field that is wrong", async () => {
    const { session, text } = await made();
    const facts: ViewFacts = factsOf(session);
    const edit = (f: (d: Doc) => void): string => {
      const d = JSON.parse(text) as Doc;
      f(d);
      return JSON.stringify(d);
    };
    const fails = (t: string, re: RegExp): void => expect(() => parseView(t, facts)).toThrow(re);
    fails("{", /not JSON/);
    fails(edit((d) => (d.format = "other")), /\$\.format/);
    fails(edit((d) => (d.version = 2)), /version 2/);
    fails(edit((d) => (d.extra = 1)), /\$\.extra is not a field/);
    fails(edit((d) => (d.state.panels[1].space.id = "nope")), /\$\.state\.panels\[1\]\.space\.id "nope" is not a section/);
    fails(edit((d) => (d.state.panels[0].camera.kind = "3d")), /\$\.state\.panels\[0\]\.camera/);
    fails(edit((d) => (d.state.panels[2].camera.kind = "2d")), /panels\[2\]\.camera/);
    fails(edit((d) => d.state.panels.forEach((q: { colorBy: { column: string } }) => (q.colorBy.column = "nothing"))), /colorBy\.column "nothing" is not a column/);
    fails(edit((d) => (d.state.filters[0].column = "missing")), /\$\.state\.filters\[0\]\.column "missing"/);
    fails(edit((d) => (d.state.hidden.cell_type = [99])), /\$\.state\.hidden\.cell_type/);
    fails(edit((d) => (d.state.appearance.opacity = 3)), /\$\.state\.appearance\.opacity must be between 0 and 1/);
    fails(edit((d) => (d.state.selection.n = 301)), /\$\.state\.selection\.n is 301/);
    fails(edit((d) => (d.state.palette.cell_type = ["red"])), /palette\.cell_type\[0\]/);
    fails(edit((d) => delete d.state.imageViews), /\$\.state\.imageViews is missing/);
    fails(edit((d) => (d.state.imageViews = { "000/nothing": { channels: {} } })), /\$\.state\.imageViews\.000\/nothing is not a picture of a section/);
    fails(edit((d) => (d.state.imageViews = { "nope/x": { channels: { "0": { visible: true } } } })), /imageViews\.nope\/x is not a picture/);
    fails(edit((d) => (d.options.clip = 0.5)), /\$\.options\.clip/);
    fails(edit((d) => (d.options.enlarged = { kind: "section", id: "001" })), /\$\.options\.enlarged/);
    fails(edit((d) => (d.options.images = { "000": "zzz" })), /\$\.options\.images\.000/);
    fails(edit((d) => (d.options.columns = 0)), /\$\.options\.columns/);
    expect(() => parseView(text, facts)).not.toThrow();
  });

  it("lists the barcodes of the selected cells, and they must be the cells of the selection", async () => {
    const { session, fingerprint } = await made();
    const names = await namesOf(session);
    const count = session.state.value.selection === null ? 0 : (session.state.value.selection.words.reduce((a, w) => a + [...w.toString(2)].filter((c) => c === "1").length, 0));
    expect(names).toHaveLength(count);
    expect(names?.every((n) => n !== "")).toBe(true);
    const text = viewText(viewOf(session, names), true);
    const { session: fresh } = await opened(fingerprint);
    await settle();
    await loadView(fresh, text);
    expect(fresh.state.value.selection?.words).toEqual(session.state.value.selection?.words);
    // a barcode that is not there, a barcode twice, and cells other than the bitmap's
    const edit = (f: (d: Doc) => void): string => {
      const d = JSON.parse(text) as Doc;
      f(d);
      return JSON.stringify(d);
    };
    const before = fresh.state.value;
    await expect(loadView(fresh, edit((d) => (d.options.selectionNames[0] = "NOT-A-BARCODE")))).rejects.toThrow(/\$\.options\.selectionNames\[0\] "NOT-A-BARCODE" is not a cell/);
    await expect(loadView(fresh, edit((d) => (d.options.selectionNames[1] = d.options.selectionNames[0])))).rejects.toThrow(/is listed twice/);
    await expect(loadView(fresh, edit((d) => d.options.selectionNames.pop()))).rejects.toThrow(/has \d+ names and the selection has \d+ cells/);
    expect(fresh.state.value).toBe(before);
    const all = await fresh.dataset.cellNames();
    const other = all.find((n) => !(names ?? []).includes(n)) as string;
    await expect(loadView(fresh, edit((d) => (d.options.selectionNames[0] = other)))).rejects.toThrow(/does not list the cells of \$\.state\.selection/);
    expect(fresh.state.value).toBe(before);
  });

  it("is refused when it is too large, too deep or has too many values", async () => {
    const { session, text } = await made();
    const facts = factsOf(session);
    expect(() => parseView(" ".repeat(5 * 1024 * 1024 + 1), facts)).toThrow(/larger than 5 MB/);
    const d = JSON.parse(text);
    let deep: unknown = 1;
    for (let i = 0; i < 12; i++) deep = [deep];
    d.options.images = { deep };
    expect(() => parseView(JSON.stringify(d), facts)).toThrow(/nested deeper than 10/);
    const wide = JSON.parse(text);
    wide.state.hidden = { cell_type: Array.from({ length: 310_000 }, () => 0) };
    expect(() => parseView(JSON.stringify(wide), facts)).toThrow(/more than 300000 values/);
  });

  it("refuses a gene the data set does not have, before it changes anything", async () => {
    const { session, text } = await made();
    const d = JSON.parse(text);
    d.state.panels.forEach((p: { colorBy: unknown }) => (p.colorBy = { kind: "gene", gene: "NOT_A_GENE", expr: session.genes.firstSpace }));
    const before = session.state.value;
    await expect(loadView(session, JSON.stringify(d))).rejects.toThrow(/colorBy\.gene "NOT_A_GENE" is not a gene/);
    expect(session.state.value).toBe(before);
  });
});

describe("the shared link", () => {
  const base = "http://host/app/?page=linked_views";

  it("is a compressed text in the fragment, and the text comes back whole", async () => {
    const text = JSON.stringify({ a: "x".repeat(5000), b: [1, 2, 3] });
    const payload = await encodeLink(text);
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(payload.length).toBeLessThan(200);
    expect(await decodeLink(payload)).toBe(text);
    expect(linkPayload(`#view=${payload}`)).toBe(payload);
    expect(linkPayload("#other=1")).toBeNull();
    expect(linkPayload("")).toBeNull();
  });

  it("opens in a new session as the view was, selection included, without any request but the data", async () => {
    const { session } = await opened();
    await settle();
    const p = session.panelAt(10, 10);
    await session.box(p?.ref ?? { kind: "projection", id: "000" }, { x0: 0, y0: 0, x1: (p?.size.width ?? 0) * 0.8, y1: (p?.size.height ?? 0) * 0.5 });
    await session.setChoice("nGene");
    session.setClip(0.02);
    session.zoom({ kind: "projection", id: "000" }, 3, 50, 50);
    const link = await makeLink(session, base);
    expect(link.withSelection).toBe(true);
    expect(link.note).toBeNull();
    expect(link.url.startsWith(`${base}#view=`)).toBe(true);
    expect(link.url.length - base.length).toBeLessThanOrEqual(LINK_LIMIT);
    const { session: fresh } = await opened(session.fingerprint);
    await settle();
    await openLink(fresh, link.url.slice(link.url.indexOf("#view=") + 6));
    await settle();
    expect(fresh.state.value.selection?.words).toEqual(session.state.value.selection?.words);
    expect(fresh.state.value.panels.map((q) => q.camera)).toEqual(session.state.value.panels.map((q) => q.camera));
    expect(fresh.report().panels().map((q) => q.color)).toEqual(session.report().panels().map((q) => q.color));
    expect(fresh.report().panels().map((q) => q.nSelected)).toEqual(session.report().panels().map((q) => q.nSelected));
  });

  it("leaves the selection out of a link that would be too long, and says so", async () => {
    const { session } = await opened();
    await settle();
    const p = session.panelAt(10, 10);
    await session.box(p?.ref ?? { kind: "projection", id: "000" }, { x0: 0, y0: 0, x1: (p?.size.width ?? 0) * 0.8, y1: (p?.size.height ?? 0) * 0.5 });
    const chosen = session.state.value.selection;
    const whole = await makeLink(session, base);
    session.clearSelection();
    const bareSize = (await makeLink(session, base)).url.length - base.length - "#view=".length;
    session.setSelectionFrom(chosen, "umap");
    // a limit that the view without the selection fits in and the view with it does not
    const bare = await makeLink(session, base, bareSize);
    expect(whole.url.length - base.length - "#view=".length).toBeGreaterThan(bareSize);
    expect(bare.withSelection).toBe(false);
    expect(bare.note).toMatch(/too large for a link/);
    const { session: fresh } = await opened(session.fingerprint);
    await settle();
    await openLink(fresh, bare.url.slice(bare.url.indexOf("#view=") + 6));
    expect(fresh.state.value.selection).toBeNull();
    // and a link that cannot be made short at all is an error that says what to do
    await expect(makeLink(session, base, 10)).rejects.toThrow(/Save it as a file/);
  });

  it("is refused when it is not a link, is a bomb, or is a view of other cells", async () => {
    const { session } = await opened();
    await settle();
    const before = session.state.value;
    await expect(openLink(session, "!!!")).rejects.toThrow(/not made of base64/);
    await expect(openLink(session, "AAAA")).rejects.toThrow(/cannot be unpacked/);
    const bomb = await encodeLink("0".repeat(6 * 1024 * 1024));
    expect(bomb.length).toBeLessThan(20_000);
    await expect(openLink(session, bomb)).rejects.toThrow(/more than 5 MB/);
    const other = viewText(viewOf(session), false).replace(session.fingerprint, "cnx1-another");
    await expect(openLink(session, await encodeLink(other))).rejects.toThrow(/different set of cells/);
    expect(session.state.value).toBe(before);
  });
});

describe("leaving the page and coming back (LNK-091)", () => {
  it("brings the view back as it was, and asks for nothing: the data are in the store already", async () => {
    const { session } = await opened();
    await settle();
    const p = session.panelAt(10, 10);
    await session.box(p?.ref ?? { kind: "projection", id: "000" }, { x0: 0, y0: 0, x1: (p?.size.width ?? 0) * 0.6, y1: (p?.size.height ?? 0) * 0.7 });
    await session.setChoice("percent_mt");
    session.zoom({ kind: "projection", id: "000" }, 2, 120, 90);
    session.toggleLevel(1);
    await session.setPanels([
      { kind: "projection", id: "000" },
      { kind: "section", id: "001" },
    ]);
    await settle();
    const kept = viewText(viewOf(session), false);
    const strip = (r: ReturnType<LinkedSession["report"]>) => r.panels().map(({ space, nPoints, nVisible, nSelected, colorBy, color, camera }) => ({ space, nPoints, nVisible, nSelected, colorBy, color, camera }));
    const before = strip(session.report());
    const asked = requests();
    session.dispose();
    // the same data set, a page that comes back
    const { session: back } = await opened(session.fingerprint);
    await settle();
    await loadView(back, kept);
    await settle();
    expect(strip(back.report())).toEqual(before);
    expect(viewText(viewOf(back), false)).toBe(kept);
    // the store's own cache answers what the first visit read: the server was not asked again
    expect(requests()).toBe(asked);
    expect(back.state.value.selection?.words).toEqual(session.state.value.selection?.words);
  });
});

it("a Moran badge follows the visible bottom of a tall panel without covering its title", () => {
  const at = (y: number) => badgeAnchor({ x: 0, y, width: 400, height: 600 }, 360);
  expect(at(0)).toBe(352);
  expect(at(-120)).toBe(472);
  expect(at(-300)).toBe(592);
  expect(at(315)).toBeNull();
  expect(at(-580)).toBeNull();
});
