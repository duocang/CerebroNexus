// @vitest-environment happy-dom
// B-17: the author's presets for the Viewer, as the page edits them: every
// control is an edit of the recipe's `appearance`, a control left alone is the
// Viewer's own default, and the limits are the recipe schema's.
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { clearDisplay, DISPLAY_GROUPS, editAppearance, editDisplay, editImmuneTabs, IMMUNE_TABS, POINT_LIMITS } from "../src/builder/appearance";
import { startBuilder } from "../src/builder/start";
import type { Started } from "../src/builder/start";
import { FakeBuilderPort, statePayload } from "./helpers/builder-port";
import type { DatasetRow } from "./helpers/builder-port";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const running: Started[] = [];
afterEach(() => {
  for (const s of running.splice(0)) s.stop();
});

const here = import.meta.dirname;
const schemaPath = path.join(here, "..", "..", "inst", "cnx", "recipe.schema.json");
type Schema = { $defs: { dataset: { properties: { appearance: { properties: Record<string, unknown> } } } } };
const appearance = (JSON.parse(readFileSync(schemaPath, "utf8")) as Schema).$defs.dataset.properties.appearance.properties as {
  point_size: { minimum: number; maximum: number };
  point_opacity: { minimum: number; maximum: number };
  display: { properties: Record<string, { type?: string; minimum?: number; maximum?: number; enum?: Array<string | number> }> };
  immune_tabs: { items: { enum: string[] } };
};

const head: DatasetRow = {
  id: "d01",
  name: "PBMC",
  status: "ready",
  detail: null,
  values: "ready",
  columns: [
    { name: "cell_type", type: "factor" },
    { name: "nUMI", type: "numeric" },
  ],
  reductions: [{ name: "umap", dims: 2 }],
};

