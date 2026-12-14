// @vitest-environment happy-dom
// B-05 and B-06: adding data sets (paths, dialogs, uploads) and stopping the
// work, as the page does them: every request is a message, and what the page
// shows is what R answers.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BridgeError, createBuilderBridge, parseJobs, parseState } from "@cnx/bridge";
import { uploadFile, UPLOAD_PIECE } from "../src/bridge/bldupload";
import { pathsOf } from "../src/builder/addmenu";
import { BuilderModel } from "../src/builder/model";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { FakeBuilderPort, issue, statePayload } from "./helpers/builder-port";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const running: Started[] = [];
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
});

function page(): { port: FakeBuilderPort; started: Started } {
  document.body.innerHTML = '<div id="bld-app"></div>';
  const port = new FakeBuilderPort();
  const started = startBuilder({ doc: document, boot: { name: "Builder" }, port });
  running.push(started);
  return { port, started };
}

/** XMLHttpRequest that keeps the request and answers as the test says. */
class FakeXhr {
  static all: FakeXhr[] = [];
  static answer: (x: FakeXhr) => { status: number; body: string } = () => ({ status: 200, body: '{"ok":true}' });
  method = "";
  url = "";
  body: Blob | null = null;
  status = 0;
  responseText = "";
  responseType = "";
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  open(method: string, url: string): void {
    this.method = method;
    this.url = url;
  }
  send(body: Blob): void {
    this.body = body;
    FakeXhr.all.push(this);
    const a = FakeXhr.answer(this);
    this.status = a.status;
    this.responseText = a.body;
    queueMicrotask(() => this.onload?.());
  }
}

