// @vitest-environment happy-dom
// B-14 and B-16: the panels of what the source brought and of what is attached,
// as the page draws and edits them.
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { parseState } from "@cnx/bridge";
import type { BldContent } from "@cnx/bridge";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { FakeBuilderPort, statePayload } from "./helpers/builder-port";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const running: Started[] = [];
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
});

const file = (path: string) => ({ path, identity: { bytes: 5, mtime: "2026-01-01T00:00:00Z", file_id: null } });
const content = (over: Partial<BldContent> = {}): BldContent => ({
  trajectories: [
    { method: "monocle3", name: "T cells", supported: true },
    { method: "slingshot", name: "B cells", supported: false },
  ],
  immune: { samples: ["s1", "s2"], receptors: ["TCR", "BCR"] },
  hla: { network: true, typing: false },
  trekker: { nuclei: 1200 },
  tables: [{ kind: "marker_genes", key: "Seurat / cell_type" }],
  gene_lists: true,
  levels: { cell_type: ["B", "T"], sample: ["s1", "s2"] },
  left_out: [],
  ...over,
});

async function open(over: Parameters<typeof statePayload>[0] & { rows?: Record<string, unknown> } = {}): Promise<FakeBuilderPort> {
  document.body.innerHTML = '<div id="bld-app"></div>';
  const port = new FakeBuilderPort();
  running.push(startBuilder({ doc: document, boot: { name: "Builder" }, port }));
  port.connect();
  const { rows, ...rest } = over;
  port.receive(
    "bld_state",
    statePayload({
      names: ["PBMC"],
      datasets: [{ id: "d01", name: "PBMC", status: "ready", detail: null, content: content(), ...rows }],
      ...rest,
    }),
  );
  await flush();
  return port;
}
const q = <T extends Element>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (el === null) throw new Error(`nothing matches ${sel}`);
  return el;
};
const lastEdit = (port: FakeBuilderPort) => port.of("bld_edit").at(-1);
const click = (sel: string) => act(() => void q<HTMLElement>(sel).click());
const choose = (sel: string, value: string) =>
  act(() => {
    const el = q<HTMLSelectElement>(sel);
    el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
const type = (sel: string, value: string) =>
  act(() => {
    const el = q<HTMLInputElement>(sel);
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("what the bridge takes", () => {
  it("refuses a content without the list of trajectories", () => {
    const payload = statePayload({ names: ["a"], datasets: [{ id: "d01", name: "a", status: "ready", detail: null, content: { ...content(), trajectories: undefined } as unknown as BldContent }] });
    expect(() => parseState(payload)).toThrow(/trajectories/);
  });

  it("refuses a file head with no list of sheets", () => {
    const payload = statePayload({ names: ["a"], datasets: [{ id: "d01", name: "a", status: "ready", detail: null, files: [{ path: "x.csv", error: null }] as never }] });
    expect(() => parseState(payload)).toThrow(/sheets/);
  });
});

describe("the trajectories", () => {
  it("are left out as a whole (`content.exclude`) or one by one (`trajectories.exclude`)", async () => {
    const port = await open();
    expect(q<HTMLInputElement>('[data-field="content.exclude.trajectory"]').checked).toBe(true);
    await click('[data-field="trajectories.exclude.slingshot/B cells"]');
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "trajectories", "exclude"], value: ["slingshot/B cells"] });
    await click('[data-field="content.exclude.trajectory"]');
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "content", "exclude"], value: ["trajectory"] });
  });

  it("show a method the app does not draw, and put a left-out one back to the default when it is included again", async () => {
    const port = await open({ recipe: { d01: { trajectories: { exclude: ["monocle3/T cells"] } } } });
    expect(q('[data-panel="trajectories"]').textContent).toContain("the app does not draw this method");
    expect(q<HTMLInputElement>('[data-field="trajectories.exclude.monocle3/T cells"]').checked).toBe(false);
    await click('[data-field="trajectories.exclude.monocle3/T cells"]');
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "trajectories", "exclude"], value: null });
  });

  it("say what `ingest` could not take, under the panel it belongs to", async () => {
    await open({ rows: { content: content({ trajectories: [], left_out: ["Trajectories: monocle3 object has no cells"] }) } });
    expect(q('[data-field="trajectories.left_out"]').textContent).toContain("monocle3 object has no cells");
  });
});

