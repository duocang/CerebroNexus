// @vitest-environment happy-dom
// B-10 (expression source and species) and B-12 (projections): the two panels
// of the data set's page. What they send is an edit of the recipe, what they
// show is what R last said; the engine's side (which steps run, what the keys
// are) is tested in R (`test-bapp-expression.R`).
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import type { BldAssay, BldDetected, BldIssue, BldReduction } from "@cnx/bridge";
import { editAssay, editNomenclature, editOrganism, organismAnalyses } from "../src/builder/expression";
import { editDefault, editInclude, kept } from "../src/builder/projections";
import type { RecipeDataset } from "../src/builder/recipe";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { FakeBuilderPort, issue, statePayload } from "./helpers/builder-port";
import type { DatasetRow } from "./helpers/builder-port";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const running: Started[] = [];

function open(): { port: FakeBuilderPort; started: Started } {
  document.body.innerHTML = '<div id="bld-app"></div>';
  const port = new FakeBuilderPort();
  const started = startBuilder({ doc: document, boot: { name: "Builder" }, port });
  running.push(started);
  port.connect();
  return { port, started };
}
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
});

const q = <T extends Element>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (el === null) throw new Error(`nothing matches ${sel}`);
  return el;
};
const choose = async (sel: string, value: string) => {
  const el = q<HTMLSelectElement>(sel);
  el.value = value;
  el.dispatchEvent(new Event("change", { bubbles: true }));
  await flush();
};
const tick = async (sel: string, checked: boolean) => {
  const el = q<HTMLInputElement>(sel);
  el.checked = checked;
  el.dispatchEvent(new Event("change", { bubbles: true }));
  await flush();
};

const ASSAYS: BldAssay[] = [
  { name: "RNA", layers: ["data", "counts", "scale.data"], default_layer: "data" },
  { name: "ADT", layers: ["counts", "norm"], default_layer: "counts" },
];
const REDUCTIONS: BldReduction[] = [
  { name: "pca", dims: 2 },
  { name: "umap", dims: 2 },
  { name: "umap3d", dims: 3 },
  { name: "lsi30", dims: 30 },
];
const DETECTED: BldDetected = { organism: "hg", nomenclature: "name" };

/** A data set that is read as far as the head says, with the recipe holding `recipe` for it. */
function show(port: FakeBuilderPort, over: Partial<DatasetRow>, recipe: Record<string, unknown>, issues: BldIssue[] = []): void {
  const row = { id: "d01", name: "A", status: "configurable", detail: null, preview: null, preview_error: null, values: "ready", columns: [], reductions: REDUCTIONS, assays: ASSAYS, detected: null, ...over } as unknown as DatasetRow;
  port.receive("bld_state", statePayload({ names: ["A"], datasets: [row], recipe: { d01: recipe }, issues }));
}

