// Unified native Preact table component + Shiny OutputBinding (.cnx-table-output).
// Replaces R DT / DataTables.js across Marker Genes, Most Expressed Genes,
// Enriched Pathways, Extra Material, and HLA/TCR pages with zero external deps.
import { render } from "preact";
import type { VNode } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";

export interface TablePayload {
  columns: string[];
  types: string[];
  choices?: string[][] | null;
  /** Columnar data: data[colIdx][rowIdx] */
  data: Array<Array<string | number | boolean | null>>;
  formats?: Record<string, string>;
  highlight?: boolean;
  scales?: Record<string, [number, number]>;
  bars?: string[];
  colors?: Record<string, string>;
  hide?: string[];
  filter?: boolean;
  pageLength?: number;
  pageLengths?: number[];
  downloads?: { csv?: string; xlsx?: string } | null;
  preservePage?: boolean;
  remote?: { total: number; unfiltered: number; offset: number } | null;
  emptyText?: string;
}

interface ColumnFilter {
  text?: string;
  min?: number | undefined;
  max?: number | undefined;
  values?: string[] | undefined;
}

function matchesColumn(value: string | number | boolean | null | undefined, filter: ColumnFilter): boolean {
  if (filter.text && !String(value ?? "").toLowerCase().includes(filter.text.trim().toLowerCase())) return false;
  if (filter.values && !filter.values.includes(String(value ?? ""))) return false;
  if (filter.min !== undefined || filter.max !== undefined) {
    return typeof value === "number" && value >= (filter.min ?? -Infinity) && value <= (filter.max ?? Infinity);
  }
  return true;
}

function formatCell(val: string | number | boolean | null | undefined, fmt: string | undefined): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "boolean") return val ? "TRUE" : "FALSE";
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return String(val);
    if (fmt === "integer") return Math.round(val).toLocaleString("en-US");
    if (fmt === "percent") return `${(val * 100).toFixed(2)}%`;
    if (fmt === "log_fc") return val.toFixed(3);
    if (fmt === "p_value" || fmt === "plain") {
      if (val === 0) return "0";
      const abs = Math.abs(val);
      return abs < 1e-3 || abs >= 1e5 ? val.toExponential(2) : Number(val.toPrecision(3)).toString();
    }
    return String(val);
  }
  return String(val);
}

const collator = new Intl.Collator("en", { numeric: true });

