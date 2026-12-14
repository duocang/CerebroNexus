// @vitest-environment happy-dom
// B-20: the page of a public demonstration (builder-trust.md D1, D2, D5, D8):
// the examples are all there is to add, nothing of the server is shown or
// asked for, the result is downloaded, and the page tells R that it is used.
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { parseState } from "@cnx/bridge";
import { ACTIVITY_EVERY_MS } from "../src/builder/model";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { FakeBuilderPort, resultOf, statePayload } from "./helpers/builder-port";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const running: Started[] = [];
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
});

const EXAMPLES = [
  { id: "pbmc_seurat", label: "PBMC (Seurat)", detail: "A small PBMC data set." },
  { id: "visium_breast_cancer", label: "Visium breast cancer", detail: "Downloaded on first use." },
];

type Over = Parameters<typeof statePayload>[0];

async function open(over: Over = {}, demo = true): Promise<{ port: FakeBuilderPort; started: Started }> {
  document.body.innerHTML = '<div id="bld-app"></div>';
  const port = new FakeBuilderPort();
  const started = startBuilder({ doc: document, boot: { name: "Builder" }, port });
  running.push(started);
  port.connect();
  port.receive("bld_state", statePayload({ examples: EXAMPLES, demo: demo ? { closed: null } : null, ...over }));
  await flush();
  return { port, started };
}

const q = <T extends Element>(sel: string): T => document.querySelector<T>(sel) as T;
const none = (sel: string) => expect(document.querySelector(sel), sel).toBeNull();

describe("the demonstration's page", () => {
  it("adds the bundled examples and nothing else: no file, folder, upload or typed path", async () => {
    const { port } = await open();
    expect(q('[data-field="demo.note"]').textContent).toContain("bundled examples only");
    for (const sel of ['[data-action="add-files"]', '[data-action="add-folder"]', '[data-action="upload"]', '[data-field="add.path"]', '[data-field="upload.files"]']) none(sel);
    const buttons = [...document.querySelectorAll<HTMLButtonElement>("[data-example]")];
    expect(buttons.map((b) => b.dataset.example)).toEqual(["pbmc_seurat", "visium_breast_cancer"]);
    expect(buttons.map((b) => b.title)).toEqual(["A small PBMC data set.", "Downloaded on first use."]);
    // the list is open: it is all there is
    expect(q<HTMLDetailsElement>('[data-field="examples"]').open).toBe(true);
    await act(() => void buttons[1]!.click());
    expect(port.of("bld_action").at(-1)).toMatchObject({ action: "add_example", id: "visium_breast_cancer" });
  });

  it("shows no Project, no folder of the server and no connection settings", async () => {
    await open({ output: { kind: "app" } });
    none('[data-field="project"]');
    none('[data-action="pick-folder"]');
    none('[data-field="output.dir"]');
    none('[data-field="output.connection"]');
    none('[data-field="output.host"]');
    // what a visitor does choose is there
    expect(document.querySelector('[data-field="output.name"]')).not.toBeNull();
    expect(document.querySelector('[data-field="output.welcome"]')).not.toBeNull();
  });

  it("gives the result as a download, with no app to open, no folder to show and no path to copy", async () => {
    const { port } = await open();
    const payload = statePayload({ examples: EXAMPLES, demo: { closed: null }, download: { url: "session/x/dataobj/bld_download?w=&nonce=1", name: "mine.zip" } });
    (payload.build as Record<string, unknown>).phase = "done";
    (payload.build as Record<string, unknown>).result = resultOf({ path: "mine", datasets: 1 });
    port.receive("bld_state", payload);
    await flush();
    const a = q<HTMLAnchorElement>('[data-action="download"]');
    expect(a.textContent).toBe("Download App (.zip)");
    expect(a.getAttribute("href")).toBe("session/x/dataobj/bld_download?w=&nonce=1");
    expect(a.getAttribute("download")).toBe("mine.zip");
    // the name of the result, not a place on the server
    expect(q('[data-field="result.path"]').textContent).toBe("mine");
    for (const sel of ['[data-action="open-app"]', '[data-action="reveal"]', '[data-action="copy-path"]', '[data-state="starting"]']) none(sel);
    // the report is for everyone
    expect(document.querySelector('[data-action="view-report"]')).not.toBeNull();
    expect(document.querySelector('[data-action="copy-report"]')).not.toBeNull();
    // datasets-only builds say so
    (payload.build as Record<string, unknown>).result = resultOf({ path: "mine.cnx", kind: "datasets" });
    port.receive("bld_state", payload);
    await flush();
    expect(q('[data-action="download"]').textContent).toBe("Download datasets (.zip)");
  });

  it("offers no download before the result is there", async () => {
    const { port } = await open();
    const payload = statePayload({ examples: EXAMPLES, demo: { closed: null } });
    (payload.build as Record<string, unknown>).phase = "done";
    (payload.build as Record<string, unknown>).result = resultOf({ path: "mine" });
    port.receive("bld_state", payload);
    await flush();
    none('[data-action="download"]');
  });

  it("says why a session that was closed is closed, and does not let it be used", async () => {
    const { port } = await open({ names: ["PBMC"] });
    port.receive("bld_state", statePayload({ names: ["PBMC"], examples: EXAMPLES, demo: { closed: "This demonstration session was closed after 15 minutes without activity. Reload the page to start again." } }));
    await flush();
    const note = q('[data-field="demo.closed"]');
    expect(note.getAttribute("role")).toBe("alert");
    expect(note.textContent).toContain("closed after 15 minutes");
    expect(q<HTMLButtonElement>("[data-example]").disabled).toBe(true);
    expect(q<HTMLButtonElement>(".bld-build").disabled).toBe(true);
  });

  it("does not look at source files when the page comes back", async () => {
    const { port } = await open();
    window.dispatchEvent(new Event("focus"));
    await flush();
    expect(port.of("bld_action").some((m) => m.action === "recheck_sources")).toBe(false);
  });
});

