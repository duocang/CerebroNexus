// B-03: the Builder's messages (spec 6.12.1) against a fake Shiny.
import { describe, expect, it } from "vitest";
import { BridgeError, createBuilderBridge, DATASET_STATUSES, installBuilderProbe, parseJobs, parseState } from "@cnx/bridge";
import type { BldJob, BldState } from "@cnx/bridge";
import { FakeBuilderPort, issue, statePayload } from "./helpers/builder-port";

describe("bld_state", () => {
  it("is read into the recipe, the problems, the data sets and the build", () => {
    const s = parseState(
      statePayload({
        version: 4,
        issues: [issue(), issue({ code: "BI-S06", level: "warning", dataset: null, field: "output.name", acknowledged: true })],
        datasets: [{ id: "d01", name: "PBMC", status: "blocked", detail: "the file does not exist" }],
        names: ["PBMC"],
        warnings: 0,
      }),
    );
    expect(s.version).toBe(4);
    expect(s.recipe.datasets.map((d) => d.name)).toEqual(["PBMC"]);
    expect(s.json).toContain('"recipe":1');
    expect(s.issues[0]).toMatchObject({ code: "BI-S02", level: "blocking", dataset: "d01" });
    expect(s.issues[1]?.dataset).toBeNull();
    expect(s.datasets[0]).toEqual({ id: "d01", name: "PBMC", status: "blocked", detail: "the file does not exist", values: "ready", columns: null, reductions: null, assays: null, detected: null, pictures: [], preview: null, preview_error: null, meta: null, content: null, attached: null, files: [] });
    expect(s.build).toEqual({ enabled: false, blocking: 1, warnings: 0, running: false, phase: "idle", error: null, accounts: [], result: null });
    expect(s.reply).toBeNull();
  });

  it("carries the answer to a request", () => {
    expect(parseState(statePayload({ reply: { rid: 3, ok: false, error: "no" } })).reply).toEqual({ rid: 3, ok: false, error: "no", text: null });
    expect(parseState(statePayload({ reply: { rid: null, ok: true, error: null } })).reply).toEqual({ rid: null, ok: true, error: null, text: null });
  });

  it("knows the eight states, and refuses a ninth", () => {
    expect(DATASET_STATUSES).toHaveLength(8);
    for (const status of DATASET_STATUSES) {
      const s = parseState(statePayload({ datasets: [{ id: "d01", name: "a", status, detail: null }], names: ["a"] }));
      expect(s.datasets[0]?.status).toBe(status);
    }
    expect(() => parseState(statePayload({ datasets: [{ id: "d01", name: "a", status: "sleeping" as never, detail: null }], names: ["a"] }))).toThrow(BridgeError);
  });

  it("carries what the head says, and whether the values are written", () => {
    const columns = [{ name: "cell_type", type: "character" }];
    const reductions = [{ name: "umap", dims: 2 }];
    const s = parseState(statePayload({ names: ["a"], datasets: [{ id: "d01", name: "a", status: "configurable", detail: null, values: "pending", columns, reductions }] }));
    expect(s.datasets[0]).toMatchObject({ values: "pending", columns, reductions });
    expect(() => parseState(statePayload({ names: ["a"], datasets: [{ id: "d01", name: "a", status: "configurable", detail: null, values: "soon" as never }] }))).toThrow(BridgeError);
    expect(() => parseState(statePayload({ names: ["a"], datasets: [{ id: "d01", name: "a", status: "configurable", detail: null, columns: [{ name: "x" }] as never }] }))).toThrow(BridgeError);
  });

  it("refuses a data set without values: R says them for every data set in every state", () => {
    const payload = statePayload({ names: ["a", "b"] });
    delete (payload.datasets as Array<Record<string, unknown>>)[1]!.values;
    expect(() => parseState(payload)).toThrow(BridgeError);
    expect(() => parseState(payload)).toThrow("bld_state.datasets[1].values is missing or of the wrong kind");
    // a message that arrives like that is a fault of the protocol, not a state
    const port = new FakeBuilderPort();
    const bridge = createBuilderBridge(port);
    const seen: string[] = [];
    let states = 0;
    bridge.onFault((m) => seen.push(m));
    bridge.onState(() => states++);
    port.receive("bld_state", payload);
    expect(states).toBe(0);
    expect(seen).toEqual(["bld_state.datasets[1].values is missing or of the wrong kind"]);
  });

  it("carries the pictures of a data set, with every field of each, and refuses what is missing", () => {
    const rgb = { section: "A", label: "HE", width: 4000, height: 3000, bytes: 123456, kind: "rgb", error: null };
    const tiled = { section: "A", label: "IF", width: 90000, height: 50000, bytes: 9e9, kind: "tiled", error: null };
    const bad = { section: "A", label: "old", width: null, height: null, bytes: null, kind: null, error: "old.png is cut short" };
    const s = parseState(statePayload({ names: ["a"], datasets: [{ id: "d01", name: "a", status: "ready", detail: null, pictures: [rgb, tiled, bad] as never }] }));
    expect(s.datasets[0]?.pictures).toEqual([rgb, tiled, bad]);
    expect(parseState(statePayload({ names: ["a"] })).datasets[0]?.pictures).toEqual([]);
    // R writes `pictures` for every data set in every state, and every field of each picture
    const payload = statePayload({ names: ["a", "b"] });
    delete (payload.datasets as Array<Record<string, unknown>>)[1]!.pictures;
    expect(() => parseState(payload)).toThrow("bld_state.datasets[1].pictures is missing or not a list");
    const without = (key: string) => {
      const p = { ...rgb } as Record<string, unknown>;
      delete p[key];
      return statePayload({ names: ["a"], datasets: [{ id: "d01", name: "a", status: "ready", detail: null, pictures: [p] as never }] });
    };
    for (const key of ["section", "label", "width", "height", "bytes", "kind", "error"]) expect(() => parseState(without(key)), key).toThrow(BridgeError);
    expect(() => parseState(statePayload({ names: ["a"], datasets: [{ id: "d01", name: "a", status: "ready", detail: null, pictures: [{ ...rgb, kind: "svg" }] as never }] }))).toThrow(/kind is svg/);
    expect(() => parseState(statePayload({ names: ["a"], datasets: [{ id: "d01", name: "a", status: "ready", detail: null, pictures: [{ ...rgb, width: "wide" }] as never }] }))).toThrow(BridgeError);
    // a state that does not fit is a fault, the page keeps the last one
    const port = new FakeBuilderPort();
    const bridge = createBuilderBridge(port);
    const seen: string[] = [];
    bridge.onFault((m) => seen.push(m));
    port.receive("bld_state", payload);
    expect(seen).toEqual(["bld_state.datasets[1].pictures is missing or not a list"]);
  });

  it("refuses what does not fit the protocol", () => {
    const good = statePayload();
    const without = (key: string) => {
      const p = { ...good };
      delete p[key];
      return p;
    };
    for (const key of ["version", "recipe", "issues", "datasets", "build"]) expect(() => parseState(without(key)), key).toThrow(BridgeError);
    expect(() => parseState(null)).toThrow(BridgeError);
    expect(() => parseState([])).toThrow(BridgeError);
    expect(() => parseState({ ...good, recipe: "not json" })).toThrow(/not JSON/);
    expect(() => parseState({ ...good, recipe: '{"recipe": 2, "datasets": []}' })).toThrow(/not a recipe/);
    expect(() => parseState({ ...good, issues: [{ ...issue(), level: "fatal" }] })).toThrow(/level/);
    expect(() => parseState({ ...good, build: { enabled: "yes", blocking: 0, warnings: 0, running: false } })).toThrow(/enabled/);
  });
});

