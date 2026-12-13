// @vitest-environment happy-dom
// B-15: the optional analyses on the page of a data set: a box for each, the
// state of each from what R said (the recipe and the tasks), a failure that
// stays with its analysis and can be asked for again.
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import type { BldJob, JobState } from "@cnx/bridge";
import { analysesOf, tickAnalysis } from "../src/builder/analyses";
import type { RecipeDataset } from "../src/builder/recipe";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { FakeBuilderPort, issue, statePayload } from "./helpers/builder-port";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const running: Started[] = [];
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
});

const job = (step: string, state: JobState, over: Partial<BldJob> = {}): BldJob => ({ id: `k-${step}`, step, dataset: "d01", state, cached: false, progress: null, phase: null, error: null, ...over });
const dataset = (analyses: RecipeDataset["analyses"]): RecipeDataset => ({ id: "d01", name: "PBMC", source: { kind: "example", id: "pbmc" }, analyses }) as RecipeDataset;

async function open(over: Parameters<typeof statePayload>[0] = {}, jobs: BldJob[] = []): Promise<FakeBuilderPort> {
  document.body.innerHTML = '<div id="bld-app"></div>';
  const port = new FakeBuilderPort();
  running.push(startBuilder({ doc: document, boot: { name: "Builder" }, port }));
  port.connect();
  port.receive("bld_state", statePayload(over));
  port.receive("bld_jobs", { jobs });
  await flush();
  return port;
}
const q = <T extends Element>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (el === null) throw new Error(`nothing matches ${sel}`);
  return el;
};
const row = (name: string) => q(`[data-analysis="${name}"]`);

describe("what each analysis is", () => {
  it("is off until the recipe asks for it, and the pathways wait for the marker genes", () => {
    const rows = analysesOf(dataset(undefined), [], []);
    expect(rows.map((r) => [r.name, r.on, r.state, r.locked])).toEqual([
      ["percent_mt_ribo", false, "off", false],
      ["most_expressed", false, "off", false],
      ["markers", false, "off", false],
      ["pathways", false, "off", true],
    ]);
    expect(rows[3]?.note).toBe("Choose the marker genes first.");
    // with the marker genes on, the pathways can be ticked
    expect(analysesOf(dataset({ markers: { mode: "compute" } }), [], []).find((r) => r.name === "pathways")?.locked).toBe(false);
  });

  it("follows the task: waiting before there is one, then what the task says", () => {
    const d = dataset({ most_expressed: true, markers: { mode: "compute" } });
    expect(analysesOf(d, [], []).filter((r) => r.on).map((r) => r.state)).toEqual(["waiting", "waiting"]);
    const states: Array<[JobState, string]> = [
      ["queued", "queued"],
      ["running", "running"],
      ["cancelling", "stopping"],
      ["done", "done"],
      ["failed", "failed"],
      ["cancelled", "stopped"],
    ];
    for (const [state, shown] of states) {
      const rows = analysesOf(d, [job("analysis:markers", state, { progress: 0.4, error: "boom" })], []);
      const markers = rows.find((r) => r.name === "markers");
      expect(markers?.state).toBe(shown);
      expect(markers?.progress).toBe(state === "running" ? 0.4 : null);
      expect(rows.find((r) => r.name === "most_expressed")?.state).toBe("waiting");
    }
    // another data set's task is not this one's
    expect(analysesOf(d, [job("analysis:markers", "running", { dataset: "d02" })], []).find((r) => r.name === "markers")?.state).toBe("waiting");
  });

  it("does not wait on a task for imported marker genes", () => {
    const rows = analysesOf(dataset({ markers: { mode: "import", method: "m", group: "g", sources: [] } as never }), [], []);
    const markers = rows.find((r) => r.name === "markers");
    expect(markers).toMatchObject({ on: true, state: "imported", locked: true });
    // and the pathways can be had from them
    expect(rows.find((r) => r.name === "pathways")?.locked).toBe(false);
  });

  it("says why it waits: the problem of its own field, or of the species", () => {
    const d = dataset({ percent_mt_ribo: true, markers: { mode: "compute" } });
    const species = issue({ code: "BI-C06", field: "organism", message: "the species is not recognised; choose it for the share of mitochondrial and ribosomal genes" });
    const rows = analysesOf(d, [], [species]);
    expect(rows.find((r) => r.name === "percent_mt_ribo")?.note).toBe(species.message);
    // the marker genes do not need the species
    expect(rows.find((r) => r.name === "markers")?.note).toBeNull();
    const own = issue({ code: "BI-A10", field: "analyses.percent_mt_ribo", message: "needs whole-number counts" });
    expect(analysesOf(d, [], [own]).find((r) => r.name === "percent_mt_ribo")?.note).toBe("needs whole-number counts");
    // a warning is not a reason to wait; another data set's problem is not this one's
    expect(analysesOf(d, [], [{ ...species, level: "warning" }]).find((r) => r.name === "percent_mt_ribo")?.note).toBeNull();
    expect(analysesOf(d, [], [{ ...species, dataset: "d02" }]).find((r) => r.name === "percent_mt_ribo")?.note).toBeNull();
  });

  it("names the marker genes as the reason when the pathways fail because of them", () => {
    const d = dataset({ markers: { mode: "compute" }, pathways: true });
    const rows = analysesOf(d, [job("analysis:markers", "failed", { error: "x" }), job("analysis:pathways", "failed", { error: "a step it needs did not finish" })], []);
    expect(rows.find((r) => r.name === "pathways")?.error).toMatch(/marker genes did not finish/);
    expect(rows.find((r) => r.name === "markers")?.error).toBe("x");
  });
});

