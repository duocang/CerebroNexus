// What a statistics page tells the probe: its numbers, choices and notices as
// plain data (`stats()`), and nothing of the scatter pages' panels. The page
// keeps one snapshot that it rewrites after every change; the probe reads it.
import type { PageReport } from "@cnx/bridge";

export function statsReport(page: string, stats: () => Record<string, unknown>): PageReport {
  return {
    page,
    panels: () => [],
    legend: () => [],
    selection: () => ({ n: 0, rows: [], visibleN: 0 }),
    filters: () => ({ hidden: {}, active: [], pct: 100 }),
    statusLine: () => null,
    errors: () => {
      const s = stats();
      return typeof s.error === "string" ? [s.error] : [];
    },
    gpu: () => ({ webgl2: false, software: false }),
    coords: () => [],
    drawnRows: () => [],
    summary: () => ({ total: 0, composition: [] }),
    card: () => ({ stage: "none", row: -1, title: null, values: {}, details: null }),
    lastExport: () => null,
    table: () => ({ open: false, nRows: 0, columns: [], loading: false, error: null }),
    tableCells: () => [],
    colorOf: () => [],
    drawOrder: () => [],
    controls: () => ({}),
    stats,
  };
}
