// TRJ-001 to TRJ-020: the numbers behind the Trajectory page (the density and the smoother against R's own
// `density` and `ksmooth`), the methods it offers, and the session on the sample that has trajectories of two
// supported methods and one that is not supported.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import type { PanelSpec, SpaceInput } from "@cnx/render";
import { selectedRows } from "@cnx/state";
import { DEFAULT_TOKENS } from "@cnx/ui";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { defaultTrajectory, methodChoices } from "../src/pages/trajectory/data";
import { densityLines, densitySpec, scatterSpec } from "../src/pages/trajectory/distspec";
import { bandwidthNrd0, CURVE_POINTS, gaussianDensity, kernelSmooth } from "../src/pages/trajectory/distribution";
import { TrajectorySession } from "../src/pages/trajectory/session";
import type { ScatterRenderer } from "../src/pages/scatter/session";
import { trajectoryMetrics } from "../src/pages/trajectory/metricsbox";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

// What R 4.6.1 says for x and y below (tests/reference is for whole data sets; these are the two formulas).
const X = [0.1, 0.5, 0.9, 1.3, 2.2, 2.4, 3.8, 4.0, 5.5, 7.1];
const Y = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3];
const AT = [0, 49, 99, 199, 255, 299, 399, 511];

describe("the density of a level (TRJ-011)", () => {
  it("has R's default bandwidth", () => {
    expect(bandwidthNrd0(X)).toBeCloseTo(1.25014309671, 10);
  });

  it("is R's Gaussian density on 512 points from three bandwidths below to three above", () => {
    const d = gaussianDensity(X);
    expect(d.x.length).toBe(CURVE_POINTS);
    const wantX = [-3.65042929, -2.259936002, -0.841065299, 1.996676106, 3.585811293, 4.834417511, 7.672158916, 10.85042929];
    const wantY = [0.0005407116355, 0.01012020804, 0.06427145143, 0.1572486416, 0.1211066769, 0.09124864082, 0.03648592762, 0.0003588515791];
    AT.forEach((k, i) => {
      expect(d.x[k]).toBeCloseTo(wantX[i] as number, 6);
      // R bins and interpolates too, so the two agree to a few digits, not to the last
      expect(Math.abs((d.y[k] as number) - (wantY[i] as number))).toBeLessThan(2e-4);
    });
    let area = 0;
    for (let k = 1; k < d.x.length; k++) area += (((d.y[k] as number) + (d.y[k - 1] as number)) / 2) * ((d.x[k] as number) - (d.x[k - 1] as number));
    expect(area).toBeCloseTo(1, 2);
  });

  it("is made for the levels with two cells or more, in the order of the levels, and never for the missing-value level", () => {
    const v = { kind: "category" as const, name: "g", levels: ["a", "b", "c", "NA"], colors: ["#111", "#222", "#333", "#444"], codes: Uint8Array.from([0, 0, 0, 1, 2, 2, 3, 3, 3]), naLevel: 3 };
    const lines = densityLines(v, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(lines.map((l) => [l.level, l.n])).toEqual([
      ["a", 3],
      ["c", 2],
    ]);
    const spec = densitySpec(lines, [1, 9], 0.6, "g");
    expect(spec.series).toEqual(["a", "c"]);
    expect(spec.colors).toEqual(["#111", "#333"]);
    expect(spec.fillOpacity).toBe(0.6);
    expect(spec.xRange).toEqual([1, 9]);
    // the curves stop at the pseudotime range of all cells
    for (const x of spec.x) for (const v of Array.from(x)) expect(v >= 1 && v <= 9).toBe(true);
  });
});

describe("the smoothing of a number along pseudotime (TRJ-011)", () => {
  it("is R's ksmooth with the normal kernel on 512 points over the range of x", () => {
    const k = kernelSmooth(X, Y, 2);
    const wantX = [0.1, 0.7712328767, 1.456164384, 2.826027397, 3.593150685, 4.195890411, 5.565753425, 7.1];
    const wantY = [2.402352634, 2.559700808, 3.529055162, 5.770714969, 4.582904634, 4.329434047, 4.763002418, 3.177454706];
    AT.forEach((idx, i) => {
      expect(k.x[idx]).toBeCloseTo(wantX[i] as number, 8);
      expect(k.y[idx]).toBeCloseTo(wantY[i] as number, 8);
    });
  });

  it("sees only the cells within four kernel widths, as R does", () => {
    const k = kernelSmooth(X, Y, 0.3);
    expect(k.y[199]).toBeCloseTo(9, 6);
    expect(k.y[99]).toBeCloseTo(1, 6);
    expect(k.y[399]).toBeCloseTo(5, 6);
    expect(k.y[511]).toBeCloseTo(3, 6);
    expect(k.y[255]).toBeCloseTo(2.027761217, 6);
    // a stretch with no cell in reach has no value
    expect(Number.isNaN(kernelSmooth([0, 10], [1, 2], 0.1).y[256])).toBe(true);
  });

  it("gives a line of equal values back, whatever the bandwidth, and gives the scatter its points", () => {
    for (const bw of [1, 7, 50]) expect(Array.from(kernelSmooth([0, 1, 2, 3, 4], [5, 5, 5, 5, 5], bw).y).every((v) => Math.abs(v - 5) < 1e-9)).toBe(true);
    const spec = scatterSpec({ kind: "number", name: "nUMI", values: Float64Array.from(Y) }, X, {
      size: 4,
      opacity: 0.5,
      trend: true,
      bandwidth: 2,
      width: 3,
      trendColor: "#000",
      states: { codes: new Uint8Array(10), levels: ["s"], colors: ["#abc"] },
      hover: [],
      names: null,
    });
    expect(spec.x.length).toBe(10);
    expect(spec.trend?.width).toBe(3);
    expect(spec.trend?.x.length).toBe(CURVE_POINTS);
    expect(scatterSpec({ kind: "number", name: "n", values: Float64Array.from(Y) }, X, { size: 4, opacity: 1, trend: false, bandwidth: 2, width: 2, trendColor: "#000", states: { codes: new Uint8Array(10), levels: ["s"], colors: ["#abc"] }, hover: [], names: null }).trend).toBeUndefined();
  });

  it("groups its cells in 8,192 bins beyond 20,000 cells, and still follows the line", () => {
    const n = 60_000;
    const x = Float64Array.from({ length: n }, (_, i) => (i / n) * 10);
    const y = Float64Array.from(x, (v) => 2 * v + 1);
    const k = kernelSmooth(x, y, 3);
    // the middle of a straight line is its own mean
    expect(k.y[256]).toBeCloseTo(2 * (k.x[256] as number) + 1, 1);
  });
});

describe("the methods of the page (TRJ-001, TRJ-002)", () => {
  const traj = (method: string, name: string) => ({ id: name, method, name });
  const m = { trajectories: [traj("custom", "x"), traj("paga", "p1"), traj("monocle2", "m1"), traj("paga", "p2")] } as unknown as Parameters<typeof methodChoices>[0];

  it("lists the supported methods in the data set's order, with the names the page gives them, and leaves the rest out", () => {
    const c = methodChoices(m);
    expect(c.map((x) => [x.method, x.label, x.trajectories.map((t) => t.name)])).toEqual([
      ["paga", "PAGA (scanpy)", ["p1", "p2"]],
      ["monocle2", "Monocle 2", ["m1"]],
    ]);
    expect(methodChoices({ trajectories: [traj("custom", "x")] } as unknown as typeof m)).toEqual([]);
  });

  it("opens on the first method and its first name, or on the kept ones while the data set has them", () => {
    const c = methodChoices(m);
    expect(defaultTrajectory(c)).toEqual({ method: "paga", id: "p1", name: "p1" });
    expect(defaultTrajectory(c, { method: "monocle2", name: "m1" })).toEqual({ method: "monocle2", id: "m1", name: "m1" });
    expect(defaultTrajectory(c, { method: "monocle2", name: "gone" })?.name).toBe("m1");
    // a method the data set does not have gives the first method, and the name stays where the method has it
    expect(defaultTrajectory(c, { method: "scvelo", name: "p2" })).toEqual({ method: "paga", id: "p2", name: "p2" });
    expect(defaultTrajectory([])).toBeNull();
  });
});

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
const pickersOpen: Picker[] = [];
beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
  pickers = await pickWorkerFactory();
}, 60_000);
afterAll(async () => {
  pickersOpen.forEach((p) => p.close());
  store.close();
  factory.cleanup();
  pickers.cleanup();
  await server.close();
});

