// W-05: the view state. Any sequence of changes, written out and read back, is
// the same state; a change never touches the state it started from.
import { describe, expect, it } from "vitest";
import {
  addPanel,
  clearSelection,
  countSelected,
  defaultCamera,
  defaultCamera3d,
  initialState,
  newPanel,
  removeFilter,
  removePanel,
  resetImageView,
  restoreState,
  selectedRows,
  selectRows,
  serializeState,
  setAppearance,
  setCamera,
  setColorBy,
  setFilter,
  setChannel,
  setHidden,
  setOverview,
  setPlane,
  setSplit,
  setSplitX,
  setPage,
  setPalette,
  setSelection,
  setSpace,
  StateError,
  toggleHidden,
} from "@cnx/state";
import type { ViewState } from "@cnx/state";

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Freezes everything a state holds except the words of a selection, which cannot be frozen. */
function deepFreeze<T>(x: T): T {
  if (x !== null && typeof x === "object" && !ArrayBuffer.isView(x)) {
    for (const v of Object.values(x)) deepFreeze(v);
    Object.freeze(x);
  }
  return x;
}

function randomState(seed: number, steps: number): ViewState {
  const r = rng(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
  let s = initialState("cnx1-abc", "projection");
  for (let k = 0; k < steps; k++) {
    s = applyRandom(s, r, pick);
  }
  return s;
}

function applyRandom(s: ViewState, r: () => number, pick: <T>(xs: readonly T[]) => T): ViewState {
  const cols = ["cluster", "sample", "phase"];
  const op = Math.floor(r() * 15);
  switch (op) {
    case 0:
      return addPanel(
        s,
        newPanel(
          pick([{ kind: "projection", id: "000" }, { kind: "section", id: "001" }] as const),
          pick([
            { kind: "none" },
            { kind: "meta", column: pick(cols) },
            { kind: "gene", gene: "G001", expr: "000" },
            { kind: "rgb", genes: ["G001", "G002", "G003"], expr: "000" },
          ] as const),
          r() < 0.5 ? defaultCamera() : defaultCamera3d(),
        ),
      );
    case 1:
      return s.panels.length ? removePanel(s, Math.floor(r() * s.panels.length)) : s;
    case 2:
      return s.panels.length
        ? setCamera(s, Math.floor(r() * s.panels.length), {
            ...defaultCamera(),
            cx: r() * 100 - 50,
            cy: r() * 100 - 50,
            zoom: 0.1 + r() * 20,
            rotation_degrees: r() * 360,
            flip_x: r() < 0.5,
          })
        : s;
    case 3:
      return s.panels.length ? setColorBy(s, 0, { kind: "meta", column: pick(cols) }) : s;
    case 4:
      return s.panels.length ? setSpace(s, 0, { kind: "section", id: pick(["000", "001"]) }) : s;
    case 5:
      return setPage(s, pick(["projection", "spatial", "expression"]));
    case 6:
      return toggleHidden(s, pick(cols), Math.floor(r() * 12));
    case 7:
      return setHidden(s, pick(cols), [3, 1, 3, Math.floor(r() * 5)]);
    case 8:
      return r() < 0.5
        ? setFilter(s, { kind: "categorical", column: pick(cols), levels: [0, 2, Math.floor(r() * 9)] })
        : setFilter(s, { kind: "numeric", column: pick(["nUMI", "nGene"]), min: r() < 0.3 ? null : r() * 100, max: null });
    case 9:
      return removeFilter(s, pick([...cols, "nUMI"]));
    case 10: {
      const n = 1 + Math.floor(r() * 3000);
      const rows = Array.from({ length: Math.floor(r() * 400) }, () => Math.floor(r() * n));
      return selectRows(s, n, rows);
    }
    case 11:
      return clearSelection(s);
    case 12:
      return setAppearance(s, { pointSize: 0.5 + r() * 3, opacity: r(), pct: Math.round(r() * 100) });
    case 14: {
      const dice = r();
      if (dice < 0.1) return resetImageView(s, "s1/img");
      if (dice < 0.2) return setPlane(s, "s1/img", { z: Math.floor(r() * 4), t: Math.floor(r() * 3) });
      if (dice < 0.28) return setOverview(s, "s1/img", r() < 0.5);
      if (dice < 0.38) return setSplit(s, "s1/img", r() < 0.6);
      if (dice < 0.46) return setSplitX(s, "s1/img", r() * 1.2 - 0.1);
      if (dice < 0.56) return setChannel(s, "s1/img", Math.floor(r() * 5), { side: pick(["left", "right", "both", undefined] as const) });
      return setChannel(s, "s1/img", Math.floor(r() * 5), pick([{ visible: r() < 0.5 }, { color: "#00ff7f" }, { window: [r() * 10, 20 + r() * 100] as const }, { colormap: pick(["viridis", "greys", null] as const) }, { range: "full" }, { window: undefined }] as const));
    }
    default:
      return r() < 0.8 ? setPalette(s, pick(cols), ["#ff0000", "#00ff00", "#0000ff"]) : setPalette(s, pick(cols), null);
  }
}

describe("writing a state out and reading it back", () => {
  it("gives the same state after any sequence of changes", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const r = rng(seed * 7919);
      const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
      let s = initialState("cnx1-abc", "projection");
      for (let k = 0; k < 40; k++) {
        s = applyRandom(s, r, pick);
        expect(restoreState(serializeState(s)), `seed ${seed} step ${k}`).toEqual(s);
      }
    }
  });

  it("keeps a selection of a million cells", () => {
    const rows = Array.from({ length: 1000 }, (_, i) => i * 997);
    const s = selectRows(initialState("d", "p"), 1_000_000, rows);
    const back = restoreState(serializeState(s));
    expect(back.selection?.n).toBe(1_000_000);
    expect(selectedRows(back.selection!)).toEqual(rows);
  });

  it("is plain JSON with the version in it", () => {
    const s = initialState("cnx1-abc", "spatial");
    const o = JSON.parse(serializeState(s)) as Record<string, unknown>;
    expect(o["v"]).toBe(1);
    expect(o["dataset"]).toBe("cnx1-abc");
  });
});