beforeEach(() => {
  FakeXhr.all = [];
  FakeXhr.answer = () => ({ status: 200, body: '{"ok":true}' });
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("what R says about uploading and stopping", () => {
  it("gives the page an address to upload to, or none", () => {
    expect(parseState(statePayload()).upload).toBeNull();
    expect(parseState(statePayload({ upload: { url: "session/x/dataobj/bld_upload?w=1", max_bytes: null } })).upload).toEqual({ url: "session/x/dataobj/bld_upload?w=1", max_bytes: null });
    expect(() => parseState({ ...statePayload(), upload: { max_bytes: 1 } })).toThrow(BridgeError);
  });

  it("has a task that was asked to stop and has not yet", () => {
    const job = { id: "k", step: "ingest", dataset: "d01", state: "cancelling", cached: false, progress: 0.2, phase: null, error: null };
    expect(parseJobs({ jobs: [job] })[0]?.state).toBe("cancelling");
  });
});

describe("a file sent from the browser", () => {
  const file = (size: number, name = "a.rds") => new File([new Uint8Array(size)], name);

  it("goes in one piece when it is small, with its size on the first and `done` on the last", async () => {
    await uploadFile("u?w=1", file(100));
    expect(FakeXhr.all).toHaveLength(1);
    const q = new URL(FakeXhr.all[0]?.url ?? "", "http://x/").searchParams;
    expect(q.get("name")).toBe("a.rds");
    expect(q.get("offset")).toBe("0");
    expect(q.get("size")).toBe("100");
    expect(q.get("done")).toBe("1");
    expect(q.get("id")).toMatch(/^[0-9a-f]{24}$/);
  });

  it("goes in pieces when it is large, in order, and says how far it is after each", async () => {
    const seen: number[] = [];
    await uploadFile("u?w=1", file(UPLOAD_PIECE * 2 + 5), { onProgress: (sent) => seen.push(sent) });
    expect(FakeXhr.all).toHaveLength(3);
    const q = FakeXhr.all.map((x) => new URL(x.url, "http://x/").searchParams);
    expect(q.map((p) => p.get("offset"))).toEqual(["0", String(UPLOAD_PIECE), String(UPLOAD_PIECE * 2)]);
    expect(q.map((p) => p.get("done"))).toEqual([null, null, "1"]);
    expect(q.map((p) => p.get("size"))).toEqual([String(UPLOAD_PIECE * 2 + 5), null, null]);
    expect(new Set(q.map((p) => p.get("id"))).size).toBe(1);
    expect(seen).toEqual([UPLOAD_PIECE, UPLOAD_PIECE * 2, UPLOAD_PIECE * 2 + 5]);
  });

  it("says it is a picture when it is one, and gives back the name R kept it under", async () => {
    FakeXhr.answer = () => ({ status: 200, body: '{"ok":true,"path":"sources/he.png"}' });
    expect(await uploadFile("u?w=1", file(UPLOAD_PIECE + 5, "he.png"), { purpose: "picture" })).toBe("sources/he.png");
    expect(FakeXhr.all.map((x) => new URL(x.url, "http://x/").searchParams.get("purpose"))).toEqual(["picture", "picture"]);
    // a data set has no purpose and no path
    FakeXhr.all = [];
    FakeXhr.answer = () => ({ status: 200, body: '{"ok":true}' });
    expect(await uploadFile("u?w=1", file(10))).toBeNull();
    expect(new URL(FakeXhr.all[0]?.url ?? "", "http://x/").searchParams.has("purpose")).toBe(false);
    const port = new FakeBuilderPort();
    port.up = true;
    const bridge = createBuilderBridge(port);
    port.receive("bld_state", statePayload({ upload: { url: "u?w=1", max_bytes: null } }));
    FakeXhr.answer = () => ({ status: 200, body: '{"ok":true,"path":"sources/he.png"}' });
    expect(await bridge.upload(file(10, "he.png"), undefined, "picture")).toBe("sources/he.png");
  });

  it("stops at the piece R refuses and gives R's reason", async () => {
    FakeXhr.answer = () => ({ status: 422, body: '{"ok":false,"error":"x.txt is not in a format the Builder reads"}' });
    await expect(uploadFile("u?w=1", file(10, "x.txt"))).rejects.toThrow("x.txt is not in a format the Builder reads");
    expect(FakeXhr.all).toHaveLength(1);
  });

  it("is refused by the page when it is over the limit R gave, without sending anything", async () => {
    const port = new FakeBuilderPort();
    port.up = true;
    const bridge = createBuilderBridge(port);
    port.receive("bld_state", statePayload({ upload: { url: "u?w=1", max_bytes: 50 } }));
    await expect(bridge.upload(file(100), undefined)).rejects.toThrow(/larger than/);
    expect(FakeXhr.all).toHaveLength(0);
    await bridge.upload(file(10), undefined);
    expect(FakeXhr.all).toHaveLength(1);
  });

  it("has nowhere to go until R has given an address", async () => {
    const port = new FakeBuilderPort();
    port.up = true;
    const bridge = createBuilderBridge(port);
    await expect(bridge.upload(file(1), undefined)).rejects.toThrow(/address/);
  });
});

describe("the page adds data sets by asking R", () => {
  it("reads the paths typed, one a line, quotes off", () => {
    expect(pathsOf('"C:\\data\\a.rds"\n\n  /x/b.h5ad  \r\n')).toEqual(["C:\\data\\a.rds", "/x/b.h5ad"]);
    expect(pathsOf("   ")).toEqual([]);
  });

  it("sends the typed path as `add_sources` on Enter, and the dialogs as `pick`", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", statePayload({ upload: { url: "u?w=1", max_bytes: null } }));
    await flush();
    const input = document.querySelector<HTMLInputElement>('[data-field="add.path"]');
    expect(input).not.toBeNull();
    await act(() => {
      input!.value = "/data/a.rds";
      input!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(() => {
      input!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(port.of("bld_action").find((m) => m.action === "add_sources")?.paths).toEqual(["/data/a.rds"]);
    await act(() => document.querySelector<HTMLButtonElement>('[data-action="add-files"]')!.click());
    await act(() => document.querySelector<HTMLButtonElement>('[data-action="add-folder"]')!.click());
    expect(port.of("bld_action").filter((m) => m.action === "pick").map((m) => m.kind)).toEqual(["dataset_files", "dataset_folder"]);
  });

  it("cannot upload when R gave no address", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", statePayload());
    await flush();
    expect(document.querySelector<HTMLButtonElement>('[data-action="upload"]')?.disabled).toBe(true);
  });

  it("tells R which data set the user looks at, once, and shows what R said even when it accepted", async () => {
    const port = new FakeBuilderPort();
    port.up = true;
    const model = new BuilderModel(createBuilderBridge(port));
    port.receive("bld_state", statePayload());
    model.choose("d02");
    model.choose("d02");
    expect(port.of("bld_action").filter((m) => m.action === "focus")).toHaveLength(1);
    port.receive("bld_state", statePayload({ reply: { rid: 2, ok: true, error: "notes.txt is not in a format the Builder reads" } }));
    expect(model.notice.value).toMatch(/notes.txt/);
    expect(model.refusals.value).toBe(0);
    port.receive("bld_state", statePayload({ reply: { rid: 3, ok: true, error: null } }));
    expect(model.notice.value).toBeNull();
    port.receive("bld_state", statePayload({ reply: { rid: 4, ok: false, error: "no" } }));
    expect(model.refusals.value).toBe(1);
  });

  it("lists a file while it is on its way and drops it when it is there or refused", async () => {
    const port = new FakeBuilderPort();
    port.up = true;
    const model = new BuilderModel(createBuilderBridge(port));
    port.receive("bld_state", statePayload({ upload: { url: "u?w=1", max_bytes: null } }));
    let release: () => void = () => undefined;
    FakeXhr.answer = () => ({ status: 200, body: '{"ok":true}' });
    const send = FakeXhr.prototype.send;
    FakeXhr.prototype.send = function (this: FakeXhr, body: Blob) {
      new Promise<void>((r) => (release = r)).then(() => send.call(this, body));
    };
    const done = model.upload([new File([new Uint8Array(10)], "a.rds")]);
    expect(model.sending.value.map((s) => s.name)).toEqual(["a.rds"]);
    release();
    await done;
    FakeXhr.prototype.send = send;
    expect(model.sending.value).toEqual([]);
    FakeXhr.answer = () => ({ status: 422, body: '{"ok":false,"error":"not a data set"}' });
    await model.upload([new File([new Uint8Array(10)], "b.txt")]);
    expect(model.sending.value).toEqual([]);
    expect(model.notice.value).toBe("not a data set");
  });
});

describe("stopping the work", () => {
  const sets = [
    { id: "d01", name: "a", status: "configurable" as const, detail: null, values: "pending" as const, columns: [], reductions: [] },
    { id: "d02", name: "b", status: "failed" as const, detail: "Reading the file was cancelled" },
  ];
  const jobs = (state: string) => ({ jobs: [{ id: "k", step: "ingest", dataset: "d01", state, cached: false, progress: 0.3, phase: null, error: null }] });

  it("shows Cancel while a data set is read and sends the id; shows Try again when it failed", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", statePayload({ names: ["a", "b"], datasets: sets }));
    port.receive("bld_jobs", jobs("running"));
    await flush();
    await act(() => document.querySelector<HTMLButtonElement>('[data-action="cancel"]')!.click());
    expect(port.of("bld_action").find((m) => m.action === "cancel")?.dataset).toBe("d01");
    expect(document.querySelector('[data-action="retry"]')).toBeNull();
    await act(() => document.querySelector<HTMLElement>('[data-dataset="d02"]')!.click());
    await act(() => document.querySelector<HTMLButtonElement>('[data-action="retry"]')!.click());
    expect(port.of("bld_action").find((m) => m.action === "retry")?.dataset).toBe("d02");
  });

  it("follows the state R reports: asked to stop is `Cancelling`, and the buttons go when nothing runs", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", statePayload({ names: ["a", "b"], datasets: sets }));
    port.receive("bld_jobs", jobs("cancelling"));
    await flush();
    expect(document.querySelector<HTMLButtonElement>('[data-action="cancel"]')?.textContent).toBe("Cancelling");
    expect(document.querySelector<HTMLButtonElement>('[data-action="cancel"]')?.disabled).toBe(true);
    port.receive("bld_state", statePayload({ names: ["a", "b"], datasets: [{ ...sets[0]!, status: "failed", detail: "Reading the content was cancelled" }, sets[1]!] }));
    port.receive("bld_jobs", { jobs: [] });
    await flush();
    expect(document.querySelector('[data-action="cancel"]')).toBeNull();
    expect(document.querySelector('[data-action="cancel-all"]')).toBeNull();
  });

  it("has a Cancel all in the status bar while there are tasks, which sends `cancel` for everything", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", statePayload());
    port.receive("bld_jobs", jobs("queued"));
    await flush();
    await act(() => document.querySelector<HTMLButtonElement>('[data-action="cancel-all"]')!.click());
    const sent = port.of("bld_action").find((m) => m.action === "cancel");
    expect(sent).toBeDefined();
    expect(sent?.dataset).toBeUndefined();
  });
});

describe("notes (B-07)", () => {
  const note = (over = {}) => issue({ code: "BI-C07", level: "warning", dataset: "d02", field: "organism", message: "the species is not recognised", fact: "unknown", ...over });

  it("counts the notes that are not acknowledged, and the count goes to the first of them", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", statePayload({ issues: [note({ dataset: "d01", code: "BI-C09", field: "meta.roles", fact: "nUMI", acknowledged: true }), note()], warnings: 1 }));
    await flush();
    expect(document.querySelector(".bld-notes")?.textContent).toBe("1 note");
    expect(document.querySelector('[data-dataset="d01"]')?.getAttribute("aria-selected")).toBe("true");
    await act(() => document.querySelector<HTMLButtonElement>(".bld-notes")!.click());
    await flush();
    expect(document.querySelector('[data-dataset="d02"]')?.getAttribute("aria-selected")).toBe("true");
    // the field has no control of its own yet: the list of notes of the data set has the focus
    expect(document.activeElement?.id).toBe("bld-issues-page");
  });

  it("says Got it with the code and the fact the note rests on, and nothing else changes", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", statePayload({ issues: [note({ dataset: "d01" })], warnings: 1 }));
    await flush();
    await act(() => document.querySelector<HTMLButtonElement>(".bld-issues button")!.click());
    const edit = port.of("bld_edit")[0];
    expect(edit?.path).toEqual(["datasets", "d01", "acknowledged"]);
    expect(edit?.value).toEqual([{ code: "BI-C07", fact: "unknown" }]);
  });

  it("has no count and no button when everything was acknowledged", async () => {
    const { port } = page();
    port.connect();
    port.receive("bld_state", statePayload({ issues: [note({ dataset: "d01", acknowledged: true })], warnings: 0 }));
    await flush();
    expect(document.querySelector(".bld-notes")).toBeNull();
    expect(document.querySelector(".bld-issues button")).toBeNull();
    expect(document.querySelector(".bld-issues li")?.getAttribute("data-acknowledged")).toBe("true");
  });
});
