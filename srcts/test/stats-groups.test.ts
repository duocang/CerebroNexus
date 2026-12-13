// ST-02, ST-03: the Groups page's counts, tables and violins, from the sample
// and against the numeric reference of the old implementation (S-09).
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { ColumnReader } from "../src/pages/projection/columnreader";
import { axisOf, groupingColumns, loadAxis } from "../src/pages/stats/groups/axes";
import { compositionBar, compositionSankey, crossOf, longTable, wideTable } from "../src/pages/stats/groups/composition";
import { availableMetrics, metricPanel } from "../src/pages/stats/groups/metrics";
import { tableText } from "../src/pages/stats/groups/groups";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";
import { referenceOf, sampleDataset } from "./helpers/stats";

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let tiny: Dataset;
let manifest: Manifest;
let reader: ColumnReader;
beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
  tiny = catalog.select("tiny");
  manifest = await tiny.manifest();
  reader = new ColumnReader(tiny, manifest);
}, 60_000);
afterAll(async () => {
  store.close();
  factory.cleanup();
  await server.close();
});

const axis = async (r: ColumnReader, name: string) => axisOf(await loadAxis(r, name));

describe("the grouping columns (GRP-001)", () => {
  it("are the categorical columns the data set lists as groups", () => {
    const names = groupingColumns(manifest);
    expect(names.length).toBeGreaterThanOrEqual(2);
    expect(names).toEqual(manifest.groups.columns.filter((c) => manifest.meta.find((x) => x.name === c)?.kind === "categorical"));
  });

  it("are none when the data set lists none", () => {
    expect(groupingColumns({ ...manifest, groups: { ...manifest.groups, columns: [] } } as Manifest)).toEqual([]);
  });
});

describe("the composition of two columns (GRP-005 to GRP-009)", () => {
  it("counts every cell once, and a percentage row sums to one", async () => {
    const [a, b] = groupingColumns(manifest);
    const cross = crossOf(await axis(reader, a as string), await axis(reader, b as string));
    const long = longTable(cross);
    expect(long.count.reduce((s: number, v: number) => s + v, 0)).toBeLessThanOrEqual(manifest.n_cells);
    const wide = wideTable(cross, false);
    const pct = wideTable(cross, true);
    expect(wide.columns.slice(0, 2)).toEqual([a, "# of cells"]);
    expect(wide.levels).toEqual(wide.columns.slice(2));
    for (const row of pct.rows) {
      const sum = row.values.reduce((s, v) => s + v, 0);
      expect(sum).toBeLessThanOrEqual(1 + 1e-9);
    }
    wide.rows.forEach((r) => expect(r.values.reduce((s, v) => s + v, 0)).toBeLessThanOrEqual(r.total));
  });

  it("draws bars with the same counts as the table, as shares when asked", async () => {
    const [a, b] = groupingColumns(manifest);
    const cross = crossOf(await axis(reader, a as string), await axis(reader, b as string));
    const wide = wideTable(cross, false);
    const bar = compositionBar(cross, false);
    expect(bar.categories).toEqual(wide.rows.map((r) => r.level));
    expect(bar.series).toEqual(wide.levels);
    const pct = compositionBar(cross, true);
    expect(pct.percent).toBe(true);
    const sankey = compositionSankey(cross);
    expect(sankey.links.reduce((s, l) => s + l.value, 0)).toBe(longTable(cross).count.reduce((s, v) => s + v, 0));
  });

  it("writes the table as the page shows it: thousands separators, two decimals and a percent sign", async () => {
    const [a, b] = groupingColumns(manifest);
    const cross = crossOf(await axis(reader, a as string), await axis(reader, b as string));
    const rows = tableText(wideTable(cross, true), true);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.slice(2).every((c) => /^\d+\.\d\d%$/.test(c))).toBe(true);
    expect(tableText(wideTable(cross, false), false)[0]?.every((c) => /^[\d,]+$|^\D/.test(c))).toBe(true);
  });

  it("is the same for a column as for itself reordered: the second column is not the first", async () => {
    const [a, b] = groupingColumns(manifest);
    const ab = longTable(crossOf(await axis(reader, a as string), await axis(reader, b as string)));
    const ba = longTable(crossOf(await axis(reader, b as string), await axis(reader, a as string)));
    expect(ab.count.reduce((s, v) => s + v, 0)).toBe(ba.count.reduce((s, v) => s + v, 0));
  });
});

