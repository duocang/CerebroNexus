// @vitest-environment happy-dom
// HLA-020 to HLA-022 (ST-12): the Network data tab as a reader sees it, on a network made by hand so that the values
// are known: a hundred nodes in three motifs, and sample names that carry HTML.
import { act } from "preact/test-utils";
import { render } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { PageReport } from "@cnx/bridge";
import type { PageProps } from "../src/pages/shell/shell";
import { HlaLink } from "../src/pages/hla/link";
import { NetworkData, nodesOf, NO_ROWS, PAGE_LENGTH, SampleCell, VIRTUAL_ROWS } from "../src/pages/hla/networktable";
import { cellTable, nodeTable } from "../src/pages/hla/nettable";
import { restrict } from "../src/pages/hla/scope";

type Stats = Record<string, unknown> & { ready: boolean; chain: string; columns: string[]; total: number; pageLength: number; page: number; grain: string; message: string | null; selectedNodes: number | null; exported: { file: string; rows: number } | null };

const N = 60;
const HTML = "<img src=x onerror=window.__owned=1>";

/** 60 nodes: 0-29 in one path, 30-49 in another, 50-59 alone; every node of the paths has two samples, the first of them HTML. */
function made(): { ds: Dataset; manifest: Manifest } {
  const comp = Uint32Array.from({ length: N }, (_, i) => (i < 30 ? 0 : i < 50 ? 1 : 2 + (i - 50)));
  const edges: number[] = [];
  for (let i = 0; i < 49; i++) if (i !== 29) edges.push(i, i + 1);
  const head = ["node_id", "cdr3", "v_gene", "j_gene", "v_gene_dist", "j_gene_dist", "samples_all", "sample", "sample_dist", "sample_origin", "cdr3_length", "motif_group", "motif_size", "motif_max_mismatch", "motif_consensus"];
  const lines = [head.join("\t")];
  for (let i = 0; i < N; i++) {
    const samples = i < 50 ? `${HTML},s2` : "s1";
    lines.push([`n${i}`, `CASS${String(i).padStart(3, "0")}F`, "TRBV3", "TRBJ1", "1 type: TRBV3 (1)", "1 type: TRBJ1 (1)", samples, "s1", "1 type: s1 (1)", i < 50 ? "Shared" : "s1", "11", `M${comp[i]}`, i < 30 ? "30" : i < 50 ? "20" : "1", "1", "CASS"].join("\t"));
  }
  const res = (name: string) => ({ path: `hla/000/${name}`, dtype: "packed", bytes: 1, hash: "md5:x", codec: "none" });
  const chain = { id: "000", chain: "TRB", status: "ok", message: null, n_cells: N, n_segments: N, n_nodes: N, n_edges: edges.length / 2, n_components: 12, n_motifs: 2, n_shown: 50, default_min_nodes: 2, graph: res("graph.bin"), members: res("members.bin"), nodes: { ...res("nodes.tsv.gz"), dtype: "text" }, node_columns: head };
  const manifest = {
    hla: { chains: [chain], initial_samples: ["s1", "s2"], filters: { sample: ["s1", "s2"] }, color_levels: {}, lineage_column: null, lineage_declared: false, tcr_selection: null, tcr_selection_detail: null, observation_unit: "cell", receptor_key: "cdr3", typing: false },
    meta: [],
  } as unknown as Manifest;
  const graph = {
    xy: new Float32Array(N * 2),
    count: Uint32Array.from({ length: N }, (_, i) => 1 + (i % 4)),
    comp,
    cluster: new Int32Array(N),
    edges: Uint32Array.from(edges),
  };
  const members = { start: Uint32Array.from({ length: N + 1 }, (_, i) => i), rows: Uint32Array.from({ length: N }, (_, i) => i) };
  const ds = {
    closed: false,
    fingerprint: "cnx1-test",
    manifest: async () => manifest,
    packed: async (r: { path: string }) => (r.path.endsWith("graph.bin") ? graph : members),
    text: async () => lines,
  } as unknown as Dataset;
  return { ds, manifest };
}

