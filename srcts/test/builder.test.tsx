// @vitest-environment happy-dom
// B-03: what the Builder's page keeps (nothing but what R said), how a change
// goes out, and what the probe reads.
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { createBuilderBridge } from "@cnx/bridge";
import { BuilderModel } from "../src/builder/model";
import { backgroundText, jobsOf, progressOf, stepLabel } from "../src/builder/jobs";
import { fieldLabel, fieldSelector, firstBlocking, issuesOf, orderIssues } from "../src/builder/issues";
import { datasetPath, editDatasetName, editOutput, outputOf, removeDataset, sourceText } from "../src/builder/recipe";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { STATUS_LABEL, STATUS_MARK, STATUS_TONE } from "../src/builder/statuses";
import { DATASET_STATUSES } from "@cnx/bridge";
import type { BuilderProbe } from "@cnx/bridge";
import { FakeBuilderPort, issue, statePayload } from "./helpers/builder-port";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const running: Started[] = [];

function page(): { port: FakeBuilderPort; started: Started; target: Record<string, unknown> } {
  document.body.innerHTML = '<div id="bld-app"></div>';
  const port = new FakeBuilderPort();
  const target: Record<string, unknown> = {};
  const started = startBuilder({ doc: document, boot: { name: "Builder" }, port, probeTarget: target });
  running.push(started);
  return { port, started, target };
}
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
});

const probeOf = (target: Record<string, unknown>) => target.__bldProbe as BuilderProbe;

describe("the page keeps what R said and nothing else", () => {
  it("has nothing, and is not ready, until R has sent the state", async () => {
    const { port, started } = page();
    port.connect();
    await flush();
    expect(started.model.state.value).toBeNull();
    expect(document.getElementById("bld-app")?.dataset.ready).toBe("false");
    port.receive("bld_state", statePayload({ version: 2 }));
    await flush();
    expect(document.getElementById("bld-app")?.dataset.ready).toBe("true");
    expect(started.model.state.value?.version).toBe(2);
  });

  it("is not ready when the connection is lost, and is again after it is back", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", statePayload());
    await flush();
    port.disconnect();
    await flush();
    expect(document.getElementById("bld-app")?.dataset.ready).toBe("false");
    port.connect();
    await flush();
    expect(document.getElementById("bld-app")?.dataset.ready).toBe("true");
  });

  it("opens the first data set, the one the user chose while it is there, and the first again when it is gone", () => {
    const port = new FakeBuilderPort();
    port.up = true;
    const model = new BuilderModel(createBuilderBridge(port));
    expect(model.current.value).toBeNull();
    port.receive("bld_state", statePayload());
    expect(model.current.value).toBe("d01");
    model.choose("d02");
    expect(model.current.value).toBe("d02");
    port.receive("bld_state", statePayload({ names: ["PBMC"] }));
    expect(model.current.value).toBe("d01");
  });

  it("changes nothing of its own when the user edits: the state is R's next one", () => {
    const port = new FakeBuilderPort();
    port.up = true;
    const model = new BuilderModel(createBuilderBridge(port));
    port.receive("bld_state", statePayload({ version: 1 }));
    const before = model.state.value;
    model.edit(editDatasetName("d01", "Renamed"));
    expect(port.of("bld_edit")).toEqual([{ rid: 2, path: ["datasets", "d01", "name"], value: "Renamed" }]);
    expect(model.state.value).toBe(before);
    expect(model.state.value?.datasets[0]?.name).toBe("PBMC");
  });

  it("shows why R refused a change, until it accepts one", () => {
    const port = new FakeBuilderPort();
    port.up = true;
    const model = new BuilderModel(createBuilderBridge(port));
    port.receive("bld_state", statePayload());
    port.receive("bld_state", statePayload({ reply: { rid: 2, ok: false, error: "the name is used twice" } }));
    expect(model.notice.value).toBe("the name is used twice");
    expect(model.refusals.value).toBe(1);
    port.receive("bld_state", statePayload({ reply: { rid: 3, ok: true, error: null } }));
    expect(model.notice.value).toBeNull();
    // a state that answers nothing leaves the notice alone
    port.receive("bld_state", statePayload({ reply: { rid: 4, ok: false, error: "no" } }));
    port.receive("bld_state", statePayload({ version: 9 }));
    expect(model.notice.value).toBe("no");
  });

  it("says so when a change cannot be sent, and sends nothing", () => {
    const port = new FakeBuilderPort();
    const model = new BuilderModel(createBuilderBridge(port));
    model.edit(editDatasetName("d01", "x"));
    expect(model.notice.value).toMatch(/not connected/);
    expect(port.of("bld_edit")).toEqual([]);
  });

  it("keeps the jobs R sent, as they came", () => {
    const port = new FakeBuilderPort();
    const model = new BuilderModel(createBuilderBridge(port));
    port.receive("bld_jobs", { jobs: [{ id: "k", step: "ingest", dataset: "d01", state: "queued", cached: false, progress: null, phase: null, error: null }] });
    expect(model.jobs.value.map((j) => j.id)).toEqual(["k"]);
    port.receive("bld_jobs", { jobs: [] });
    expect(model.jobs.value).toEqual([]);
  });

  it("keeps what does not fit the protocol as a fault", () => {
    const port = new FakeBuilderPort();
    const model = new BuilderModel(createBuilderBridge(port));
    port.receive("bld_state", { oops: 1 });
    expect(model.faults.value).toHaveLength(1);
    expect(model.state.value).toBeNull();
  });
});

