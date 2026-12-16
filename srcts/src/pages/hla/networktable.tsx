// The Network data tab of the HLA and TCR motifs page (HLA-020 to HLA-022): the rows behind the network on the Motif
// Network tab, as a table of nodes or of observations, with a filter on every column, 25 rows a page and a CSV file of
// what is listed. The rows follow the chain, the smallest motif size and the unconnected switch of the other tab, and
// only the selected nodes when some are selected there.
import type { VNode } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Manifest } from "@cnx/protocol";
import { saveBlob } from "@cnx/charts";
import { Select, VirtualTable } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { ColumnReader } from "../projection/columnreader";
import { statsReport } from "../stats/report";
import { defaultChain, whyNoNetwork } from "./data";
import type { Chain, Network } from "./data";
import type { HlaLink, Scoped } from "./link";
import { specKey } from "./scope";
import { arrange, cellTable, clusterNumbers, csvName, nodeTable, SAMPLES, toCsv, unitWords } from "./nettable";
import type { Grain, NetTable, Sorting } from "./nettable";
import { componentSizes, viewOf } from "./view";

export const PAGE_LENGTH = 25;
/** A table of more rows than this is scrolled, not paged: only the rows in view are drawn (FP-05). */
export const VIRTUAL_ROWS = 25_000;
const BODY_HEIGHT = 360;
const COLUMN_WIDTH = 150;
export const NO_ROWS = "No rows in the current network scope.";
const PAGE = "hla_tcr_motifs";

/** The nodes the table lists: the nodes of the view, and of those the ones selected on the Motif Network when some are. */
export function nodesOf(net: Network, min: number, unconnected: boolean, selected: readonly number[] | null): { nodes: Uint32Array; clusters: Int32Array } {
  const view = viewOf(net, componentSizes(net.comp), min, unconnected);
  const only = selected === null ? null : new Set(selected);
  const list: number[] = [];
  for (let i = 0; i < net.n; i++) if (view.shown[i] === 1 && (only === null || only.has(i))) list.push(i);
  return { nodes: Uint32Array.from(list), clusters: clusterNumbers(net.comp, view.shown) };
}

/** A cell of the samples column: the first sample and an ellipsis, the whole list on hover (HLA-020). */
export function SampleCell({ text }: { text: string }): VNode {
  if (!text.includes(",")) return <span>{text}</span>;
  return <span title={text}>{`${text.split(",")[0]}…`}</span>;
}

function readerOf(manifest: Manifest, ds: PageProps["dataset"]): { has: (name: string) => boolean; text: (name: string) => Promise<(cell: number) => string> } {
  const reader = new ColumnReader(ds, manifest);
  return { has: (name) => manifest.meta.some((m) => m.name === name), text: (name) => reader.text(name) };
}

interface Made {
  table: NetTable;
  key: string;
}

