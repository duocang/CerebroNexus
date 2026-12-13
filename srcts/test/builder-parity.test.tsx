// @vitest-environment happy-dom
// FP-08: what the old Builder did and the page lacked: the connection settings,
// the copy of the report, the reason a preview could not be made, the data sets
// that could not be read counted as problems, and the sections as a preview.
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseState } from "@cnx/bridge";
import type { Store } from "@cnx/store";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { FakeBuilderPort, issue, statePayload } from "./helpers/builder-port";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const running: Started[] = [];
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
  vi.unstubAllGlobals();
});

async function open(over: Parameters<typeof statePayload>[0] = {}, store?: Store): Promise<FakeBuilderPort> {
  document.body.innerHTML = '<div id="bld-app"></div>';
  const port = new FakeBuilderPort();
  running.push(startBuilder({ doc: document, boot: { name: "Builder" }, port, ...(store === undefined ? {} : { store }) }));
  port.connect();
  port.receive("bld_state", statePayload(over));
  await flush();
  return port;
}
const q = <T extends Element>(sel: string): T => document.querySelector<T>(sel) as T;
const type = async (el: HTMLInputElement, value: string) => {
  await act(() => {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(() => void el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
};

describe("the connection settings", () => {
  it("are host and port, edits of `output.host` and `output.port`, for an app only", async () => {
    const port = await open({ output: { kind: "app", host: "0.0.0.0", port: 4000 } });
    expect(q<HTMLInputElement>('[data-field="output.host"]').value).toBe("0.0.0.0");
    expect(q<HTMLInputElement>('[data-field="output.port"]').value).toBe("4000");
    await type(q<HTMLInputElement>('[data-field="output.host"]'), " localhost ");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["output", "host"], value: "localhost" });
    await type(q<HTMLInputElement>('[data-field="output.port"]'), "");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["output", "port"], value: null });
    await type(q<HTMLInputElement>('[data-field="output.port"]'), "8080");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["output", "port"], value: 8080 });
    // a port out of range is R's to refuse (the recipe schema), and its words come back as the notice
    await type(q<HTMLInputElement>('[data-field="output.port"]'), "70000");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["output", "port"], value: 70000 });
    port.receive("bld_state", statePayload({ output: { kind: "app", port: 8080 }, reply: { rid: 5, ok: false, error: "the port must be between 1 and 65535" } }));
    await flush();
    expect(q(".bld-notice").textContent).toBe("the port must be between 1 and 65535");
  });

  it("are not offered for a folder of files", async () => {
    await open({ output: { kind: "datasets" } });
    expect(document.querySelector('[data-field="output.host"]')).toBeNull();
    expect(document.querySelector('[data-field="output.max_upload_mb"]')).toBeNull();
  });

  it("give the largest upload only while visitors may upload", async () => {
    const port = await open({ output: { kind: "app", upload_ui: false } });
    expect(document.querySelector('[data-field="output.max_upload_mb"]')).toBeNull();
    port.receive("bld_state", statePayload({ output: { kind: "app", upload_ui: true, max_upload_mb: 500 } }));
    await flush();
    const box = q<HTMLInputElement>('[data-field="output.max_upload_mb"]');
    expect(box.value).toBe("500");
    await type(box, "1200");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["output", "max_upload_mb"], value: 1200 });
    await type(box, "0");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["output", "max_upload_mb"], value: 0 });
  });
});

describe("the copy of the report", () => {
  const done = (port: FakeBuilderPort, reply?: unknown) => {
    const payload = statePayload({ output: { dir: "D:/out", name: "x" }, ...(reply === undefined ? {} : { reply }) });
    (payload.build as Record<string, unknown>).phase = "done";
    (payload.build as Record<string, unknown>).result = { path: "D:/out/x", kind: "app", datasets: 2, url: null };
    port.receive("bld_state", payload);
  };

  it("asks R for the report, and puts what R answers on the clipboard", async () => {
    const write = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText: write } });
    const port = await open();
    done(port);
    await flush();
    await act(() => void q<HTMLButtonElement>('[data-action="copy-report"]').click());
    expect(port.of("bld_action").at(-1)).toMatchObject({ action: "report" });
    expect(write).not.toHaveBeenCalled();
    done(port, { rid: 9, ok: true, error: null, text: '{"steps":[]}' });
    await flush();
    expect(write).toHaveBeenCalledWith('{"steps":[]}');
    expect(q('[data-field="result.copied"]').textContent).toBe("Report copied.");
  });

  it("says so when the browser does not allow the copy", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn(async () => Promise.reject(new Error("denied"))) } });
    const port = await open();
    done(port);
    await flush();
    await act(() => void q<HTMLButtonElement>('[data-action="copy-report"]').click());
    done(port, { rid: 9, ok: true, error: null, text: "{}" });
    await flush();
    await flush();
    expect(q('[data-field="result.copied"]').textContent).toContain("could not be copied");
  });

  it("shows R's refusal when there is no report yet, and copies nothing", async () => {
    const write = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText: write } });
    const port = await open();
    done(port);
    await flush();
    await act(() => void q<HTMLButtonElement>('[data-action="copy-report"]').click());
    done(port, { rid: 9, ok: false, error: "nothing has been built", text: null });
    await flush();
    expect(write).not.toHaveBeenCalled();
    expect(q(".bld-notice").textContent).toBe("nothing has been built");
  });
});

