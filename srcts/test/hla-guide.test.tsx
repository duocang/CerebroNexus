// @vitest-environment happy-dom
// The guide of the HLA and TCR motifs page (HLA-040): the topics of the old guide, the boundary of the page, a topic
// chosen from the rail, and the texts of the info buttons of the settings.
import { act } from "preact/test-utils";
import { render } from "preact";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PageHeader, Section } from "@cnx/ui";
import { AppearanceInfo, EvidenceInfo, GroupFiltersInfo, GROUP_FILTERS_TITLE, guideInfo, HlaGuide } from "../src/pages/hla/guide";
import { EVIDENCE_STATUS_HTML, GROUP_FILTERS_INFO, GUIDE_PICK_TOPIC, GUIDE_TABS, GUIDE_WARNING_HTML } from "../src/pages/hla/guide/index";

// the topics of HLA_GUIDE_TABS of the old Viewer, in its order
const OLD_TOPICS = ["Motif Network", "Network scope", "Colour", "Sample origin", "HLA Associations", "Data & QC", "Limits"];

let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  render(null, host);
  host.remove();
});

const mount = (node: preact.ComponentChild) => act(() => render(node, host));
const tabs = () => Array.from(host.querySelectorAll<HTMLButtonElement>(".cnx-hla-guide-tabs button"));

describe("the resources of the guide", () => {
  it("has the topics of the old guide, each with a figure, a summary and a text", () => {
    expect(GUIDE_TABS.map((t) => t.title)).toEqual(OLD_TOPICS);
    expect(new Set(GUIDE_TABS.map((t) => t.id)).size).toBe(OLD_TOPICS.length);
    for (const t of GUIDE_TABS) {
      expect(t.html).toContain("<svg");
      expect(t.html).toContain(t.summary);
      expect(t.summary.length).toBeGreaterThan(0);
      expect(t.html).toContain("How to read it");
      expect(t.html).toContain("hg-elements");
    }
  });

  it("keeps the words of the old texts", () => {
    expect(GUIDE_WARNING_HTML).toContain("This page reports co-occurrence, not restriction.");
    expect(GUIDE_PICK_TOPIC).toBe("Pick a topic on the left.");
    expect(EVIDENCE_STATUS_HTML).toContain("Validated restriction");
    expect(GROUP_FILTERS_INFO.title).toBe("Cohort filters for HLA & TCR Motifs");
    expect(GROUP_FILTERS_INFO.html).toContain("deterministic sample subset");
  });
});

describe("HlaGuide", () => {
  it("shows the boundary, the line to pick a topic, a rail of topics and the first topic", async () => {
    await mount(<HlaGuide />);
    expect(host.querySelector(".cnx-hla-guide-banner")?.textContent).toContain("This page reports co-occurrence, not restriction.");
    expect(host.querySelector(".cnx-hla-guide-pick")?.textContent).toBe("Pick a topic on the left.");
    expect(tabs().map((b) => b.textContent)).toEqual(OLD_TOPICS);
    expect(tabs()[0]?.getAttribute("aria-selected")).toBe("true");
    // the DOM of the test environment stops reading at the <style> inside an svg, so the text after the figure is only
    // checked on the resources; the figure itself is the one of the first topic
    expect(host.querySelector(".cnx-hla-guide-pane svg")).not.toBeNull();
    expect(host.querySelector(".cnx-hla-guide-pane")?.getAttribute("role")).toBe("tabpanel");
  });

  it("shows the topic of the tab that is pressed", async () => {
    await mount(<HlaGuide />);
    const figure = () => host.querySelector(".cnx-hla-guide-pane svg")?.getAttribute("viewBox");
    const before = figure();
    expect(before).toBe(/viewBox='([^']+)'/.exec(GUIDE_TABS[0]?.html ?? "")?.[1]);
    await act(() => tabs()[6]?.click());
    expect(tabs()[6]?.getAttribute("aria-selected")).toBe("true");
    expect(tabs()[0]?.getAttribute("aria-selected")).toBe("false");
    expect(host.querySelector(".cnx-hla-guide-pane")?.getAttribute("aria-labelledby")).toBe(tabs()[6]?.id);
    expect(figure()).toBe(/viewBox='([^']+)'/.exec(GUIDE_TABS[6]?.html ?? "")?.[1]);
    expect(figure()).not.toBe(before);
  });
});

describe("the info buttons", () => {
  it("opens the guide from the Info button of the page header", async () => {
    await mount(<PageHeader title="HLA & TCR Motifs" info={guideInfo()} />);
    await act(() => host.querySelector<HTMLButtonElement>(".cnx-page-info")?.click());
    expect(host.querySelector(".cnx-dialog h2")?.textContent).toBe("HLA & TCR Motifs — guide");
    expect(host.querySelectorAll(".cnx-hla-guide-tabs button").length).toBe(OLD_TOPICS.length);
    await act(() => host.querySelector<HTMLButtonElement>(".cnx-guide-close")?.click());
    expect(host.querySelector(".cnx-dialog")).toBeNull();
  });

  it("gives a section of the settings the text of the old info", async () => {
    await mount(
      <>
        <Section title="Evidence status" infoNode={<EvidenceInfo />} />
        <Section title="Cohort filters" infoTitle={GROUP_FILTERS_TITLE} infoNode={<GroupFiltersInfo />} />
        <Section title="Additional parameters" infoNode={<AppearanceInfo />} />
        <Section title="Plain" info="One paragraph." />
      </>,
    );
    const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>(".cnx-info-button"));
    expect(buttons.length).toBe(4);
    await act(() => buttons[0]?.click());
    expect(host.querySelector(".cnx-dialog-body")?.textContent).toContain("Validated restriction");
    await act(() => host.querySelector<HTMLButtonElement>(".cnx-dialog-close")?.click());
    await act(() => buttons[1]?.click());
    expect(host.querySelector(".cnx-dialog h2")?.textContent).toBe("Cohort filters for HLA & TCR Motifs");
    expect(host.querySelector(".cnx-dialog-body")?.textContent).toContain("combined with AND");
    await act(() => host.querySelector<HTMLButtonElement>(".cnx-dialog-close")?.click());
    await act(() => buttons[2]?.click());
    expect(host.querySelector(".cnx-dialog-body")?.textContent).toContain("Display-only controls.");
    await act(() => host.querySelector<HTMLButtonElement>(".cnx-dialog-close")?.click());
    await act(() => buttons[3]?.click());
    expect(host.querySelector(".cnx-dialog-body")?.textContent).toBe("One paragraph.");
  });
});
