// CP-01 to CP-06: what the table of the selected cells does with its rows, and what the plot of the selected cells draws.
import type { TableSession } from "../src/pages/projection/selectedcells";
import type { PlotSession } from "../src/pages/projection/selectedplotview";
import { describe, expect, expectTypeOf, it } from "vitest";
import { selectionBars, selectionPlot, SELECTION_COLORS } from "../src/pages/projection/selectedplot";
import { cellText, filterLabel, inkOn, listRows, numberStyle, numberText, numericProfile, pageButtons } from "../src/pages/projection/tablemodel";
import type { DataColumn, RowFilter } from "../src/pages/projection/tablemodel";

it("the table and plot share only the selection and require no projection controls", () => {
  expectTypeOf<TableSession["effective"]>().toEqualTypeOf<PlotSession["effective"]>();
  expectTypeOf<keyof TableSession>().toEqualTypeOf<"effective" | "table">();
  expectTypeOf<Extract<keyof PlotSession, "setProjection" | "state" | "tool">>().toEqualTypeOf<never>();
});

const text = (key: string, values: string[]): DataColumn => ({ key, name: key, kind: "text", value: (i) => values[i] as string });
const numeric = (key: string, values: number[]): DataColumn => ({ key, name: key, kind: "numeric", value: (i) => values[i] as number });
const category = (key: string, codes: number[], levels: string[], colors: string[] = []): DataColumn => ({ key, name: key, kind: "categorical", value: (i) => codes[i] as number, levels, colors });

describe("CP-02 the rows of the table", () => {
  const barcode = text("barcode", ["a", "b", "c", "d", "e"]);
  const score = numeric("score", [3, 1, Number.NaN, 2, 1]);
  const type = category("type", [0, 1, 0, -1, 1], ["T", "B"]);
  const none = new Map<string, RowFilter>();

  it("keeps every row in order without a filter or a sort", () => {
    expect(Array.from(listRows([barcode, score], 5, none, null))).toEqual([0, 1, 2, 3, 4]);
  });
  it("sorts a number up and down with the missing value last, and keeps equal rows in order", () => {
    expect(Array.from(listRows([score], 5, none, { key: "score", descending: false }))).toEqual([1, 4, 3, 0, 2]);
    expect(Array.from(listRows([score], 5, none, { key: "score", descending: true }))).toEqual([0, 3, 1, 4, 2]);
  });
  it("sorts text and puts a cell without a level last", () => {
    expect(Array.from(listRows([barcode], 5, none, { key: "barcode", descending: true }))).toEqual([4, 3, 2, 1, 0]);
    expect(Array.from(listRows([type], 5, none, { key: "type", descending: false }))).toEqual([0, 2, 1, 4, 3]);
  });
  it("filters by text without regard to case, by levels and by a range, all together", () => {
    const filters = new Map<string, RowFilter>([
      ["barcode", { kind: "text", text: "b" }],
      ["type", { kind: "levels", levels: new Set([1]) }],
    ]);
    expect(Array.from(listRows([barcode, type, score], 5, filters, null))).toEqual([1]);
    expect(Array.from(listRows([score], 5, new Map([["score", { kind: "range", min: 2, max: null }]]), null))).toEqual([0, 3]);
    expect(Array.from(listRows([score], 5, new Map([["score", { kind: "range", min: null, max: 1 }]]), null))).toEqual([1, 4]);
  });
  it("says what a filter is in the box of its column", () => {
    expect(filterLabel(type, { kind: "levels", levels: new Set([0, 1]) })).toBe("T, B");
    expect(filterLabel(score, { kind: "range", min: 1, max: null })).toBe("1 ... ");
    expect(filterLabel(score, undefined)).toBe("");
  });
});