describe("the expression panel", () => {
  it("is not there before the head is read, and lists the assays and the layers of the chosen one when it is", async () => {
    const { port } = open();
    show(port, { assays: null, status: "probing", values: "pending", columns: null, reductions: null }, {});
    await flush();
    expect(document.querySelector('[data-field="expression"]')).toBeNull();
    show(port, {}, { expression: { assay: "RNA", layer: "data" } });
    await flush();
    const options = (sel: string) => [...q<HTMLSelectElement>(sel).options].map((o) => o.value);
    expect(options('select[data-field="expression.assay"]')).toEqual(["RNA", "ADT"]);
    expect(options('select[data-field="expression.layer"]')).toEqual(["data", "counts", "scale.data"]);
    expect(q<HTMLSelectElement>('select[data-field="expression.assay"]').value).toBe("RNA");
    expect(q<HTMLSelectElement>('select[data-field="expression.layer"]').value).toBe("data");
  });

  it("keeps a value the file does not have visible, as what it is, so the page shows R's recipe and not a guess", async () => {
    const { port } = open();
    show(port, {}, { expression: { assay: "RNA", layer: "logcounts" } });
    await flush();
    const layer = q<HTMLSelectElement>('select[data-field="expression.layer"]');
    expect(layer.value).toBe("logcounts");
    expect([...layer.options].at(-1)?.textContent).toBe("logcounts (not in the file)");
  });

  it("sends the layer alone when the layer changes", async () => {
    const { port } = open();
    show(port, {}, { expression: { assay: "RNA", layer: "data" } });
    await flush();
    await choose('select[data-field="expression.layer"]', "counts");
    expect(port.of("bld_edit")).toEqual([{ rid: 2, path: ["datasets", "d01", "expression", "layer"], value: "counts" }]);
  });

  it("sends the assay with a layer that belongs to it, in one edit", async () => {
    const { port } = open();
    show(port, {}, { expression: { assay: "RNA", layer: "data", nomenclature: "id" } });
    await flush();
    await choose('select[data-field="expression.assay"]', "ADT");
    // ADT has no `data`: its own default layer is set, and the gene naming stays
    expect(port.of("bld_edit")).toEqual([{ rid: 2, path: ["datasets", "d01", "expression"], value: { assay: "ADT", layer: "counts", nomenclature: "id" } }]);
  });

  it("keeps the layer through an assay change when the new assay has it", () => {
    const dataset = { id: "d01", name: "A", source: { kind: "example", id: "x" }, expression: { assay: "RNA", layer: "counts" } } as unknown as RecipeDataset;
    expect(editAssay(dataset, ASSAYS[1]!).value).toEqual({ assay: "ADT", layer: "counts" });
  });

  it("asks for how genes are written, and says when the names look like the other way", async () => {
    const { port } = open();
    show(port, { detected: { organism: null, nomenclature: "id" } }, { expression: { assay: "RNA", layer: "data" } });
    await flush();
    expect(q<HTMLSelectElement>('select[data-field="expression.nomenclature"]').value).toBe("name");
    expect(q('[data-field="expression.nomenclature.hint"]').textContent).toContain("Ensembl");
    await choose('select[data-field="expression.nomenclature"]', "id");
    expect(port.of("bld_edit")).toEqual([{ rid: 2, path: ["datasets", "d01", "expression", "nomenclature"], value: "id" }]);
    expect(editNomenclature("d01", "name").value).toBe("name");
  });
});

