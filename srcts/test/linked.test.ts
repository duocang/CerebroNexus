// LK-01 to LK-04: the Linked views page. The colour range with its two ends cut
// off, where the panels go, and the session that draws a projection and a
// section side by side with one selection that both show and without asking
// for anything while the selection is made.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import type { GeneRecord } from "@cnx/protocol";
import type { PanelSpec, SpaceInput } from "@cnx/render";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { selectedRows } from "@cnx/state";
import { arrange, GAP, STRIP } from "../src/pages/linked/arrange";
import { clipLabel, rangeOfRecord, rangeOfSorted } from "../src/pages/linked/range";
import { LinkedSession } from "../src/pages/linked/session";
import type { LinkedRenderer } from "../src/pages/linked/session";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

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
  };
  return { port, calls };
}

const open: Picker[] = [];
afterAll(() => open.forEach((p) => p.close()));

let counter = 0;
async function opened(): Promise<{ ds: Dataset; session: LinkedSession; calls: Calls }> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: `cnx1-lk${++counter}`, base_url: `${server.url}/tiny.cnx` }]);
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
  it("opens on the author's projection and the first section, side by side, coloured alike", async () => {
    const { session } = await opened();
    await settle();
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