describe("CP-04 numbers and colours", () => {
  it("finds the role of a column from its name and its values", () => {
    expect(numericProfile(numeric("p_val_adj", [0.5, 0.01]), 2).role).toBe("pvalue");
    expect(numericProfile(numeric("pct.1", [10, 80]), 2).role).toBe("percent");
    expect(numericProfile(numeric("n_genes", [1200, 3400]), 2).role).toBe("integer");
    expect(numericProfile(numeric("avg_logFC", [0.25, -1.5]), 2).role).toBe("logfc");
    expect(numericProfile(numeric("n_genes", [1200, Number.NaN]), 2).role).toBe("number");
  });
  it("writes a number by its role, or as it is when formatting is off", () => {
    const integer = numericProfile(numeric("n", [1234567]), 1);
    expect(numberText(1234567, integer, true)).toBe("1,234,567");
    expect(numberText(1234567, integer, false)).toBe("1234567");
    const pct = numericProfile(numeric("pct", [12.345]), 1);
    expect(numberText(12.345, pct, true)).toBe("12.35%");
    expect(numberText(Number.NaN, pct, true)).toBe("");
    expect(numberText(0.000123456, numericProfile(numeric("pval", [0.000123456]), 1), true)).toBe("0.000123");
  });
  it("colours with variables of the page, never a colour of its own", () => {
    const style = numberStyle(5, { role: "number", min: 0, max: 10, scale: 1 });
    expect(JSON.stringify(style)).toContain("var(--cnx-color-accent)");
    expect(JSON.stringify(style)).not.toMatch(/#[0-9a-f]{3}/i);
    expect(numberStyle(5, { role: "number", min: 3, max: 3, scale: 1 })).toBeUndefined();
    expect(JSON.stringify(numberStyle(40, { role: "percent", min: 0, max: 100, scale: 100 }))).toContain("linear-gradient");
  });
  it("writes dark on light colours and light on dark ones", () => {
    expect(inkOn("#ffffff")).toBe("dark");
    expect(inkOn("#102030")).toBe("light");
  });
  it("writes the text of a cell by its kind", () => {
    const type = category("type", [1, -1], ["T", "B"]);
    expect(cellText(type, 0, null, true)).toBe("B");
    expect(cellText(type, 1, null, true)).toBe("");
    expect(cellText(text("barcode", ["x"]), 0, null, true)).toBe("x");
  });
});

describe("CP-03 the page buttons", () => {
  it("lists every page when there are few", () => {
    expect(pageButtons(0, 3)).toEqual([0, 1, 2]);
  });
  it("leaves gaps at the ends of a long list", () => {
    expect(pageButtons(0, 20)).toEqual([0, 1, 2, 3, 4, -1, 19]);
    expect(pageButtons(10, 20)).toEqual([0, -1, 9, 10, 11, -1, 19]);
    expect(pageButtons(19, 20)).toEqual([0, -1, 15, 16, 17, 18, 19]);
  });
});

describe("CP-06 the plot of the selected cells", () => {
  const select = (n: number, rows: number[]) => {
    const words = new Uint32Array(Math.ceil(n / 32));
    for (const r of rows) words[r >>> 5] = ((words[r >>> 5] as number) | (1 << (r & 31))) >>> 0;
    return { n, words };
  };
  const categorical = { kind: "categorical" as const, codes: Uint8Array.from([0, 0, 1, 2, 2, 2]), levels: ["T", "B", "NK"], colors: ["#111111", "#222222", "#333333"] };

  it("draws bars of the groups that have a selected cell, in their colours", () => {
    const spec = selectionBars(categorical, select(6, [1, 3, 4]));
    expect(spec.categories).toEqual(["T", "NK"]);
    expect(spec.values).toEqual([[1, 2]]);
    expect(spec.categoryColors).toEqual(["#111111", "#333333"]);
    expect(spec.yTitle).toBe("Number of cells");
  });
  it("draws two violins of a number, the selected cells against the others", () => {
    const spec = selectionPlot({ kind: "numeric", values: Float32Array.from([1, 2, 3, 4, 5, 6]) }, "score", select(6, [4, 5]), null);
    expect(spec?.kind).toBe("violin");
    if (spec?.kind !== "violin") return;
    const panel = spec.panels[0];
    expect(panel?.groups).toEqual(["selected", "not selected"]);
    expect(panel?.colors).toEqual([...SELECTION_COLORS]);
    expect(panel?.n).toEqual([2, 4]);
  });
  it("leaves the cells that are not drawn out of the others", () => {
    const drawn = Uint8Array.from([1, 1, 0, 0, 1, 1]);
    const spec = selectionPlot({ kind: "numeric", values: Float32Array.from([1, 2, 3, 4, 5, 6]) }, "score", select(6, [4, 5]), drawn);
    if (spec?.kind !== "violin") throw new Error("a violin is expected");
    expect(spec.panels[0]?.n).toEqual([2, 2]);
  });
  it("draws nothing while the column is not there", () => {
    expect(selectionPlot(null, "x", select(6, [0]), null)).toBeNull();
  });
});
