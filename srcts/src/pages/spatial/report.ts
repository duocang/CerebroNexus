// What the probe may ask of the Spatial page (spec 11, docs/rebuild/contracts.md 0.2): numbers and labels, never the
// objects behind them.
import type { PageReport, ProbeOverlays, ProbePanel } from "@cnx/bridge";
import { computeMask } from "@cnx/derive";
import { countSelected, panelToData, selectedRows } from "@cnx/state";
import type { Camera2D } from "@cnx/state";
import type { Size } from "../projection/session";
import { gpuReport, rampColor } from "@cnx/render";
import { OTHER_COLOR } from "@cnx/ui";
import { baseOf, panelId, pointOf } from "./data";
import { activeHidden } from "./looks";
import { viewOfPanel } from "./views";
import { RAMP } from "./genes";
import type { SectionData } from "./data";
import type { SpatialSession } from "./session";

export function spatialReport(me: SpatialSession): PageReport {
  const s = () => me.state.value;
  const sc = me.scope;
  const rowsDrawn = (sec: SectionData): number[] => {
    const mask = computeMask(me.n, activeHidden(s()), s().filters, s().appearance, me.columnsMap(), me.rank);
    const out: number[] = [];
    for (let i = 0; i < sec.n; i++) if (mask[sec.rows[i] as number] === 1) out.push(sec.rows[i] as number);
    return out;
  };
  const sectionOf = (panel: number): SectionData | undefined => {
    const id = me.panelSections()[panel];
    return id === undefined ? undefined : me.section(id);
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
    gpu: () => gpuReport(me.renderer),
    drawnRows: (panel) => {
      const sec = sectionOf(panel);
      return sec === undefined ? [] : rowsDrawn(sec);
    },
    card: () => me.card.report(),
    lastExport: () => me.lastExport.value,
    table: () => me.table.report(),
    tableCells: (rows) => me.table.cells(rows),
    colorOf: (panel, rows) => {
      const sec = sectionOf(panel);
      const c = sec === undefined ? null : me.genes.coloring(sec, me.tokens.pointNone);
      if (sec !== undefined && c !== null) return rows.map((r) => colourOfPoint(c, pointOf(sec.rows, r), me.tokens.pointNone));
      const column = me.colorColumn();
      const g = column === null ? undefined : me.groupData.get(column);
      return rows.map((r) => (g === undefined ? me.tokens.pointNone : (g.colors[g.column.codes[r] as number] ?? OTHER_COLOR)));
    },
    drawOrder: (panel, k) => {
      const sec = sectionOf(panel);
      if (sec === undefined) return [];
      const order = me.genes.order(sec);
      return order === null ? Array.from(sec.rows.subarray(0, Math.min(k, sec.n))) : Array.from(order.subarray(0, Math.min(k, sec.n)), (i) => sec.rows[i] as number);
    },
    controls: () => ({
      sections: [...me.chosen.value],
      columns: me.columns.value,
      sync: me.sync.value,
      colorBy: me.colorColumn(),
      boundaries: me.outlines.mode.value !== "off",
      molecules: me.overlays.molecules.value ? [...me.overlays.genes.value] : [],
      mode: me.genes.mode.value,
      gene: me.genes.gene.value,
      channels: [...me.genes.channels.value],
      topFirst: me.genes.topFirst.value,
      moran: me.moran.text.value,
      pointSize: s().appearance.pointSize,
      opacity: s().appearance.opacity,
      opacityShown: me.looks.shown(),
      looks: Object.fromEntries(
        me.defs.flatMap((d) => {
          const sec = me.loaded.get(d.view.key);
          const cam = s().panels[me.index(d.key)]?.camera;
          return sec === undefined || cam === undefined || cam.kind !== "2d" || (d.channel !== null && d.channel !== 0)
            ? []
            : [[d.view.key, { turn: cam.rotation_degrees, flipX: cam.flip_x, flipY: cam.flip_y, pixels: me.looks.pixels(d.view, sec) * s().appearance.pointSize, opacity: me.looks.opacity(d.view, sec) }]];
        }),
      ),
      pct: s().appearance.pct,
      images: Object.fromEntries(
        me.defs
          .filter((d) => d.channel === null || d.channel === 0)
          .map((d) => {
            const sec = me.loaded.get(d.view.key);
            return [d.view.key, sec === undefined ? null : (me.images.current(sec)?.id ?? null)];
          }),
      ),
      sample: sc.sample.value === null || me.chosen.value.length !== 1 ? null : sc.levelName(sc.sampleColumn, sc.sample.value),
      samples: sc.samples.value.map((l) => l.name),
      roi: typeof sc.roi.value === "number" ? sc.levelName(sc.roiColumn, sc.roi.value) : sc.roi.value,
      rois: sc.rois.value.map((l) => l.name),
      split: sc.splitColumn.value,
      layout: me.genes.layout.value,
      embedding: me.embedding.value,
      labels: me.decor.labels.value,
      regions: me.decor.regions.value,
      border: me.decor.border.value,
      darkOutline: me.decor.darkOutline.value,
      square: me.decor.square.value,
      autoSize: me.decor.autoSize.value,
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

/** How a point of a section is coloured, as the colour the renderer gives it. */
function colourOfPoint(c: NonNullable<ReturnType<SpatialSession["genes"]["coloring"]>>, i: number, plain: string): string {
  if (i < 0 || c.kind === "none" || c.kind === "cat") return plain;
  if (c.kind === "num") return rampColor(c.ramp, c.values[i] as number, c.min, c.max);
  const hex = (k: 0 | 1 | 2): string => Math.round(Math.min(1, Math.max(0, (c.values[k][i] as number) / Math.max(c.max[k], 1e-30))) * 255).toString(16).padStart(2, "0");
  return `#${hex(0)}${hex(1)}${hex(2)}`;
}

/** What a panel is coloured by, and the range of the colour when it is continuous. */
function geneColor(me: SpatialSession, sec: SectionData | undefined): Pick<ProbePanel, "colorBy" | "color"> {
  const g = me.genes;
  const mode = g.mode.value;
  if (mode === "gene" && g.gene.value !== null) {
    return { colorBy: { kind: "gene", genes: [g.gene.value] }, ...(sec === undefined ? {} : { color: { ramp: RAMP, range: [0, g.max(sec, g.gene.value)] as [number, number] } }) };
  }
  if (mode === "rgb") {
    const genes = g.channels.value.filter((x): x is string => x !== null);
    if (genes.length > 0) return { colorBy: { kind: "rgb", genes }, ...(sec === undefined ? {} : { color: { ramp: "rgb", range: [0, Math.max(...genes.map((x) => g.max(sec, x)))] as [number, number] } }) };
  }
  const by = me.state.value.panels[0]?.colorBy;
  return { colorBy: mode === "groups" && by?.kind === "meta" ? { kind: "category", column: by.column } : { kind: "none" } };
}

/** What the panel of a view has laid over its points. */
function overlaysOf(me: SpatialSession, key: string, camera: Camera2D | undefined, size: Size): ProbeOverlays {
  const view = viewOfPanel(key);
  const sec = me.loaded.get(view);
  const o = me.overlays;
  const drawn = o.drawn.get(view);
  const outline = me.outlines.drawn.get(view);
  const outlined = me.outlines.mode.value !== "off";
  const by = me.state.value.panels[0]?.colorBy;
  const group = by !== undefined && by.kind === "meta" ? me.groupData.get(by.column) : undefined;
  const single = me.chosen.value.length === 1;
  const hidden = group === undefined ? [] : (me.state.value.hidden[group.name] ?? []);
  return {
    boundaries: { available: sec?.boundaries != null, on: outlined, polygons: outlined ? (outline?.polygons ?? 0) : 0, vertices: outlined ? (outline?.vertices ?? 0) : 0 },
    molecules: { available: sec?.molecules != null, on: o.molecules.value, genes: o.molecules.value ? [...(drawn?.genes ?? [])] : [], points: o.molecules.value ? (drawn?.points ?? 0) : 0, truncated: sec?.molecules?.truncated === true },
    hulls: single && me.decor.regions.value ? me.decor.hullCount(view) : 0,
    labels: single && sec !== undefined && camera !== undefined ? me.decor.labelsFor(sec, group, camera, size, hidden).map((l) => l.text) : [],
  };
}

function probePanels(me: SpatialSession): ProbePanel[] {
  const s = me.state.value;
  const boxes = me.layout().boxes;
  const words = s.selection === null ? null : s.selection.words;
  const ready = me.status.value === "ready";
  const shown = ready ? computeMask(me.n, activeHidden(s), s.filters, s.appearance, me.columnsMap(), me.rank) : null;
  return me.panelSections().map((id, index) => {
    const sec = me.section(id);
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
      space: `section:${viewOfPanel(id)}`,
      section: sec === undefined ? viewOfPanel(id) : baseOf(sec),
      loaded: loaded && ready,
      state,
      ...(state === "empty" ? { reason: "No cells match these filters" } : {}),
      nPoints: sec?.n ?? me.sections.find((x) => x.id === viewOfPanel(id))?.n ?? 0,
      nVisible,
      nSelected,
      drawCount: me.renderer.stats?.panelDraws ?? 0,
      ...geneColor(me, sec),
      camera,
      overlays: overlaysOf(me, id, cam !== undefined && cam.kind === "2d" ? cam : undefined, b === undefined ? { width: 0, height: 0 } : { width: b.rect.width, height: b.rect.height }),
      ...(img !== null && al !== null && al.shown
        ? { image: { id: img.id, level: levels[0] ?? -1, transform: { opacity: al.opacity, dx: al.dx, dy: al.dy, sx: al.sx, sy: al.sy, rot: al.rotation, flipX: al.flipX, flipY: al.flipY } } }
        : {}),
    };
  });
}

