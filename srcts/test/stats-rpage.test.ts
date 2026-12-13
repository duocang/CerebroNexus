// @vitest-environment happy-dom
// ST-04 to ST-06: the probe's reading of a page R filled (selects, sentence, table).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readRPage } from "../src/pages/stats/rpage/read";

const page = "marker_genes";

// happy-dom has no layout; an element counts as shown when it is not hidden
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "getClientRects", {
    configurable: true,
    value(this: HTMLElement) {
      return this.closest("[hidden]") === null ? [{}] : [];
    },
  });
});
afterEach(() => {
  document.body.innerHTML = "";
  document.documentElement.classList.remove("shiny-busy");
});

const block = (inner: string): void => {
  document.body.innerHTML = `<div id="cnx-stat-${page}">${inner}</div>`;
};

const selects = `
  <label for="${page}-first">Method</label>
  <select id="${page}-first"><option value="a">A</option><option value="b" selected>B</option></select>
  <label for="${page}-second">Grouping variable</label>
  <select id="${page}-second"><option value="g">g</option></select>`;

const table = (info: string): string => `
  <div id="${page}-table"><div class="dataTables_wrapper">
    <div class="dataTables_scrollHead"><table><thead><tr><th>cell_type</th><th>score</th></tr><tr><td><input></td><td><input></td></tr></thead></table></div>
    <div class="dataTables_scrollBody"><table class="dataTable"><tbody>
      <tr><td>x</td><td>1.5</td></tr><tr><td>y</td><td>2.5</td></tr></tbody></table></div>
    <div class="dataTables_info">${info}</div>
  </div></div>`;

describe("readRPage", () => {
  it("is not ready without the block", () => {
    document.body.innerHTML = "";
    const s = readRPage(page);
    expect(s.ready).toBe(false);
    expect(s.first).toBeNull();
  });

  it("is not ready while the selects have no choices and nothing is said", () => {
    block(`<select id="${page}-first"></select>`);
    const s = readRPage(page);
    expect(s.ready).toBe(false);
    expect(s.first?.choices).toEqual([]);
  });

  it("reads the selects and a sentence", () => {
    block(`${selects}<div id="${page}-message">No markers found.</div>`);
    const s = readRPage(page);
    expect(s.ready).toBe(true);
    expect(s.first).toEqual({
      label: "Method",
      value: "b",
      choices: [
        { value: "a", label: "A" },
        { value: "b", label: "B" },
      ],
    });
    expect(s.message).toBe("No markers found.");
    expect(s.table).toBeNull();
  });

  it("reads the rows of the body and the counts of the info", () => {
    block(`${selects}${table("Showing 1 to 2 of 1,234 entries (filtered from 5,000 total entries)")}`);
    const s = readRPage(page);
    expect(s.ready).toBe(true);
    expect(s.table?.columns).toEqual(["cell_type", "score"]);
    expect(s.table?.rows).toEqual([
      ["x", "1.5"],
      ["y", "2.5"],
    ]);
    expect(s.table?.total).toBe(1234);
    expect(s.table?.unfiltered).toBe(5000);
    expect(s.table?.filters).toBe(true);
  });

  it("tells the Download button of the table's toolbar and the links it presses, which are out of sight", () => {
    block(`${selects}${table("Showing 1 to 2 of 2 entries")}<div class="cnx-result-downloads" hidden><a class="shiny-download-link">Download CSV</a><a class="shiny-download-link">Download Excel</a></div>`);
    (document.querySelector(`#${page}-table .dataTables_wrapper`) as HTMLElement).insertAdjacentHTML("afterbegin", `<button>Column visibility</button><button>Download</button>`);
    const s = readRPage(page);
    expect(s.table?.downloadMenu).toBe(true);
    expect(s.table?.columnMenu).toBe(true);
    expect(s.downloads).toEqual(["Download CSV", "Download Excel"]);
  });

  it("has no table until the rows have loaded", () => {
    block(`${selects}${table("")}`);
    const s = readRPage(page);
    expect(s.table).toBeNull();
    expect(s.ready).toBe(false);
  });

  it("is not ready while the app is busy", () => {
    block(`${selects}<div id="${page}-message">A sentence.</div>`);
    document.documentElement.classList.add("shiny-busy");
    expect(readRPage(page).ready).toBe(false);
  });
});
