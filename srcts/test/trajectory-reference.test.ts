// S-09 for the Trajectory page: the six trajectories of the fixture (small_trajectory.h5ad, built by the engine
// into tests/specialist-fixtures/fixture-trajectory.cnx) against the numbers of tests/reference/stats/fixture-trajectory.
// The cells, positions, edges, states by group, pseudotime by state and the metric violins come from the same
// functions the page's boxes call.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { DEFAULT_TOKENS } from "@cnx/ui";
import { axisOf, loadAxis } from "../src/pages/stats/groups/axes";
import { crossOf, wideTable } from "../src/pages/stats/groups/composition";
import type { Axis } from "../src/pages/stats/groups/composition";
import { metricPanel } from "../src/pages/stats/groups/metrics";
import type { ScatterRenderer } from "../src/pages/scatter/session";
import { TrajectorySession } from "../src/pages/trajectory/session";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

const HERE = import.meta.dirname;
const FIXTURES = path.resolve(HERE, "..", "..", "tests", "specialist-fixtures");
const REFERENCE = path.resolve(HERE, "..", "..", "tests", "reference", "stats", "fixture-trajectory", "trajectory.json");

interface Table<T extends string> {
  columns: string[];
  data: Record<T, Array<number | string | boolean>>;
}
type Columns = Record<string, Array<number | string>>;
interface Entry {
  n_cells: number;
  states_by_group_wide: { columns: string[]; data: Columns };
  pseudotime_by_state: Table<"state" | "n" | "mean" | "median" | "min" | "max">;
  metrics_by_state: Record<"nUMI" | "nGene", Table<"group" | "n" | "mean" | "q1" | "median" | "q3" | "lowerfence" | "upperfence" | "minimum" | "maximum">>;
}
const reference = JSON.parse(readFileSync(REFERENCE, "utf8")) as { trajectories: Record<string, { all: Entry; edges: { nrow: number } }> };

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
const open: Picker[] = [];
beforeAll(async () => {
  server = await startServer(FIXTURES);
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

async function opened(): Promise<TrajectorySession> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "fixture", label: "Fixture", fingerprint: "cnx1-bbbb", base_url: `${server.url}/fixture-trajectory.cnx` }]);
  const ds = catalog.select("fixture");
  const port: ScatterRenderer = { addSpace: () => undefined, removeSpace: () => undefined, setFlags: () => undefined, setOrder: () => undefined, setPanel: () => undefined, removePanel: () => undefined, invalidate: () => undefined };
  const picker = createPicker(pickers.create());
  open.push(picker);
  const session = new TrajectorySession(ds, await ds.manifest(), port, picker, DEFAULT_TOKENS);
  session.resize({ width: 600, height: 400 });
  await session.open();
  return session;
}

const near = (got: number, want: number, digits = 6): void => expect(got).toBeCloseTo(want, digits);