describe("bld_jobs", () => {
  const job = { id: "k1", step: "ingest", dataset: "d01", state: "running", cached: false, progress: 0.4, phase: "reading", error: null };

  it("is read into a list of jobs", () => {
    const jobs = parseJobs({ jobs: [job, { ...job, id: "k2", dataset: null, state: "queued", progress: null, phase: null }] });
    expect(jobs).toHaveLength(2);
    expect(jobs[0]).toMatchObject({ id: "k1", state: "running", progress: 0.4, phase: "reading" });
    expect(jobs[1]).toMatchObject({ dataset: null, progress: null, phase: null });
  });

  it("keeps progress between 0 and 1", () => {
    expect(parseJobs({ jobs: [{ ...job, progress: 1.7 }] })[0]?.progress).toBe(1);
    expect(parseJobs({ jobs: [{ ...job, progress: -1 }] })[0]?.progress).toBe(0);
  });

  it("refuses what does not fit", () => {
    expect(() => parseJobs({})).toThrow(BridgeError);
    expect(() => parseJobs({ jobs: [{ ...job, state: "paused" }] })).toThrow(/state/);
    expect(() => parseJobs({ jobs: [{ ...job, cached: "no" }] })).toThrow(/cached/);
  });
});

describe("the bridge", () => {
  it("asks R for the state when the connection comes up, and again when it comes back", () => {
    const port = new FakeBuilderPort();
    createBuilderBridge(port);
    expect(port.sent).toEqual([]);
    port.connect();
    expect(port.of("bld_action")).toEqual([{ rid: 1, action: "sync" }]);
    port.disconnect();
    port.connect();
    expect(port.of("bld_action").map((m) => m.action)).toEqual(["sync", "sync"]);
  });

  it("asks at once when the connection is already up", () => {
    const port = new FakeBuilderPort();
    port.up = true;
    createBuilderBridge(port);
    expect(port.of("bld_action")).toHaveLength(1);
  });

  it("sends an edit as JSON text with a number, and a removal as null", () => {
    const port = new FakeBuilderPort();
    const bridge = createBuilderBridge(port);
    port.connect();
    const a = bridge.edit(["datasets", "d01", "name"], "PBMC 3k");
    const b = bridge.edit(["datasets", "d01", "organism"], undefined);
    const c = bridge.edit(["datasets", "d01", "meta", "groups"], ["a", "b"]);
    expect([a, b, c]).toEqual([2, 3, 4]);
    expect(port.of("bld_edit")).toEqual([
      { rid: 2, path: ["datasets", "d01", "name"], value: "PBMC 3k" },
      { rid: 3, path: ["datasets", "d01", "organism"], value: null },
      { rid: 4, path: ["datasets", "d01", "meta", "groups"], value: ["a", "b"] },
    ]);
    // the raw value Shiny gets is a string
    const raw: unknown[] = [];
    port.send = (name, value) => raw.push([name, typeof value]);
    bridge.edit(["name"], "x");
    expect(raw).toEqual([["bld_edit", "string"]]);
  });

  it("sends an action with its keys", () => {
    const port = new FakeBuilderPort();
    const bridge = createBuilderBridge(port);
    port.connect();
    bridge.action("recheck_sources");
    bridge.action("cancel", { job: "k1" });
    expect(port.of("bld_action").slice(1)).toEqual([
      { rid: 2, action: "recheck_sources" },
      { rid: 3, action: "cancel", job: "k1" },
    ]);
  });

  it("does not send while the connection is down", () => {
    const port = new FakeBuilderPort();
    const bridge = createBuilderBridge(port);
    expect(() => bridge.edit(["name"], "x")).toThrow(/not connected/);
    port.connect();
    port.disconnect();
    expect(bridge.connected()).toBe(false);
    expect(() => bridge.action("sync")).toThrow(BridgeError);
    expect(port.of("bld_edit")).toEqual([]);
  });

  it("hands on the states and jobs R sends, and reports what does not fit instead of throwing", () => {
    const port = new FakeBuilderPort();
    const bridge = createBuilderBridge(port);
    const states: BldState[] = [];
    const jobs: BldJob[][] = [];
    const faults: string[] = [];
    bridge.onState((s) => states.push(s));
    bridge.onJobs((j) => jobs.push(j));
    bridge.onFault((m) => faults.push(m));
    port.receive("bld_state", statePayload({ version: 1 }));
    port.receive("bld_state", { nonsense: true });
    port.receive("bld_jobs", { jobs: [] });
    port.receive("bld_jobs", 5);
    expect(states.map((s) => s.version)).toEqual([1]);
    expect(jobs).toEqual([[]]);
    expect(faults).toHaveLength(2);
  });

  it("says when the connection goes up and down", () => {
    const port = new FakeBuilderPort();
    const bridge = createBuilderBridge(port);
    const seen: boolean[] = [];
    bridge.onConnection((up) => seen.push(up));
    port.connect();
    port.disconnect();
    expect(seen).toEqual([true, false]);
  });

  it("stops listening when it is closed", () => {
    const port = new FakeBuilderPort();
    const bridge = createBuilderBridge(port);
    const states: BldState[] = [];
    bridge.onState((s) => states.push(s));
    bridge.close();
    port.receive("bld_state", statePayload());
    expect(states).toEqual([]);
    port.connect();
    expect(() => bridge.edit(["name"], "x")).toThrow(/closed/);
  });
});