function badgeInk(bg: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(bg.trim());
  if (!m) return "#111";
  const n = parseInt(m[1]!, 16);
  const linear = (channel: number) => {
    const value = (channel & 255) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear(n >> 16) + 0.7152 * linear(n >> 8) + 0.0722 * linear(n);
  return (luminance + 0.05) ** 2 > 0.0525 ? "#000" : "#fff";
}

function setShinyInput(name: string, value: unknown): void {
  const w = window as unknown as { Shiny?: { setInputValue?: (k: string, v: unknown) => void } };
  w.Shiny?.setInputValue?.(name, value);
}

export function NativeTable({ id, payload }: { id: string; payload: TablePayload }): VNode {
  const cols = payload.columns ?? [];
  const types = payload.types ?? [];
  const data = payload.data ?? [];
  const remote = payload.remote != null;
  const nRows = data.length > 0 ? (data[0]?.length ?? 0) : 0;
  const sourceRows = payload.remote?.unfiltered ?? nRows;
  const sizes = payload.pageLengths && payload.pageLengths.length > 0 ? payload.pageLengths : [10, 20, 50, 100];
  const defaultSize = payload.pageLength ?? sizes[0] ?? 20;

  const [size, setSize] = useState(defaultSize);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{ col: number; desc: boolean } | null>(null);
  const [search, setSearch] = useState("");
  const [colFilters, setColFilters] = useState<Record<number, ColumnFilter>>({});
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(payload.hide ?? []));
  const [order, setOrder] = useState<number[]>([]);
  const [showCols, setShowCols] = useState(false);

  useEffect(() => {
    if (!payload.preservePage && !remote) {
      setPage(0);
    }
  }, [payload, remote]);
  const defaultHidden = JSON.stringify(payload.hide ?? []);
  useEffect(() => {
    setHidden(new Set(JSON.parse(defaultHidden) as string[]));
  }, [defaultHidden]);

  const visibleCols = useMemo(
    () => (order.length === cols.length ? order : cols.map((_, i) => i))
      .map((i) => ({ name: cols[i]!, i })).filter((c) => !hidden.has(c.name)),
    [cols, hidden, order],
  );

  const filtered = useMemo(() => {
    if (remote) return null;
    const q = search.trim().toLowerCase();
    const activeFilters = Object.entries(colFilters)
      .map(([index, filter]) => [Number(index), filter] as const)
      .filter(([, filter]) => filter.text || filter.values || filter.min !== undefined || filter.max !== undefined);

    if (!q && activeFilters.length === 0 && sort === null) return null;
    const indices: number[] = [];
    for (let r = 0; r < nRows; r++) {
      let ok = true;
      for (const [i, filter] of activeFilters) {
        if (!matchesColumn(data[i]?.[r], filter)) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      if (q.length > 0) {
        let hit = false;
        for (let c = 0; c < cols.length; c++) {
          if (String(data[c]?.[r] ?? "").toLowerCase().includes(q)) {
            hit = true;
            break;
          }
        }
        if (!hit) continue;
      }
      indices.push(r);
    }

    if (sort !== null) {
      const c = sort.col;
      const isNum = types[c] === "numeric";
      const sign = sort.desc ? -1 : 1;
      const colData = data[c] ?? [];
      indices.sort((ia, ib) => {
        const va = colData[ia];
        const vb = colData[ib];
        if (va === null || va === undefined) return vb === null || vb === undefined ? ia - ib : 1;
        if (vb === null || vb === undefined) return -1;
        if (isNum) {
          const na = Number(va);
          const nb = Number(vb);
          if (Number.isNaN(na)) return Number.isNaN(nb) ? ia - ib : 1;
          if (Number.isNaN(nb)) return -1;
          return na === nb ? ia - ib : sign * (na - nb);
        }
        const sa = String(va);
        const sb = String(vb);
        return sa === sb ? ia - ib : sign * collator.compare(sa, sb);
      });
    }
    return indices;
  }, [remote, nRows, data, cols.length, types, search, colFilters, sort]);

  useEffect(() => {
    if (!remote && payload.downloads) {
      // 1-based row indices for R-side filtered CSV/Excel download handlers
      setShinyInput(`${id}_rows_all`, filtered === null ? null : filtered.length === 0 ? [0] : filtered.map((i) => i + 1));
    }
  }, [id, filtered, payload.downloads, remote]);

  useEffect(() => {
    if (!remote) return;
    setShinyInput(`${id}_query`, {
      search,
      filters: Object.entries(colFilters).map(([column, filter]) => ({ column: Number(column) + 1, ...filter })),
      sort: sort === null ? null : { column: sort.col + 1, desc: sort.desc },
      size,
      page,
    });
  }, [id, remote, search, colFilters, sort, size, page]);

  const count = payload.remote?.total ?? filtered?.length ?? nRows;
  const pages = Math.max(1, Math.ceil(count / size));
  const at = Math.min(page, pages - 1);
  const from = payload.remote?.offset ?? at * size;
  const shown = remote ? Array.from({ length: nRows }, (_, i) => i) : filtered === null
    ? Array.from({ length: Math.min(size, count - from) }, (_, i) => from + i)
    : filtered.slice(from, from + size);

  const setColumnFilter = (index: number, patch: Partial<ColumnFilter>) => {
    setColFilters((prev) => ({ ...prev, [index]: { ...prev[index], ...patch } }));
    setPage(0);
  };

  const clickDownload = (elId?: string) => {
    if (!elId) return;
    const a = document.getElementById(elId);
    if (a) a.click();
  };

  return (
    <div class="cnx-paged cnx-native-wrap" data-unfiltered={sourceRows}>
      {sourceRows > 0 && (
        <div class="cnx-toolbar" style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap", marginBottom: "8px" }}>
          {payload.downloads?.csv && (
            <button type="button" onClick={() => clickDownload(payload.downloads?.csv)}>
              CSV
            </button>
          )}
          {payload.downloads?.xlsx && (
            <button type="button" onClick={() => clickDownload(payload.downloads?.xlsx)}>
              Excel
            </button>
          )}
          {cols.length > 1 && (
            <button type="button" onClick={() => setShowCols((v) => !v)}>
              Column visibility
            </button>
          )}
          <input
            type="search"
            value={search}
            placeholder="Search..."
            aria-label="Search table"
            onInput={(e) => {
              setSearch((e.currentTarget as HTMLInputElement).value);
              setPage(0);
            }}
          />
        </div>
      )}
      {sourceRows > 0 && showCols && (
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "8px", fontSize: "12px" }}>
          {cols.map((name) => (
            <label key={name} style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
              <input
                type="checkbox"
                checked={!hidden.has(name)}
                onChange={() => {
                  setHidden((prev) => {
                    const next = new Set(prev);
                    if (next.has(name)) next.delete(name);
                    else next.add(name);
                    return next;
                  });
                }}
              />
              {name}
            </label>
          ))}
        </div>
      )}
      <div class="cnx-paged-scroll">
        <table class="dataTable cnx-native-table stripe table-bordered table-condensed">
          <thead>
            <tr>
              {visibleCols.map(({ name, i }) => (
                <th
                  key={name + i}
                  class={types[i] === "numeric" ? "cnx-num" : undefined}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer?.setData("application/x-cnx-column", String(i));
                  }}
                  onDragOver={(event) => {
                    if (event.dataTransfer?.types.includes("application/x-cnx-column")) event.preventDefault();
                  }}
                  onDrop={(event) => {
                    const value = event.dataTransfer?.getData("application/x-cnx-column");
                    if (!value) return;
                    event.preventDefault();
                    const source = Number(value);
                    if (source === i || !Number.isInteger(source) || source < 0 || source >= cols.length) return;
                    const next = order.length === cols.length ? [...order] : cols.map((_, col) => col);
                    const target = next.indexOf(i);
                    next.splice(next.indexOf(source), 1);
                    next.splice(target, 0, source);
                    setOrder(next);
                  }}
                  aria-sort={sort?.col === i ? (sort.desc ? "descending" : "ascending") : "none"}
                >
                  <button
                    type="button"
                    class="cnx-paged-sort"
                    onClick={() => {
                      setSort(sort?.col === i ? { col: i, desc: !sort.desc } : { col: i, desc: false });
                      setPage(0);
                    }}
                  >
                    {name}
                    {sort?.col === i && <span aria-hidden="true">{sort.desc ? " ▾" : " ▴"}</span>}
                  </button>
                </th>
              ))}
            </tr>
            {payload.filter && sourceRows > 0 && (
              <tr>
                {visibleCols.map(({ name, i }) => (
                  <td key={`f-${name}-${i}`}>
                    {types[i] === "numeric" ? (
                      <div style={{ display: "flex", gap: "4px" }}>
                        {(["min", "max"] as const).map((bound) => (
                          <input key={bound} type="number" step="any"
                            value={colFilters[i]?.[bound] ?? ""}
                            aria-label={`Filter ${name} ${bound}`} placeholder={bound}
                            style={{ width: "5em" }}
                            onInput={(event) => {
                              const value = event.currentTarget.valueAsNumber;
                              setColumnFilter(i, { [bound]: Number.isFinite(value) ? value : undefined });
                            }}
                          />
                        ))}
                      </div>
                    ) : types[i] === "factor" ? (
                      <select multiple size={2} aria-label={`Filter ${name}`}
                        onChange={(event) => {
                          const values = Array.from(event.currentTarget.selectedOptions, (option) => option.value);
                          setColumnFilter(i, { values: values.length ? values : undefined });
                        }}>
                        {(payload.choices?.[i] ?? []).map((value) => (
                          <option key={value} value={value} selected={colFilters[i]?.values?.includes(value)}>{value}</option>
                        ))}
                      </select>
                    ) : (
                      <input type="text" value={colFilters[i]?.text ?? ""}
                        aria-label={`Filter ${name}`} placeholder="Filter..."
                        style={{ width: "100%", minWidth: "60px" }}
                        onInput={(e) => setColumnFilter(i, { text: e.currentTarget.value })}
                      />
                    )}
                  </td>
                ))}
              </tr>
            )}
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td class="cnx-table-empty" colSpan={Math.max(1, visibleCols.length)}>{payload.emptyText ?? "No data available in table"}</td>
              </tr>
            ) : (
              shown.map((rIdx) => (
                <tr key={rIdx}>
                  {visibleCols.map(({ name, i }) => {
                    const raw = data[i]?.[rIdx];
                    const fmt = payload.formats?.[name];
                    const text = formatCell(raw, fmt);
                    const style: Record<string, string> = {};
                    if (name === "cell_barcode") style.fontFamily = "monospace";
                    if (types[i] === "factor" || types[i] === "logical") style.textAlign = "center";
                    if (payload.highlight) {
                      if (i === 0 && payload.colors && typeof raw === "string" && payload.colors[raw]) {
                        style.backgroundColor = payload.colors[raw]!;
                        style.color = badgeInk(payload.colors[raw]!);
                        style.fontWeight = "bold";
                      } else if (typeof raw === "number" && Number.isFinite(raw)) {
                        const bounds = payload.scales?.[name];
                        if (bounds) {
                          const pct = 100 * Math.max(0, Math.min(1, (raw - bounds[0]) / (bounds[1] - bounds[0])));
                          if (payload.bars?.includes(name)) {
                            style.backgroundImage = `linear-gradient(90deg, #2f6fd6 0 ${pct}%, transparent ${pct}%)`;
                            style.backgroundSize = "98% 88%";
                            style.backgroundRepeat = "no-repeat";
                            style.backgroundPosition = "center";
                          } else {
                            style.backgroundColor = `color-mix(in srgb, var(--cnx-color-surface), var(--cnx-color-result-high) ${pct}%)`;
                          }
                        }
                      } else if (typeof raw === "boolean") {
                        style.color = raw ? "#4c9a6b" : "#c05b5b";
                        style.fontWeight = raw ? "bold" : "normal";
                      }
                    }
                    return (
                      <td key={i} class={types[i] === "numeric" ? "cnx-num" : undefined} style={style}>
                        {text}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div class="cnx-paged-foot">
        {sourceRows > 0 && <label>
          Show{" "}
          <select
            value={String(size)}
            onChange={(e) => {
              setSize(Number((e.currentTarget as HTMLSelectElement).value));
              setPage(0);
            }}
          >
            {sizes.map((s) => (
              <option key={s} value={String(s)}>
                {s}
              </option>
            ))}
          </select>{" "}
          entries
        </label>}
        <span class="cnx-paged-info">
          {count === 0
            ? "Showing 0 to 0 of 0 entries"
            : `Showing ${from + 1} to ${from + shown.length} of ${count.toLocaleString("en-US")} entries`}
        </span>
        {sourceRows > 0 && <span class="cnx-paged-nav">
          <button type="button" disabled={at === 0} onClick={() => setPage(at - 1)}>
            Previous
          </button>
          <button type="button" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>
            Next
          </button>
        </span>}
      </div>
    </div>
  );
}

/** Register the Shiny OutputBinding for `.cnx-table-output` once. */
export function registerNativeTableBinding(): void {
  const w = window as unknown as {
    Shiny?: {
      OutputBinding?: new () => {
        find: (scope: ParentNode) => ArrayLike<HTMLElement>;
        getId: (el: HTMLElement) => string;
        renderValue: (el: HTMLElement, data: TablePayload | null) => void;
        renderError: (el: HTMLElement, err: { message?: string }) => void;
      };
      outputBindings?: { register: (binding: unknown, name: string) => void };
    };
  };
  if (!w.Shiny?.OutputBinding || !w.Shiny?.outputBindings) return;
  const binding = new w.Shiny.OutputBinding();
  binding.find = (scope: unknown) => {
    const s = scope as { find?: (sel: string) => ArrayLike<HTMLElement>; querySelectorAll?: (sel: string) => ArrayLike<HTMLElement> };
    if (typeof s.find === "function") return s.find(".cnx-table-output");
    if (typeof s.querySelectorAll === "function") return s.querySelectorAll(".cnx-table-output");
    return [];
  };
  binding.getId = (el: HTMLElement) => el.id;
  binding.renderValue = (el: HTMLElement, data: TablePayload | null) => {
    if (!data) {
      render(null, el);
      return;
    }
    render(<NativeTable id={el.id} payload={data} />, el);
  };
  binding.renderError = (el: HTMLElement, err: { message?: string }) => {
    render(<p class="cnx-error">{err?.message ?? "Table error"}</p>, el);
  };
  w.Shiny.outputBindings.register(binding, "cnx.table");
}
