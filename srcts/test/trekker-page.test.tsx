// @vitest-environment happy-dom
// The head and the Info of the Trekker page (TRK-016): the title, the one line under it and the dialog with the drawing.
import { render } from "preact";
import { afterEach, describe, expect, it } from "vitest";
import { PageHeader } from "../src/pages/scatter/pageheader";
import { INFO_TITLE, SUBTITLE, TREKKER_INFO } from "../src/pages/trekker/guide";

const host = document.createElement("div");
document.body.append(host);
afterEach(() => render(null, host));

describe("the head of the Trekker page", () => {
  it("has the title, the old subtitle and an Info button that opens the explanation with its drawing", async () => {
    render(<PageHeader title="Trekker" subtitle={SUBTITLE} subtitleId="trekker" info={TREKKER_INFO} />, host);
    expect(host.querySelector("h1")?.textContent).toBe("Trekker");
    expect(host.querySelector("[data-subtitle=trekker]")?.textContent).toBe("Compare physical position with transcriptome space for the same nuclei.");
    expect(host.querySelector("dialog")).toBeNull();
    const button = [...host.querySelectorAll("button")].find((b) => /info/i.test(b.textContent ?? "") || /info/i.test(b.getAttribute("aria-label") ?? ""));
    expect(button).toBeDefined();
    button?.click();
    await Promise.resolve();
    const dialog = host.querySelector("dialog");
    expect(dialog?.getAttribute("aria-label")).toBe(INFO_TITLE);
    const figure = dialog?.querySelector("svg[data-figure=trekker]");
    expect(figure).not.toBeNull();
    // 12 nuclei in the tissue, 11 on the UMAP, the ones inside the lasso lit in both
    expect(figure?.querySelectorAll("circle").length).toBe(23);
    expect(figure?.querySelectorAll("circle.cnx-tg-lit").length).toBe(6);
    expect(dialog?.textContent).toContain("Linked selection");
    expect(dialog?.textContent).toContain("Inspect");
  });
});