describe("the trajectories of the fixture against the reference", () => {
  it("has the six trajectories the reference has, the first method and trajectory on show", async () => {
    const session = await opened();
    expect(session.choices.map((c) => [c.method, c.trajectories.length])).toEqual([
      ["paga", 3],
      ["scvelo", 3],
    ]);
    expect(Object.keys(reference.trajectories).sort()).toEqual(session.choices.flatMap((c) => c.trajectories.map((t) => `${c.method}::${t.name}`)).sort());
    expect([session.method.value, session.name.value]).toEqual(["paga", "cell_type (dpt_pseudotime)"]);
  });

  it("gives each trajectory its cells, edges, states by group, pseudotime by state and metric violins", async () => {
    const session = await opened();
    const m = session.manifest;
    const states: string[] = [];
    for (const c of session.choices) {
      for (const t of c.trajectories) {
        const key = `${c.method}::${t.name}`;
        const ref = reference.trajectories[key];
        expect(ref, key).toBeDefined();
        const want = (ref as NonNullable<typeof ref>).all;
        await session.choose(c.method, t.name);
        const data = session.current.value;
        expect(data, key).not.toBeNull();
        if (data === null) continue;
        states.push(key);
        // the cells: those that have a pseudotime; the reference counts 120 cells, the fixture leaves 12 of them without one in two trajectories
        const n = data.n;
        const withTime = (want.pseudotime_by_state.data.n as number[]).reduce((a, v) => a + v, 0);
        expect(n, key).toBe(withTime);
        const panel = session.report().panels()[0];
        expect(panel?.nPoints, key).toBe(n);
        expect(panel?.lines?.segments, key).toBe((ref as NonNullable<typeof ref>).edges.nrow);
        // pseudotime by state
        const level = (code: number): string => data.state.levels[code] as string;
        const byState = new Map<string, number[]>();
        for (let i = 0; i < n; i++) {
          const list = byState.get(level(data.state.codes[i] as number)) ?? [];
          list.push(data.pseudotime[i] as number);
          byState.set(level(data.state.codes[i] as number), list);
        }
        const pt = want.pseudotime_by_state.data;
        pt.state.forEach((s, i) => {
          const v = (byState.get(s as string) ?? []).sort((a, b) => a - b);
          expect(v.length, `${key} ${s} n`).toBe(pt.n[i]);
          near(v.reduce((a, x) => a + x, 0) / v.length, pt.mean[i] as number);
          near(v[0] as number, pt.min[i] as number);
          near(v[v.length - 1] as number, pt.max[i] as number);
          const mid = v.length % 2 === 1 ? (v[(v.length - 1) / 2] as number) : ((v[v.length / 2 - 1] as number) + (v[v.length / 2] as number)) / 2;
          near(mid, pt.median[i] as number);
        });
        // states by group: the page's composition of the state by the data set's group
        const sc = session.stateColumn();
        expect(sc, key).not.toBeNull();
        if (sc === null) continue;
        const first: Axis = { name: "state", levels: sc.levels, colors: sc.colors, naLevel: sc.levels.length - 1, column: sc.column };
        const second = axisOf(await loadAxis(session.reader, "cell_type"), undefined);
        const wide = wideTable(crossOf(first, second, sc.mask), false);
        // the reference lists the groups alphabetically, the page in the order of the data set's levels
        const named = (cols: readonly string[]): string[] => [...cols.slice(0, 2), ...[...cols.slice(2)].sort()];
        expect(named(wide.columns), key).toEqual(named(want.states_by_group_wide.columns.map((c) => (c === "total_cell_count" ? "# of cells" : c))));
        const ws = want.states_by_group_wide.data;
        const wsState = ws.state as string[];
        const wsTotal = ws.total_cell_count as number[];
        let total = 0;
        for (const r of wide.rows) {
          const at = wsState.indexOf(r.level);
          expect(at, `${key} ${r.level}`).toBeGreaterThanOrEqual(0);
          total += r.total;
          // the reference counts the cells without a pseudotime too (40 in each state); the page counts the trajectory's own
          expect(r.total, `${key} ${r.level} total`).toBeLessThanOrEqual(wsTotal[at] as number);
          wide.levels.forEach((lv, j) => {
            expect(r.values[j] as number, `${key} ${r.level} ${lv}`).toBeLessThanOrEqual((ws[lv] as number[])[at] as number);
          });
          if (n === want.n_cells) expect(r.total).toBe(wsTotal[at]);
        }
        expect(total, key).toBe(n);
        // the metric violins by state
        for (const metric of ["nUMI", "nGene"] as const) {
          const column = m.defaults?.metrics?.[metric];
          expect(typeof column, `${key} ${metric}`).toBe("string");
          const values = (await session.reader.number(column as string)).values;
          const v = metricPanel(values, first, sc.mask, metric);
          const ref2 = want.metrics_by_state[metric].data;
          ref2.group.forEach((g, i) => {
            const at = v.groups.indexOf(g as string);
            expect(at, `${key} ${metric} ${g}`).toBeGreaterThanOrEqual(0);
            expect(v.n[at], `${key} ${metric} ${g} n`).toBeLessThanOrEqual(ref2.n[i] as number);
            // the summaries of a state with all its cells are the reference's to the digits it gives
            if (n === want.n_cells) {
              expect(v.n[at]).toBe(ref2.n[i]);
              near(v.mean[at] as number, ref2.mean[i] as number, 6);
              near(v.q1[at] as number, ref2.q1[i] as number, 6);
              near(v.median[at] as number, ref2.median[i] as number, 6);
              near(v.q3[at] as number, ref2.q3[i] as number, 6);
              near(v.min[at] as number, ref2.minimum[i] as number, 6);
              near(v.max[at] as number, ref2.maximum[i] as number, 6);
              near(v.lowerFence[at] as number, ref2.lowerfence[i] as number, 6);
              near(v.upperFence[at] as number, ref2.upperfence[i] as number, 6);
            }
          });
        }
      }
    }
    expect(states.length).toBe(6);
  });
});