describe("the probe", () => {
  const source = () => {
    const calls = { n: 0 };
    return {
      calls,
      src: {
        recipe: () => ({ version: ++calls.n, json: "{}" }),
        problems: () => [],
        datasets: () => [{ id: "d01", name: "a", status: "ready" as const, values: "ready" as const, columns: null, reductions: null, pictures: [], statusHistory: ["queued" as const, "ready" as const] }],
        jobs: () => [],
        buildState: () => ({ enabled: true, blocking: 0, running: false, phase: "idle", phases: ["idle"], accounts: [] }),
        output: () => null,
        preview: () => null,
        selected: () => "d01",
        notice: () => null,
        connected: () => true,
        errors: () => [],
      },
    };
  };

  it("is on the target, fixed, and answers anew at every read", () => {
    const target: Record<string, unknown> = {};
    const { src } = source();
    const probe = installBuilderProbe(src, target);
    const seen = target.__bldProbe as typeof probe;
    expect(seen).toBe(probe);
    expect(seen.recipe?.version).toBe(1);
    expect(seen.recipe?.version).toBe(2);
    expect(seen.datasets[0]?.statusHistory).toEqual(["queued", "ready"]);
    expect(Object.isFrozen(seen)).toBe(true);
    expect(() => {
      target.__bldProbe = 1;
    }).toThrow();
    expect(() => installBuilderProbe(src, target)).toThrow(/already installed/);
  });

  it("hands out copies", () => {
    const target = {};
    const { src } = source();
    const probe = installBuilderProbe(src, target);
    probe.datasets[0]?.statusHistory.push("failed");
    expect(probe.datasets[0]?.statusHistory).toEqual(["queued", "ready"]);
  });
});