describe("what R sent that the page cannot read", () => {
  const fault = () => document.querySelector<HTMLElement>('[data-field="fault"]');
  const withoutValues = () => {
    const payload = statePayload({ names: ["PBMC"] });
    delete (payload.datasets as Array<Record<string, unknown>>)[0]!.values;
    return payload;
  };

  it("is said in the page when there is no state yet, under Waiting for R", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", withoutValues());
    await flush();
    expect(document.querySelector(".bld-connection")?.textContent).toBe("Waiting for R");
    expect(fault()?.getAttribute("role")).toBe("alert");
    expect(fault()?.textContent).toContain("bld_state.datasets[0].values is missing or of the wrong kind");
    expect(document.getElementById("bld-app")?.dataset.ready).toBe("false");
  });

  it("stays in the status bar, with the last state, when one comes after it", async () => {
    const { port, started } = page();
    port.connect();
    port.receive("bld_state", statePayload({ names: ["PBMC"] }));
    port.receive("bld_state", withoutValues());
    await flush();
    expect(started.model.state.value?.datasets).toHaveLength(1);
    expect(document.querySelector(".bld-statusbar [data-field=fault]")?.textContent).toContain("values is missing");
    port.receive("bld_state", { oops: 1 });
    await flush();
    expect(fault()?.textContent).toContain("bld_state.recipe is missing");
    expect(document.querySelectorAll('[data-field="fault"]')).toHaveLength(1);
  });

  it("is not there when R said everything", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", statePayload({ names: ["PBMC"] }));
    await flush();
    expect(fault()).toBeNull();
  });
});

describe("the build button", () => {
  const button = () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Build") as HTMLButtonElement;

  it("works when R says it does, whatever the page shows", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", statePayload({ enabled: true }));
    await flush();
    expect(button().disabled).toBe(false);
    // R says it does not, with no problem listed and every data set ready
    port.receive("bld_state", statePayload({ enabled: false, blocking: 0, issues: [] }));
    await flush();
    expect(button().disabled).toBe(true);
    // R says it does, with a blocking problem listed
    port.receive("bld_state", statePayload({ enabled: true, issues: [issue()], blocking: 1 }));
    await flush();
    expect(button().disabled).toBe(false);
  });

  it("is off while the connection is down", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", statePayload({ enabled: true }));
    await flush();
    port.disconnect();
    await flush();
    expect(button().disabled).toBe(true);
  });

  it("asks R to build, and does nothing else itself", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", statePayload({ enabled: true }));
    await flush();
    button().click();
    await flush();
    expect(port.of("bld_action").map((m) => m.action)).toEqual(["sync", "build"]);
    expect(button().disabled).toBe(false);
  });
});

