// @vitest-environment happy-dom
// B-09: the preview of a data set is the Viewer's own projection session, told
// what the recipe says; what the recipe changes is applied to what has been
// read, and nothing is asked of the server for it.
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseState } from "@cnx/bridge";
import type { Store } from "@cnx/store";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { applyChoice } from "../src/builder/preview";
import type { ProjectionSession } from "../src/pages/projection/session";
import { FakeBuilderPort, statePayload } from "./helpers/builder-port";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const running: Started[] = [];
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
});

/** The few members of a projection session `applyChoice` uses. */
function fakeSession(over: { space?: string; column?: string | null; levels?: string[] } = {}) {
  const state = { value: { panels: [{ space: { id: over.space ?? "000" }, colorBy: over.column === null ? { kind: "none" } : { kind: "meta", column: over.column ?? "cell_type" } }] } };
  const calls: Array<[string, unknown]> = [];
  const session = {
    state,
    projections: [
      { id: "000", name: "umap", dims: 2 },
      { id: "001", name: "pca", dims: 2 },
    ],
    filterable: [
      { name: "cell_type", kind: "categorical", levels: ["B", "T"] },
      { name: "seurat_clusters", kind: "categorical", levels: ["0", "1"] },
      { name: "nUMI", kind: "numeric", min: 0, max: 1 },
    ],
    levelsOf: (c: string) => (c === "cell_type" ? (over.levels ?? ["B", "T"]) : ["0", "1"]),
    setProjection: vi.fn(async (id: string) => {
      calls.push(["projection", id]);
      state.value.panels[0]!.space.id = id;
    }),
    setColumn: vi.fn(async (c: string) => {
      calls.push(["column", c]);
      state.value.panels[0]!.colorBy = { kind: "meta", column: c };
    }),
    usePalette: vi.fn((p: unknown) => calls.push(["palette", p])),
  };
  return { session: session as unknown as ProjectionSession, calls };
}

describe("what the recipe says reaches the session", () => {
  it("changes the projection and the column only when they differ, and never for one that is not there", async () => {
    const { session, calls } = fakeSession();
    await applyChoice(session, { projection: "umap", column: "cell_type", colors: null });
    expect(calls.filter(([k]) => k !== "palette")).toEqual([]);
    await applyChoice(session, { projection: "pca", column: "seurat_clusters", colors: null });
    expect(calls.filter(([k]) => k !== "palette")).toEqual([
      ["projection", "001"],
      ["column", "seurat_clusters"],
    ]);
    await applyChoice(session, { projection: "tsne", column: "nUMI", colors: null });
    expect(calls.filter(([k]) => k !== "palette")).toHaveLength(2);
  });

  it("updates a cached grouping palette synchronously without switching data", async () => {
    const { session, calls } = fakeSession();
    const update = applyChoice(session, { projection: null, column: "cell_type", colors: { T: "#112233" } });
    expect(calls.map(([key]) => key)).toEqual(["palette"]);
    await update;
    expect(calls).toHaveLength(1);
  });

  it("gives the colours of the levels in the order of the levels, and lets a level without one keep its own", async () => {
    const { session, calls } = fakeSession();
    await applyChoice(session, { projection: null, column: "cell_type", colors: { T: "#112233" } });
    const palette = calls.find(([k]) => k === "palette")?.[1] as Record<string, Array<string | undefined>>;
    expect(palette.cell_type).toHaveLength(2);
    expect(palette.cell_type?.[0]).toBeUndefined();
    expect(palette.cell_type?.[1]).toBe("#112233");
  });

  it("forgets the colours when the recipe has none", async () => {
    const { session, calls } = fakeSession();
    await applyChoice(session, { projection: null, column: "cell_type", colors: null });
    expect(calls.find(([k]) => k === "palette")?.[1]).toEqual({});
  });
});

describe("where the preview is", () => {
  const preview = { base_url: "bld-preview-abc/d01-1234.cnx", fingerprint: "k1", cells: 80, sections: 0, pictures: [{ section: "S", label: "RGB", width: 4101, height: 11, halvings: 1, error: null }] };

  it("is told by R for a data set whose content is read, and read as the page's own address", () => {
    const s = parseState(statePayload({ datasets: [{ id: "d01", name: "PBMC", status: "configurable", detail: null, preview }], names: ["PBMC"] }));
    expect(s.datasets[0]?.preview).toEqual(preview);
    const bad = { ...preview, pictures: [{ ...preview.pictures[0], halvings: "1" }] };
    expect(() => parseState(statePayload({ datasets: [{ id: "d01", name: "PBMC", status: "ready", detail: null, preview: bad as never }], names: ["PBMC"] }))).toThrow(/halvings/);
    expect(() => parseState(statePayload({ datasets: [{ id: "d01", name: "PBMC", status: "ready", detail: null, preview: { base_url: "x" } as never }], names: ["PBMC"] }))).toThrow(/preview/);
  });

  it("is drawn only when there is a store to read through, and only for the open data set", async () => {
    document.body.innerHTML = '<div id="bld-app"></div>';
    const port = new FakeBuilderPort();
    const store = { get: vi.fn(), stats: vi.fn(), clear: vi.fn(), close: vi.fn() } as unknown as Store;
    running.push(startBuilder({ doc: document, boot: { name: "Builder" }, port, store }));
    port.connect();
    port.receive("bld_state", statePayload({ names: ["PBMC", "Brain"], datasets: [{ id: "d01", name: "PBMC", status: "ready", detail: null, preview, preview_error: "cannot read uploaded.png" }, { id: "d02", name: "Brain", status: "ready", detail: null }] }));
    await flush();
    expect(document.querySelector(".bld-preview")).not.toBeNull();
    expect(document.querySelector('[data-field="preview.error"]')?.textContent).toContain("cannot read uploaded.png");
    await act(() => void document.querySelector<HTMLElement>('[data-dataset="d02"]')!.click());
    expect(document.querySelector(".bld-preview")).toBeNull();
  });

  it("is not drawn without a store", async () => {
    document.body.innerHTML = '<div id="bld-app"></div>';
    const port = new FakeBuilderPort();
    running.push(startBuilder({ doc: document, boot: { name: "Builder" }, port }));
    port.connect();
    port.receive("bld_state", statePayload({ names: ["PBMC"], datasets: [{ id: "d01", name: "PBMC", status: "ready", detail: null, preview }] }));
    await flush();
    expect(document.querySelector(".bld-preview")).toBeNull();
  });
});
