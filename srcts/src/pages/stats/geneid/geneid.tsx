// Gene ID conversion (native Preact + TypeScript, zero DT dependency).
// Loads static gzipped TSV reference tables directly in the browser, with
// client-side search, sorting, pagination, row selection, copy and CSV export.
import type { VNode } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Box, LoadingCard, PageHeader } from "@cnx/ui";
import type { PageProps } from "../../shell/shell";
import { statsReport } from "../report";

export type Organism = "hg38" | "mm10";

const COLUMNS = ["gencode", "ensembl", "havana", "symbol", "type"];
const size = 50;

function save(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const tableCache = new Map<Organism, string[][]>();

async function loadGeneIdTable(organism: Organism): Promise<string[][]> {
  const cached = tableCache.get(organism);
  if (cached !== undefined) return cached;
  const resp = await fetch(`cnx-geneid/${organism}.tsv.gz`);
  if (!resp.ok) throw new Error(`Failed to load ${organism} gene ID table (${resp.status})`);
  const buf = new Uint8Array(await resp.arrayBuffer());
  let text: string;
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
    text = await new Response(stream).text();
  } else {
    text = new TextDecoder().decode(buf);
  }
  const lines = text.split(/\r?\n/);
  const rows: string[][] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (line === undefined || line.length === 0) continue;
    rows.push(line.split("\t"));
  }
  tableCache.set(organism, rows);
  return rows;
}

function csvCell(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function toCsv(columns: readonly string[], rows: ReadonlyArray<readonly string[]>): string {
  const out = [columns.map(csvCell).join(",")];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    out.push(r.map(csvCell).join(","));
  }
  return out.join("\r\n");
}

