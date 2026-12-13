// @vitest-environment happy-dom
// B-18 and B-19: the Project, and what can be done about a data set's source
// file, as the page shows them: what R says in `bld_state.project`, and a
// request for each button.
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { BridgeError, parseState } from "@cnx/bridge";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { sizeText } from "../src/builder/projectbar";
import { FakeBuilderPort, statePayload } from "./helpers/builder-port";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const running: Started[] = [];
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
});

const project = (over: Record<string, unknown> = {}) => ({ path: null, name: null, readonly: false, note: null, error: null, collecting: null, cache_bytes: null, recent: [], ...over });
const open = (over: Record<string, unknown> = {}) => project({ path: "C:/work/proj", name: "proj", ...over });

async function page(state: Record<string, unknown>): Promise<FakeBuilderPort> {
  document.body.innerHTML = '<div id="bld-app"></div>';
  const port = new FakeBuilderPort();
  running.push(startBuilder({ doc: document, boot: { name: "Builder" }, port }));
  port.connect();
  port.receive("bld_state", state);
  await flush();
  return port;
}

const q = <T extends Element = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const click = (selector: string) => act(() => q<HTMLButtonElement>(selector)!.click());
const actions = (port: FakeBuilderPort, name: string) => port.of("bld_action").filter((m) => m.action === name);
async function type(selector: string, value: string): Promise<void> {
  const input = q<HTMLInputElement>(selector)!;
  await act(() => {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("what R says of the Project", () => {
  it("is nothing for a state that says nothing of Projects, and is read when there is one", () => {
    expect(parseState(statePayload()).project).toBeNull();
    const got = parseState(statePayload({ project: open({ readonly: true, note: "read-only", cache_bytes: 1024, recent: [{ path: "C:/a", name: "a", exists: true }] }) })).project;
    expect(got).toMatchObject({ path: "C:/work/proj", name: "proj", readonly: true, note: "read-only", cache_bytes: 1024, collecting: null });
    expect(got?.recent).toEqual([{ path: "C:/a", name: "a", exists: true }]);
  });

  it("is refused when a field is missing or of the wrong kind", () => {
    const bad = (p: Record<string, unknown>) => () => parseState(statePayload({ project: p }));
    expect(bad({ ...project(), readonly: "no" })).toThrow(BridgeError);
    expect(bad({ ...project(), recent: undefined })).toThrow(BridgeError);
    expect(bad({ ...project(), recent: [{ path: "x", name: "x" }] })).toThrow(/recent\[0\]\.exists/);
    expect(bad({ ...project(), cache_bytes: "big" })).toThrow(BridgeError);
  });

  it("gives sizes in the unit that reads best", () => {
    expect(sizeText(0)).toBe("0 B");
    expect(sizeText(1023)).toBe("1023 B");
    expect(sizeText(1536)).toBe("1.5 KB");
    expect(sizeText(3.4 * 2 ** 30)).toBe("3.4 GB");
    expect(sizeText(210 * 2 ** 20)).toBe("210 MB");
  });
});

describe("the page without a Project", () => {
  it("shows nothing of Projects when R said nothing", async () => {
    await page(statePayload());
    expect(q('[data-field="project"]')).toBeNull();
  });

  it("says the data sets are kept for this session, and asks R to save them as a Project", async () => {
    const port = await page(statePayload({ project: project() }));
    expect(q('[data-field="project.name"]')?.textContent).toMatch(/Not saved as a Project/);
    expect(q('[data-action="close-project"]')).toBeNull();
    expect(q('[data-action="take-lock"]')).toBeNull();
    await click('[data-action="save-project"]');
    expect(actions(port, "save_project")).toHaveLength(1);
    expect(actions(port, "save_project")[0]).not.toHaveProperty("path");
  });

  it("sends a typed folder to save in, or to open", async () => {
    const port = await page(statePayload({ names: [], datasets: [], project: project() }));
    expect(q<HTMLButtonElement>('[data-action="save-project-here"]')?.disabled).toBe(true);
    await type('[data-field="project.path"]', "  D:/proj  ");
    await click('[data-action="save-project-here"]');
    expect(actions(port, "save_project")[0]?.path).toBe("D:/proj");
    await click('[data-action="open-project-here"]');
    expect(actions(port, "open_project")[0]).toMatchObject({ path: "D:/proj" });
  });

  it("asks before opening a Project over data sets that are not saved, and says yes or no", async () => {
    const port = await page(statePayload({ project: project() }));
    await click('[data-action="open-project"]');
    expect(actions(port, "open_project")).toHaveLength(0);
    expect(q('[data-field="project.confirm"]')?.textContent).toMatch(/not saved/);
    await click('[data-action="cancel-confirm"]');
    expect(q('[data-field="project.confirm"]')).toBeNull();
    expect(actions(port, "open_project")).toHaveLength(0);
    await click('[data-action="open-project"]');
    await click('[data-action="confirm-open"]');
    expect(actions(port, "open_project")).toHaveLength(1);
    expect(actions(port, "open_project")[0]?.replace).toBe(true);
  });

  it("opens at once when there is nothing to lose", async () => {
    const port = await page(statePayload({ names: [], datasets: [], project: project() }));
    await click('[data-action="open-project"]');
    expect(q('[data-field="project.confirm"]')).toBeNull();
    expect(actions(port, "open_project")).toHaveLength(1);
    expect(actions(port, "open_project")[0]).not.toHaveProperty("replace");
  });
});

describe("the page with a Project", () => {
  it("shows where it is and offers to close it, and not to save it again", async () => {
    const port = await page(statePayload({ project: open() }));
    expect(q('[data-field="project.name"]')?.textContent).toContain("proj");
    expect(q('[data-field="project.name"]')?.textContent).toContain("C:/work/proj");
    expect(q('[data-action="save-project"]')).toBeNull();
    // a Project is never over data sets that are not in one
    await click('[data-action="open-project"]');
    expect(q('[data-field="project.confirm"]')).toBeNull();
    expect(actions(port, "open_project")).toHaveLength(1);
    await click('[data-action="close-project"]');
    expect(actions(port, "close_project")).toHaveLength(1);
  });

  it("says when it is read-only and why, and offers to take it over", async () => {
    const port = await page(statePayload({ project: open({ readonly: true, note: "Opened read-only: another Builder (process 12) has this Project open." }) }));
    expect(q('[data-field="project.name"]')?.textContent).toMatch(/Read-only/);
    expect(q('[data-field="project.note"]')?.textContent).toMatch(/process 12/);
    await click('[data-action="take-lock"]');
    expect(actions(port, "take_lock")).toHaveLength(1);
  });

  it("tells that the Project could not be written, and that source files are being copied", async () => {
    await page(statePayload({ project: open({ error: "The Project could not be saved: disk full", collecting: 2 }) }));
    expect(q('[data-field="project.error"]')?.getAttribute("role")).toBe("alert");
    expect(q('[data-field="project.error"]')?.textContent).toMatch(/disk full/);
    expect(q('[data-field="project.collecting"]')?.textContent).toMatch(/2 source files/);
  });

  it("lists the Projects opened before, opens one, forgets one, and says which are gone", async () => {
    const recent = [
      { path: "C:/a", name: "a", exists: true },
      { path: "C:/b", name: "b", exists: false },
    ];
    const port = await page(statePayload({ project: open({ recent }) }));
    const rows = document.querySelectorAll('[data-list="recent"] li');
    expect(rows).toHaveLength(2);
    expect(rows[1]?.textContent).toMatch(/No Project there any more/);
    expect(rows[1]?.querySelector('[data-action="open-recent"]')).toBeNull();
    await act(() => rows[0]!.querySelector<HTMLButtonElement>('[data-action="open-recent"]')!.click());
    expect(actions(port, "open_project")[0]?.path).toBe("C:/a");
    await act(() => rows[1]!.querySelector<HTMLButtonElement>('[data-action="forget-recent"]')!.click());
    expect(actions(port, "forget_project")[0]?.path).toBe("C:/b");
  });
});

describe("the cache", () => {
  it("is measured once when the page can ask, and again on request", async () => {
    const port = await page(statePayload({ project: open() }));
    expect(actions(port, "cache_info")).toHaveLength(1);
    expect(q('[data-field="project.cache"]')?.textContent).toMatch(/not measured/);
    port.receive("bld_state", statePayload({ project: open({ cache_bytes: 3.4 * 2 ** 30 }) }));
    await flush();
    expect(q('[data-field="project.cache"]')?.textContent).toMatch(/3\.4 GB/);
    expect(actions(port, "cache_info")).toHaveLength(1);
    await click('[data-action="cache-measure"]');
    expect(actions(port, "cache_info")).toHaveLength(2);
  });

  it("is cleaned up on a click, and cleared only after a second one", async () => {
    const port = await page(statePayload({ project: open({ cache_bytes: 10 }) }));
    await click('[data-action="cache-clean"]');
    expect(actions(port, "clean_cache")[0]?.mode).toBe("unused");
    await click('[data-action="cache-clear"]');
    expect(actions(port, "clean_cache")).toHaveLength(1);
    expect(q('[data-action="confirm-clear"]')).not.toBeNull();
    await click('[data-action="cancel-confirm"]');
    expect(q('[data-action="confirm-clear"]')).toBeNull();
    await click('[data-action="cache-clear"]');
    await click('[data-action="confirm-clear"]');
    expect(actions(port, "clean_cache").map((m) => m.mode)).toEqual(["unused", "all"]);
  });

  it("is not asked about without a connection, and the buttons wait for one", async () => {
    document.body.innerHTML = '<div id="bld-app"></div>';
    const port = new FakeBuilderPort();
    running.push(startBuilder({ doc: document, boot: { name: "Builder" }, port }));
    port.up = true;
    port.receive("bld_state", statePayload({ project: open() }));
    port.disconnect();
    await flush();
    expect(q<HTMLButtonElement>('[data-action="cache-clean"]')?.disabled).toBe(true);
    expect(q<HTMLButtonElement>('[data-action="open-project"]')?.disabled).toBe(true);
  });
});

describe("the source file of a data set", () => {
  const withStatus = (status: string, kind = "file") => {
    const state = statePayload({ names: ["PBMC"], datasets: [{ id: "d01", name: "PBMC", status, detail: null, preview: null }] as never, project: open() });
    const recipe = JSON.parse(state.recipe as string) as { datasets: Array<{ source: Record<string, unknown> }> };
    recipe.datasets[0]!.source = kind === "upload" ? { kind: "upload", path: "sources/a.rds", format: "seurat_rds", identity: { bytes: 1, mtime: "2026-01-01T00:00:00Z", file_id: null } } : recipe.datasets[0]!.source;
    return { ...state, recipe: JSON.stringify(recipe) };
  };

  it("offers to read a changed file again, or to find it, and sends the data set's id", async () => {
    const port = await page(withStatus("changed"));
    await click('[data-action="reread-source"]');
    expect(actions(port, "reread_source")[0]?.dataset).toBe("d01");
    await click('[data-action="relink-source"]');
    expect(actions(port, "relink_source")[0]).toEqual(expect.objectContaining({ dataset: "d01" }));
    expect(actions(port, "relink_source")[0]).not.toHaveProperty("path");
  });

  it("offers to find a file that is gone, by a dialog or by its path, and not to read it again", async () => {
    const port = await page(withStatus("relink"));
    expect(q('[data-action="reread-source"]')).toBeNull();
    expect(q('[data-action="collect-source"]')).toBeNull();
    await type('[data-field="source.relink"]', " D:/moved/a.rds ");
    await act(() => {
      q<HTMLInputElement>('[data-field="source.relink"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(actions(port, "relink_source")[0]).toMatchObject({ dataset: "d01", path: "D:/moved/a.rds" });
  });

  it("offers to copy a file into the Project, only for a file and only in a Project", async () => {
    const port = await page(withStatus("ready"));
    expect(q('[data-action="reread-source"]')).toBeNull();
    await click('[data-action="collect-source"]');
    expect(actions(port, "collect_sources")[0]?.dataset).toBe("d01");
    running.splice(0).forEach((s) => s.stop());
    await page(withStatus("ready", "upload"));
    expect(q('[data-field="source.actions"]')).toBeNull();
    running.splice(0).forEach((s) => s.stop());
    await page({ ...withStatus("ready"), project: project() });
    expect(q('[data-field="source.actions"]')).toBeNull();
  });

  it("does nothing in a Project that is read-only", async () => {
    await page({ ...withStatus("changed"), project: open({ readonly: true }) });
    expect(q<HTMLButtonElement>('[data-action="reread-source"]')?.disabled).toBe(true);
    expect(q<HTMLButtonElement>('[data-action="relink-source"]')?.disabled).toBe(true);
  });

  it("looks at the source files again when the window comes back, and not before R has spoken", async () => {
    document.body.innerHTML = '<div id="bld-app"></div>';
    const port = new FakeBuilderPort();
    running.push(startBuilder({ doc: document, boot: { name: "Builder" }, port }));
    port.connect();
    window.dispatchEvent(new Event("focus"));
    expect(actions(port, "recheck_sources")).toHaveLength(0);
    port.receive("bld_state", statePayload());
    await flush();
    window.dispatchEvent(new Event("focus"));
    expect(actions(port, "recheck_sources")).toHaveLength(1);
  });
});