let host: HTMLElement;
let reports: Array<PageReport | null>;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  reports = [];
  delete (window as unknown as { __owned?: number }).__owned;
});
afterEach(() => {
  render(null, host);
  host.remove();
});

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) await act(async () => new Promise<void>((r) => setTimeout(r, 0)));
}

async function show(link = new HlaLink(), virtualFrom?: number): Promise<{ link: HlaLink; stats: () => Stats }> {
  const { ds } = made();
  const props = { dataset: ds, shell: {}, bridge: null, report: (r: PageReport | null) => reports.push(r), link, ...(virtualFrom === undefined ? {} : { virtualFrom }) } as unknown as PageProps & { link: HlaLink; virtualFrom?: number };
  await act(async () => render(<NetworkData {...props} />, host));
  await settle();
  return { link, stats: () => (reports.at(-1) as PageReport).stats?.() as Stats };
}

const rowsText = () => Array.from(host.querySelectorAll("tbody tr")).map((r) => Array.from(r.querySelectorAll("td")).map((c) => c.textContent));
const type = (el: HTMLInputElement, value: string) => act(() => {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("the Network data tab", () => {
  it("lists the 50 nodes of the motifs, 25 to a page, with the columns of the old table", async () => {
    const { stats } = await show();
    const s = stats();
    expect(s.ready).toBe(true);
    expect(s.chain).toBe("TRB");
    expect(s.columns).toEqual(["CDR3", "V", "J", "cells", "motif cluster", "samples", "sample origin"]);
    expect(s.total).toBe(50);
    expect(s.pageLength).toBe(PAGE_LENGTH);
    expect(rowsText().length).toBe(25);
    expect(host.querySelector(".cnx-paged-info")?.textContent).toBe("Showing 1 to 25 of 50 entries");
    // the next page
    await act(async () => (Array.from(host.querySelectorAll(".cnx-paged-nav button")).find((b) => b.textContent === "Next") as HTMLElement).click());
    expect(rowsText().length).toBe(25);
    expect(rowsText()[0]?.[0]).toBe("CASS025F");
    expect(host.querySelector(".cnx-paged-info")?.textContent).toBe("Showing 26 to 50 of 50 entries");
  });

  it("shows the first sample and an ellipsis with the whole list on hover, and takes the HTML in a sample name as text", async () => {
    await show();
    const cell = host.querySelectorAll("tbody tr")[0]?.querySelectorAll("td")[5] as HTMLElement;
    expect(cell.textContent).toBe(`${HTML}…`);
    expect(cell.querySelector("span")?.getAttribute("title")).toBe(`${HTML},s2`);
    expect(host.querySelector("img")).toBeNull();
    expect((window as unknown as { __owned?: number }).__owned).toBeUndefined();
    // a sample with no list shows as it is
    const alone = host.querySelector("table");
    expect(alone).not.toBeNull();
    const one = document.createElement("div");
    act(() => render(<SampleCell text="s1" />, one));
    expect(one.innerHTML).toBe("<span>s1</span>");
  });

  it("filters by column, searches the whole list of samples, and sorts", async () => {
    const { stats } = await show();
    const inputs = () => Array.from(host.querySelectorAll<HTMLInputElement>(".cnx-paged-filter input"));
    type(inputs()[0] as HTMLInputElement, "cass00");
    expect(stats().total).toBe(10);
    type(inputs()[0] as HTMLInputElement, "");
    // the filter looks at the whole list, not at what the cell shows
    type(inputs()[5] as HTMLInputElement, "s2");
    expect(stats().total).toBe(50);
    type(inputs()[5] as HTMLInputElement, "");
    type(inputs()[4] as HTMLInputElement, "2");
    expect(stats().total).toBe(20);
    type(inputs()[4] as HTMLInputElement, "");
    await act(async () => (host.querySelector("th button") as HTMLElement).click());
    await act(async () => (host.querySelector("th button") as HTMLElement).click());
    expect(rowsText()[0]?.[0]).toBe("CASS049F");
  });

  it("goes back to the first page when a filter changes, and says how many were left of how many", async () => {
    const { stats } = await show();
    await act(async () => (Array.from(host.querySelectorAll(".cnx-paged-nav button")).find((b) => b.textContent === "Next") as HTMLElement).click());
    expect(stats().page).toBe(1);
    type(host.querySelector(".cnx-paged-filter input") as HTMLInputElement, "cass01");
    expect(stats().page).toBe(0);
    expect(host.querySelector(".cnx-paged-info")?.textContent).toBe("Showing 1 to 10 of 10 entries (filtered from 50)");
  });

  it("follows the settings of the Motif Network (minimum size, unconnected) and lists only the selected nodes", async () => {
    const link = new HlaLink();
    const { stats } = await show(link);
    expect(stats().total).toBe(50);
    await act(async () => {
      link.unconnected.value = true;
    });
    await settle();
    expect(stats().total).toBe(60);
    await act(async () => {
      link.minSize.value = 25;
    });
    await settle();
    // the path of 30 only, and the nodes alone
    expect(stats().total).toBe(40);
    await act(async () => {
      link.selected.value = { chain: "000", nodes: [3, 4, 55] };
    });
    await settle();
    expect(stats().total).toBe(3);
    expect(stats().selectedNodes).toBe(3);
    expect(host.querySelector("[data-note=hla-table]")?.textContent).toMatch(/Only the 3 nodes selected on Motif Network are listed/);
    await act(async () => {
      link.selected.value = null;
    });
    await settle();
    expect(stats().total).toBe(40);
  });

  it("has a row for each observation in the other grain, and says there is nothing when the scope has no row", async () => {
    const { stats, link } = await show();
    await act(async () => (host.querySelector("input[value=cell]") as HTMLElement).click());
    await settle();
    const s = stats();
    expect(s.grain).toBe("cell");
    expect(s.columns).toEqual(["sample", "CDR3", "V", "J"]);
    expect(s.total).toBe(50);
    await act(async () => {
      link.minSize.value = 31;
    });
    await settle();
    expect(stats().total).toBe(0);
    expect(stats().message).toBe(NO_ROWS);
    expect(host.querySelector("table")).toBeNull();
  });

  it("downloads the rows that are listed, in full, under the name of the grain", async () => {
    const saved: Array<{ name: string; blob: Blob }> = [];
    const created = vi.fn((b: Blob) => {
      saved.push({ name: "", blob: b });
      return "blob:x";
    });
    (URL as unknown as { createObjectURL: unknown }).createObjectURL = created;
    (URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = () => undefined;
    const names: string[] = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      names.push(this.download);
    };
    try {
      const { stats } = await show();
      type(host.querySelector(".cnx-paged-filter input") as HTMLInputElement, "cass00");
      await act(async () => (host.querySelector("[data-action=download-csv]") as HTMLElement).click());
      expect(names).toEqual(["hla_network_node.csv"]);
      const text = await (saved[0] as { blob: Blob }).blob.text();
      const lines = text.split("\n");
      expect(lines[0]).toBe("CDR3,V,J,cells,motif cluster,samples,sample origin");
      // ten rows and the header, and the samples column holds the whole list
      expect(lines.length).toBe(12);
      expect(lines[1]).toBe(`CASS000F,TRBV3,TRBJ1,1,1,"${HTML},s2",Shared`);
      expect(stats().exported).toEqual({ file: "hla_network_node.csv", rows: 10 });
    } finally {
      HTMLAnchorElement.prototype.click = click;
    }
  });
});

describe("a table of more rows than the page holds in view (FP-05)", () => {
  it("is scrolled, not paged, above 25,000 rows, and draws only the rows in view", async () => {
    expect(VIRTUAL_ROWS).toBe(25_000);
    // the same 50 rows, with the limit put at 10
    const { stats } = await show(new HlaLink(), 10);
    expect(stats().total).toBe(50);
    expect(stats().pageLength).toBeNull();
    expect(host.querySelector("[data-scrolled]")).not.toBeNull();
    expect(host.querySelector(".cnx-paged-nav")).toBeNull();
    expect(host.querySelector(".cnx-paged-info")?.textContent).toBe("Showing all 50 entries, scrolled");
    const drawn = host.querySelectorAll(".cnx-body [role=row]").length;
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeLessThanOrEqual(50);
    expect(host.querySelector(".cnx-body [role=row] [role=gridcell]")?.textContent).toBe("CASS000F");
  });

  it("filters and sorts as the paged table does, and says how many of the rows are left", async () => {
    await show(new HlaLink(), 10);
    await type(host.querySelector('input[aria-label="Filter CDR3"]') as HTMLInputElement, "CASS04");
    await settle();
    expect(host.querySelector(".cnx-paged-info")?.textContent).toBe("Showing all 10 entries, scrolled (filtered from 50)");
    await type(host.querySelector('input[aria-label="Filter CDR3"]') as HTMLInputElement, "nothing");
    await settle();
    expect(host.textContent).toContain("No matching entries");
  });

  it("is the paged table again at or below the limit", async () => {
    await show(new HlaLink(), 50);
    expect(host.querySelector("[data-scrolled]")).toBeNull();
    expect(host.querySelector(".cnx-paged-nav")).not.toBeNull();
  });
});

describe("the rows of a scope (FP-05)", () => {
  // three nodes of one cell each, joined 0-1-2; the middle one has no cell in scope
  const net = {
    n: 3,
    xy: new Float32Array(6),
    count: Uint32Array.from([1, 1, 1]),
    comp: Uint32Array.from([0, 0, 0]),
    cluster: new Int32Array(3),
    edges: Uint32Array.from([0, 1, 1, 2]),
    start: Uint32Array.from([0, 1, 2, 3]),
    rows: Uint32Array.from([0, 1, 2]),
    table: new Map<string, readonly string[]>([
      ["cdr3", ["AAA", "BBB", "CCC"]],
      ["v_gene", ["V1", "V1", "V1"]],
      ["j_gene", ["J1", "J1", "J1"]],
      ["samples_all", ["s1", "s1", "s2"]],
      ["sample_origin", ["s1", "s1", "s2"]],
    ]),
  };
  const hla = { observation_unit: "cell", lineage_column: null, color_levels: {} } as never;

  it("lists the nodes that have a cell in scope, and not a motif the scope has split below the smallest size", () => {
    const scoped = restrict(net, Uint8Array.from([1, 0, 1]));
    expect(Array.from(nodesOf(scoped.net, 2, true, null).nodes)).toEqual([0, 2]);
    expect(Array.from(nodesOf(scoped.net, 2, false, null).nodes)).toEqual([]);
    // the network of all cells has all three as one motif
    expect(Array.from(nodesOf(net, 2, false, null).nodes)).toEqual([0, 1, 2]);
  });

  it("has the side of a pair as a column of the node rows and of the cell rows, and only the cells in scope", async () => {
    const scoped = restrict(net, Uint8Array.from([1, 2, 0]));
    const nodes = Uint32Array.from([0, 1]);
    const pair = { one: "A*02:01", two: "DRB1*15:01", sides: scoped.sides };
    const t = nodeTable(scoped.net, hla, nodes, Int32Array.from([1, 1, 0]), pair);
    const side = t.columns.indexOf("allele side");
    expect([t.text(side, 0), t.text(side, 1)]).toEqual(["A*02:01", "DRB1*15:01"]);
    const cells = await cellTable(net, hla, Uint32Array.from([0, 1, 2]), { has: () => false, text: async () => () => "" }, { side: Uint8Array.from([1, 2, 0]), pair });
    expect(cells.rows).toBe(2);
    const at = cells.columns.indexOf("allele side");
    expect([cells.text(at, 0), cells.text(at, 1)]).toEqual(["A*02:01", "DRB1*15:01"]);
  });
});
