// @vitest-environment happy-dom
// B-04: the workspace as the user meets it: the four areas, the eight states,
// the keyboard, the fields, the problems.
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { DATASET_STATUSES } from "@cnx/bridge";
import type { BldDataset, DatasetStatus } from "@cnx/bridge";
import { moveTarget } from "../src/builder/datasetbar";
import { acknowledge } from "../src/builder/recipe";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { STATUS_LABEL } from "../src/builder/statuses";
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
const sets = (...status: DatasetStatus[]): BldDataset[] =>
  status.map((s, i) => ({ id: `d${String(i + 1).padStart(2, "0")}`, name: `Set ${i + 1}`, status: s, detail: null, values: "ready", columns: null, reductions: null, assays: null, detected: null, pictures: [], preview: null, preview_error: null, meta: null, content: null, attached: null, files: [] }));

describe("the four areas", () => {
  it("are the data set bar, the page, the output bar and the status bar", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload());
    await flush();
    expect(document.querySelectorAll(".bld-databar [role=option]")).toHaveLength(2);
    expect(q(".bld-page").getAttribute("aria-label")).toBe("PBMC");
    expect(q(".bld-outputbar").getAttribute("aria-label")).toBe("Output");
    expect(q(".bld-statusbar button.bld-build").textContent).toBe("Build");
  });

  it("show a bar with nothing in it, and a page with nothing open, before a data set is added", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload({ names: [] }));
    await flush();
    expect(q(".bld-databar").textContent).toContain("No data sets yet");
    expect(q(".bld-page").textContent).toContain("Nothing is open");
  });
});

describe("the eight states", () => {
  it("each show their label and a mark in the bar", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload({ names: DATASET_STATUSES.map(String), datasets: sets(...DATASET_STATUSES) }));
    await flush();
    const options = [...document.querySelectorAll(".bld-databar [role=option]")];
    expect(options.map((o) => o.getAttribute("data-status"))).toEqual([...DATASET_STATUSES]);
    options.forEach((o, i) => {
      const status = DATASET_STATUSES[i] as DatasetStatus;
      expect(o.textContent).toContain(STATUS_LABEL[status]);
      expect(o.querySelector(".bld-mark")?.textContent).not.toBe("");
    });
  });

  it("show how far a running task is next to the state", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload({ datasets: sets("probing"), names: ["A"] }));
    port.receive("bld_jobs", { jobs: [{ id: "k", step: "ingest", dataset: "d01", state: "running", cached: false, progress: 0.42, phase: null, error: null }] });
    await flush();
    expect(q(".bld-dataset-status").textContent).toContain("42%");
    expect(q(".bld-statusbar .bld-background").textContent).toBe("Reading the content 42%");
    expect(q(".bld-tasks").textContent).toContain("Reading the content");
  });
});

describe("while the values of the metadata are written (GB-03)", () => {
  const head = { columns: [{ name: "cell_type", type: "character" }, { name: "n_genes", type: "integer" }], reductions: [{ name: "umap", dims: 2 }] };
  const row = (over: Record<string, unknown>) => [{ id: "d01", name: "A", status: "configurable", detail: null, preview: null, preview_error: null, ...head, ...over }];
  const asRow = (r: ReturnType<typeof row>) => r as unknown as DatasetRow[];

  it("lists the columns and the projections from the head, and says the rest is not there yet", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload({ names: ["A"], datasets: asRow(row({ values: "pending" })) }));
    await flush();
    expect(q(".bld-dataset-status").textContent).toContain("Ready to configure");
    expect([...document.querySelectorAll("[data-column]")].map((e) => e.getAttribute("data-column"))).toEqual(["cell_type", "n_genes"]);
    expect(q('[data-list="columns"]').textContent).toContain("character");
    expect([...document.querySelectorAll("[data-reduction]")].map((e) => e.getAttribute("data-reduction"))).toEqual(["umap"]);
    expect(q('[data-field="values.pending"]').textContent).toContain("being written");
    // what does not need the values is there: the name can be changed, the work can be stopped
    expect(q<HTMLInputElement>('input[data-field="name"]').disabled).toBe(false);
    expect(document.querySelector(".bld-preview-pane")).toBeNull();
  });

  it("opens what needs the values when they are there", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload({ names: ["A"], datasets: asRow(row({ values: "pending" })) }));
    await flush();
    expect(document.querySelector('[data-field="values.pending"]')).not.toBeNull();
    port.receive("bld_state", statePayload({ names: ["A"], datasets: asRow(row({ values: "ready" })) }));
    await flush();
    expect(document.querySelector('[data-field="values.pending"]')).toBeNull();
    // the lists of the head stay
    expect(document.querySelectorAll("[data-column]")).toHaveLength(2);
  });

  it("shows no lists before the head is read", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload({ names: ["A"], datasets: asRow(row({ status: "probing", values: "pending", columns: null, reductions: null })) }));
    await flush();
    expect(document.querySelector('[data-field="head"]')).toBeNull();
    expect(document.querySelector('[data-field="values.pending"]')).toBeNull();
  });
});