describe("the immune repertoire", () => {
  it("is included or not, and read from the source or the attached file", async () => {
    const port = await open({ recipe: { d01: { attachments: { immune: [{ file: file("/data/vdj.csv") }] } } } });
    expect(q('[data-panel="immune"]').textContent).toContain("2 samples");
    expect(q('[data-attached="immune"]').textContent).toContain("vdj.csv");
    await choose('[data-field="content.sources.immune_repertoire"]', "attachment");
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "content", "sources", "immune_repertoire"], value: "attachment" });
    await click('[data-field="content.exclude.immune_repertoire"]');
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "content", "exclude"], value: ["immune_repertoire"] });
  });

  it("attaches a file by the dialog or by a typed path, and removes it", async () => {
    const port = await open({ recipe: { d01: { attachments: { immune: [{ file: file("/data/vdj.csv") }] } } } });
    await click('[data-action="attach-immune"]');
    expect(port.of("bld_action").at(-1)).toMatchObject({ action: "pick", kind: "attach_immune", dataset: "d01" });
    await type('[data-field="attach.immune.path"]', "/data/more.csv");
    await click('[data-action="attach-immune-path"]');
    expect(port.of("bld_action").at(-1)).toMatchObject({ action: "attach_paths", kind: "immune", dataset: "d01", paths: ["/data/more.csv"] });
    await click('[data-action="attach-remove-immune"]');
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "attachments", "immune"], value: null });
  });

  it("shows the error of `attach` under the file it names", async () => {
    const port = await open({ recipe: { d01: { attachments: { immune: [{ file: file("/data/vdj.csv") }], tables: [{ file: file("/data/t.csv") }] } } } });
    port.receive("bld_jobs", { jobs: [{ id: "k", step: "attach", dataset: "d01", state: "failed", cached: false, progress: null, phase: null, error: "step attach failed: vdj.csv: line 3: no column named barcode Caused by error: ! vdj.csv: line 3: no column named barcode" }] });
    await flush();
    expect(q('[data-field="attach.immune.error"]').textContent).toBe("vdj.csv: line 3: no column named barcode");
    expect(document.querySelector('[data-field="attach.tables.error"]')).toBeNull();
  });
});

describe("HLA", () => {
  it("is included, with or without the motif network, and the declaration is `content.hla`", async () => {
    const port = await open();
    await click('[data-field="content.exclude.hla_tcr_motifs"]');
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "content", "exclude"], value: ["hla_tcr_motifs"] });
    await choose('[data-field="content.hla.tcr_selection"]', "antigen-selected");
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "content", "hla", "tcr_selection"], value: "antigen-selected" });
    const lineage = q<HTMLSelectElement>('[data-field="content.hla.lineage_column"]');
    expect([...lineage.options].map((o) => o.value)).toEqual(["", "cell_type", "sample"]);
    await choose('[data-field="content.hla.lineage_column"]', "cell_type");
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "content", "hla", "lineage_column"], value: "cell_type" });
    await choose('[data-field="content.hla.receptor_key"]', "");
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "content", "hla", "receptor_key"], value: null });
  });
});

describe("Trekker", () => {
  it("is included or left out, with what ingest left out under it", async () => {
    const port = await open({ rows: { content: content({ left_out: ["Trekker: the object has no image"] }) } });
    expect(q('[data-field="trekker.left_out"]').textContent).toContain("no image");
    await click('[data-field="content.exclude.trekker"]');
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "content", "exclude"], value: ["trekker"] });
  });
});