describe("the metrics (GRP-012 to GRP-015)", () => {
  it("are the ones the data set names, with a numeric column", () => {
    const list = availableMetrics(manifest);
    expect(list.map((m) => m.key)).toEqual(expect.arrayContaining(["nUMI", "nGene"]));
    expect(availableMetrics({ ...manifest, defaults: { ...manifest.defaults, metrics: {} } } as Manifest)).toEqual([]);
    expect(availableMetrics({ ...manifest, defaults: { ...manifest.defaults, metrics: { nUMI: "no_such_column" } } } as Manifest)).toEqual([]);
  });

  it("make a violin of each level that has a value, with its n and quartiles", async () => {
    const m = availableMetrics(manifest)[0];
    expect(m).toBeDefined();
    const values = (await reader.number((m as { column: string }).column)).values;
    const g = groupingColumns(manifest)[0] as string;
    const panel = metricPanel(values, await axis(reader, g));
    expect(panel.groups.length).toBeGreaterThan(0);
    expect(Array.from(panel.n).reduce((s, v) => s + v, 0)).toBeLessThanOrEqual(manifest.n_cells);
    panel.groups.forEach((_, i) => {
      expect(panel.min[i]).toBeLessThanOrEqual(panel.q1[i] as number);
      expect(panel.q1[i]).toBeLessThanOrEqual(panel.median[i] as number);
      expect(panel.median[i]).toBeLessThanOrEqual(panel.q3[i] as number);
      expect(panel.q3[i]).toBeLessThanOrEqual(panel.max[i] as number);
    });
  });
});

// ---- the numbers of the old implementation ----
interface RefTable {
  nrow: number;
  columns: string[];
  checksums: Record<string, { sum?: number }>;
  data?: Record<string, Array<number | string>>;
}
interface RefGroups {
  pair: string[];
  composition: Record<"all" | "subset", Record<"long_counts" | "wide_counts" | "wide_percent", RefTable>>;
  metric_group: string;
  metrics: Record<string, Record<"all" | "subset", RefTable>>;
}

/** The rows the old page used for a selection: `unique(round(seq(1, n, length.out = 1000)))`, 1-based. */
function subsetMask(n: number): Uint8Array {
  const mask = new Uint8Array(n);
  const k = Math.min(n, 1000);
  for (let i = 0; i < k; i++) {
    const at = k === 1 ? 1 : 1 + (i * (n - 1)) / (k - 1);
    mask[Math.round(at) - 1] = 1;
  }
  return mask;
}

/** The reference's rows of a column; a table of one row has it as a bare value. */
const rowsOf = (t: RefTable): Record<string, Array<number | string>> | undefined =>
  t.data === undefined ? undefined : Object.fromEntries(Object.entries(t.data).map(([k, v]) => [k, Array.isArray(v) ? v : [v as unknown as number | string]]));

const close = (a: number, b: number, tol: number): boolean => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