describe("the keyboard", () => {
  it("moves between the data sets with the arrows, Home and End, one entry in the tab order", async () => {
    const { port, started } = open();
    port.receive("bld_state", statePayload({ names: ["A", "B", "C"] }));
    await flush();
    const tabbable = () => [...document.querySelectorAll("[role=option]")].filter((o) => (o as HTMLElement).tabIndex === 0).map((o) => o.getAttribute("data-dataset"));
    expect(tabbable()).toEqual(["d01"]);
    const list = q<HTMLElement>("[role=listbox]");
    const press = async (key: string) => {
      list.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      await flush();
    };
    await press("ArrowDown");
    expect(started.model.current.value).toBe("d02");
    expect(tabbable()).toEqual(["d02"]);
    await press("End");
    expect(started.model.current.value).toBe("d03");
    await press("ArrowDown");
    expect(started.model.current.value).toBe("d03");
    await press("Home");
    expect(started.model.current.value).toBe("d01");
  });

  it("knows which keys move", () => {
    const ids = ["a", "b", "c"];
    expect(moveTarget("ArrowDown", ids, 0)).toBe("b");
    expect(moveTarget("ArrowRight", ids, 1)).toBe("c");
    expect(moveTarget("ArrowUp", ids, 0)).toBe("a");
    expect(moveTarget("ArrowLeft", ids, 2)).toBe("b");
    expect(moveTarget("Home", ids, 2)).toBe("a");
    expect(moveTarget("End", ids, 0)).toBe("c");
    expect(moveTarget("x", ids, 0)).toBeNull();
    expect(moveTarget("End", [], 0)).toBeNull();
  });

  it("clicking a data set opens its page", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload());
    await flush();
    q<HTMLElement>('[data-dataset="d02"]').click();
    await flush();
    expect(q(".bld-page").getAttribute("aria-label")).toBe("Brain");
  });
});

describe("the fields", () => {
  const nameInput = () => q<HTMLInputElement>('.bld-page input[data-field="name"]');
  const type = async (el: HTMLInputElement, text: string) => {
    el.value = text;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    await flush();
  };

  it("send the new name when Enter is pressed, and not before", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload());
    await flush();
    await type(nameInput(), "Renamed");
    expect(port.of("bld_edit")).toEqual([]);
    nameInput().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await flush();
    expect(port.of("bld_edit")).toEqual([{ rid: 2, path: ["datasets", "d01", "name"], value: "Renamed" }]);
  });

  it("send it when the field is left, and send nothing when nothing changed", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload());
    await flush();
    nameInput().dispatchEvent(new FocusEvent("blur"));
    await flush();
    expect(port.of("bld_edit")).toEqual([]);
    await type(nameInput(), "X");
    nameInput().dispatchEvent(new FocusEvent("blur"));
    await flush();
    expect(port.of("bld_edit")).toHaveLength(1);
  });

  it("give up what was typed on Escape", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload());
    await flush();
    await type(nameInput(), "Typed");
    nameInput().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await flush();
    expect(nameInput().value).toBe("PBMC");
  });

  it("show what R holds again when R refuses the change", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload());
    await flush();
    await type(nameInput(), "Brain");
    nameInput().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await flush();
    port.receive("bld_state", statePayload({ reply: { rid: 2, ok: false, error: "That name is used already." } }));
    await flush();
    expect(nameInput().value).toBe("PBMC");
    expect(q(".bld-notice").textContent).toBe("That name is used already.");
  });

  it("show a new name that R sends, whoever changed it", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload());
    await flush();
    port.receive("bld_state", statePayload({ names: ["Other", "Brain"], version: 1 }));
    await flush();
    expect(nameInput().value).toBe("Other");
  });

  it("change the output through the recipe: name, kind", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload({ output: { kind: "app" } }));
    await flush();
    const kind = q<HTMLSelectElement>('select[data-field="output.kind"]');
    kind.value = "datasets";
    kind.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    const name = q<HTMLInputElement>('input[data-field="output.name"]');
    await type(name, "mine");
    name.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await flush();
    expect(port.of("bld_edit")).toEqual([
      { rid: 2, path: ["output", "kind"], value: "datasets" },
      { rid: 3, path: ["output", "name"], value: "mine" },
    ]);
  });

  it("are off while the connection is down", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload());
    port.disconnect();
    await flush();
    expect(nameInput().disabled).toBe(true);
    expect(q(".bld-notice").textContent).toContain("Not connected");
  });
});