describe("a data set that could not be read", () => {
  it("is a problem in the list, and the status bar counts it", async () => {
    await open({
      datasets: [
        { id: "d01", name: "PBMC", status: "failed", detail: "the file is damaged", preview: null },
        { id: "d02", name: "Brain", status: "ready", detail: null },
      ],
      issues: [issue({ code: "BI-S11", field: "source", message: "the file is damaged", fact: "failed" })],
    });
    expect(q(".bld-problems").textContent).toBe("1 item needs attention");
    expect(document.body.textContent).not.toContain("Nothing needs attention");
  });

  it("says 'Nothing needs attention' when no data set fails", async () => {
    await open();
    expect(document.body.textContent).toContain("Nothing needs attention");
  });
});

describe("a preview that could not be made", () => {
  it("shows the reason R gives on the page of the data set", async () => {
    await open({ datasets: [{ id: "d01", name: "PBMC", status: "ready", detail: null, preview: null, preview_error: "the groups of d01 could not be assembled" }, { id: "d02", name: "Brain", status: "ready", detail: null }] });
    expect(q('[data-field="preview.error"]').textContent).toContain("the groups of d01 could not be assembled");
  });

  it("shows nothing when the preview was made", async () => {
    await open();
    expect(document.querySelector('[data-field="preview.error"]')).toBeNull();
  });

  it("is read from the state as a text or nothing", () => {
    const s = parseState(statePayload({ datasets: [{ id: "d01", name: "PBMC", status: "ready", detail: null, preview_error: "no room" }, { id: "d02", name: "Brain", status: "ready", detail: null }] }));
    expect(s.datasets.map((d) => d.preview_error)).toEqual(["no room", null]);
  });
});

describe("the sections as a preview", () => {
  const preview = (sections: number) => ({ base_url: "bld-preview-abc/d01-1234.cnx", fingerprint: "k1", cells: 80, sections });
  const store = { get: vi.fn(), stats: vi.fn(), clear: vi.fn(), close: vi.fn() } as unknown as Store;
  const set = (sections: number) => ({ datasets: [{ id: "d01", name: "PBMC", status: "ready" as const, detail: null, preview: preview(sections) }, { id: "d02", name: "Brain", status: "ready" as const, detail: null }] });

  it("is offered next to the projection only for a data set that has sections", async () => {
    await open(set(0), store);
    expect(document.querySelector('[data-action="preview-view-spatial"]')).toBeNull();
    await open(set(3), store);
    expect(q('[data-action="preview-view-projection"]').getAttribute("aria-pressed")).toBe("true");
    expect(q('[data-action="preview-view-spatial"]').getAttribute("aria-pressed")).toBe("false");
  });

  it("is drawn by the page of the sections when asked for, and the projection comes back", async () => {
    await open(set(3), store);
    expect(q(".bld-preview").getAttribute("aria-label")).toBe("Preview");
    await act(() => void q<HTMLButtonElement>('[data-action="preview-view-spatial"]').click());
    expect(q(".bld-preview").getAttribute("aria-label")).toBe("Preview of the sections");
    await act(() => void q<HTMLButtonElement>('[data-action="preview-view-projection"]').click());
    expect(q(".bld-preview").getAttribute("aria-label")).toBe("Preview");
  });

  it("is read from the state as a count, and a state without it is refused", () => {
    expect(parseState(statePayload(set(3))).datasets[0]?.preview?.sections).toBe(3);
    const bad = statePayload(set(3));
    delete ((bad.datasets as Array<Record<string, unknown>>)[0]?.preview as Record<string, unknown>).sections;
    expect(() => parseState(bad)).toThrow(/sections/);
  });
});