describe("the extra tables", () => {
  it("lists the source's tables with a switch each, and what is attached with a name", async () => {
    const port = await open({ recipe: { d01: { attachments: { tables: [{ file: file("/data/t.xlsx"), sheet: "Sheet1" }] } } }, rows: { files: [{ path: "/data/t.xlsx", error: null, sheets: [{ name: "Sheet1", columns: ["a", "b"] }] }] } });
    await click('[data-field="content.exclude.marker_genes"]');
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "content", "exclude"], value: ["marker_genes"] });
    expect(document.querySelector('[data-field="content.exclude.enriched_pathways"]')).toBeNull();
    const name = q<HTMLInputElement>('[data-field="attachments.tables.0.name"]');
    expect(name.placeholder).toBe("Sheet1");
    await type('[data-field="attachments.tables.0.name"]', "Counts");
    await act(() => void name.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "attachments", "tables"], value: [{ sheet: "Sheet1", name: "Counts" }] });
  });

  it("shows why a file cannot be read, on this page", async () => {
    await open({ recipe: { d01: { attachments: { tables: [{ file: file("/data/bad.bin") }] } } }, rows: { files: [{ path: "/data/bad.bin", error: "bad.bin: tables are CSV, TSV, TXT, XLS, XLSX or XLSM files, not .bin", sheets: [] }] } });
    expect(q('[data-field="attachments.tables.0.error"]').textContent).toContain("not .bin");
  });
});

describe("the marker tables from a file", () => {
  const imported = (sources: unknown[]) => ({ d01: { analyses: { markers: { mode: "import", method: "imported", group: "cell_type", sources } } } });
  const files = [{ path: "/data/m.csv", error: null, sheets: [{ name: null, columns: ["gene", "cluster", "p"] }] }];

  it("shows each source with what it is for, and changes its mapping in the recipe", async () => {
    const port = await open({ recipe: imported([{ file: file("/data/m.csv"), sheet: null, mapping: "single", level: "B" }]), rows: { files } });
    expect(q('[data-marker-source="0"]').textContent).toContain("is for level B");
    await choose('[data-field="analyses.markers.sources.0.level"]', "T");
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "analyses", "markers"], value: { mode: "import", method: "imported", group: "cell_type", sources: [{ mapping: "single", level: "T" }] } });
    await choose('[data-field="analyses.markers.sources.0.mapping"]', "multiple");
    expect(lastEdit(port)).toMatchObject({ value: { sources: [{ mapping: "multiple", column: "cluster" }] } });
  });

  it("removes the last source as no import, and renames the method", async () => {
    const port = await open({ recipe: imported([{ file: file("/data/m.csv"), sheet: null, mapping: "single", level: "B" }]), rows: { files } });
    await type('[data-field="analyses.markers.method"]', "wilcox");
    await act(() => void q<HTMLInputElement>('[data-field="analyses.markers.method"]').dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(lastEdit(port)).toMatchObject({ value: { method: "wilcox" } });
    await click('[data-action="attach-remove-markers"]');
    expect(lastEdit(port)).toMatchObject({ path: ["datasets", "d01", "analyses", "markers"], value: { mode: "none" } });
  });

  it("adds a table for the level the user names, or leaves the Builder to tell", async () => {
    const port = await open({ recipe: imported([{ file: file("/data/m.csv"), sheet: null, mapping: "single", level: "B" }]), rows: { files } });
    await click('[data-action="attach-markers"]');
    expect(port.of("bld_action").at(-1)).toMatchObject({ action: "pick", kind: "attach_markers", dataset: "d01" });
    expect(port.of("bld_action").at(-1)?.level).toBeUndefined();
    await choose('[data-field="attach.markers.level"]', "T");
    await click('[data-action="attach-markers"]');
    expect(port.of("bld_action").at(-1)).toMatchObject({ action: "pick", kind: "attach_markers", level: "T" });
  });

  it("shows what the import came to", async () => {
    await open({ recipe: imported([{ file: file("/data/m.csv"), sheet: null, mapping: "single", level: "B" }]), rows: { files, attached: { tables: [], markers: { method: "imported", group: "cell_type", rows: 40, levels: ["B", "T"] }, immune: null, hla: null, notes: [] } } });
    expect(q('[data-field="markers.made"]').textContent).toContain("40 rows for 2 levels of cell_type");
  });
});