interface Calls {
  spaces: { id: string; input: SpaceInput }[];
  panels: Record<string, PanelSpec>;
}

async function opened(): Promise<{ session: TrajectorySession; calls: Calls }> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  const calls: Calls = { spaces: [], panels: {} };
  const port: ScatterRenderer = {
    addSpace: (id, input) => void calls.spaces.push({ id, input }),
    removeSpace: () => undefined,
    setFlags: () => undefined,
    setOrder: () => undefined,
    setPanel: (id, spec) => void (calls.panels[id] = spec),
    removePanel: () => undefined,
    invalidate: () => undefined,
  };
  const picker = createPicker(pickers.create());
  pickersOpen.push(picker);
  const session = new TrajectorySession(ds, await ds.manifest(), port, picker, DEFAULT_TOKENS);
  session.resize({ width: 600, height: 400 });
  await session.open();
  return { session, calls };
}

describe("the session of the Trajectory page on the sample", () => {
  it("opens on the first supported method and trajectory, with the cells of the trajectory, its edges and the data set's default colouring", async () => {
    const { session, calls } = await opened();
    expect(session.empty).toBe(false);
    expect(session.status.value).toBe("ready");
    expect(session.choices.map((c) => c.method)).toEqual(["paga", "monocle2"]);
    expect([session.method.value, session.name.value]).toEqual(["paga", "paga_1"]);
    const rep = session.report();
    const p = rep.panels()[0];
    expect(p?.nPoints).toBe(100);
    expect(p?.space).toBe("traj:paga/paga_1");
    expect(p?.lines?.segments).toBe(4);
    expect(p?.colorBy).toEqual({ kind: "category", column: "cell_type" });
    expect(calls.panels.main?.overlay?.lines?.segments.length).toBe(8);
    expect(rep.statusLine()).toEqual({ shown: 100, total: 300 });
    expect(rep.errors()).toEqual([]);
    // the legend counts the cells of the trajectory
    expect(rep.legend()[0]?.items.reduce((a, i) => a + i.count, 0)).toBe(100);
  });

  it("splits the trajectory by represented levels and counts each cell once", async () => {
    const { session } = await opened();
    await session.splitBy("cell_type", true);
    const panels = session.panels.value;
    expect(panels.length).toBeGreaterThan(1);
    expect(new Set(panels.map((p) => p.label)).size).toBe(panels.length);
    const masks = panels.map((p) => session.paintOf(p).skip);
    for (let i = 0; i < 100; i++) expect(masks.filter((mask) => mask?.[i] === 0)).toHaveLength(1);
    expect(session.report().statusLine()).toEqual({ shown: 100, total: 300 });
    expect(session.report().legend()[0]?.items.reduce((sum, item) => sum + item.count, 0)).toBe(100);
    await session.splitBy(null, false);
    expect(session.panels.value.map((p) => p.id)).toEqual(["main"]);
    expect([...session.lastDrawn.keys()]).toEqual(["main"]);
    expect(session.report().errors()).toEqual([]);
  });

  it("colours by state, by pseudotime and by a grouping column, and keeps the view when only the colour changes", async () => {
    const { session } = await opened();
    await session.setColor("@state");
    let rep = session.report();
    expect(rep.panels()[0]?.colorBy).toEqual({ kind: "category", column: "state" });
    expect(rep.legend()[0]?.items.map((i) => i.label)).toEqual(["a", "b", "c"]);
    await session.setColor("@pseudotime");
    rep = session.report();
    expect(rep.panels()[0]?.colorBy).toEqual({ kind: "number", column: "pseudotime" });
    expect(rep.panels()[0]?.color).toEqual({ ramp: "viridis", range: [0, 1] });
    session.zoom("main", 2);
    const before = rep.panels()[0]?.camera;
    await session.setColor("sample");
    expect(session.report().panels()[0]?.camera).toEqual(before);
    expect(session.report().legend()[0]?.items.length).toBeGreaterThan(0);
    // another trajectory resets the view
    await session.choose("monocle2", "mono");
    const after = session.report().panels()[0];
    expect(after?.nPoints).toBe(80);
    expect(after?.lines?.segments).toBe(0);
    expect(after?.camera).not.toEqual(before);
  });

  it("selects the cells of the trajectory by their number in the data set, and its card and table say state and pseudotime", async () => {
    const { session } = await opened();
    const rows = session.report().drawnRows(0);
    expect(rows.length).toBe(100);
    await session.box("main", { x0: 0, y0: 0, x1: 600, y1: 400 });
    const sel = session.state.value.selection;
    expect(sel).not.toBeNull();
    const picked = selectedRows(sel as NonNullable<typeof sel>);
    expect(picked.length).toBeGreaterThan(0);
    expect(picked.every((r) => rows.includes(r))).toBe(true);
    await session.table.show();
    const t = session.report().table();
    expect(t.nRows).toBe(picked.length);
    expect(t.columns).toEqual(expect.arrayContaining(["DR_1", "DR_2", "pseudotime", "state"]));
    const cell = session.report().tableCells([picked[0] as number]);
    expect(cell.length).toBe(1);
  });

  it("offers the state and every column but the barcode, or only the grouping columns when the author named a variable to compare", async () => {
    const { session } = await opened();
    // the sample names `sample`: grouping columns and the state, and it starts on `sample`
    expect(session.variableChoices()).toEqual(["state", "cluster", "sample", "cell_type", "phase"]);
    expect(session.defaultVariable()).toBe("sample");
    const free = { ...session.manifest, defaults: null };
    const loose = Object.assign(Object.create(Object.getPrototypeOf(session)) as TrajectorySession, session, { manifest: free });
    expect(loose.variableChoices()).toEqual(["state", ...free.meta.map((c) => c.name).filter((n) => n !== "cell_barcode")]);
    expect(loose.defaultVariable()).toBe("state");
  });

  it("reads the states as a column over the data set whose mask is the cells of the trajectory", async () => {
    const { session } = await opened();
    const s = session.stateColumn();
    expect(s).not.toBeNull();
    expect(s?.levels).toEqual(["a", "b", "c", "(not on the trajectory)"]);
    expect(s?.mask.reduce((a, v) => a + v, 0)).toBe(100);
    expect(s?.column.codes.length).toBe(300);
  });
});

describe("the tabs of the expression metrics (TRJ-014)", () => {
  it("always have the transcripts and the genes, and the three shares only when the data set names a column for them", async () => {
    const { session } = await opened();
    const m = session.manifest;
    expect(trajectoryMetrics(m).map((t) => [t.key, t.column])).toEqual([
      ["nUMI", "nUMI"],
      ["nGene", "nGene"],
      ["mito", "percent_mt"],
    ]);
    const bare = { ...m, defaults: null };
    expect(trajectoryMetrics(bare).map((t) => [t.key, t.column])).toEqual([
      ["nUMI", null],
      ["nGene", null],
    ]);
  });
});