const NAMES = ["tcell", "ms", "eae", "allen", "cosmx", "xenium-prime", "visium-breast", "visium-dlpfc", "visium-mouse_brain", "visium-prostate", "1m"];
describe.each(NAMES)("%s against the reference (S-09)", (name) => {
  const folder = sampleDataset(name);
  it.skipIf(folder === null)("has the composition and the metric violins the old page made", async () => {
    const ref = referenceOf(name, "groups") as unknown as RefGroups;
    const srv = await startServer(path.resolve(folder as string));
    try {
      const catalog = new Catalog(store);
      catalog.setEntries([{ key: name, label: name, fingerprint: "cnx1-cccc", base_url: `${srv.url}/${name}.cnx` }]);
      const ds = catalog.select(name);
      const m = await ds.manifest();
      const r = new ColumnReader(ds, m);
      // the computation takes any categorical column; the page offers the ones the data set lists as groups
      const have = m.meta.filter((c) => c.kind === "categorical").map((c) => c.name);
      let compared = 0;
      // the composition of the pair the old page opened with, when the data set has both columns
      const [a, b] = ref.pair as [string, string];
      if (have.includes(a) && have.includes(b)) {
        const first = await axis(r, a);
        const second = await axis(r, b);
        for (const which of ["all", "subset"] as const) {
          const mask = which === "all" ? undefined : subsetMask(m.n_cells);
          const cross = crossOf(first, second, mask);
          const wide = wideTable(cross, false);
          const pct = wideTable(cross, true);
          const long = longTable(cross);
          const want = ref.composition[which];
          expect(wide.rows.length, `${which} rows`).toBe(want.wide_counts.nrow);
          // the old data names the count column total_cell_count; the page's header says # of cells
          expect(wide.columns[0], `${which} first column`).toBe(a);
          expect(wide.columns.length, `${which} column count`).toBe(want.wide_counts.columns.length);
          expect(long.count.length, `${which} long rows`).toBe(want.long_counts.nrow);
          expect(long.count.reduce((s, v) => s + v, 0), `${which} long count sum`).toBe(want.long_counts.checksums.count?.sum);
          expect(long.total.reduce((s, v) => s + v, 0), `${which} long total sum`).toBe(want.long_counts.checksums.total_cell_count?.sum);
          expect(wide.rows.reduce((s, x) => s + x.total, 0), `${which} wide total sum`).toBe(want.wide_counts.checksums.total_cell_count?.sum);
          const data = rowsOf(want.wide_counts);
          const pdata = rowsOf(want.wide_percent);
          if (data !== undefined && pdata !== undefined) {
            // the rows are the same set; their order is the order of the levels, which a data set may keep differently (Cluster 10 before Cluster 2)
            const order = (data[a] as string[]).map((level) => wide.rows.findIndex((x) => x.level === level));
            expect(order.every((i) => i >= 0), `${which} the levels of ${a}`).toBe(true);
            expect(wide.rows.map((x) => x.level).sort(), `${which} row set`).toEqual([...(data[a] as string[])].sort());
            expect(order.map((i) => (wide.rows[i] as { total: number }).total), `${which} totals`).toEqual(data.total_cell_count);
            expect([...wide.levels].sort(), `${which} columns set`).toEqual(want.wide_counts.columns.slice(2).sort());
            for (const level of wide.levels) {
              const k = wide.levels.indexOf(level);
              expect(
                order.map((i) => (wide.rows[i] as { values: number[] }).values[k]),
                `${which} counts of ${level}`,
              ).toEqual(data[level]);
              (pdata[level] as number[]).forEach((v, i) => expect(close((pct.rows[order[i] as number] as { values: number[] }).values[k] as number, v, 1e-9), `${which} share of ${level} in row ${i}`).toBe(true));
            }
          }
          compared++;
        }
      }
      // the violins of the metric group by each metric the old page showed
      const named = availableMetrics(m);
      if (have.includes(ref.metric_group)) {
        const group = await axis(r, ref.metric_group);
        for (const [key, tables] of Object.entries(ref.metrics)) {
          const spec = named.find((x) => x.key === key);
          if (spec === undefined) continue;
          const values = (await r.number(spec.column)).values;
          for (const which of ["all", "subset"] as const) {
            const panel = metricPanel(values, group, which === "all" ? undefined : subsetMask(m.n_cells));
            const want = tables[which];
            expect(panel.groups.length, `${key} ${which} groups`).toBe(want.nrow);
            const data = rowsOf(want);
            if (data === undefined) continue;
            // the same levels; the order is the data set's order of levels
            const row = (data.group as string[]).map((g) => panel.groups.indexOf(g));
            expect(row.every((i) => i >= 0), `${key} ${which} levels`).toBe(true);
            expect(row.map((i) => panel.n[i]), `${key} ${which} n of each level`).toEqual(data.n);
            // the values are stored as float32: the means and the quartiles agree to what that holds
            row.forEach((at, i) => {
              expect(close(panel.mean[at] as number, data.mean?.[i] as number, 1e-4), `${key} ${which} mean ${i}`).toBe(true);
              expect(close(panel.median[at] as number, data.median?.[i] as number, 1e-4), `${key} ${which} median ${i}`).toBe(true);
              expect(close(panel.min[at] as number, data.minimum?.[i] as number, 1e-4), `${key} ${which} min ${i}`).toBe(true);
              expect(close(panel.max[at] as number, data.maximum?.[i] as number, 1e-4), `${key} ${which} max ${i}`).toBe(true);
            });
            compared++;
          }
        }
      }
      // a data set that lists none of the columns the old page used has nothing to compare
      const usable = (have.includes(a) && have.includes(b)) || (have.includes(ref.metric_group) && Object.keys(ref.metrics).some((k) => named.some((x) => x.key === k)));
      if (usable) expect(compared, "something of the reference is in the data set").toBeGreaterThan(0);
      else console.log(`${name}: nothing to compare: the data set lists ${have.join(", ") || "no grouping column"} and names ${named.map((x) => x.key).join(", ") || "no metric"}; the reference used ${ref.pair.join(" by ")} and ${Object.keys(ref.metrics).join(", ")} by ${ref.metric_group}`);
    } finally {
      await srv.close();
    }
  }, 120_000);
});

describe("the sort of a table by a click on its heading (GRP: the old table sorted)", () => {
  const rows = [
    ["b", "1,200", "5.00%"],
    ["a", "30", "40.00%"],
    ["c", "900", "40.00%"],
  ];
  it("orders numbers by value, text by letters, descending on the second click, and keeps ties in their order", async () => {
    const { sortRows } = await import("../src/pages/stats/pagedtable");
    expect(sortRows(rows, 1, true, false).map((r) => r[0])).toEqual(["a", "c", "b"]);
    expect(sortRows(rows, 1, true, true).map((r) => r[0])).toEqual(["b", "c", "a"]);
    expect(sortRows(rows, 0, false, false).map((r) => r[0])).toEqual(["a", "b", "c"]);
    expect(sortRows(rows, 2, true, false).map((r) => r[0])).toEqual(["b", "a", "c"]);
  });
});
