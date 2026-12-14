// @vitest-environment happy-dom
// B-21: what a finished build offers (features/builder-output.md BOU-601 to
// BOU-605): open the app, show the folder, copy the path, view and copy the
// report, the details of the build.
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { FakeBuilderPort, resultOf, statePayload } from "./helpers/builder-port";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const running: Started[] = [];
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
  vi.unstubAllGlobals();
});

async function open(): Promise<FakeBuilderPort> {
  document.body.innerHTML = '<div id="bld-app"></div>';
  const port = new FakeBuilderPort();
  running.push(startBuilder({ doc: document, boot: { name: "Builder" }, port }));
  port.connect();
  port.receive("bld_state", statePayload({ output: { dir: "D:/out", name: "x" } }));
  await flush();
  return port;
}

/** R says the build is done. */
async function built(port: FakeBuilderPort, result: Record<string, unknown> = {}, reply?: unknown): Promise<void> {
  const payload = statePayload({ output: { dir: "D:/out", name: "x" }, ...(reply === undefined ? {} : { reply }) });
  (payload.build as Record<string, unknown>).phase = "done";
  (payload.build as Record<string, unknown>).result = resultOf(result);
  port.receive("bld_state", payload);
  await flush();
}

const q = <T extends Element>(sel: string): T => document.querySelector<T>(sel) as T;
const click = (sel: string) => act(() => void q<HTMLElement>(sel).click());
const last = (port: FakeBuilderPort) => port.of("bld_action").at(-1) as Record<string, unknown>;

describe("Open App", () => {
  it("is a link to the address R gives once the app answers, and the address is shown", async () => {
    const port = await open();
    await built(port, { url: null });
    expect(q(".bld-result").textContent).toContain("Starting the app");
    expect(document.querySelector('[data-action="open-app"]')).toBeNull();
    await built(port, { url: "http://127.0.0.1:8123/" });
    const a = q<HTMLAnchorElement>('[data-action="open-app"]');
    expect(a.getAttribute("href")).toBe("http://127.0.0.1:8123/");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(q('[data-field="result.url"]').textContent).toBe("http://127.0.0.1:8123/");
  });

  it("says why the app could not be started, instead of waiting for ever", async () => {
    const port = await open();
    await built(port, { url: null, app_error: "the app stopped: there is no package called 'x'" });
    expect(q('[data-field="result.app_error"]').textContent).toContain("there is no package called 'x'");
    expect(q('[data-field="result.app_error"]').getAttribute("role")).toBe("alert");
    expect(q(".bld-result").textContent).not.toContain("Starting the app");
  });

  it("is not offered when only the data sets were built", async () => {
    const port = await open();
    await built(port, { kind: "datasets", path: "D:/out/x.cnx" });
    expect(document.querySelector('[data-action="open-app"]')).toBeNull();
    expect(document.querySelector('[data-state="starting"]')).toBeNull();
    // the other actions are there
    expect(document.querySelector('[data-action="reveal"]')).not.toBeNull();
    expect(document.querySelector('[data-action="copy-path"]')).not.toBeNull();
  });
});

describe("Show folder and Copy path", () => {
  it("Show folder asks R, which opens the file manager", async () => {
    const port = await open();
    await built(port);
    await click('[data-action="reveal"]');
    expect(last(port)).toMatchObject({ action: "reveal" });
  });

  it("R's answer to a folder that could not be shown is on the page", async () => {
    const port = await open();
    await built(port);
    await click('[data-action="reveal"]');
    await built(port, {}, { rid: 5, ok: false, error: "there is no file manager to show the folder in (xdg-open)", text: null });
    expect(q(".bld-notice").textContent).toContain("there is no file manager");
  });

  it("Copy path puts the path on the clipboard and says so", async () => {
    const write = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText: write } });
    const port = await open();
    await built(port, { path: "D:/out/x" });
    await click('[data-action="copy-path"]');
    await flush();
    expect(write).toHaveBeenCalledWith("D:/out/x");
    expect(q('[data-field="result.copied"]').textContent).toBe("Path copied.");
  });

  it("Copy path says so when the browser does not allow it, instead of doing nothing", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn(async () => Promise.reject(new Error("denied"))) } });
    const port = await open();
    await built(port);
    await click('[data-action="copy-path"]');
    await flush();
    expect(q('[data-field="result.copied"]').textContent).toContain("could not be copied");
  });
});

