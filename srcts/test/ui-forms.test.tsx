// @vitest-environment happy-dom
// VP-05c: the chips field, the gene fields (one gene, several, three channels) and the point size with its Auto switch.
import { act } from "preact/test-utils";
import { render } from "preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { allValues, AUTO_TITLE, GENE_ROW, GeneSelector, MOST_MATCHES, MultiSelect, PointSize, RgbFields, scrollFor, stepRow } from "@cnx/ui";
import type { GeneIndex, Option } from "@cnx/ui";

let host: HTMLElement | null = null;
afterEach(() => {
  if (host !== null) render(null, host);
  host?.remove();
  host = null;
});
function mount(vnode: preact.VNode): HTMLElement {
  host = document.createElement("div");
  document.body.append(host);
  act(() => render(vnode, host as HTMLElement));
  return host;
}
function again(vnode: preact.VNode): void {
  act(() => render(vnode, host as HTMLElement));
}
const q = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T => {
  const el = root.querySelector<T>(sel);
  if (el === null) throw new Error(`no element for ${sel}`);
  return el;
};
const qa = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T[] => [...root.querySelectorAll<T>(sel)];
const focus = (root: ParentNode, sel = "input[role=combobox]"): void => {
  act(() => q<HTMLInputElement>(root, sel).focus());
};
const click = (el: Element): void => {
  act(() => (el as HTMLElement).click());
};
const type = (el: HTMLInputElement, text: string): void => {
  act(() => {
    el.value = text;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const key = (el: Element, k: string): void => {
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  });
};
const down = (el: Element): void => {
  act(() => {
    el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  });
};

const SECTIONS: Option[] = ["A", "B", "C", "D"].map((n) => ({ value: n.toLowerCase(), label: `Section ${n}` }));

describe("MultiSelect as chips (C-26)", () => {
  it("shows the placeholder when empty, the first chip and a badge with the count for several, and opens on the focus", () => {
    const onChange = vi.fn();
    const root = mount(<MultiSelect chips label="Sections" placeholder="Pick one or more sections" options={SECTIONS} values={[]} onChange={onChange} />);
    expect(q<HTMLInputElement>(root, "input").placeholder).toBe("Pick one or more sections");
    expect(root.querySelector(".cnx-chips-popup")).toBeNull();
    again(<MultiSelect chips label="Sections" options={SECTIONS} values={["a", "c", "d"]} onChange={onChange} />);
    expect(qa(root, ".cnx-field-chips .cnx-tag").map((c) => c.textContent)).toEqual(["Section A×"]);
    expect(q(root, ".cnx-more").textContent).toBe("3+");
    focus(root);
    // open: the chosen ones as a list of their own (all of them, each with a cross), the options as check boxes
    expect(q(root, ".cnx-chosen-head").textContent).toBe("Chosen (3)");
    expect(qa(root, ".cnx-chosen .cnx-tag").map((c) => c.textContent)).toEqual(["Section A×", "Section C×", "Section D×"]);
    expect(qa<HTMLInputElement>(root, ".cnx-chips-list input").map((b) => b.checked)).toEqual([true, false, true, true]);
    expect(root.querySelector(".cnx-more:not(.cnx-hold)")).toBeNull();
    expect(root.querySelector(".cnx-hold")).not.toBeNull();
  });

  it("chooses with the boxes, removes with the cross and with Backspace, and filters by what is typed", () => {
    const onChange = vi.fn();
    const root = mount(<MultiSelect chips label="Sections" options={SECTIONS} values={["a", "b"]} onChange={onChange} />);
    focus(root);
    click(qa(root, ".cnx-chips-list input")[2] as Element);
    expect(onChange).toHaveBeenLastCalledWith(["a", "b", "c"]);
    click(q(root, '.cnx-chosen button[aria-label="Remove Section A"]'));
    expect(onChange).toHaveBeenLastCalledWith(["b"]);
    key(q(root, "input"), "Backspace");
    expect(onChange).toHaveBeenLastCalledWith(["a"]);
    type(q<HTMLInputElement>(root, "input"), "section d");
    expect(qa(root, ".cnx-chips-list label").map((l) => l.textContent?.trim())).toEqual(["Section D"]);
    type(q<HTMLInputElement>(root, "input"), "zzz");
    expect(q(root, ".cnx-chips-list .cnx-hint").textContent).toBe("No match");
  });

  it("keeps one when it must: no cross and no box to clear on the last chip", () => {
    const onChange = vi.fn();
    const root = mount(<MultiSelect chips keepOne label="Sections" options={SECTIONS} values={["b"]} onChange={onChange} />);
    expect(root.querySelector(".cnx-tag button")).toBeNull();
    expect(q(root, ".cnx-field").getAttribute("title")).toBe("At least one is needed");
    focus(root);
    expect(qa<HTMLInputElement>(root, ".cnx-chips-list input").map((b) => b.disabled)).toEqual([false, true, false, false]);
    key(q(root, "input"), "Backspace");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("says N of M in the label's row, with All and One (or None), and honours the maximum", () => {
    const onChange = vi.fn();
    const root = mount(<MultiSelect chips tools="one" label="Sections" options={SECTIONS} values={["b", "c"]} onChange={onChange} />);
    expect(q(root, ".cnx-field-count").textContent).toBe("2 of 4");
    const [all, one] = qa<HTMLButtonElement>(root, ".cnx-field-tools button");
    click(all as Element);
    expect(onChange).toHaveBeenLastCalledWith(["a", "b", "c", "d"]);
    click(one as Element);
    expect(onChange).toHaveBeenLastCalledWith(["b"]);
    again(<MultiSelect chips tools="none" max={2} label="Sections" options={SECTIONS} values={["b", "c"]} onChange={onChange} />);
    const [all2, none] = qa<HTMLButtonElement>(root, ".cnx-field-tools button");
    expect(all2?.disabled).toBe(true);
    click(none as Element);
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(allValues(SECTIONS, 3)).toEqual(["a", "b", "c"]);
  });

  it("tells the page which option the pointer is on", () => {
    const onHover = vi.fn();
    const root = mount(<MultiSelect chips label="Sections" options={SECTIONS} values={["a"]} onChange={() => undefined} onHover={onHover} />);
    focus(root);
    act(() => {
      (qa(root, ".cnx-chips-list label")[1] as Element).dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      (qa(root, ".cnx-chips-list label")[1] as Element).dispatchEvent(new MouseEvent("mouseenter"));
    });
    expect(onHover).toHaveBeenCalledWith("b");
  });

  it("is still the open list without `chips`", () => {
    const root = mount(<MultiSelect label="Sections" options={SECTIONS} values={["a"]} onChange={() => undefined} />);
    expect(root.querySelector("fieldset.cnx-multiselect")).not.toBeNull();
    expect(root.querySelector(".cnx-field")).toBeNull();
  });
});

/** A feature space with `n` genes G00000…, searched as `GeneNames` does it (the name has the query in it). */
function genes(n: number): GeneIndex & { searched: number } {
  const names = Array.from({ length: n }, (_, i) => `G${String(i).padStart(5, "0")}`);
  const self = {
    names,
    size: n,
    searched: 0,
    search(query: string, limit = 1000): number[] {
      self.searched++;
      const t = query.trim().toLowerCase();
      const out: number[] = [];
      for (let i = 0; i < n && out.length < limit; i++) if (t === "" || (names[i] as string).toLowerCase().includes(t)) out.push(i);
      return out;
    },
  };
  return self;
}

describe("GeneSelector (C-25)", () => {
  const props = () => ({ missing: [] as string[], onText: vi.fn(), onToggle: vi.fn(), onClear: vi.fn() });

  it("draws only the rows in view of a list of tens of thousands, and the count in words", () => {
    const names = genes(40000);
    const root = mount(<GeneSelector names={names} chosen={[]} {...props()} />);
    expect(root.querySelector(".cnx-gene-popup")).toBeNull();
    focus(root);
    const rows = qa(root, ".cnx-gene-list .cnx-gene");
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.length).toBeLessThan(30);
    expect(q(root, ".cnx-gene-room").style.height).toBe(`${MOST_MATCHES * GENE_ROW}px`);
    expect(q(root, ".cnx-gene-popup .cnx-hint").textContent).toBe("5,000+ of 40,000 genes");
    type(q<HTMLInputElement>(root, "input"), "G0399");
    expect(qa(root, ".cnx-gene-list .cnx-gene").map((r) => r.textContent)).toContain("G03990");
    expect(q(root, ".cnx-gene-popup .cnx-hint").textContent).toBe("10 of 40,000 genes");
  });

  it("takes names typed and sent with Enter, picks from the list with the mouse and the arrows, and says N chosen with None", () => {
    const p = props();
    const root = mount(<GeneSelector names={genes(50)} chosen={["G00001", "G00002"]} {...p} label="Gene(s)" />);
    expect(q(root, ".cnx-field-count").textContent).toBe("2 chosen");
    expect(q(root, ".cnx-more").textContent).toBe("2+");
    click(q(root, ".cnx-field-tools button"));
    expect(p.onClear).toHaveBeenCalledTimes(1);
    focus(root);
    const input = q<HTMLInputElement>(root, "input");
    type(input, "G00003 G00004");
    key(input, "Enter");
    expect(p.onText).toHaveBeenLastCalledWith("G00003 G00004");
    down(qa(root, ".cnx-gene-list .cnx-gene")[5] as Element);
    expect(p.onToggle).toHaveBeenLastCalledWith("G00005");
    type(input, "G0001");
    key(input, "ArrowDown");
    key(input, "ArrowDown");
    key(input, "Enter");
    expect(p.onToggle).toHaveBeenLastCalledWith("G00011");
    // all the chosen ones are listed first, each with a cross
    expect(qa(root, ".cnx-chosen button").map((b) => b.getAttribute("aria-label"))).toEqual(["Remove G00001", "Remove G00002"]);
  });

  it("is a field of one gene with `single`: the box holds the name, a pick or Enter takes it, and the cross puts it away", () => {
    const p = props();
    const root = mount(<GeneSelector single names={genes(50)} chosen={["G00007"]} {...p} label="Gene" inputId="g" />);
    const input = q<HTMLInputElement>(root, "input");
    expect(input.value).toBe("G00007");
    click(q(root, ".cnx-field-clear"));
    expect(p.onClear).toHaveBeenCalledTimes(1);
    focus(root);
    down(qa(root, ".cnx-gene-list .cnx-gene")[3] as Element);
    expect(p.onToggle).toHaveBeenLastCalledWith("G00003");
    focus(root);
    type(q<HTMLInputElement>(root, "input"), "G00042");
    key(q(root, "input"), "Enter");
    expect(p.onText).toHaveBeenLastCalledWith("G00042");
  });

  it("is \"Select a gene...\" when empty and a single field", () => {
    const root = mount(<GeneSelector single names={genes(5)} chosen={[]} {...props()} />);
    expect(q<HTMLInputElement>(root, "input").placeholder).toBe("Select a gene...");
    const many = mount(<GeneSelector names={genes(5)} chosen={[]} {...props()} />);
    expect(q<HTMLInputElement>(many, "input").placeholder).toBe("Search, or paste a list of genes");
  });

  it("scrolls to the active row and stops at the ends", () => {
    expect(scrollFor(0, 3, 192, GENE_ROW)).toBe(0);
    expect(scrollFor(0, 20, 192, GENE_ROW)).toBe(20 * GENE_ROW + GENE_ROW - 192);
    expect(scrollFor(500, 2, 192, GENE_ROW)).toBe(2 * GENE_ROW);
    expect(stepRow(-1, 1, 10)).toBe(0);
    expect(stepRow(-1, -1, 10)).toBe(9);
    expect(stepRow(9, 1, 10)).toBe(9);
    expect(stepRow(0, -1, 10)).toBe(0);
    expect(stepRow(3, 1, 0)).toBe(-1);
  });

  it("tells the page which gene the pointer is on", () => {
    const onHover = vi.fn();
    const root = mount(<GeneSelector names={genes(20)} chosen={[]} {...props()} onHover={onHover} />);
    focus(root);
    act(() => {
      (qa(root, ".cnx-gene")[2] as Element).dispatchEvent(new MouseEvent("mouseenter"));
    });
    expect(onHover).toHaveBeenLastCalledWith("G00002");
  });
});

describe("RgbFields (C-24)", () => {
  it("is one field with the total label, a coloured dot and the placeholder `gene` for each channel", () => {
    const root = mount(<RgbFields names={genes(30)} channels={["G00001", "", ""]} onChange={() => undefined} note="Each channel is scaled on its own." />);
    expect(q(root, ".cnx-label").textContent).toBe("Co-expression (R / G / B)");
    expect(q(root, ".cnx-rgb").getAttribute("role")).toBe("group");
    const inputs = qa<HTMLInputElement>(root, ".cnx-channel input");
    expect(inputs.map((i) => i.getAttribute("aria-label"))).toEqual(["Red channel gene", "Green channel gene", "Blue channel gene"]);
    expect(inputs.map((i) => i.placeholder)).toEqual(["gene", "gene", "gene"]);
    expect(inputs[0]?.value).toBe("G00001");
    expect(qa(root, ".cnx-channel-dot")).toHaveLength(3);
    expect(q(root, ".cnx-hint").textContent).toBe("Each channel is scaled on its own.");
  });

  it("searches the genes in a list, takes a pick, and takes what was typed when the box is left (empty clears the channel)", () => {
    const onChange = vi.fn();
    const root = mount(<RgbFields names={genes(30)} channels={["G00001", "", ""]} onChange={onChange} />);
    const green = q<HTMLInputElement>(root, "input[aria-label='Green channel gene']");
    act(() => green.focus());
    type(green, "G0002");
    expect(qa(root, ".cnx-gene-list .cnx-gene").map((r) => r.textContent)).toEqual(["G00020", "G00021", "G00022", "G00023", "G00024", "G00025", "G00026", "G00027", "G00028", "G00029"]);
    down(qa(root, ".cnx-gene-list .cnx-gene")[1] as Element);
    expect(onChange).toHaveBeenLastCalledWith(1, "G00021");
    const red = q<HTMLInputElement>(root, "input[aria-label='Red channel gene']");
    act(() => red.focus());
    type(red, "");
    act(() => red.blur());
    expect(onChange).toHaveBeenLastCalledWith(0, "");
  });

  it("is three plain boxes while the gene names are not there yet", () => {
    const onChange = vi.fn();
    const root = mount(<RgbFields names={null} channels={["", "", ""]} onChange={onChange} />);
    const blue = q<HTMLInputElement>(root, "input[aria-label='Blue channel gene']");
    act(() => {
      blue.value = "X";
      blue.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onChange).toHaveBeenLastCalledWith(2, "X");
  });
});

describe("PointSize (C-20)", () => {
  it("is the slider, and with `auto` a small switch at the right of the label with the old words as its title", () => {
    const onChange = vi.fn();
    const onAuto = vi.fn();
    const root = mount(<PointSize min={0.25} max={4} step={0.25} value={1} onChange={onChange} />);
    expect(q(root, "label").textContent).toBe("Point size");
    expect(root.querySelector(".cnx-switch")).toBeNull();
    again(<PointSize min={0.25} max={4} step={0.25} value={1} onChange={onChange} auto={{ on: false, onChange: onAuto }} />);
    const sw = q(root, ".cnx-switch-small");
    expect(sw.textContent).toBe("Auto");
    expect(sw.getAttribute("title")).toBe(AUTO_TITLE);
    expect(q<HTMLInputElement>(root, "input[type=range]").disabled).toBe(false);
    click(q(sw, "input"));
    expect(onAuto).toHaveBeenLastCalledWith(true);
    again(<PointSize min={0.25} max={4} step={0.25} value={1} onChange={onChange} auto={{ on: true, onChange: onAuto }} />);
    expect(q<HTMLInputElement>(root, "input[type=range]").disabled).toBe(true);
    expect(q<HTMLInputElement>(root, ".cnx-switch-small input").checked).toBe(true);
  });
});