describe("ticking", () => {
  it("is one edit of the recipe, and taking it away removes the key", () => {
    const d = dataset({ percent_mt_ribo: true });
    expect(tickAnalysis(d, "most_expressed", true)).toEqual({ path: ["datasets", "d01", "analyses", "most_expressed"], value: true });
    expect(tickAnalysis(d, "percent_mt_ribo", false)).toEqual({ path: ["datasets", "d01", "analyses", "percent_mt_ribo"], value: null });
    expect(tickAnalysis(d, "markers", true)).toEqual({ path: ["datasets", "d01", "analyses", "markers"], value: { mode: "compute" } });
  });

  it("takes the pathways away with the marker genes, in the same edit", () => {
    const d = dataset({ percent_mt_ribo: true, markers: { mode: "compute" }, pathways: true, must_succeed: true });
    expect(tickAnalysis(d, "markers", false)).toEqual({ path: ["datasets", "d01", "analyses"], value: { percent_mt_ribo: true, must_succeed: true } });
    // nothing else left: the whole object goes
    expect(tickAnalysis(dataset({ markers: { mode: "compute" }, pathways: true }), "markers", false)).toEqual({ path: ["datasets", "d01", "analyses"], value: null });
  });
});

describe("the panel", () => {
  it("has a box for each analysis, and a click is an edit that R gets as it is", async () => {
    const port = await open();
    expect([...document.querySelectorAll("[data-analysis]")].map((e) => e.getAttribute("data-analysis"))).toEqual(["percent_mt_ribo", "most_expressed", "markers", "pathways"]);
    await act(() => void q<HTMLInputElement>('[data-field="analyses.most_expressed"]').click());
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["datasets", "d01", "analyses", "most_expressed"], value: true });
    await act(() => void q<HTMLInputElement>('[data-field="analyses.markers"]').click());
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["datasets", "d01", "analyses", "markers"], value: { mode: "compute" } });
    // the page keeps nothing of its own: the box shows what R holds
    expect(q<HTMLInputElement>('[data-field="analyses.most_expressed"]').checked).toBe(false);
  });

  it("cannot tick the pathways before the marker genes are chosen", async () => {
    const port = await open();
    const box = q<HTMLInputElement>('[data-field="analyses.pathways"]');
    expect(box.disabled).toBe(true);
    await act(() => void box.click());
    expect(port.of("bld_edit")).toHaveLength(0);
    expect(row("pathways").textContent).toContain("Choose the marker genes first.");
  });

  it("shows a state for each analysis that is on, and how far a running one is", async () => {
    await open(
      { fields: { d01: { analyses: { percent_mt_ribo: true, most_expressed: true, markers: { mode: "compute" }, pathways: true } } } },
      [job("analysis:percent_mt_ribo", "done"), job("analysis:most_expressed", "queued"), job("analysis:markers", "running", { progress: 0.37 })],
    );
    const state = (name: string) => q(`[data-field="analyses.${name}.state"]`).textContent ?? "";
    expect(state("percent_mt_ribo")).toContain("Done");
    expect(state("most_expressed")).toContain("Waiting");
    expect(state("markers")).toContain("Running");
    expect(state("markers")).toContain("37%");
    expect(state("pathways")).toContain("Waiting for the expression matrix");
    expect(["done", "queued", "running", "waiting"]).toEqual([row("percent_mt_ribo"), row("most_expressed"), row("markers"), row("pathways")].map((r) => r.getAttribute("data-state")));
  });

  it("shows the analyses of the data set that is open, not the others'", async () => {
    await open({ fields: { d02: { analyses: { most_expressed: true } } } });
    expect(q<HTMLInputElement>('[data-field="analyses.most_expressed"]').checked).toBe(false);
    expect(document.querySelector('[data-field="analyses.most_expressed.state"]')).toBeNull();
  });

  it("keeps the failure with its analysis, shows why, and asks for that step again", async () => {
    const port = await open(
      { fields: { d01: { analyses: { most_expressed: true, markers: { mode: "compute" }, pathways: true } } }, issues: [issue({ code: "BI-A13", level: "warning", field: "analyses.pathways", message: "Enriched pathways failed: no network; the build goes on without it", fact: "failed:pathways:no network" })] },
      [job("analysis:most_expressed", "done"), job("analysis:markers", "done"), job("analysis:pathways", "failed", { error: "Enrichr cannot be reached" })],
    );
    expect(row("pathways").getAttribute("data-state")).toBe("failed");
    expect(q('[data-field="analyses.pathways.error"]').textContent).toBe("Enrichr cannot be reached");
    // the others are as they were, and the data set is not in an error
    expect(row("markers").getAttribute("data-state")).toBe("done");
    expect(row("most_expressed").getAttribute("data-state")).toBe("done");
    expect(q(".bld-status").getAttribute("data-status")).toBe("ready");
    expect(document.querySelector(".bld-tasks")).toBeNull();
    // the problem list has it as a note, which can be acknowledged
    expect(q('.bld-issues [data-code="BI-A13"]').textContent).toContain("the build goes on without it");
    await act(() => void q<HTMLButtonElement>('[data-action="retry-analysis"]').click());
    expect(port.of("bld_action").at(-1)).toMatchObject({ action: "retry", dataset: "d01", step: "analysis:pathways" });
  });

  it("offers 'try again' for a stopped analysis too, without an error text", async () => {
    await open({ fields: { d01: { analyses: { most_expressed: true } } } }, [job("analysis:most_expressed", "cancelled")]);
    expect(row("most_expressed").getAttribute("data-state")).toBe("stopped");
    expect(document.querySelector('[data-field="analyses.most_expressed.error"]')).toBeNull();
    expect(document.querySelector('[data-action="retry-analysis"]')).not.toBeNull();
  });

  it("offers 'the build must not go on without them' only when an analysis is on, as an edit", async () => {
    const port = await open();
    expect(document.querySelector('[data-field="analyses.must_succeed"]')).toBeNull();
    for (const s of running.splice(0)) s.stop();
    const again = await open({ fields: { d01: { analyses: { most_expressed: true } } } });
    const box = q<HTMLInputElement>('[data-field="analyses.must_succeed"]');
    expect(box.checked).toBe(false);
    await act(() => void box.click());
    expect(again.of("bld_edit").at(-1)).toMatchObject({ path: ["datasets", "d01", "analyses", "must_succeed"], value: true });
    expect(port.of("bld_edit")).toHaveLength(0);
    for (const s of running.splice(0)) s.stop();
    await open({ fields: { d01: { analyses: { most_expressed: true, must_succeed: true } } } });
    expect(q<HTMLInputElement>('[data-field="analyses.must_succeed"]').checked).toBe(true);
  });

  it("is not there while the values of the metadata are still being written", async () => {
    await open({ datasets: [{ id: "d01", name: "PBMC", status: "configurable", detail: null, values: "pending", columns: [{ name: "g", type: "factor" }], reductions: [] }], names: ["PBMC"] });
    expect(document.querySelector("[data-section=analyses]")).toBeNull();
    expect(document.querySelector(".bld-values-pending")).not.toBeNull();
  });

  it("cannot be used while the connection is down", async () => {
    const port = await open({ fields: { d01: { analyses: { most_expressed: true } } } });
    port.disconnect();
    await flush();
    expect(q<HTMLInputElement>('[data-field="analyses.markers"]').disabled).toBe(true);
    expect(q<HTMLInputElement>('[data-field="analyses.must_succeed"]').disabled).toBe(true);
  });
});
