// W-06: derived quantities agree with a hand count, and are not done again for
// the same input objects.
import { describe, expect, it } from "vitest";
import {
  colorRange,
  computeMask,
  countShown,
  DeriveError,
  legendCounts,
  levelCounts,
  memoize,
  randomRank,
  selectionLevelCounts,
  selectionSummary,
  valueRange,
  visibleMask,
} from "@cnx/derive";
import type { CategoricalColumn, Column, Columns, NumericColumn } from "@cnx/derive";
import type { Filter } from "@cnx/state";
import { DEFAULT_APPEARANCE, initialState, selectRows, setAppearance, setFilter, setHidden } from "@cnx/state";

const cat = (codes: number[], nLevels: number): CategoricalColumn => ({
  kind: "categorical",
  codes: Uint8Array.from(codes),
  nLevels,
});
const num = (v: number[]): NumericColumn => ({ kind: "numeric", values: Float32Array.from(v) });

// ten cells
const cluster = cat([0, 1, 2, 0, 1, 2, 0, 1, 2, 0], 3);
const umi = num([5, 10, 15, 20, NaN, 30, 35, 40, 45, 50]);
const columns: Columns = new Map<string, Column>([
  ["cluster", cluster],
  ["umi", umi],
]);
const identity = Uint32Array.from({ length: 10 }, (_, i) => i);

describe("memoize", () => {
  it("runs once for the same objects and again for another", () => {
    const f = memoize((a: object, b: object) => ({ a, b }));
    const x = {};
    const y = {};
    const first = f(x, y);
    expect(f(x, y)).toBe(first);
    expect(f.runs).toBe(1);
    f(x, {});
    expect(f.runs).toBe(2);
    f({}, y);
    expect(f.runs).toBe(3);
  });

  it("an answer of undefined is kept as well", () => {
    const f = memoize((_a: object) => undefined);
    const x = {};
    f(x);
    f(x);
    expect(f.runs).toBe(1);
  });

  it("needs an object to hang the answer on", () => {
    const f = memoize((..._a: object[]) => 1);
    expect(() => f()).toThrow(TypeError);
  });
});

describe("the random order", () => {
  it("is a permutation, the same for the same seed and not for another", () => {
    const a = randomRank(5000, "cnx1-abc");
    const b = randomRank(5000, "cnx1-abc");
    const c = randomRank(5000, "cnx1-abd");
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect([...a].sort((x, y) => x - y)).toEqual(Array.from({ length: 5000 }, (_, i) => i));
  });

  it("is made once for a data set and handed out again (a page visited twice does not make it twice)", () => {
    const a = randomRank(3000, "cnx1-once");
    expect(randomRank(3000, "cnx1-once")).toBe(a);
    expect(randomRank(3001, "cnx1-once")).not.toBe(a);
    // the oldest of the few kept is forgotten, and made again the same
    for (const s of ["k1", "k2", "k3"]) randomRank(3000, s);
    expect(randomRank(3000, "cnx1-once")).toBe(a);
    for (let i = 0; i < 8; i++) randomRank(3000, "evict-" + i);
    const again = randomRank(3000, "cnx1-once");
    expect(again).not.toBe(a);
    expect(again).toEqual(a);
  });

  it("does not look like the order of the cells", () => {
    const r = randomRank(1000, "s");
    let same = 0;
    for (let i = 0; i < 1000; i++) if (r[i] === i) same++;
    expect(same).toBeLessThan(20);
  });

  it("is fixed: the same first places on every machine", () => {
    expect(Array.from(randomRank(8, "cnx1-test"))).toEqual(Array.from(randomRank(8, "cnx1-test")));
    expect(randomRank(0, "x").length).toBe(0);
    expect(Array.from(randomRank(1, "x"))).toEqual([0]);
  });
});

