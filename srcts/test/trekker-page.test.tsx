// @vitest-environment happy-dom
// The head and the Info of the Trekker page (TRK-016): the title, the one line under it and the dialog with the drawing.
import { signal } from "@preact/signals";
import { Insights } from "../src/pages/trekker/insightsview";
import type { InsightsHost } from "../src/pages/trekker/insightsview";
import { render } from "preact";
import { PageHeader } from "@cnx/ui";
import { afterEach, describe, expect, it } from "vitest";
import { INFO_TITLE, SUBTITLE, TREKKER_INFO } from "../src/pages/trekker/guide";

const host = document.createElement("div");
document.body.append(host);
afterEach(() => render(null, host));

describe("the head of the Trekker page", () => {
  it("has the title, the old subtitle and an Info button that opens the explanation with its drawing", async () => {
    render(<PageHeader title="Trekker" subtitle={SUBTITLE} info={TREKKER_INFO} />, host);
    expect(host.querySelector("h1")?.textContent).toBe("Trekker");
    expect(host.querySelector(".cnx-page-meta")?.textContent).toBe("Compare physical position with transcriptome space for the same nuclei.");
    expect(host.querySelector("dialog")).toBeNull();
    const button = host.querySelector<HTMLButtonElement>("button.cnx-page-info");
    expect(button).not.toBeNull();
    button?.click();
    await Promise.resolve();
    const dialog = host.querySelector("dialog");
    expect(dialog?.querySelector("h2")?.textContent).toBe(INFO_TITLE);
    const figure = dialog?.querySelector("svg[data-figure=trekker]");
    expect(figure).not.toBeNull();
    // 12 nuclei in the tissue, 11 on the UMAP, the ones inside the lasso lit in both
    expect(figure?.querySelectorAll("circle").length).toBe(23);
    expect(figure?.querySelectorAll("circle.cnx-tg-lit").length).toBe(6);
    expect(dialog?.textContent).toContain("Linked selection");
    expect(dialog?.textContent).toContain("Inspect");
  });
});

it("opens the inspector from a host without a Trekker page or renderer", () => {
  const inspector: InsightsHost["inspector"] = {
    open: signal(true), tab: signal("cell" as const), record: signal(null),
    toggle: () => undefined, openTab: () => undefined,
  };
  const page: InsightsHost = {
    inspector,
    get info(): InsightsHost["info"] { throw new Error("the inspector does not read QC"); },
    examples: () => [], hasGenes: () => false, pictureName: () => null, setGene: async () => undefined,
  };
  render(<Insights session={page} />, host);
  expect(host.querySelector(".cnx-insights-empty")?.textContent).toContain("Click a nucleus");
  expect(host.querySelectorAll("[role=tab]")).toHaveLength(3);
});