describe("the species", () => {
  it("is not offered while the values are written", async () => {
    const { port } = open();
    show(port, { values: "pending" }, { expression: { assay: "RNA", layer: "data" } });
    await flush();
    expect(document.querySelector('select[data-field="organism"]')).toBeNull();
  });

  it("says it is recognised from the gene names when the recipe holds what they say", async () => {
    const { port } = open();
    show(port, { detected: DETECTED, status: "ready" }, { organism: "hg" });
    await flush();
    expect(q<HTMLSelectElement>('select[data-field="organism"]').value).toBe("hg");
    expect(q('[data-field="organism.note"]').textContent).toBe("Recognised from the gene names.");
  });

  it("says the gene names do not tell, and that nothing is needed, when no analysis wants the species", async () => {
    const { port } = open();
    show(port, { detected: { organism: null, nomenclature: "name" }, status: "ready" }, {});
    await flush();
    expect(q<HTMLSelectElement>('select[data-field="organism"]').value).toBe("");
    expect(q('[data-field="organism.note"]').textContent).toBe("The gene names do not tell the species.");
    expect(q(".bld-organism").getAttribute("data-required")).toBe("false");
    expect(q(".bld-organism .bld-field-label").textContent).toBe("Species");
  });

  it("says the species is wanted, and by which analysis, once one that needs it is on", async () => {
    const { port } = open();
    show(port, { detected: { organism: null, nomenclature: "name" }, status: "blocked" }, { analyses: { percent_mt_ribo: true, pathways: true } });
    await flush();
    expect(q(".bld-organism").getAttribute("data-required")).toBe("true");
    expect(q(".bld-organism .bld-field-label").textContent).toBe("Species (needed for the share of mitochondrial and ribosomal genes and the enriched pathways)");
    const one = { id: "d01", name: "A", source: { kind: "example", id: "x" }, analyses: { most_expressed: true, markers: { mode: "compute" } } } as unknown as RecipeDataset;
    expect(organismAnalyses(one)).toEqual([]);
  });

  it("is where a problem about the species leads: the problem's field is a control on the page", async () => {
    const { port } = open();
    show(port, { detected: { organism: null, nomenclature: "name" }, status: "blocked" }, { analyses: { percent_mt_ribo: true } }, [issue({ code: "BI-C06", level: "blocking", dataset: "d01", field: "organism", message: "the species is not recognised" })]);
    await flush();
    expect(document.querySelector('[data-field="organism"]')).not.toBeNull();
  });

  it("sends the choice, and null to hand it back to the gene names", async () => {
    const { port } = open();
    show(port, { detected: DETECTED, status: "ready" }, { organism: "hg" });
    await flush();
    await choose('select[data-field="organism"]', "mm");
    await choose('select[data-field="organism"]', "");
    expect(port.of("bld_edit").map((m) => [m.path, m.value])).toEqual([
      [["datasets", "d01", "organism"], "mm"],
      [["datasets", "d01", "organism"], null],
    ]);
    expect(editOrganism("d01", "other").value).toBe("other");
  });

  it("says nothing is known before the matrix is written, and still takes a choice", async () => {
    const { port } = open();
    show(port, {}, {});
    await flush();
    expect(q('[data-field="organism.note"]').textContent).toContain("when the expression matrix is written");
    await choose('select[data-field="organism"]', "mm");
    expect(port.of("bld_edit")).toHaveLength(1);
  });
});