export function NetworkData(props: PageProps & { link: HlaLink; virtualFrom?: number }): VNode {
  const { dataset, report, link } = props;
  const virtualFrom = props.virtualFrom ?? VIRTUAL_ROWS;
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [base, setBase] = useState<Network | null>(null);
  const [scoped, setScoped] = useState<Scoped | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [grain, setGrain] = useState<Grain>("node");
  const [made, setMade] = useState<Made | null>(null);
  const [filters, setFilters] = useState<string[]>([]);
  const [sorting, setSorting] = useState<Sorting | null>(null);
  const [page, setPage] = useState(0);
  const [pageLength, setPageLength] = useState(PAGE_LENGTH);
  const [search, setSearch] = useState("");
  const [exported, setExported] = useState<{ file: string; rows: number } | null>(null);
  const snapshot = useRef<Record<string, unknown>>({ kind: "hla_network_table", ready: false });

  useEffect(() => {
    let live = true;
    void dataset.manifest().then(
      (m) => live && setManifest(m),
      (e: unknown) => live && setFailure(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [dataset]);

  const hla = manifest?.hla ?? null;
  const chains: readonly Chain[] = hla === null ? [] : hla.chains;
  // opened before the Motif Network: the page opens on the chain it would have opened on
  useEffect(() => {
    const first = defaultChain(chains);
    link.seedCohort(manifest?.hla);
    if (link.chain.peek() === null && first !== undefined) link.setChain(first);
  }, [manifest]);
  const chain = chains.find((c) => c.id === link.chain.value);
  const min = link.minSize.value;
  const unconnected = link.unconnected.value;
  const kept = link.selected.value;
  const selected = kept !== null && chain !== undefined && kept.chain === chain.id ? kept.nodes : null;

  // what the table is of: the chain, the grain and the view
  const spec = link.scope.value;
  const scopeText = String(link.split.value) + specKey(spec);
  const wanted = chain === undefined ? "" : `${chain.id}|${grain}|${min}|${unconnected}|${scopeText}|${selected === null ? "-" : selected.join(",")}`;

  // the network of the chain
  useEffect(() => {
    setBase(null);
    if (chain === undefined || chain.status !== "ok") return undefined;
    let live = true;
    link.network(dataset, chain).then(
      (n) => live && setBase(n),
      (e: unknown) => live && setFailure(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [dataset, link, chain?.id]);

  // the network as the scope and the cohort of the Motif Network leave it (HLA-020)
  useEffect(() => {
    setScoped(null);
    if (base === null || manifest === null || chain === undefined || chain.status !== "ok") return undefined;
    let live = true;
    link.scoped(dataset, manifest, chain, base).then(
      (s) => live && setScoped(s),
      (e: unknown) => live && setFailure(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [base, manifest, scopeText, chain?.id]);
  const net = scoped === null ? null : scoped.net;

  const rows = useMemo(() => (net === null ? null : nodesOf(net, min, unconnected, selected)), [net, min, unconnected, selected]);

  // the table of the grain
  useEffect(() => {
    if (net === null || hla === null || rows === null || manifest === null || chain === undefined) {
      setMade(null);
      return undefined;
    }
    let live = true;
    const done = (table: NetTable) => {
      if (!live) return;
      setMade({ table, key: wanted });
      setFilters(table.columns.map(() => ""));
      setSorting(null);
      setSearch("");
      setPage(0);
    };
    const pair = spec.kind === "pair" && spec.pairI !== null && spec.pairII !== null ? { one: spec.pairI, two: spec.pairII } : undefined;
    if (grain === "node") done(nodeTable(net, hla, rows.nodes, rows.clusters, pair === undefined ? undefined : { ...pair, ...(scoped?.restricted === null || scoped === null ? {} : { sides: scoped.restricted.sides }) }));
    else {
      const side = scoped?.cells?.side;
      void cellTable(net, hla, rows.nodes, readerOf(manifest, dataset), side === undefined ? undefined : { side, ...(pair === undefined ? {} : { pair }) }).then(done, (e: unknown) => live && setFailure(e instanceof Error ? e.message : String(e)));
    }
    return () => {
      live = false;
    };
  }, [net, rows, grain, manifest, wanted]);

  // the table of the grain and the view asked for; while another is being made there is none
  const table = made !== null && made.key === wanted ? made.table : null;
  const order = useMemo(() => (table === null ? null : arrange(table, filters, sorting, search)), [table, filters, sorting, search]);
  // by the rows of the table, not of the filtered list, so that typing in a filter does not change the table under the reader
  const scrolled = table !== null && table.rows > virtualFrom;
  const pages = order === null ? 1 : Math.max(1, Math.ceil(order.length / pageLength));
  const at = Math.min(page, pages - 1);
  const shown = order === null ? [] : Array.from(order.subarray(at * pageLength, (at + 1) * pageLength));
  const unit = unitWords(hla ?? { observation_unit: "cell" });
  const noNetwork = chain === undefined ? null : whyNoNetwork(chain);

  snapshot.current = {
    kind: "hla_network_table",
    ready: failure !== null || (manifest !== null && (chain === undefined || chain.status !== "ok" || table !== null)),
    chain: chain?.chain ?? null,
    chains: chains.map((c) => c.chain),
    grain,
    grains: ["node", "cell"],
    unit: unit.plural,
    minSize: min,
    showUnconnected: unconnected,
    selectedNodes: selected === null ? null : selected.length,
    message: noNetwork ?? (table !== null && table.rows === 0 ? NO_ROWS : null),
    columns: table === null ? [] : [...table.columns],
    rows: table === null ? [] : shown.map((r) => table.columns.map((_, c) => table.text(c, r))),
    total: order === null ? 0 : order.length,
    unfiltered: table === null ? 0 : table.rows,
    pageLength: scrolled ? null : pageLength,
    scrolled,
    scope: spec.kind,
    scopeNotes: scoped?.cells === null || scoped === null ? [] : scoped.cells.notes.map((n) => n.text),
    page: at,
    filters,
    sorting,
    exported,
    ...(failure === null ? {} : { error: failure }),
  };
  useEffect(() => {
    report(statsReport(PAGE, () => snapshot.current));
    return () => report(null);
  }, [report]);

  const download = () => {
    if (table === null || order === null) return;
    const file = csvName(table.grain);
    saveBlob(new Blob([toCsv(table, order)], { type: "text/csv;charset=utf-8" }), file);
    setExported({ file, rows: order.length });
  };
  const sortBy = (column: number) => {
    setSorting(sorting !== null && sorting.column === column ? (sorting.descending ? null : { column, descending: true }) : { column, descending: false });
    setPage(0);
  };

  return (
    <section class="cnx-hla-table" data-status={table === null ? "loading" : "ready"}>
      <div class="cnx-controls">
        {chains.length > 1 && chain !== undefined && (
          <Select
            label="Chain"
            value={chain.id}
            options={chains.map((c) => ({ value: c.id, label: c.chain }))}
            onChange={(v) => {
              const next = chains.find((c) => c.id === v);
              if (next !== undefined) link.setChain(next);
            }}
          />
        )}
        <div class="cnx-radio-row" role="radiogroup" aria-label="Rows">
          <span class="cnx-label">Rows:</span>
          {(["node", "cell"] as const).map((g) => (
            <label key={g} class="cnx-check">
              <input type="radio" name="hla-grain" value={g} checked={grain === g} onChange={() => setGrain(g)} /> {g === "node" ? "By motif (node)" : `By ${unit.singular}`}
            </label>
          ))}
        </div>
      </div>
      <p class="cnx-note" data-note="hla-table">
        {`The rows behind the network shown on Motif Network, under the current chain, scope, allele and minimum motif size (${min}) and ${unconnected ? "with" : "without"} the unconnected CDR3s. 'By motif' is one row per CDR3 node; 'By ${unit.singular}' is one row per ${unit.singular}.`}
        {selected === null ? "" : ` Only the ${selected.length.toLocaleString("en-US")} nodes selected on Motif Network are listed.`}
        {scoped?.cells === null || scoped === null ? "" : ` ${scoped.cells.notes[0]?.text ?? ""}.`}
      </p>
      {failure !== null && (
        <p class="cnx-error" role="alert">
          {failure}
        </p>
      )}
      {noNetwork !== null && (
        <p class="cnx-hint" data-message="hla-table">
          {noNetwork}
        </p>
      )}
      {noNetwork === null && table !== null && table.rows === 0 && (
        <p class="cnx-hint" data-message="hla-table">
          {NO_ROWS}
        </p>
      )}
      {table !== null && table.rows > 0 && (
        <div class="cnx-paged-foot">
          {!scrolled && (
            <label>
              Show{" "}
              <select aria-label="Rows per page" value={pageLength} onChange={(e) => {
                setPageLength(Number(e.currentTarget.value));
                setPage(0);
              }}>
                {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>{" "}
              entries
            </label>
          )}
          <label>
            Search{" "}
            <input type="search" aria-label="Search network data" value={search} onInput={(e) => {
              setSearch(e.currentTarget.value);
              setPage(0);
            }} />
          </label>
        </div>
      )}
      {table !== null && table.rows > 0 && order !== null && scrolled && (
        <div class="cnx-paged cnx-scrolled" aria-label="Network data" data-scrolled>
          {order.length === 0 ? (
            <p class="cnx-hint">No matching entries</p>
          ) : (
            <VirtualTable
              key={`${table.grain}|${table.columns.join("\u0001")}`}
              label="Network data"
              columns={table.columns.map((c) => ({ key: c, title: c, width: COLUMN_WIDTH }))}
              rowCount={order.length}
              sort={sorting}
              onSort={sortBy}
              filters={filters}
              onFilter={(k, text) => {
                const next = filters.slice();
                next[k] = text;
                setFilters(next);
              }}
              height={BODY_HEIGHT}
              cell={(r, c) => table.text(c, order[r] as number)}
            />
          )}
          <div class="cnx-paged-foot">
            <span class="cnx-paged-info" role="status">
              {`Showing all ${order.length.toLocaleString("en-US")} entries, scrolled${order.length === table.rows ? "" : ` (filtered from ${table.rows.toLocaleString("en-US")})`}`}
            </span>
          </div>
        </div>
      )}
      {table !== null && table.rows > 0 && order !== null && !scrolled && (
        <div class="cnx-paged" aria-label="Network data">
          <div class="cnx-paged-scroll">
            <table>
              <thead>
                <tr>
                  {table.columns.map((c, k) => (
                    <th key={c} class={table.numeric[k] === true ? "cnx-num" : undefined} aria-sort={sorting?.column === k ? (sorting.descending ? "descending" : "ascending") : "none"}>
                      <button type="button" class="cnx-paged-sort" onClick={() => sortBy(k)}>
                        {c}
                      </button>
                    </th>
                  ))}
                </tr>
                <tr class="cnx-paged-filter">
                  {table.columns.map((c, k) => (
                    <th key={c}>
                      <input
                        type="text"
                        aria-label={`Filter ${c}`}
                        value={filters[k] ?? ""}
                        onInput={(e) => {
                          const next = filters.slice();
                          next[k] = (e.currentTarget as HTMLInputElement).value;
                          setFilters(next);
                          setPage(0);
                        }}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r}>
                    {table.columns.map((c, k) => (
                      <td key={c} class={table.numeric[k] === true ? "cnx-num" : undefined}>
                        {k === table.samples && c === SAMPLES ? <SampleCell text={table.text(k, r)} /> : table.text(k, r)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div class="cnx-paged-foot">
            <span class="cnx-paged-info" role="status">
              {order.length === 0 ? "No matching entries" : `Showing ${at * pageLength + 1} to ${at * pageLength + shown.length} of ${order.length} entries${order.length === table.rows ? "" : ` (filtered from ${table.rows})`}`}
            </span>
            <span class="cnx-paged-nav">
              <button type="button" disabled={at === 0} onClick={() => setPage(at - 1)}>
                Previous
              </button>
              <button type="button" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>
                Next
              </button>
            </span>
          </div>
        </div>
      )}
      <div>
        <button type="button" data-action="download-csv" disabled={table === null} onClick={download}>
          Download CSV
        </button>
      </div>
    </section>
  );
}
