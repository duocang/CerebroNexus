// PJ-05 and PJ-07: Split by (one panel for each level, the same cells and filters, a legend of every panel
// together, Sync zoom), the labels of the groups, and the ring around the cells.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import type { PanelSpec } from "@cnx/render";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { BINS, EXACT_BELOW, groupAnchors, MOST_LABELS } from "../src/pages/projection/labels";
import { keepLevels } from "../src/pages/projection/groupfilters";
import { ProjectionSession } from "../src/pages/projection/session";
import type { RendererPort } from "../src/pages/projection/session";
import { ProjectionSplit } from "../src/pages/projection/split";
import type { Handoff } from "../src/pages/projection/split";
import type { ScatterRenderer } from "../src/pages/scatter/session";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

describe("where the label of a group goes", () => {
  const bounds: [[number, number], [number, number]] = [[0, 10], [0, 10]];
  it("is the median of the drawn cells of the group", () => {
    const xy = Float32Array.from([0, 0, 2, 4, 10, 8, 5, 5, 99, 99]);
    const codes = [0, 0, 0, 1, 1];
    // the last cell is not drawn
    const drawn = Uint8Array.from([1, 1, 1, 1, 0]);
    const at = groupAnchors(xy, codes, 2, drawn, bounds);
    expect(at.find((a) => a.level === 0)).toMatchObject({ x: 2, y: 4, n: 3 });
    expect(at.find((a) => a.level === 1)).toMatchObject({ x: 5, y: 5, n: 1 });
  });

  it("leaves out a group with no drawn cell, a cell with no code and a cell with no coordinate", () => {
    const xy = Float32Array.from([1, 1, 2, 2, Number.NaN, 3]);
    const at = groupAnchors(xy, [0, 5, 0], 3, null, bounds);
    expect(at).toHaveLength(1);
    expect(at[0]).toMatchObject({ level: 0, x: 1, y: 1, n: 1 });
  });

  it("labels no group when there are too many", () => {
    expect(groupAnchors(new Float32Array(2), [0], MOST_LABELS + 1, null, bounds)).toEqual([]);
  });

  it("reads a big data set from a histogram, within one bin of the exact median", () => {
    const n = EXACT_BELOW;
    const xy = new Float32Array(n * 2);
    const codes = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      xy[i * 2] = (i * 7919) % 1000 / 100;
      xy[i * 2 + 1] = (i * 104729) % 1000 / 100;
      codes[i] = i % 2;
    }
    const [a] = groupAnchors(xy, codes, 2, null, bounds);
    expect(a?.x).toBeGreaterThan(5 - 10 / BINS - 0.1);
    expect(a?.x).toBeLessThan(5 + 10 / BINS + 0.1);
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
  flags: Record<string, Uint8Array>;
  last: PanelSpec | null;
}
function fakeRenderer(): { port: ScatterRenderer; calls: Calls } {
  const calls: Calls = { panels: {}, flags: {}, last: null };
  const port: ScatterRenderer = {
    addSpace: () => undefined,
    removeSpace: () => undefined,
    setFlags: (id, flags) => void (calls.flags[id] = flags),
    setOrder: () => undefined,
    setPanel: (id, spec) => {
      calls.panels[id] = spec;
      calls.last = spec;
    },
    removePanel: () => undefined,
    invalidate: () => undefined,
  };
  return { port, calls };
}
const open: Picker[] = [];
afterAll(() => open.forEach((p) => p.close()));

function dataset(): Dataset {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
  return catalog.select("tiny");
}

async function single(): Promise<{ session: ProjectionSession; calls: Calls }> {
  const { port, calls } = fakeRenderer();
  const picker = createPicker(pickers.create());
  open.push(picker);
  const ds = dataset();
  const session = new ProjectionSession(ds, await ds.manifest(), port as RendererPort, picker);
  session.resize({ width: 600, height: 400 });
  await session.open();
  return { session, calls };
}

async function splitBy(by: string, over: Partial<Handoff> = {}): Promise<{ split: ProjectionSplit; calls: Calls }> {
  const { port, calls } = fakeRenderer();
  const picker = createPicker(pickers.create());
  open.push(picker);
  const ds = dataset();
  const split = new ProjectionSplit(ds, await ds.manifest(), port, picker, undefined as never);
  split.resize({ width: 800, height: 600 });
  const from = await single();
  const state = from.session.state.value;
  await split.open({ projection: "000", column: "cell_type", by, state, everyPanel: true, ...over });
  return { split, calls };
}

describe("the look of the single picture (PJ-07)", () => {
  it("starts at what the data set's author chose, and a ring is part of what the renderer is told", async () => {
    const { session, calls } = await single();
    expect(session.look.border.value).toBe(false);
    expect(calls.last?.border).toBeFalsy();
    session.setLook({ border: true });
    expect(calls.last?.border).toBe(true);
    session.setLook({ border: false });
    expect(calls.last?.border).toBe(false);
  });

  it("puts a label at the middle of every group that is drawn, and none for a level that is hidden", async () => {
    const { session } = await single();
    const names = session.legend.value.map((i) => i.label);
    const places = session.labelPlaces();
    expect(places.map((p) => p.label).sort()).toEqual([...names].sort());
    for (const p of places) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(600);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(400);
    }
    session.toggleLevel(0);
    expect(session.labelPlaces()).toHaveLength(names.length - 1);
  });
});

describe("keeping some levels of a group (the chips)", () => {
  it("keeps what is ticked, and every level is no filter at all", async () => {
    const { session } = await single();
    await keepLevels(session, "sample", [0]);
    expect(session.state.value.filters).toEqual([{ kind: "categorical", column: "sample", levels: [0] }]);
    const all = session.levelsOf("sample").map((_, i) => i);
    await keepLevels(session, "sample", all);
    expect(session.state.value.filters).toEqual([]);
    await keepLevels(session, "sample", []);
    expect(session.state.value.filters).toEqual([{ kind: "categorical", column: "sample", levels: [] }]);
  });
});

describe("Split by (PJ-05)", () => {
  it("makes a panel for each level, each skipping the cells of the others", async () => {
    const { split, calls } = await splitBy("sample");
    const levels = split.levelsOf("sample");
    expect(split.legendGroups()?.title).toBe("sample");
    expect(split.legendGroups()?.items.map((item) => item.label)).toEqual(levels);
    expect(split.legendGroups()?.items.every((item) => item.color.length > 0)).toBe(true);
    expect(split.panels.value).toHaveLength(levels.length);
    const skipped = split.panels.value.map((p) => (calls.flags[p.set.key] ?? new Uint8Array()).length);
    expect(skipped.every((n) => n === split.n)).toBe(true);
    // every cell is drawn in exactly one panel
    const per = split.panels.value.map((p) => (calls.flags[p.set.key] as Uint8Array).filter((f) => (f & 1) === 0).length);
    expect(per.reduce((a, b) => a + b, 0)).toBe(split.n);
  });

  it("counts the legend over every panel together, and shows the colour column", async () => {
    const { split } = await splitBy("sample");
    expect(split.legendTitle.value).toBe("cell_type");
    const total = split.legend.value.reduce((a, i) => a + (i.count ?? 0), 0);
    expect(total).toBe(split.n);
  });

  it("zooms every panel together while Sync zoom is on, and only the one asked while it is off", async () => {
    const { split } = await splitBy("sample");
    const cameras = () => split.state.value.panels.map((p) => JSON.stringify(p.camera));
    const before = cameras();
    split.zoom(split.panels.value[0]?.id as string, 2);
    const synced = cameras();
    expect(synced.every((c, i) => c !== before[i])).toBe(true);
    expect(new Set(synced).size).toBe(1);
    split.setSync(false);
    split.zoom(split.panels.value[0]?.id as string, 2);
    const apart = cameras();
    expect(apart[0]).not.toBe(synced[0]);
    expect(apart.slice(1)).toEqual(synced.slice(1));
  });

  it("lays the panels out in the columns asked, and keeps them square", async () => {
    const { split } = await splitBy("sample");
    split.setColumns(1);
    expect(split.layout().columns).toBe(1);
    split.setColumns("auto");
    split.setSquare(true);
    const box = split.layout().boxes[0];
    expect(box?.rect.width).toBeCloseTo(box?.rect.height ?? 0, 0);
  });

  it("is handed the filters, the hidden levels and the selection, and hands them back", async () => {
    const from = await single();
    await keepLevels(from.session, "sample", [0, 1]);
    from.session.toggleLevel(0);
    const { split } = await splitBy("cluster", { state: from.session.state.value });
    expect(split.state.value.filters).toEqual(from.session.state.value.filters);
    expect(split.state.value.hidden).toEqual(from.session.state.value.hidden);
    await split.setColumn("sample");
    const back = split.handback();
    expect(back.column).toBe("sample");
    await from.session.adopt(back);
    expect(from.session.state.value.panels[0]?.colorBy).toEqual({ kind: "meta", column: "sample" });
    expect(from.session.state.value.filters).toEqual(split.state.value.filters);
  });
});