describe("a change", () => {
  it("never touches the state it started from", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const r = rng(seed * 104729);
      const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
      let s = initialState("cnx1-abc", "projection");
      for (let k = 0; k < 40; k++) {
        const before = serializeState(s);
        deepFreeze(s);
        const next = applyRandom(s, r, pick);
        expect(serializeState(s), `seed ${seed} step ${k}`).toBe(before);
        s = next;
      }
    }
  });

  it("shares what it did not change", () => {
    let s = initialState("d", "p");
    s = addPanel(s, newPanel({ kind: "projection", id: "000" }));
    s = addPanel(s, newPanel({ kind: "projection", id: "001" }));
    const t = setColorBy(s, 1, { kind: "meta", column: "cluster" });
    expect(t).not.toBe(s);
    expect(t.panels[0]).toBe(s.panels[0]);
    expect(t.panels[1]).not.toBe(s.panels[1]);
    expect(t.appearance).toBe(s.appearance);
  });

  it("that changes nothing gives the same object", () => {
    const s = initialState("d", "p");
    expect(setPage(s, "p")).toBe(s);
    expect(clearSelection(s)).toBe(s);
  });

  it("names the panel that does not exist", () => {
    const s = initialState("d", "p");
    expect(() => setCamera(s, 0, defaultCamera())).toThrow(StateError);
    expect(() => removePanel(s, 2)).toThrow(/no panel 2/);
  });
});

describe("hidden levels and filters", () => {
  it("hide sorts and de-duplicates, and an empty list shows all", () => {
    let s = setHidden(initialState("d", "p"), "cluster", [5, 1, 5]);
    expect(s.hidden).toEqual({ cluster: [1, 5] });
    s = toggleHidden(s, "cluster", 1);
    expect(s.hidden).toEqual({ cluster: [5] });
    s = toggleHidden(s, "cluster", 5);
    expect(s.hidden).toEqual({});
  });

  it("a filter on a column replaces the one before", () => {
    let s = setFilter(initialState("d", "p"), { kind: "numeric", column: "nUMI", min: 1, max: null });
    s = setFilter(s, { kind: "numeric", column: "nUMI", min: 5, max: 9 });
    expect(s.filters).toEqual([{ kind: "numeric", column: "nUMI", min: 5, max: 9 }]);
    expect(removeFilter(s, "nUMI").filters).toEqual([]);
  });
});

