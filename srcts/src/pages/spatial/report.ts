// What the probe may ask of the Spatial page (spec 11, docs/rebuild/contracts.md 0.2): numbers and labels, never the
// objects behind them.
import type { PageReport, ProbePanel } from "@cnx/bridge";
import { computeMask } from "@cnx/derive";
import { countSelected, panelToData, selectedRows } from "@cnx/state";
import { OTHER_COLOR } from "@cnx/ui";
import { panelId, pointOf } from "./data";
import type { SectionData } from "./data";
import type { SpatialSession } from "./session";


export function spatialReport(me: SpatialSession): PageReport {
  const s = () => me.state.value;
  const rowsDrawn = (sec: SectionData): number[] => {
    const mask = computeMask(me.n, me.activeHidden(s()), s().filters, s().appearance, me.columnsMap(), me.rank);
    const out: number[] = [];
    for (let i = 0; i < sec.n; i++) if (mask[sec.rows[i] as number] === 1) out.push(sec.rows[i] as number);
    return out;
  };
  const sectionOf = (panel: number): SectionData | undefined => {
    const id = me.panelSections()[panel];
    return id === undefined ? undefined : me.loaded.get(id);
  };
  return {
    page: "spatial",
    panels: () => probePanels(me),
    legend: () => (me.legend.value.length === 0 ? [] : [{ panel: 0, items: me.legend.value.map((i) => ({ label: i.label, color: i.color, count: i.count, hidden: i.hidden })) }]),
    selection: () => {
      const sel = s().selection;
      return sel === null ? { n: 0, rows: [], visibleN: 0 } : { n: countSelected(sel), rows: selectedRows(sel), visibleN: me.selected.value };
    },
    filters: () => ({
      hidden: Object.fromEntries(Object.entries(s().hidden).map(([column, levels]) => [column, levels.map((l) => me.groupData.get(column)?.levels[l] ?? String(l))])),
      active: s().filters.map((f) => (f.kind === "categorical" ? { kind: "categorical" as const, column: f.column, levels: f.levels.map((l) => me.groupData.get(f.column)?.levels[l] ?? String(l)) } : { ...f })),
      pct: s().appearance.pct,
    }),
    statusLine: () => (me.status.value === "ready" ? { shown: me.shown.value, total: me.n } : null),
    errors: () => (me.error.value === null ? [] : [me.error.value]),
    gpu: () => ({ webgl2: true, software: me.renderer.device?.software ?? false }),
    drawnRows: (panel) => {
      const sec = sectionOf(panel);
      return sec === undefined ? [] : rowsDrawn(sec);
    },
    card: () => me.card.report(),
    lastExport: () => me.lastExport.value,
    table: () => me.table.report(),
    tableCells: (rows) => me.table.cells(rows),
    colorOf: (_panel, rows) => {
      const column = me.colorColumn();
      const g = column === null ? undefined : me.groupData.get(column);
      return rows.map((r) => (g === undefined ? me.tokens.pointNone : (g.colors[g.column.codes[r] as number] ?? OTHER_COLOR)));
    },
    drawOrder: (panel, k) => {
      const sec = sectionOf(panel);
      return sec === undefined ? [] : Array.from(sec.rows.subarray(0, Math.min(k, sec.n)));
    },
    controls: () => ({
      sections: [...me.chosen.value],
      columns: me.columns.value,
      sync: me.sync.value,
      colorBy: me.colorColumn(),
      pointSize: s().appearance.pointSize,
      opacity: s().appearance.opacity,
      pct: s().appearance.pct,
      images: Object.fromEntries(
        me.chosen.value.map((id) => {
          const sec = me.loaded.get(id);
          return [id, sec === undefined ? null : (me.images.current(sec)?.id ?? null)];
        }),
      ),
      notice: me.notice.value,
    }),
    summary: () => ({ total: me.selected.value, composition: me.composition.value.map((r) => ({ level: r.label, count: r.count })) }),
    coords: (panel, rows) => {
      const sec = sectionOf(panel);
      if (sec === undefined) return [];
      return rows.map((r) => {
        const i = pointOf(sec.rows, r);
        return i < 0 ? [Number.NaN, Number.NaN] : [sec.xy[i * 2] as number, sec.xy[i * 2 + 1] as number];
      });
    },
  };
}

function probePanels(me: SpatialSession): ProbePanel[] {
  const s = me.state.value;
  const boxes = me.layout().boxes;
  const words = s.selection === null ? null : s.selection.words;
  const ready = me.status.value === "ready";
  const shown = ready ? computeMask(me.n, me.activeHidden(s), s.filters, s.appearance, me.columnsMap(), me.rank) : null;
  return me.panelSections().map((id, index) => {
    const sec = me.loaded.get(id);
    const panel = s.panels[me.index(id)];
    const b = boxes[index];
    const cam = panel?.camera;
    let camera: ProbePanel["camera"] = { x0: 0, x1: 0, y0: 0, y1: 0 };
    if (sec !== undefined && cam !== undefined && cam.kind === "2d" && b !== undefined) {
      const size = { width: b.rect.width, height: b.rect.height };
      const a = panelToData(cam, sec.bounds, size, true, 0, size.height);
      const c = panelToData(cam, sec.bounds, size, true, size.width, 0);
      camera = { x0: Math.min(a[0], c[0]), x1: Math.max(a[0], c[0]), y0: Math.min(a[1], c[1]), y1: Math.max(a[1], c[1]) };
    }
    let nVisible = 0;
    let nSelected = 0;
    if (sec !== undefined && shown !== null) {
      for (let i = 0; i < sec.n; i++) {
        const r = sec.rows[i] as number;
        if (shown[r] === 1) {
          nVisible++;
          if (words !== null && (((words[r >>> 5] as number) >>> (r & 31)) & 1) === 1) nSelected++;
        }
      }
    }
    const img = sec === undefined ? null : me.images.current(sec);
    const al = sec === undefined || img === null ? null : me.images.alignOf(sec, img);
    const levels = sec === undefined || img === null ? [] : me.images.levels(sec, img);
    const loaded = sec !== undefined;
    const state: ProbePanel["state"] = me.status.value === "error" ? "error" : !loaded ? "loading" : nVisible === 0 ? "empty" : "ready";
    return {
      index,
      id: panelId(id),
      space: `section:${id}`,
      section: id,
      loaded: loaded && ready,
      state,
      ...(state === "empty" ? { reason: "No cells match these filters" } : {}),
      nPoints: sec?.n ?? me.sections.find((x) => x.id === id)?.n ?? 0,
      nVisible,
      nSelected,
      drawCount: me.renderer.stats?.panelDraws ?? 0,
      colorBy: panel?.colorBy.kind === "meta" ? { kind: "category", column: panel.colorBy.column } : { kind: "none" },
      camera,
      ...(img !== null && al !== null && al.shown
        ? { image: { id: img.id, level: levels[0] ?? -1, transform: { opacity: al.opacity, dx: al.dx, dy: al.dy, sx: al.sx, sy: al.sy, rot: al.rotation, flipX: al.flipX, flipY: al.flipY } } }
        : {}),
    };
  });
}