async function open(fields: Record<string, unknown> = {}): Promise<FakeBuilderPort> {
  document.body.innerHTML = '<div id="bld-app"></div>';
  const port = new FakeBuilderPort();
  running.push(startBuilder({ doc: document, boot: { name: "Builder" }, port }));
  port.connect();
  port.receive("bld_state", statePayload({ names: ["PBMC"], datasets: [head], recipe: { d01: fields } }));
  await flush();
  return port;
}
const q = <T extends Element>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (el === null) throw new Error(`nothing matches ${sel}`);
  return el;
};
const type = (el: HTMLInputElement, value: string) =>
  act(() => {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const enter = (el: Element) => act(() => void el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
const choose = (el: HTMLSelectElement, value: string) =>
  act(() => {
    el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });

describe("the controls and the recipe schema", () => {
  it("are the same set of display defaults, with the same limits and choices", () => {
    const fields = DISPLAY_GROUPS.flatMap((g) => g.fields);
    const schema = appearance.display.properties;
    expect(fields.map((f) => f.key).sort()).toEqual(Object.keys(schema).sort());
    for (const f of fields) {
      const s = schema[f.key];
      if (f.kind === "flag") expect(s?.type, f.key).toBe("boolean");
      if (f.kind === "number") {
        expect(s?.type, f.key).toBe("number");
        expect([f.min, f.max], f.key).toEqual([s?.minimum, s?.maximum]);
        expect(f.step, f.key).toBeGreaterThan(0);
      }
      if (f.kind === "choice") expect(f.options.map((o) => String(o.value)).sort(), f.key).toEqual((s?.enum ?? []).map(String).sort());
    }
  });

  it("have the point limits and the immune pages of the schema", () => {
    expect([POINT_LIMITS.size.min, POINT_LIMITS.size.max]).toEqual([appearance.point_size.minimum, appearance.point_size.maximum]);
    expect([POINT_LIMITS.opacity.min, POINT_LIMITS.opacity.max]).toEqual([appearance.point_opacity.minimum, appearance.point_opacity.maximum]);
    expect([...IMMUNE_TABS]).toEqual(appearance.immune_tabs.items.enum);
  });
});

describe("the edits", () => {
  it("set a preset or take it away", () => {
    expect(editAppearance("d01", "point_size", 6)).toEqual({ path: ["datasets", "d01", "appearance", "point_size"], value: 6 });
    expect(editDisplay("d01", "group_labels", true)).toEqual({ path: ["datasets", "d01", "appearance", "display", "group_labels"], value: true });
    expect(clearDisplay("d01")).toEqual({ path: ["datasets", "d01", "appearance", "display"], value: null });
  });

  it("put the immune pages in the Viewer's order, and none ticked is the key removed", () => {
    expect(editImmuneTabs("d01", ["Compare", "Abundance"])).toEqual({ path: ["datasets", "d01", "appearance", "immune_tabs"], value: ["Abundance", "Compare"] });
    expect(editImmuneTabs("d01", []).value).toBeNull();
  });
});

describe("the panel", () => {
  it("is there once the file's head is read, closed, and not before", async () => {
    await open();
    expect(q<HTMLDetailsElement>("[data-section=appearance]").open).toBe(false);
    for (const s of running.splice(0)) s.stop();
    document.body.innerHTML = '<div id="bld-app"></div>';
    const port = new FakeBuilderPort();
    running.push(startBuilder({ doc: document, boot: { name: "Builder" }, port }));
    port.connect();
    port.receive("bld_state", statePayload({ names: ["PBMC"], datasets: [{ ...head, status: "probing", values: "pending", columns: null, reductions: null }] }));
    await flush();
    expect(document.querySelector("[data-section=appearance]")).toBeNull();
  });

  it("shows what the recipe holds, and 'Default' for the rest", async () => {
    await open({ appearance: { point_size: 7.5, point_opacity: 0.4, variable_to_compare: "nUMI", display: { group_labels: true, draw_border: false, font_family: "Georgia", label_size: 14 }, immune_tabs: ["Abundance"] } });
    expect(q<HTMLInputElement>('[data-field="appearance.point_size"]').value).toBe("7.5");
    expect(q<HTMLInputElement>('[data-field="appearance.point_opacity"]').value).toBe("0.4");
    expect(q<HTMLSelectElement>('[data-field="appearance.variable_to_compare"]').value).toBe("nUMI");
    expect(q<HTMLSelectElement>('[data-field="appearance.display.group_labels"]').value).toBe("on");
    expect(q<HTMLSelectElement>('[data-field="appearance.display.draw_border"]').value).toBe("off");
    expect(q<HTMLSelectElement>('[data-field="appearance.display.keep_square"]').value).toBe("");
    expect(q<HTMLSelectElement>('[data-field="appearance.display.font_family"]').value).toBe("Georgia");
    expect(q<HTMLSelectElement>('[data-field="appearance.display.color_clip"]').value).toBe("");
    expect(q<HTMLInputElement>('[data-field="appearance.display.label_size"]').value).toBe("14");
    expect(q<HTMLInputElement>('[data-field="appearance.immune_tabs.Abundance"]').checked).toBe(true);
    expect(q<HTMLInputElement>('[data-field="appearance.immune_tabs.Compare"]').checked).toBe(false);
  });

  it("sends the points' size and opacity as numbers with decimals, and an emptied box takes the preset away", async () => {
    const port = await open({ appearance: { point_size: 6 } });
    const size = q<HTMLInputElement>('[data-field="appearance.point_size"]');
    await type(size, "2.5");
    await enter(size);
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["datasets", "d01", "appearance", "point_size"], value: 2.5 });
    await type(size, "");
    await enter(size);
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["datasets", "d01", "appearance", "point_size"], value: null });
    const opacity = q<HTMLInputElement>('[data-field="appearance.point_opacity"]');
    await type(opacity, "0.35");
    await enter(opacity);
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["datasets", "d01", "appearance", "point_opacity"], value: 0.35 });
  });

  it("lets R refuse a value outside the limits: it is sent, and the box goes back to what R holds", async () => {
    const port = await open({ appearance: { point_size: 6 } });
    const size = q<HTMLInputElement>('[data-field="appearance.point_size"]');
    await type(size, "99");
    await enter(size);
    const sent = port.of("bld_edit").at(-1);
    expect(sent).toMatchObject({ value: 99 });
    port.receive("bld_state", { ...statePayload({ names: ["PBMC"], datasets: [head], recipe: { d01: { appearance: { point_size: 6 } } }, reply: { rid: sent?.rid, ok: false, error: "point_size must be at most 20" } }) });
    await flush();
    expect(q<HTMLInputElement>('[data-field="appearance.point_size"]').value).toBe("6");
    expect(q(".bld-notice").textContent).toContain("at most 20");
  });

  it("sets a flag on or off, or back to Default", async () => {
    const port = await open();
    const box = q<HTMLSelectElement>('[data-field="appearance.display.projection_group_labels"]');
    await choose(box, "on");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["datasets", "d01", "appearance", "display", "projection_group_labels"], value: true });
    await choose(box, "off");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ value: false });
    await choose(box, "");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ value: null });
  });

  it("sends the value of a choice as the recipe has it, numbers too", async () => {
    const port = await open();
    await choose(q<HTMLSelectElement>('[data-field="appearance.display.color_clip"]'), "0.02");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["datasets", "d01", "appearance", "display", "color_clip"], value: 0.02 });
    await choose(q<HTMLSelectElement>('[data-field="appearance.display.color_clip"]'), "0");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ value: 0 });
    await choose(q<HTMLSelectElement>('[data-field="appearance.display.spatial_layout"]'), "single");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ value: "single" });
    await choose(q<HTMLSelectElement>('[data-field="appearance.display.gene_plotting_order"]'), "Input order");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ value: "Input order" });
  });

  it("offers the columns of the head for the variable the trajectory page compares", async () => {
    const port = await open();
    const select = q<HTMLSelectElement>('[data-field="appearance.variable_to_compare"]');
    expect([...select.options].map((o) => o.value)).toEqual(["", "cell_type", "nUMI"]);
    await choose(select, "cell_type");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["datasets", "d01", "appearance", "variable_to_compare"], value: "cell_type" });
    await choose(select, "");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ value: null });
  });

  it("colours by the main group the recipe has, and a change is an edit of `meta.main_group`", async () => {
    const port = await open({ meta: { groups: ["cell_type", "sample"], main_group: "cell_type" } });
    const select = q<HTMLSelectElement>('[data-field="appearance.color_by"]');
    expect(select.value).toBe("cell_type");
    expect([...select.options].map((o) => o.value)).toEqual(["", "cell_type", "sample"]);
    await choose(select, "sample");
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["datasets", "d01", "meta", "main_group"], value: "sample" });
  });

  it("sends the ticked immune pages, in the Viewer's order", async () => {
    const port = await open({ appearance: { immune_tabs: ["Abundance"] } });
    await act(() => void q<HTMLInputElement>('[data-field="appearance.immune_tabs.Clonal UMAP"]').click());
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["datasets", "d01", "appearance", "immune_tabs"], value: ["Clonal UMAP", "Abundance"] });
    await act(() => void q<HTMLInputElement>('[data-field="appearance.immune_tabs.Abundance"]').click());
    expect(port.of("bld_edit").at(-1)).toMatchObject({ value: null });
  });

  it("puts all the display choices back to Default in one edit, and the button is there only when some are set", async () => {
    await open();
    expect(document.querySelector('[data-action="reset-display"]')).toBeNull();
    for (const s of running.splice(0)) s.stop();
    const port = await open({ appearance: { display: { group_labels: true } } });
    await act(() => void q<HTMLButtonElement>('[data-action="reset-display"]').click());
    expect(port.of("bld_edit").at(-1)).toMatchObject({ path: ["datasets", "d01", "appearance", "display"], value: null });
  });

  it("is of the data set that is open, and cannot be edited while the connection is down", async () => {
    const port = await open({ appearance: { point_size: 5 } });
    port.disconnect();
    await flush();
    expect(q<HTMLInputElement>('[data-field="appearance.point_size"]').disabled).toBe(true);
    expect(q<HTMLSelectElement>('[data-field="appearance.display.group_labels"]').disabled).toBe(true);
  });
});