describe("the page tells R that it is used", () => {
  it("at most every 30 seconds, and only in a demonstration", async () => {
    const { port, started } = await open();
    const asked = () => port.of("bld_action").filter((m) => m.action === "activity").length;
    started.model.noteActivity(1_000_000);
    started.model.noteActivity(1_000_000 + ACTIVITY_EVERY_MS - 1);
    expect(asked()).toBe(1);
    started.model.noteActivity(1_000_000 + ACTIVITY_EVERY_MS);
    expect(asked()).toBe(2);
  });

  it("a click, a key press or a scroll is activity", async () => {
    const { port } = await open();
    const asked = () => port.of("bld_action").filter((m) => m.action === "activity").length;
    // the page asked for the state when it connected: that is not activity
    expect(asked()).toBe(0);
    await act(() => void document.body.dispatchEvent(new Event("click", { bubbles: true })));
    expect(asked()).toBe(1);
    // the next within 30 seconds is not sent again
    await act(() => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })));
    await act(() => void document.dispatchEvent(new Event("scroll")));
    expect(asked()).toBe(1);
  });

  it("a Builder that is not a demonstration says nothing", async () => {
    const { port, started } = await open({}, false);
    started.model.noteActivity(5_000_000);
    await act(() => void document.body.dispatchEvent(new Event("click", { bubbles: true })));
    expect(port.of("bld_action").some((m) => m.action === "activity")).toBe(false);
  });

  it("is not sent while the connection is down", async () => {
    const { port, started } = await open();
    port.disconnect();
    await flush();
    started.model.noteActivity(9_000_000);
    expect(port.of("bld_action").some((m) => m.action === "activity")).toBe(false);
  });
});

describe("a Builder that is not a demonstration", () => {
  it("offers the examples as well, in a list that is closed until it is wanted, next to the other ways to add", async () => {
    const { port } = await open({}, false);
    expect(document.querySelector('[data-action="add-files"]')).not.toBeNull();
    expect(q<HTMLDetailsElement>('[data-field="examples"]').open).toBe(false);
    await act(() => void q<HTMLButtonElement>('[data-example="pbmc_seurat"]').click());
    expect(port.of("bld_action").at(-1)).toMatchObject({ action: "add_example", id: "pbmc_seurat" });
    expect(document.querySelector('[data-field="output.dir"]')).not.toBeNull();
  });

  it("has no examples section when R has none", async () => {
    await open({ examples: [] }, false);
    none('[data-field="examples"]');
  });
});

describe("the state R sends", () => {
  it("must carry the examples and the demonstration's fields in the right shape", () => {
    const ok = statePayload({ examples: EXAMPLES, demo: { closed: null } });
    const s = parseState(ok);
    expect(s.examples).toEqual(EXAMPLES);
    expect(s.demo).toEqual({ closed: null });
    expect(s.download).toBeNull();
    const missing = { ...ok };
    delete missing.examples;
    expect(() => parseState(missing)).toThrow(/examples/);
    expect(() => parseState({ ...ok, examples: [{ id: "x", label: "y" }] })).toThrow(/detail/);
    expect(() => parseState({ ...ok, demo: { closed: 3 } })).toThrow(/closed/);
    expect(() => parseState({ ...ok, download: { url: "u" } })).toThrow(/name/);
    expect(parseState({ ...ok, download: { url: "u", name: "n.zip" } }).download).toEqual({ url: "u", name: "n.zip" });
    // a result that lacks what the card is made from is refused, not guessed
    const withResult = statePayload({ examples: [], result: undefined });
    (withResult.build as Record<string, unknown>).result = { path: "p", kind: "app", datasets: 1, url: null };
    expect(() => parseState(withResult)).toThrow(/notes/);
  });
});