describe("the projections panel", () => {
  const set = { expression: { assay: "RNA", layer: "data" }, projections: { exclude: ["pca"], default: "umap" } };

  it("lists the file's projections with their dimensions and holds its controls until the recipe has its defaults", async () => {
    const { port } = open();
    show(port, {}, {});
    await flush();
    expect([...document.querySelectorAll("[data-reduction]")].map((e) => e.getAttribute("data-reduction"))).toEqual(["pca", "umap", "umap3d", "lsi30"]);
    expect(q('[data-field="projections.waiting"]').textContent).toContain("expression matrix is written");
    expect([...document.querySelectorAll<HTMLInputElement>('.bld-projections input[type="checkbox"]')].every((i) => i.disabled)).toBe(true);
    show(port, { detected: DETECTED, status: "ready" }, set);
    await flush();
    expect(document.querySelector('[data-field="projections.waiting"]')).toBeNull();
    expect(q<HTMLInputElement>('[data-reduction="umap"] input[type="checkbox"]').disabled).toBe(false);
  });

  it("shows what the recipe keeps and which one is first; a projection the Viewer cannot show is left out with the reason", async () => {
    const { port } = open();
    show(port, { detected: DETECTED, status: "ready" }, set);
    await flush();
    const included = (name: string) => q<HTMLInputElement>(`[data-reduction="${name}"] input[type="checkbox"]`).checked;
    expect([included("pca"), included("umap"), included("umap3d"), included("lsi30")]).toEqual([false, true, true, false]);
    expect(q<HTMLInputElement>('[data-reduction="umap"] input[type="radio"]').checked).toBe(true);
    expect(q<HTMLInputElement>('[data-reduction="umap3d"] input[type="radio"]').checked).toBe(false);
    // left out: nothing to make it the first one with
    expect(q<HTMLInputElement>('[data-reduction="pca"] input[type="radio"]').disabled).toBe(true);
    expect(q('[data-reduction="umap3d"] small').textContent).toBe("3 dimensions");
    expect(q('[data-reduction="lsi30"] [data-field="projections.reason"]').textContent).toContain("two or three dimensions");
    expect(q<HTMLInputElement>('[data-reduction="lsi30"] input[type="checkbox"]').disabled).toBe(true);
  });

  it("sends the whole projections object, so the list and the default change together", async () => {
    const { port } = open();
    show(port, { detected: DETECTED, status: "ready" }, set);
    await flush();
    await tick('[data-reduction="pca"] input[type="checkbox"]', true);
    expect(port.of("bld_edit").at(-1)).toEqual({ rid: 2, path: ["datasets", "d01", "projections"], value: { exclude: [], default: "umap" } });
    await tick('[data-reduction="umap3d"] input[type="checkbox"]', false);
    expect(port.of("bld_edit").at(-1)?.value).toEqual({ exclude: ["pca", "umap3d"], default: "umap" });
  });

  it("drops the default when it is the one that is left out", async () => {
    const { port } = open();
    show(port, { detected: DETECTED, status: "ready" }, set);
    await flush();
    await tick('[data-reduction="umap"] input[type="checkbox"]', false);
    expect(port.of("bld_edit").at(-1)?.value).toEqual({ exclude: ["pca", "umap"] });
  });

  it("sends the default alone", async () => {
    const { port } = open();
    show(port, { detected: DETECTED, status: "ready" }, set);
    await flush();
    await tick('[data-reduction="umap3d"] input[type="radio"]', true);
    expect(port.of("bld_edit")).toEqual([{ rid: 2, path: ["datasets", "d01", "projections", "default"], value: "umap3d" }]);
    expect(editDefault("d01", "x").path).toEqual(["datasets", "d01", "projections", "default"]);
  });

  it("has no panel for a data set without projections", async () => {
    const { port } = open();
    show(port, { reductions: [], detected: DETECTED, status: "ready" }, {});
    await flush();
    expect(document.querySelector('[data-field="projections"]')).toBeNull();
  });

  it("is where a problem about the default or the list leads", async () => {
    const { port } = open();
    show(port, { detected: DETECTED, status: "ready" }, set, [issue({ code: "BI-J06", level: "blocking", dataset: "d01", field: "projections.default" }), issue({ code: "BI-J05", level: "warning", dataset: "d01", field: "projections" })]);
    await flush();
    expect(document.querySelector('[data-field="projections.default"]')).not.toBeNull();
    expect(document.querySelector('section[data-field="projections"]')).not.toBeNull();
  });
});

describe("the edits of the projections", () => {
  const dataset = (projections: Record<string, unknown>): RecipeDataset => ({ id: "d01", name: "A", source: { kind: "example", id: "x" }, projections }) as unknown as RecipeDataset;

  it("keep the order of the file and what the recipe names that the file does not list", () => {
    const edit = editInclude(dataset({ exclude: ["gone", "umap"] }), REDUCTIONS, "pca", false);
    expect(edit.value).toEqual({ exclude: ["pca", "umap", "gone"] });
  });

  it("take a projection out of the linked ones when it is left out, and drop the list when none is left", () => {
    const one = editInclude(dataset({ default: "umap", linked: ["umap", "umap3d"] }), REDUCTIONS, "umap3d", false);
    expect(one.value).toEqual({ default: "umap", exclude: ["umap3d"], linked: ["umap"] });
    const none = editInclude(dataset({ default: "umap", linked: ["umap3d"] }), REDUCTIONS, "umap3d", false);
    expect(none.value).toEqual({ default: "umap", exclude: ["umap3d"] });
  });

  it("know which are kept: those the Viewer can show and the recipe does not leave out", () => {
    expect(kept(dataset({ exclude: ["pca"] }), REDUCTIONS)).toEqual(["umap", "umap3d"]);
    expect(kept(dataset({}), REDUCTIONS)).toEqual(["pca", "umap", "umap3d"]);
  });
});