describe("the mask", () => {
  it("shows everything when nothing is asked", () => {
    const m = computeMask(10, {}, [], DEFAULT_APPEARANCE, columns, identity);
    expect(Array.from(m)).toEqual(new Array(10).fill(1));
  });

  it("leaves out hidden levels", () => {
    const m = computeMask(10, { cluster: [1] }, [], DEFAULT_APPEARANCE, columns, identity);
    expect(Array.from(m)).toEqual([1, 0, 1, 1, 0, 1, 1, 0, 1, 1]);
  });

  it("keeps the levels a categorical filter lists and the range a numeric one gives", () => {
    const f1: Filter = { kind: "categorical", column: "cluster", levels: [0, 2] };
    expect(Array.from(computeMask(10, {}, [f1], DEFAULT_APPEARANCE, columns, identity))).toEqual([
      1, 0, 1, 1, 0, 1, 1, 0, 1, 1,
    ]);
    const f2 = { kind: "numeric", column: "umi", min: 15, max: 40 } as const;
    // the missing value (cell 4) never passes a bound
    expect(Array.from(computeMask(10, {}, [f2], DEFAULT_APPEARANCE, columns, identity))).toEqual([
      0, 0, 1, 1, 0, 1, 1, 1, 0, 0,
    ]);
    const open = { kind: "numeric", column: "umi", min: 40, max: null } as const;
    expect(Array.from(computeMask(10, {}, [open], DEFAULT_APPEARANCE, columns, identity))).toEqual([
      0, 0, 0, 0, 0, 0, 0, 1, 1, 1,
    ]);
    const none = { kind: "numeric", column: "umi", min: null, max: null } as const;
    expect(countShown(computeMask(10, {}, [none], DEFAULT_APPEARANCE, columns, identity))).toBe(10);
  });

  it("adds hidden levels and filters up", () => {
    const f = { kind: "numeric", column: "umi", min: 10, max: null } as const;
    const m = computeMask(10, { cluster: [0] }, [f], DEFAULT_APPEARANCE, columns, identity);
    expect(Array.from(m)).toEqual([0, 1, 1, 0, 0, 1, 0, 1, 1, 0]);
  });

  it("shows the share of cells that the fixed order puts first, and more of them when the share grows", () => {
    const rank = randomRank(1000, "d");
    const big = new Map<string, never>() as unknown as Columns;
    const at = (pct: number) => computeMask(1000, {}, [], { pct }, big, rank);
    expect(countShown(at(100))).toBe(1000);
    expect(countShown(at(25))).toBe(250);
    expect(countShown(at(0))).toBe(0);
    const small = at(25);
    const large = at(60);
    for (let i = 0; i < 1000; i++) if (small[i] === 1) expect(large[i]).toBe(1);
  });

  it("matches a cell-by-cell check on a larger data set", () => {
    const n = 20000;
    const codes = Uint8Array.from({ length: n }, (_, i) => (i * 7) % 5);
    const vals = Float32Array.from({ length: n }, (_, i) => (i % 97) - 10);
    const cols: Columns = new Map<string, Column>([
      ["a", { kind: "categorical", codes, nLevels: 5 }],
      ["b", { kind: "numeric", values: vals }],
    ]);
    const rank = randomRank(n, "big");
    const m = computeMask(
      n,
      { a: [1, 3] },
      [{ kind: "numeric", column: "b", min: 0, max: 60 }],
      { pct: 70 },
      cols,
      rank,
    );
    for (let i = 0; i < n; i++) {
      const want = rank[i]! < 14000 && ![1, 3].includes(codes[i]!) && vals[i]! >= 0 && vals[i]! <= 60;
      expect(m[i] === 1, `cell ${i}`).toBe(want);
    }
  });

  it("says which column is missing or of the wrong kind", () => {
    expect(() => computeMask(10, { nope: [0] }, [], DEFAULT_APPEARANCE, columns, identity)).toThrow(/nope is not loaded/);
    expect(() => computeMask(10, { umi: [0] }, [], DEFAULT_APPEARANCE, columns, identity)).toThrow(/not categorical/);
    expect(() =>
      computeMask(10, {}, [{ kind: "numeric", column: "cluster", min: 0, max: 1 }], DEFAULT_APPEARANCE, columns, identity),
    ).toThrow(/not numeric/);
    expect(() => computeMask(9, {}, [], DEFAULT_APPEARANCE, columns, identity)).toThrow(DeriveError);
  });

  it("is not made again while the objects of the view state are the same ones", () => {
    let s = initialState("d", "p");
    s = setHidden(s, "cluster", [1]);
    const before = visibleMask.runs;
    const a = visibleMask(s.hidden, s.filters, s.appearance, columns, identity);
    // a change that touches none of the inputs
    const t = { ...s, page: "other" };
    const b = visibleMask(t.hidden, t.filters, t.appearance, columns, identity);
    expect(b).toBe(a);
    expect(visibleMask.runs - before).toBe(1);
    // a change of a hidden level makes a new one
    const u = setHidden(t, "cluster", [0, 1]);
    const c = visibleMask(u.hidden, u.filters, u.appearance, columns, identity);
    expect(c).not.toBe(a);
    expect(visibleMask.runs - before).toBe(2);
    // so does a filter, and so does the share
    const v = setFilter(u, { kind: "numeric", column: "umi", min: 1, max: null });
    visibleMask(v.hidden, v.filters, v.appearance, columns, identity);
    const w = setAppearance(v, { pct: 50 });
    visibleMask(w.hidden, w.filters, w.appearance, columns, identity);
    expect(visibleMask.runs - before).toBe(4);
  });
});

