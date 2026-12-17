// Gene ID conversion (native Preact + TypeScript, zero DT dependency).
// Loads static gzipped TSV reference tables directly in the browser, with
// client-side search, sorting, pagination, row selection, copy and CSV export.
import type { VNode } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Box, LoadingCard, PageHeader, Select } from "@cnx/ui";
import type { PageProps } from "../../shell/shell";
import { statsReport } from "../report";

export type Organism = "hg38" | "mm10";

const ORGANISMS: ReadonlyArray<{ value: Organism; label: string }> = [
  { value: "hg38", label: "Human (hg38)" },
  { value: "mm10", label: "Mouse (mm10)" },
];

const COLUMNS: readonly string[] = ["GENCODE", "Ensembl", "HAVANA", "Symbol", "Type"];
const PAGE_SIZES: readonly number[] = [20, 50, 100, 500];

const tableCache = new Map<Organism, string[][]>();

async function loadGeneIdTable(organism: Organism): Promise<string[][]> {
  const cached = tableCache.get(organism);
  if (cached !== undefined) return cached;
  const resp = await fetch(`cnx-geneid/${organism}.tsv.gz`);
  if (!resp.ok) throw new Error(`Failed to load ${organism} gene ID table (${resp.status})`);
  const buf = new Uint8Array(await resp.arrayBuffer());
  let text: string;
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b && typeof DecompressionStream !== "undefined") {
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
  const [organism, setOrganism] = useState<Organism>("hg38");
  const [rows, setRows] = useState<string[][] | null>(() => tableCache.get("hg38") ?? null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ column: number; descending: boolean } | null>(null);
  const [size, setSize] = useState(50);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const snapshot = useRef<Record<string, unknown>>({ kind: "gene_id_conversion", ready: false, rows: 0 });

  useEffect(() => {
    let live = true;
    const cached = tableCache.get(organism);
    if (cached !== undefined) {
      setRows(cached);
      setError(null);
      setSelected(new Set());
      setPage(0);
      snapshot.current = { kind: "gene_id_conversion", ready: true, organism, rows: cached.length };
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
        snapshot.current = { kind: "gene_id_conversion", ready: true, organism, rows: data.length };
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

  const exportRows = (): string[][] => {
    if (rows === null) return [];
    const ids = selected.size > 0 ? filtered.filter((i) => selected.has(i)) : filtered;
    return ids.map((i) => rows[i]!);
  };

  const handleCopy = () => {
    const data = exportRows();
    const tsv = [COLUMNS.join("\t"), ...data.map((r) => r.join("\t"))].join("\n");
    void navigator.clipboard?.writeText(tsv);
  };

  const handleCsv = () => {
    const csv = toCsv(COLUMNS, exportRows());
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gene_id_conversion_${organism}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
    <div id="cnx-stat-gene_id_conversion" class="cnx-page cnx-geneid-page">
      <PageHeader title="Gene ID conversion" />
      <Box title="Reference table">
        <div class="cnx-toolbar" style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap", marginBottom: "12px" }}>
          <Select
            label="Organism"
            value={organism}
            options={ORGANISMS.map((o) => ({ value: o.value, label: o.label }))}
            onChange={(v) => setOrganism(v as Organism)}
          />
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
          <button type="button" onClick={handleCopy} disabled={rows === null}>
            Copy{selected.size > 0 ? ` (${selected.size})` : ""}
          </button>
          <button type="button" onClick={handleCsv} disabled={rows === null}>
            CSV{selected.size > 0 ? ` (${selected.size})` : ""}
          </button>
        </div>
        {error !== null ? (
          <p class="cnx-error">{error}</p>
        ) : rows === null ? (
          <LoadingCard text="Loading gene ID reference table..." />
        ) : (
          <div class="cnx-paged" aria-label="Gene ID conversion table">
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
                      <tr key={idx} class={isSel ? "selected" : undefined} onClick={() => toggleRow(idx)}>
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
              <label>
                Show{" "}
                <select
                  value={String(size)}
                  onChange={(e) => {
                    setSize(Number((e.currentTarget as HTMLSelectElement).value));
                    setPage(0);
                  }}
                >
                  {PAGE_SIZES.map((s) => (
                    <option key={s} value={String(s)}>
                      {s}
                    </option>
                  ))}
                </select>{" "}
                entries
              </label>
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