describe("the probe", () => {
  it("reads the recipe, the problems with the levels of the contracts, the data sets and the build", async () => {
    const { port, target } = page();
    port.connect();
    port.receive(
      "bld_state",
      statePayload({
        version: 3,
        issues: [issue(), issue({ code: "BI-S06", level: "warning", dataset: "d02", acknowledged: true })],
        datasets: [
          { id: "d01", name: "PBMC", status: "blocked", detail: "x" },
          { id: "d02", name: "Brain", status: "changed", detail: null },
        ],
        warnings: 0,
      }),
    );
    await flush();
    const p = probeOf(target);
    expect(p.recipe?.version).toBe(3);
    expect(JSON.parse(p.recipe?.json ?? "{}").datasets).toHaveLength(2);
    expect(p.problems).toEqual([
      { code: "BI-S02", level: "block", dataset: "d01", field: "source", acknowledged: false },
      { code: "BI-S06", level: "warn", dataset: "d02", field: "source", acknowledged: true },
    ]);
    expect(p.datasets.map((d) => [d.id, d.status])).toEqual([["d01", "blocked"], ["d02", "changed"]]);
    expect(p.buildState).toEqual({ enabled: false, blocking: 1, running: false, phase: "idle", phases: ["idle"], accounts: [] });
    expect(p.output).toEqual({ name: null, kind: "app", dir: null, datasets: 2 });
    expect(p.selected).toBe("d01");
    expect(p.connected).toBe(true);
  });

  it("keeps the states a data set went through", async () => {
    const { port, target } = page();
    port.connect();
    const states = ["queued", "queued", "probing", "configurable", "configurable", "ready"] as const;
    for (const status of states) {
      port.receive("bld_state", statePayload({ names: ["PBMC"], datasets: [{ id: "d01", name: "PBMC", status, detail: null }] }));
    }
    await flush();
    expect(probeOf(target).datasets[0]?.statusHistory).toEqual(["queued", "probing", "configurable", "ready"]);
  });

  it("has the notice, the jobs and the faults", async () => {
    const { port, target } = page();
    port.connect();
    port.receive("bld_state", statePayload({ reply: { rid: 2, ok: false, error: "refused" } }));
    port.receive("bld_jobs", { jobs: [{ id: "k", step: "ingest", dataset: "d01", state: "running", cached: false, progress: 0.5, phase: null, error: null }] });
    port.receive("bld_state", 7);
    await flush();
    const p = probeOf(target);
    expect(p.notice).toBe("refused");
    expect(p.jobs).toHaveLength(1);
    expect(p.errors).toHaveLength(1);
  });
});

describe("the recipe, in edits", () => {
  it("addresses a data set by its id", () => {
    expect(datasetPath("d03", "meta", "main_group")).toEqual(["datasets", "d03", "meta", "main_group"]);
    expect(editDatasetName("d01", "x")).toEqual({ path: ["datasets", "d01", "name"], value: "x" });
    expect(editOutput("kind", "datasets")).toEqual({ path: ["output", "kind"], value: "datasets" });
    expect(removeDataset("d02")).toEqual({ path: ["datasets", "d02"], value: null });
  });

  it("says where a source is, in words", () => {
    const identity = { bytes: 1, mtime: "t", file_id: null };
    expect(sourceText({ kind: "file", path: "C:\\data\\pbmc.rds", format: "seurat_rds", identity })).toEqual({ kind: "File", name: "pbmc.rds", path: "C:\\data\\pbmc.rds" });
    expect(sourceText({ kind: "upload", path: "sources/a.h5ad", format: "h5ad", identity })).toMatchObject({ kind: "Upload", name: "a.h5ad" });
    expect(sourceText({ kind: "example", id: "pbmc" })).toEqual({ kind: "Example", name: "pbmc", path: null });
    expect(sourceText({ kind: "object", id: "obj", format: "seurat" })).toMatchObject({ kind: "Object in memory" });
  });

  it("summarises the output from the recipe", () => {
    const port = new FakeBuilderPort();
    port.up = true;
    const model = new BuilderModel(createBuilderBridge(port));
    port.receive("bld_state", statePayload({ output: { name: "out", dir: "D:/out", kind: "datasets" } }));
    const recipe = model.state.value?.recipe;
    expect(recipe && outputOf(recipe)).toMatchObject({ name: "out", kind: "datasets", dir: "D:/out", datasets: 2 });
  });
});

