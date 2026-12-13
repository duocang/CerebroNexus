// FP-13: a trajectory in the drop-down of the Projection page and of the Gene expression page, drawn in the places the
// Trajectory page puts its cells with its edges under them, and the names and colour scales on the Gene expression page's PNG.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import type { PanelSpec } from "@cnx/render";
import { FLAG_HIDDEN } from "@cnx/render";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { composeImage } from "../src/render/export";
import type { ExportSpec } from "../src/render/export";
import { ExpressionSession } from "../src/pages/expression/session";
import type { RendererPort as ExpressionPort } from "../src/pages/expression/session";
import { ProjectionSession } from "../src/pages/projection/session";
import type { RendererPort } from "../src/pages/projection/session";
import { isTrajectoryId, onlyOnSpace, probeSpace, spaceChoices, spaceOptions, trajectoryCard, trajectoryChoices, trajectorySpace } from "../src/pages/projection/trajectoryspace";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
let store: Store;
beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
  pickers = await pickWorkerFactory();
}, 60_000);
const pickerOpen: Picker[] = [];
afterAll(async () => {
  pickerOpen.forEach((p) => p.close());
  store.close();
  factory.cleanup();
  pickers.cleanup();
  await server.close();
});

const root = path.resolve(import.meta.dirname, "..", "..", "tests", "protocol-samples", "tiny.cnx");
const u32 = (file: string): Uint32Array => {
  const b = readFileSync(path.join(root, file));
  return new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const f32 = (file: string): Float32Array => {
  const b = readFileSync(path.join(root, file));
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};

async function dataset() {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  return { ds, manifest: await ds.manifest() };
}

describe("the choices", () => {
  it("lists the trajectories after the projections, as the old page wrote them, and leaves out the method the page does not know", async () => {
    const { manifest } = await dataset();
    const c = spaceChoices(manifest);
    expect(c.map((x) => [x.name, x.group])).toEqual([
      ["umap", "Projections"],
      ["pca", "Projections"],
      ["tsne", "Projections"],
      ["paga // paga_1", "Trajectories"],
      ["monocle2 // mono", "Trajectories"],
    ]);
    // the id of a trajectory cannot be the id of a projection
    expect(trajectoryChoices(manifest).map((x) => x.id)).toEqual(["trajectory:000", "trajectory:001"]);
    expect(trajectoryChoices(manifest).every((x) => isTrajectoryId(x.id))).toBe(true);
    expect(manifest.projections.some((p) => isTrajectoryId(p.id))).toBe(false);
  });

  it("gives headings to the drop-down when asked, or when there is a trajectory to tell apart, and a plain list otherwise", async () => {
    const { manifest } = await dataset();
    const all = spaceChoices(manifest);
    expect(spaceOptions(all, false).map((o) => o.group)).toEqual(["Projections", "Projections", "Projections", "Trajectories", "Trajectories"]);
    const plain = all.filter((x) => x.group === "Projections");
    expect(spaceOptions(plain, false).every((o) => o.group === undefined)).toBe(true);
    expect(spaceOptions(plain, true).every((o) => o.group === "Projections")).toBe(true);
  });
});

describe("a trajectory as a space", () => {
  it("puts the cells where the Trajectory page does, marks the others as not there, and lets the mask take them out", () => {
    const data = {
      id: "7",
      method: "paga",
      name: "p",
      n: 3,
      rows: Uint32Array.from([1, 3, 4]),
      xy: Float32Array.from([10, 11, 12, 13, 14, 15]),
      bounds: [[10, 14], [11, 15]],
      pseudotime: Float32Array.from([0, 0.5, 1]),
      ptMin: 0,
      ptMax: 1,
      state: { codes: Uint8Array.from([0, 1, 1]), levels: ["a", "b"], naLevel: null },
      edges: Float32Array.from([10, 11, 12, 13]),
    };
    const sp = trajectorySpace("trajectory:7", data as never, 6);
    expect(sp.xy.length).toBe(12);
    expect(Array.from(sp.xy.slice(2, 4))).toEqual([10, 11]);
    expect(Array.from(sp.xy.slice(6, 8))).toEqual([12, 13]);
    expect(Array.from(sp.trajectory?.present ?? [])).toEqual([0, 1, 0, 1, 1, 0]);
    expect(Array.from(sp.trajectory?.at ?? [])).toEqual([-1, 0, -1, 1, 2, -1]);
    expect(sp.name).toBe("paga // p");
    expect(sp.axes).toEqual(["DR_1", "DR_2"]);
    expect(sp.trajectory?.overlay?.lines?.segments.length).toBe(2);
    expect(Array.from(onlyOnSpace(new Uint8Array(6).fill(1), sp))).toEqual([0, 1, 0, 1, 1, 0]);
    // a filter that hid a cell of the trajectory keeps it hidden
    expect(Array.from(onlyOnSpace(Uint8Array.from([1, 0, 1, 1, 1, 1]), sp))).toEqual([0, 0, 0, 1, 1, 0]);
    expect(trajectoryCard(sp, 3)).toEqual([
      ["State", "b"],
      ["Pseudotime", "0.50"],
    ]);
    expect(trajectoryCard(sp, 0)).toEqual([]);
    expect(probeSpace(sp, "trajectory:7")).toBe("traj:paga/p");
    expect(probeSpace(undefined, "000")).toBe("projection:000");
    // no edges, no overlay
    expect(trajectorySpace("trajectory:7", { ...data, edges: null } as never, 6).trajectory?.overlay).toBeNull();
  });
});

describe("the Projection page's session", () => {
  async function opened() {
    const { ds, manifest } = await dataset();
    const calls = { panels: [] as PanelSpec[], flags: [] as Uint8Array[], skips: [] as Array<Uint8Array | null> };
    const port: RendererPort = {
      addSpace: () => undefined,
      removeSpace: () => undefined,
      setFlags: (_id, flags) => void calls.flags.push(flags),
      setOrder: () => undefined,
      setPanel: (_id, spec) => void calls.panels.push(spec),
      invalidate: () => undefined,
    };
    const picker = createPicker(pickers.create());
    pickerOpen.push(picker);
    const session = new ProjectionSession(ds, manifest, port, picker);
    session.resize({ width: 600, height: 400 });
    await session.open();
    return { session, calls };
  }

  it("draws the cells of the trajectory, at its coordinates, with its edges, and nothing of the other cells", async () => {
    const { session, calls } = await opened();
    expect(session.choices.map((c) => c.id)).toEqual(["000", "001", "002", "trajectory:000", "trajectory:001"]);
    await session.setProjection("trajectory:000");
    expect(session.status.value).toBe("ready");
    expect(session.error.value).toBeNull();
    const rows = u32("traj/000/rows.u32");
    const xy = f32("traj/000/xy.f32");
    const sp = session.spaceOf("trajectory:000");
    expect(sp?.dims).toBe(2);
    rows.forEach((r, i) => {
      expect(sp?.xy[r * 2]).toBe(xy[i * 2]);
      expect(sp?.xy[r * 2 + 1]).toBe(xy[i * 2 + 1]);
    });
    // only the cells of the trajectory are drawn
    const flags = calls.flags.at(-1) as Uint8Array;
    const on = new Set(rows);
    for (let i = 0; i < 300; i++) expect((flags[i] as number) & FLAG_HIDDEN ? 0 : 1).toBe(on.has(i) ? 1 : 0);
    expect(session.shown.value).toBe(rows.length);
    expect(session.legend.value.reduce((a, l) => a + l.count, 0)).toBe(rows.length);
    expect(session.report().drawnRows(0)).toEqual(Array.from(rows));
    expect(session.report().statusLine?.()).toEqual({ shown: rows.length, total: 300 });
    // the edges are in the panel, in the data's own coordinates, and are the same object each time
    const spec = calls.panels.at(-1) as PanelSpec;
    expect(spec.overlay?.lines?.xy).toEqual(f32("traj/000/edges.f32"));
    session.setAppearance({ opacity: 0.5 });
    expect((calls.panels.at(-1) as PanelSpec).overlay).toBe(spec.overlay);
    expect(session.report().panels()[0]?.space).toBe("traj:paga/paga_1");
    expect(session.report().controls?.().projection).toBe("trajectory:000");
    // a projection after it draws every cell again, with no edges
    await session.setProjection("000");
    expect(session.shown.value).toBe(300);
    expect((calls.panels.at(-1) as PanelSpec).overlay).toBeUndefined();
    expect(Array.from(calls.flags.at(-1) as Uint8Array).every((f) => (f & FLAG_HIDDEN) === 0)).toBe(true);
  });

  it("has a trajectory with no edges drawn without an overlay, and a share of the cells drawn within the trajectory", async () => {
    const { session, calls } = await opened();
    await session.setProjection("trajectory:001");
    expect((calls.panels.at(-1) as PanelSpec).overlay).toBeUndefined();
    expect(session.shown.value).toBe(80);
    session.setAppearance({ pct: 50 });
    // half of all the cells are drawn, so of the 80 only those that are within that half
    expect(session.shown.value).toBeLessThan(80);
    expect(session.shown.value).toBeGreaterThan(10);
  });

  it("picks only among the cells of the trajectory", async () => {
    const { session } = await opened();
    await session.setProjection("trajectory:000");
    const rows = new Set(u32("traj/000/rows.u32"));
    // the whole panel
    await session.box({ x0: 0, y0: 0, x1: 600, y1: 400 });
    const picked = session.report().selection().rows;
    expect(picked.length).toBe(rows.size);
    expect(picked.every((r) => rows.has(r))).toBe(true);
  });

  it("tells the state and the pseudotime of a cell on its card", async () => {
    const { session } = await opened();
    await session.setProjection("trajectory:000");
    const rows = u32("traj/000/rows.u32");
    await session.card.hover(rows[2] as number, 10, 10);
    const keys = session.card.view.value.summary.map(([k]) => k);
    expect(keys).toContain("State");
    expect(keys).toContain("Pseudotime");
  });
});

describe("the Gene expression page's session", () => {
  async function opened() {
    const { ds, manifest } = await dataset();
    const calls = { panels: new Map<string, PanelSpec>(), flags: [] as Uint8Array[] };
    const port: ExpressionPort = {
      addSpace: () => undefined,
      removeSpace: () => undefined,
      setFlags: (_id, f) => void calls.flags.push(f),
      setOrder: () => undefined,
      setPanel: (id, spec) => void calls.panels.set(id, spec),
      removePanel: (id) => void calls.panels.delete(id),
      invalidate: () => undefined,
    };
    const session = new ExpressionSession(ds, manifest, port);
    session.resize({ width: 900, height: 300 });
    await session.open();
    return { session, calls };
  }

  it("colours the cells of the trajectory by a gene, hides the others, and draws the edges", async () => {
    const { session, calls } = await opened();
    expect(session.choices.map((c) => c.group)).toEqual(["Projections", "Projections", "Projections", "Trajectories", "Trajectories"]);
    await session.addText("G002");
    await session.setProjection("trajectory:000");
    expect(session.status.value).toBe("ready");
    const rows = u32("traj/000/rows.u32");
    expect(session.tools.shown.value).toBe(rows.length);
    expect(session.tools.drawnRows()).toEqual(Array.from(rows));
    const flags = calls.flags.at(-1) as Uint8Array;
    expect(Array.from(flags).filter((f) => (f & FLAG_HIDDEN) === 0).length).toBe(rows.length);
    const spec = calls.panels.get("expr0") as PanelSpec;
    expect(spec.overlay?.lines?.xy).toEqual(f32("traj/000/edges.f32"));
    expect(spec.coloring.kind).toBe("num");
    expect(session.report().panels()[0]?.space).toBe("traj:paga/paga_1");
    expect(session.currentSpace()?.name).toBe("paga // paga_1");
    // the card of a cell of the trajectory tells its state and pseudotime
    await session.tools.card.hover(rows[2] as number, 10, 10);
    expect(session.tools.card.view.value.summary.map(([k]) => k)).toEqual(expect.arrayContaining(["State", "Pseudotime"]));
    // back on a projection every cell is drawn and the lines are gone
    await session.setProjection("000");
    expect(session.tools.shown.value).toBe(300);
    expect(session.tools.mask).toBeNull();
    expect((calls.panels.get("expr0") as PanelSpec).overlay).toBeUndefined();
  });
});

describe("the picture of the Gene expression page", () => {
  function recorder(width: number, height: number) {
    const ops: Array<{ op: string; args: unknown[] }> = [];
    const stops: string[] = [];
    const state: Record<string, unknown> = { fillStyle: "", globalAlpha: 1, textAlign: "left", font: "", strokeStyle: "", lineWidth: 1, textBaseline: "" };
    const g = new Proxy(state, {
      get(t, k: string) {
        if (k in t) return t[k];
        if (k === "measureText") return (text: string) => ({ width: text.length * 6 });
        if (k === "createLinearGradient") return () => ({ addColorStop: (_at: number, c: string) => void stops.push(c) });
        return (...args: unknown[]) => ops.push({ op: k, args });
      },
      set(t, k: string, v) {
        t[k] = v;
        return true;
      },
    });
    return { canvas: { width, height, getContext: () => g } as unknown as HTMLCanvasElement, ops, stops };
  }
  const style = { background: "#ffffff", text: "#111111", muted: "#666666", float: "#eeeeee", border: "#cccccc", font: "Arial" };

  it("writes the name of every panel and, where it has one, the ends and the colours of its scale", () => {
    const out = recorder(900, 300);
    const spec: ExportSpec = {
      legend: null,
      keys: [
        { x: 0, y: 0, label: "G001", scale: { min: "0", max: "4.5", ramp: ["#440154", "#21908c", "#fde725"] } },
        { x: 450, y: 0, label: "No gene chosen", scale: null },
      ],
      note: "DR_1 -2 to 3   DR_2 -2 to 2",
      style,
      scale: 2,
    };
    composeImage({ width: 900, height: 300 } as HTMLCanvasElement, spec, () => out.canvas);
    const texts = out.ops.filter((o) => o.op === "fillText").map((o) => [o.args[0], o.args[1], o.args[2]]);
    expect(texts.map((t) => t[0])).toEqual(["G001", "0", "4.5", "No gene chosen", "DR_1 -2 to 3   DR_2 -2 to 2"]);
    // the second panel's name is written at its own place, to the right of the first
    expect((texts[3]?.[1] as number) > 450).toBe(true);
    expect(out.stops).toEqual(["#440154", "#21908c", "#fde725"]);
    expect(out.ops.filter((o) => o.op === "fillRect")).toHaveLength(2);
  });
});