describe("the problems", () => {
  it("list those of the open data set on its page, those of the output in the output bar", async () => {
    const { port } = open();
    port.receive(
      "bld_state",
      statePayload({ issues: [issue({ code: "BI-S08", dataset: "d01", field: "name" }), issue({ code: "BI-S09", dataset: null, field: "datasets" }), issue({ code: "BI-S08", dataset: "d02", field: "name" })] }),
    );
    await flush();
    expect(document.querySelectorAll("#bld-issues-page li")).toHaveLength(1);
    expect(document.querySelectorAll("#bld-issues-output li")).toHaveLength(1);
    expect(q(".bld-problems").textContent).toBe("3 items need attention");
  });

  it("the count in the status bar button goes to the first problem: opens its data set and puts the focus on its field", async () => {
    const { port, started } = open();
    port.receive("bld_state", statePayload({ issues: [issue({ code: "BI-S08", dataset: "d02", field: "name" })], names: ["A", "B"] }));
    await flush();
    q<HTMLElement>(".bld-problems").click();
    await new Promise((r) => setTimeout(r, 10));
    await flush();
    expect(started.model.current.value).toBe("d02");
    expect(document.activeElement).toBe(q('.bld-page input[data-field="name"]'));
  });

  it("when its field has no control, the focus goes to the list of problems", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload({ issues: [issue({ code: "BI-S02", dataset: "d01", field: "nowhere.at.all" })] }));
    await flush();
    q<HTMLElement>(".bld-problems").click();
    await new Promise((r) => setTimeout(r, 10));
    expect(document.activeElement?.id).toBe("bld-issues-page");
  });

  it("have no button when nothing blocks, and still show the notes", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload({ issues: [issue({ code: "BI-C07", level: "warning" })], warnings: 1 }));
    await flush();
    expect(document.querySelector(".bld-problems")).toBeNull();
    expect(q(".bld-counts").textContent).toBe("Nothing needs attention 1 note");
  });

  it("a note is acknowledged with its code and fact, kept with the ones already there", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload({ issues: [issue({ code: "BI-S06", level: "warning", fact: "f1" })], warnings: 1 }));
    await flush();
    const button = [...document.querySelectorAll("#bld-issues-page button")].find((b) => b.textContent === "Got it") as HTMLButtonElement;
    button.click();
    await flush();
    expect(port.of("bld_edit")).toEqual([{ rid: 2, path: ["datasets", "d01", "acknowledged"], value: [{ code: "BI-S06", fact: "f1" }] }]);
    expect(acknowledge({ id: "d01", name: "n", source: { kind: "example", id: "e" }, acknowledged: [{ code: "X-01", fact: "a" }, { code: "BI-S06", fact: "f1" }] }, { code: "BI-S06", fact: "f1" }).value).toEqual([
      { code: "X-01", fact: "a" },
      { code: "BI-S06", fact: "f1" },
    ]);
  });

  it("an acknowledged note has no button", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload({ issues: [issue({ level: "warning", acknowledged: true })], warnings: 0 }));
    await flush();
    expect(document.querySelector("#bld-issues-page button")).toBeNull();
  });
});

describe("the build button, in its place", () => {
  it("is in the status bar and is the last control of the page", async () => {
    const { port } = open();
    port.receive("bld_state", statePayload());
    await flush();
    const controls = [...document.querySelectorAll("button, input, select, [tabindex='0']")];
    expect((controls[controls.length - 1] as HTMLElement).className).toContain("bld-build");
  });
});
