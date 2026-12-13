// What a specialist scatter page tells the probe (spec 11): its panels, legend, selection, filters, card,
// table and the colours and coordinates the GPU has, as plain data. Read-only.
import type { PageReport, ProbeCard, ProbePanel } from "@cnx/bridge";
import { countSelected, panelToData, selectedRows } from "@cnx/state";
import type { ScatterSession } from "./session";
import type { Panel } from "./types";

function probePanels(me: ScatterSession): ProbePanel[] {
  const s = me.state.value;
  const boxes = me.layout().boxes;
  const words = s.selection === null ? null : s.selection.words;
  const ready = me.status.value === "ready";
  return me.panels.value.map((panel, index) => {
    const set = panel.set;
    const cam = s.panels[index]?.camera;
    const b = boxes[index];
    let camera: ProbePanel["camera"] = { x0: 0, x1: 0, y0: 0, y1: 0 };
    if (cam !== undefined && cam.kind === "2d" && b !== undefined) {
      const size = { width: b.rect.width, height: b.rect.height };
      const a = panelToData(cam, set.bounds, size, set.yDown, 0, size.height);
      const c = panelToData(cam, set.bounds, size, set.yDown, size.width, 0);
      camera = { x0: Math.min(a[0], c[0]), x1: Math.max(a[0], c[0]), y0: Math.min(a[1], c[1]), y1: Math.max(a[1], c[1]) };
    }
    const drawn = me.lastDrawn.get(panel.id);
    let nVisible = 0;
    let nSelected = 0;
    if (drawn !== undefined && ready) {
      for (let k = 0; k < set.n; k++) {
        if (drawn[k] !== 1) continue;
        nVisible++;
        const r = set.rows === null ? k : (set.rows[k] as number);
        if (words !== null && (((words[r >>> 5] as number) >>> (r & 31)) & 1) === 1) nSelected++;
      }
    }
    const state: ProbePanel["state"] = me.status.value === "error" ? "error" : !ready ? "loading" : nVisible === 0 ? "empty" : "ready";
    return {
      index,
      id: panel.id,
      space: "",
      loaded: ready,
      state,
      ...(state === "empty" ? { reason: "No cells match these filters" } : {}),
      nPoints: set.n,
      nVisible,
      nSelected,
      drawCount: me.renderer.stats?.panelDraws ?? 0,
      colorBy: me.colorByOf(panel),
      ...(panel.label === null ? {} : { label: panel.label }),
      camera,
      ...me.probeOf(panel),
    };
  });
}

/** The page as the end-to-end tests see it. */
export function scatterReport(me: ScatterSession): PageReport {
  const s = () => me.state.value;
  const panelAt = (i: number): Panel | undefined => me.panels.value[i];
  return {
    page: s().page,
    panels: () => probePanels(me),
    legend: () => (me.legend.value.length === 0 ? [] : [{ panel: 0, items: me.legend.value.map((i) => ({ label: i.label, color: i.color, count: i.count, hidden: i.hidden })) }]),
    selection: () => {
      const sel = s().selection;
      return sel === null ? { n: 0, rows: [], visibleN: 0 } : { n: countSelected(sel), rows: selectedRows(sel), visibleN: me.selected.value };
    },
    filters: () => ({
      hidden: Object.fromEntries(Object.entries(s().hidden).map(([column, levels]) => [column, levels.map((l) => me.hiddenLabel(column, l))])),
      active: s().filters.map((f) => (f.kind === "categorical" ? { kind: "categorical" as const, column: f.column, levels: f.levels.map((l) => me.groupData.get(f.column)?.levels[l] ?? String(l)) } : { ...f })),
      pct: s().appearance.pct,
    }),
    statusLine: () => (me.status.value === "ready" ? { shown: me.shown.value, total: me.n } : null),
    errors: () => (me.error.value === null ? [] : [me.error.value]),
    gpu: () => ({ webgl2: true, software: me.renderer.device?.software ?? false }),
    drawnRows: (panel) => {
      const p = panelAt(panel);
      const drawn = p === undefined ? undefined : me.lastDrawn.get(p.id);
      if (p === undefined || drawn === undefined) return [];
      const out: number[] = [];
      for (let k = 0; k < p.set.n; k++) if (drawn[k] === 1) out.push(p.set.rows === null ? k : (p.set.rows[k] as number));
      return out.sort((a, b) => a - b);
    },
    card: (): ProbeCard => me.card.report(),
    lastExport: () => me.lastExport.value,
    table: () => me.table.report(),
    tableCells: (rows) => me.table.cells(rows),
    colorOf: (panel, rows) => {
      const p = panelAt(panel);
      return p === undefined ? [] : me.colourOf(p, rows);
    },
    drawOrder: (panel, k) => {
      const p = panelAt(panel);
      if (p === undefined) return [];
      const order = me.paintOf(p).order ?? null;
      const take = Math.min(k, p.set.n);
      return Array.from({ length: take }, (_, i) => {
        const point = order === null ? i : (order[i] as number);
        return p.set.rows === null ? point : (p.set.rows[point] as number);
      });
    },
    controls: () => me.controls(),
    stats: () => ({ ...me.boxes.value }),
    summary: () => ({ total: me.selected.value, composition: me.composition.value.map((r) => ({ level: r.label, count: r.count })), ...me.summaryExtra() }),
    coords: (panel, rows) => {
      const p = panelAt(panel);
      return p === undefined ? [] : rows.map((r) => me.coordsOf(p, r));
    },
  };
}