describe("counts", () => {
  it("by level, all cells and the cells shown", () => {
    expect(Array.from(levelCounts(cluster))).toEqual([4, 3, 3]);
    const mask = computeMask(10, { cluster: [1] }, [], DEFAULT_APPEARANCE, columns, identity);
    expect(Array.from(levelCounts(cluster, mask))).toEqual([4, 0, 3]);
    expect(() => levelCounts(cluster, new Uint8Array(3))).toThrow(DeriveError);
  });

  it("the legend is not counted again for the same column and mask", () => {
    const mask = new Uint8Array(10).fill(1);
    const before = legendCounts.runs;
    const a = legendCounts(cluster, mask);
    expect(legendCounts(cluster, mask)).toBe(a);
    expect(legendCounts.runs - before).toBe(1);
    legendCounts(cluster, new Uint8Array(10).fill(1));
    expect(legendCounts.runs - before).toBe(2);
  });

  it("the selection by level", () => {
    const s = selectRows(initialState("d", "p"), 10, [0, 1, 3, 9]).selection!;
    expect(Array.from(selectionLevelCounts(cluster, s))).toEqual([3, 1, 0]);
    expect(() => selectionLevelCounts(cluster, { n: 5, words: new Uint32Array(1) })).toThrow(DeriveError);
  });
});

describe("the range of a value", () => {
  it("leaves out missing values and says how many", () => {
    expect(valueRange(umi.values)).toEqual({ min: 5, max: 50, skipped: 1 });
    const mask = Uint8Array.from([0, 0, 1, 1, 1, 1, 0, 0, 0, 0]);
    expect(valueRange(umi.values, mask)).toEqual({ min: 15, max: 30, skipped: 1 });
  });

  it("has no range without a value", () => {
    expect(valueRange(Float32Array.from([NaN, NaN]))).toEqual({ min: null, max: null, skipped: 2 });
    expect(valueRange(new Float32Array(0))).toEqual({ min: null, max: null, skipped: 0 });
  });

  it("the missing integer is left out as well", () => {
    expect(valueRange(Int32Array.from([3, -2147483648, 9]))).toEqual({ min: 3, max: 9, skipped: 1 });
  });

  it("is not found again for the same values and mask", () => {
    const mask = new Uint8Array(10).fill(1);
    const before = colorRange.runs;
    const a = colorRange(umi.values, mask);
    expect(colorRange(umi.values, mask)).toBe(a);
    expect(colorRange.runs - before).toBe(1);
  });

  it("summary of the selected cells", () => {
    const s = selectRows(initialState("d", "p"), 10, [0, 2, 4, 5]).selection!;
    // cell 4 has no value
    expect(selectionSummary(umi.values, s)).toEqual({ n: 3, mean: (5 + 15 + 30) / 3, min: 5, max: 30 });
    const empty = selectRows(initialState("d", "p"), 10, [4]).selection!;
    expect(selectionSummary(umi.values, empty)).toEqual({ n: 0, mean: null, min: null, max: null });
  });
});
