// @vitest-environment happy-dom
// FP-13: a drop-down with headings (the old Gene expression page's "Projections" and "Trajectories").
import { act } from "preact/test-utils";
import { render } from "preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Select } from "@cnx/ui";
import type { Option } from "@cnx/ui";

let host: HTMLElement | null = null;
afterEach(() => {
  if (host !== null) render(null, host);
  host?.remove();
  host = null;
});

const OPTS: Option[] = [
  { value: "u", label: "umap", group: "Projections" },
  { value: "t", label: "tsne", group: "Projections" },
  { value: "p", label: "paga // paga_1", group: "Trajectories" },
];

describe("Select with groups", () => {
  it("writes a heading where a group begins, which is not an option and cannot be chosen", () => {
    const onChange = vi.fn();
    host = document.createElement("div");
    document.body.append(host);
    act(() => render(<Select label="Projection" options={OPTS} value="u" onChange={onChange} />, host as HTMLElement));
    act(() => (host?.querySelector("button") as HTMLElement).click());
    const heads = [...(host.querySelectorAll(".cnx-select-group") as NodeListOf<HTMLElement>)];
    expect(heads.map((h) => h.textContent)).toEqual(["Projections", "Trajectories"]);
    expect(heads.every((h) => h.getAttribute("role") === "presentation")).toBe(true);
    const options = [...host.querySelectorAll("[role=option]")];
    expect(options.map((o) => o.textContent)).toEqual(["umap", "tsne", "paga // paga_1"]);
    // the order is heading, options, heading, option
    const list = [...(host.querySelector("[role=listbox]") as HTMLElement).children].map((c) => c.getAttribute("role"));
    expect(list).toEqual(["presentation", "option", "option", "presentation", "option"]);
    act(() => {
      (options[2] as HTMLElement).dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    });
    expect(onChange).toHaveBeenCalledWith("p");
  });

  it("is a plain list when no option has a group", () => {
    host = document.createElement("div");
    document.body.append(host);
    act(() => render(<Select label="x" options={OPTS.map((o) => ({ value: o.value, label: o.label }))} value="u" onChange={() => undefined} />, host as HTMLElement));
    act(() => (host?.querySelector("button") as HTMLElement).click());
    expect(host.querySelectorAll(".cnx-select-group")).toHaveLength(0);
  });
});