describe("the problems", () => {
  const list = [
    issue({ code: "BI-C07", level: "warning", dataset: "d01" }),
    issue({ code: "BI-S02", dataset: "d02" }),
    issue({ code: "BI-S08", dataset: "d01", field: "name" }),
    issue({ code: "BI-S09", dataset: null, field: "datasets" }),
  ];
  const ids = ["d01", "d02"];

  it("are sorted: blocking first, then the output, then the data sets in the bar's order", () => {
    expect(orderIssues(list, ids).map((i) => i.code)).toEqual(["BI-S09", "BI-S08", "BI-S02", "BI-C07"]);
    expect(firstBlocking(list, ids)?.code).toBe("BI-S09");
    expect(firstBlocking([list[0] as never], ids)).toBeNull();
  });

  it("belong to a data set or to the output", () => {
    expect(issuesOf(list, "d01").map((i) => i.code)).toEqual(["BI-C07", "BI-S08"]);
    expect(issuesOf(list, null).map((i) => i.code)).toEqual(["BI-S09"]);
  });

  it("name their field in words and give the place it is on the page", () => {
    expect(fieldLabel("meta.main_group")).toBe("Meta, main group");
    expect(fieldLabel("")).toBe("");
    expect(fieldSelector(issue({ field: "meta.main_group" }))).toBe('[data-field="meta.main_group"]');
  });
});

describe("the tasks", () => {
  const job = (over: Record<string, unknown> = {}) => ({ id: "k", step: "ingest", dataset: "d01", state: "running" as const, cached: false, progress: null, phase: null, error: null, ...over });

  it("are named for the page", () => {
    expect(stepLabel("ingest")).toBe("Reading the content");
    expect(stepLabel("groupstats:cell_type")).toBe("Statistics of cell_type");
    expect(stepLabel("analysis:marker_genes")).toBe("Analysis: marker genes");
    expect(stepLabel("something")).toBe("something");
  });

  it("are counted for one data set, the first running one telling how far", () => {
    const jobs = [job({ progress: 0.4, phase: "reading" }), job({ id: "b", step: "expression", state: "queued" }), job({ id: "c", dataset: "d02" }), job({ id: "d", state: "failed" })];
    expect(jobsOf(jobs, "d01").map((j) => j.id)).toEqual(["k", "b", "d"]);
    expect(progressOf(jobs, "d01")).toEqual({ running: 1, queued: 1, failed: 1, fraction: 0.4, text: "reading" });
    expect(progressOf(jobs, "d03")).toEqual({ running: 0, queued: 0, failed: 0, fraction: null, text: null });
  });

  it("make the line of the status bar", () => {
    expect(backgroundText([])).toBeNull();
    expect(backgroundText([job({ state: "queued" }), job({ state: "queued" })])).toBe("2 waiting");
    expect(backgroundText([job({ progress: 0.634 })])).toBe("Reading the content 63%");
    expect(backgroundText([job(), job({ state: "queued" })])).toBe("Reading the content (+1 more)");
    expect(backgroundText([job({ state: "done" })])).toBeNull();
  });
});

describe("the eight states", () => {
  it("each have a label, a mark and a tone, and no two share a label or a mark", () => {
    expect(new Set(DATASET_STATUSES.map((s) => STATUS_LABEL[s])).size).toBe(8);
    expect(new Set(DATASET_STATUSES.map((s) => STATUS_MARK[s])).size).toBe(8);
    for (const s of DATASET_STATUSES) expect(STATUS_TONE[s]).toBeTruthy();
  });
});