describe("the selection", () => {
  it("is a bitmap: rows in, the same rows out, ascending, counted", () => {
    const r = rng(42);
    for (const n of [1, 31, 32, 33, 64, 1000, 100_000]) {
      const set = new Set<number>();
      for (let i = 0; i < Math.min(n, 500); i++) set.add(Math.floor(r() * n));
      const s = selectRows(initialState("d", "p"), n, [...set]);
      const sel = s.selection!;
      expect(sel.words.length).toBe((n + 31) >>> 5);
      expect(selectedRows(sel)).toEqual([...set].sort((a, b) => a - b));
      expect(countSelected(sel)).toBe(set.size);
    }
  });

  it("holds the top bit of a word", () => {
    const all = Array.from({ length: 64 }, (_, i) => i);
    const s = selectRows(initialState("d", "p"), 64, all);
    expect(Array.from(s.selection!.words)).toEqual([0xffffffff, 0xffffffff]);
    expect(selectedRows(s.selection!)).toEqual(all);
    expect(countSelected(s.selection!)).toBe(64);
  });

  it("refuses a row that is not a cell", () => {
    const s = initialState("d", "p");
    expect(() => selectRows(s, 10, [10])).toThrow(/row 10/);
    expect(() => selectRows(s, 10, [-1])).toThrow(StateError);
    expect(() => selectRows(s, 10, [1.5])).toThrow(StateError);
  });

  it("can be set from a bitmap and cleared", () => {
    const sel = { n: 8, words: new Uint32Array([0b101]) };
    const s = setSelection(initialState("d", "p"), sel);
    expect(selectedRows(s.selection!)).toEqual([0, 2]);
    expect(clearSelection(s).selection).toBeNull();
  });
});

describe("reading a saved view", () => {
  const good = () => JSON.parse(serializeState(randomState(5, 30))) as Record<string, unknown>;
  const bad = (o: unknown) => () => restoreState(JSON.stringify(o));

  it("refuses what is not JSON, and another version", () => {
    expect(() => restoreState("{")).toThrow(/not JSON/);
    expect(bad({ ...good(), v: 2 })).toThrow(/version 2/);
  });

  it("says which field is wrong", () => {
    const base = (): Record<string, unknown> => {
      const s = initialState("d", "p");
      return JSON.parse(
        serializeState(addPanel(s, newPanel({ kind: "projection", id: "0" }, { kind: "meta", column: "c" }))),
      ) as Record<string, unknown>;
    };
    expect(bad({ ...base(), dataset: 3 })).toThrow(/dataset must be text/);
    expect(bad({ ...base(), page: null })).toThrow(/page must be text/);
    expect(bad({ ...base(), panels: {} })).toThrow(/panels must be a list/);
    expect(bad({ ...base(), panels: [{ space: { kind: "x", id: "0" } }] })).toThrow(/panels\[0\]\.space\.kind/);
    const p = (base()["panels"] as Record<string, unknown>[])[0]!;
    expect(bad({ ...base(), panels: [{ ...p, colorBy: { kind: "gene", gene: "g" } }] })).toThrow(/colorBy\.expr/);
    expect(bad({ ...base(), panels: [{ ...p, camera: { kind: "2d", cx: 0, cy: 0, zoom: NaN } }] })).toThrow(/camera/);
    expect(bad({ ...base(), hidden: { a: ["x"] } })).toThrow(/hidden\.a\[0\]/);
    expect(bad({ ...base(), filters: [{ kind: "numeric", column: "c", min: "a", max: null }] })).toThrow(/filters\[0\]\.min/);
    expect(bad({ ...base(), selection: { n: 40, data: "AAAA" } })).toThrow(/selection\.data/);
    expect(bad({ ...base(), appearance: { opacity: "x" } })).toThrow(/appearance\.opacity/);
  });
});