describe("the report", () => {
  it("View report asks R and shows its text without copying it; the same button hides it", async () => {
    const write = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText: write } });
    const port = await open();
    await built(port);
    expect(document.querySelector('[data-field="result.report"]')).toBeNull();
    await click('[data-action="view-report"]');
    const asked = last(port);
    expect(asked).toMatchObject({ action: "report" });
    await built(port, {}, { rid: asked.rid, ok: true, error: null, text: '{\n  "schema_version": 1\n}\n' });
    expect(q('[data-field="result.report"]').textContent).toBe('{\n  "schema_version": 1\n}\n');
    expect(write).not.toHaveBeenCalled();
    expect(q('[data-action="view-report"]').textContent).toBe("Hide report");
    await click('[data-action="view-report"]');
    expect(document.querySelector('[data-field="result.report"]')).toBeNull();
    // hiding it asks R for nothing
    expect(port.of("bld_action").filter((m) => m.action === "report")).toHaveLength(1);
  });

  it("Copy report copies what R answers and does not show it", async () => {
    const write = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText: write } });
    const port = await open();
    await built(port);
    await click('[data-action="copy-report"]');
    const asked = last(port);
    await built(port, {}, { rid: asked.rid, ok: true, error: null, text: '{"a":1}' });
    expect(write).toHaveBeenCalledWith('{"a":1}');
    expect(document.querySelector('[data-field="result.report"]')).toBeNull();
    expect(q('[data-field="result.copied"]').textContent).toBe("Report copied.");
  });

  it("a view and a copy asked one after the other each get their own answer", async () => {
    const write = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText: write } });
    const port = await open();
    await built(port);
    await click('[data-action="view-report"]');
    const view = last(port);
    await click('[data-action="copy-report"]');
    const copy = last(port);
    expect(view.rid).not.toBe(copy.rid);
    await built(port, {}, { rid: copy.rid, ok: true, error: null, text: "COPY" });
    await built(port, {}, { rid: view.rid, ok: true, error: null, text: "VIEW" });
    expect(write).toHaveBeenCalledWith("COPY");
    expect(write).not.toHaveBeenCalledWith("VIEW");
    expect(q('[data-field="result.report"]').textContent).toBe("VIEW");
  });

  it("is gone when the next build starts: a report belongs to the build that made it", async () => {
    const port = await open();
    await built(port);
    await click('[data-action="view-report"]');
    await built(port, {}, { rid: last(port).rid, ok: true, error: null, text: "OLD" });
    expect(q('[data-field="result.report"]').textContent).toBe("OLD");
    port.receive("bld_state", statePayload({ running: true, enabled: false, output: { dir: "D:/out", name: "x" } }));
    await flush();
    expect(document.querySelector('[data-field="result.report"]')).toBeNull();
    await built(port);
    expect(document.querySelector('[data-field="result.report"]')).toBeNull();
    expect(q('[data-action="view-report"]').textContent).toBe("View report");
  });

  it("R's refusal when there is no report yet is shown and nothing is", async () => {
    const port = await open();
    await built(port);
    await click('[data-action="view-report"]');
    await built(port, {}, { rid: last(port).rid, ok: false, error: "nothing has been built", text: null });
    expect(q(".bld-notice").textContent).toBe("nothing has been built");
    expect(document.querySelector('[data-field="result.report"]')).toBeNull();
  });
});

describe("the details of the build", () => {
  it("lists the warnings of the report, with which were acknowledged, and the files of the output", async () => {
    const port = await open();
    await built(port, {
      notes: [
        { code: "BI-W01", dataset: "d01", message: "the species could not be told", acknowledged: false },
        { code: "BI-W02", dataset: null, message: "no cells were left out", acknowledged: true },
      ],
      files: ["app.R", "config.json", "datasets/PBMC.cnx"],
    });
    const details = q<HTMLDetailsElement>('[data-field="result.details"]');
    // a warning nobody acknowledged is not hidden
    expect(details.open).toBe(true);
    const notes = [...details.querySelectorAll('[data-field="result.notes"] li')];
    expect(notes.map((n) => n.textContent)).toEqual(["the species could not be told", "no cells were left out (acknowledged)"]);
    expect(notes.map((n) => n.getAttribute("data-acknowledged"))).toEqual(["false", "true"]);
    expect([...details.querySelectorAll('[data-field="result.files"] li')].map((n) => n.textContent)).toEqual(["app.R", "config.json", "datasets/PBMC.cnx"]);
  });

  it("is closed when everything was acknowledged, and absent when there is nothing to say", async () => {
    const port = await open();
    await built(port, { notes: [{ code: "BI-W02", dataset: null, message: "m", acknowledged: true }], files: [] });
    expect(q<HTMLDetailsElement>('[data-field="result.details"]').open).toBe(false);
    await built(port, { notes: [], files: [] });
    expect(document.querySelector('[data-field="result.details"]')).toBeNull();
  });
});