export function GeneIdPage({ report }: PageProps): VNode {
  const [organism, setOrganism] = useState<Organism>("mm10");
  const [rows, setRows] = useState<string[][] | null>(() => tableCache.get("mm10") ?? null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ column: number; descending: boolean } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string>();
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const snapshot = useRef<Record<string, unknown>>({});
  useEffect(() => {
    let live = true;
    const cached = tableCache.get(organism);
    if (cached !== undefined) {
      setRows(cached);
      setError(null);
      setSelected(new Set());
      setPage(0);
      return;
    }
    setRows(null);
    setError(null);
    setSelected(new Set());
    setPage(0);
    void loadGeneIdTable(organism).then(
      (data) => {
        if (!live) return;
        setRows(data);
      },
      (e: unknown) => {
        if (!live) return;
        setError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      live = false;
    };
  }, [organism]);

  useEffect(() => {
    report(statsReport("gene_id_conversion", () => snapshot.current));
    return () => report(null);
  }, [report]);

  const filtered = useMemo(() => {
    if (rows === null) return [];
    const q = query.trim().toLowerCase();
    const indices: number[] = [];
    if (q.length === 0) {
      for (let i = 0; i < rows.length; i++) indices.push(i);
    } else {
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i]!;
        for (let c = 0; c < r.length; c++) {
          if ((r[c] ?? "").toLowerCase().includes(q)) {
            indices.push(i);
            break;
          }
        }
      }
    }
    if (sort !== null) {
      const col = sort.column;
      const sign = sort.descending ? -1 : 1;
      indices.sort((ia, ib) => {
        const a = rows[ia]![col] ?? "";
        const b = rows[ib]![col] ?? "";
        return a < b ? -sign : a > b ? sign : ia - ib;
      });
    }
    return indices;
  }, [rows, query, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const at = Math.min(page, pages - 1);
  const from = at * size;
  const shown = filtered.slice(from, from + size);

  const species = organism === "mm10" ? "mouse" : "human";
  snapshot.current = {
    kind: "gene_id_conversion",
    ready: rows !== null,
    error: error ?? undefined,
    controls: { organism: { value: species } },
    tables: rows === null ? {} : { table: { columns: COLUMNS, total: filtered.length, filters: false } },
  };
  const exportIndices = () => selected.size > 0 ? filtered.filter((i) => selected.has(i)) : filtered;
  const exportRows = () => exportIndices().map((i) => rows![i]!);
  const handleCopy = async () => {
    const tsv = [COLUMNS.join("\t"), ...exportRows().map((r) => r.join("\t"))].join("\n");
    try {
      if (navigator.clipboard !== undefined) {
        await navigator.clipboard.writeText(tsv);
        return;
      }
    } catch {
      // The legacy clipboard action also works on HTTP and in some frames.
    }
    const focus = document.activeElement;
    const field = document.createElement("textarea");
    field.value = tsv;
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    try {
      field.select();
      if (!document.execCommand("copy")) setExportError("The browser denied clipboard access.");
    } finally {
      field.remove();
      if (focus instanceof HTMLElement) focus.focus();
    }
  };
  const handleCsv = () => {
    const csv = toCsv(COLUMNS, exportRows());
    save(new Blob([csv], { type: "text/csv;charset=utf-8" }), `gene_id_conversion_${species}.csv`);
  };
  const handleExcel = async () => {
    setExportError(undefined);
    setExporting(true);
    const data = exportRows();
    try {
      const { geneIdWorkbook } = await import("./workbook");
      save(geneIdWorkbook(COLUMNS, data), `gene_id_conversion_${species}.xlsx`);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : String(error));
    } finally {
      setExporting(false);
    }
  };
  const handlePrint = () => {
    const popup = window.open("", "_blank");
    if (popup === null) {
      setExportError("Allow pop-ups to print this table.");
      return;
    }
    popup.opener = null;
    const doc = popup.document;
    doc.title = "Gene ID conversion";
    const table = doc.createElement("table");
    const header = table.createTHead().insertRow();
    for (const column of COLUMNS) {
      const cell = doc.createElement("th");
      cell.textContent = column;
      header.append(cell);
    }
    const body = table.createTBody();
    for (const row of exportRows()) {
      const tr = body.insertRow();
      for (const value of row) tr.insertCell().textContent = value;
    }
    doc.body.append(table);
    popup.print();
  };

  const toggleRow = (idx: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  return (
    <div id="cnx-stat-gene_id_conversion" class="cnx-page cnx-geneid">
      <PageHeader title="Gene ID conversion" />
      <Box
        title="Convert gene ID ↔ gene symbol"
        infoTitle="Gene ID/symbol conversion"
        info={
          <>
            <p>Map Gencode, Ensembl and Havana IDs to gene symbols and types. References: mouse M16; human 27.</p>
            <p>Click rows to select them. Copy, save or print the selected rows, or all matching rows when none is selected.</p>
          </>
        }
      >
        <div class="cnx-toolbar cnx-geneid-toolbar" style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap", marginBottom: "12px" }}>
          <label>
            Organism{" "}
            <select id="gene_id_conversion-organism" value={species}
              onChange={(e) => setOrganism(e.currentTarget.value === "mouse" ? "mm10" : "hg38")}>
              <option value="mouse">mouse</option>
              <option value="human">human</option>
            </select>
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
            Search
            <input
              type="search"
              value={query}
              placeholder="Filter genes..."
              onInput={(e) => {
                setQuery((e.currentTarget as HTMLInputElement).value);
                setPage(0);
              }}
            />
          </label>
          <button type="button" onClick={() => void handleCopy()} disabled={rows === null}>
            Copy{selected.size > 0 ? ` (${selected.size})` : ""}
          </button>
          <button type="button" onClick={() => void handleExcel()} disabled={rows === null || exporting}>
            {exporting ? "Preparing Excel…" : "Excel"}
          </button>
          <button type="button" onClick={handleCsv} disabled={rows === null}>
            CSV{selected.size > 0 ? ` (${selected.size})` : ""}
          </button>
          <button type="button" onClick={handlePrint} disabled={rows === null}>Print</button>
        </div>
        {exportError && <p role="alert">{exportError}</p>}
        {error !== null ? (
          <p class="cnx-error">{error}</p>
        ) : rows === null ? (
          <LoadingCard text="Loading gene ID reference table..." />
        ) : (
          <div id="gene_id_conversion-table" class="cnx-paged" aria-label="Gene ID conversion table">
            <div class="cnx-paged-scroll">
              <table class="cnx-native-table">
                <thead>
                  <tr>
                    {COLUMNS.map((c, k) => (
                      <th key={c} aria-sort={sort?.column === k ? (sort.descending ? "descending" : "ascending") : "none"}>
                        <button
                          type="button"
                          class="cnx-paged-sort"
                          onClick={() => setSort(sort?.column === k ? { column: k, descending: !sort.descending } : { column: k, descending: false })}
                        >
                          {c}
                          {sort?.column === k && <span aria-hidden="true">{sort.descending ? " ▾" : " ▴"}</span>}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((idx) => {
                    const r = rows[idx]!;
                    const isSel = selected.has(idx);
                    return (
                      <tr key={idx} aria-selected={isSel} class={isSel ? "selected" : undefined} onClick={() => toggleRow(idx)}>
                        {COLUMNS.map((_, k) => (
                          <td key={k}>{r[k] ?? ""}</td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div class="cnx-paged-foot">
              <span class="cnx-paged-info">
                {filtered.length === 0
                  ? "No entries"
                  : `Showing ${from + 1} to ${from + shown.length} of ${filtered.length.toLocaleString("en-US")} entries`}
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
      </Box>
    </div>
  );
}
