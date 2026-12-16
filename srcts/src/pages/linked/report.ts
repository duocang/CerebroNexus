// What the probe may ask of the Linked views page (spec 11,
// docs/rebuild/contracts.md 0.2 and the LNK-C coverage): numbers and labels,
// never the objects behind them.
import type { PageReport, ProbeColorBy, ProbePanel } from "@cnx/bridge";
import { gpuReport, rampColor } from "@cnx/render";
import type { Coloring } from "@cnx/render";
import { countSelected, panelToData, selectedRows, sphereOf } from "@cnx/state";
import { RAMP } from "../spatial/genes";
import { capNote } from "./names";
import { coveredBy } from "./summary";
import { panelKey, spaceKey } from "./space";
import type { LinkedSpace } from "./space";
import type { LinkedSession } from "./session";

/** The colour a point has, as the renderer's own numbers give it. */
function colourOfPoint(c: Coloring, i: number, plain: string): string {
  if (i < 0 || c.kind === "none") return plain;
  if (c.kind === "cat") return c.colors[c.codes[i] as number] ?? plain;
  if (c.kind === "num") {
    const v = c.values[i] as number;
    return Number.isNaN(v) ? plain : rampColor(c.ramp, v, c.min, c.max);
  }
  const hex = (k: 0 | 1 | 2): string => Math.round(Math.min(1, Math.max(0, (c.values[k][i] as number) / Math.max(c.max[k], 1e-30))) * 255).toString(16).padStart(2, "0");
  return `#${hex(0)}${hex(1)}${hex(2)}`;
}

function spaceAt(me: LinkedSession, panel: number): LinkedSpace | undefined {
  const ref = me.shownPanels()[panel];
  return ref === undefined ? undefined : me.loaded.get(spaceKey(me.fingerprint, ref));
}

/** What colours a panel and, for a continuous colouring, between which values and how much of the ends is cut off. */
function colourFacts(me: LinkedSession, sp: LinkedSpace | undefined, panelGene?: string): Pick<ProbePanel, "colorBy" | "color"> & { ready: boolean } {
  if (panelGene !== undefined && me.genePanels.on.value) {
    const colorBy: ProbeColorBy = { kind: "gene", genes: [panelGene] };
    if (sp === undefined) return { colorBy, ready: false };
    const have = me.genes.values(sp.data, panelGene);
    const max = Math.max(0, ...me.genePanels.genes.value.map((g) => me.genes.max(sp.data, g)));
    const ramp = me.genePanels.scale.value === "shared" ? RAMP : `distinct:${Math.max(0, me.genePanels.genes.value.indexOf(panelGene)) % 4}`;
    return { colorBy, ...(have === undefined ? {} : { color: { ramp, range: [0, max] as [number, number], clip: 0 } }), ready: have !== undefined };
  }
  const by = me.state.value.panels[0]?.colorBy;
  if (by === undefined || by.kind === "none") return { colorBy: { kind: "none" }, ready: true };
  const clip = me.colour.clip.value;
  if (by.kind === "meta") {
    if (!me.manifest.meta.some((m) => m.name === by.column && m.kind === "numeric")) return { colorBy: { kind: "category", column: by.column }, ready: me.groupData.has(by.column) };
    const r = me.colour.numberRange(by.column);
    const facts: Pick<ProbePanel, "colorBy"> = { colorBy: { kind: "number", column: by.column } };
    return r === undefined ? { ...facts, ready: false } : { ...facts, color: { ramp: RAMP, range: [r.lo, r.hi], clip }, ready: true };
  }
  if (by.kind === "gene") {
    const colorBy: ProbeColorBy = { kind: "gene", genes: [by.gene] };
    if (sp === undefined) return { colorBy, ready: false };
    const r = me.colour.geneRange(sp.data.exprId, by.gene);
    const have = me.genes.values(sp.data, by.gene);
    // a gene the space has no values for is not coloured and not waited for
    const ready = have === null || (have !== undefined && r !== undefined);
    return { colorBy, ...(r === undefined ? {} : { color: { ramp: RAMP, range: [r.lo, r.hi] as [number, number], clip } }), ready };
  }
  const colorBy: ProbeColorBy = { kind: "rgb", genes: [...by.genes] };
  if (sp === undefined) return { colorBy, ready: false };
  const have = by.genes.every((g) => me.genes.values(sp.data, g) !== undefined);
  return { colorBy, color: { ramp: "rgb", range: [0, Math.max(...by.genes.map((g) => me.genes.max(sp.data, g)))], clip: 0 }, ready: have };
}

function probePanels(me: LinkedSession): ProbePanel[] {
  const s = me.state.value;
  const refs = me.shownPanels();
  const boxes = me.arranged().boxes;
  const words = s.selection === null ? null : s.selection.words;
  const shown = me.drawn?.shown ?? null;
  const ready = me.status.value === "ready";
  return refs.map((ref, index) => {
    const sp = me.loaded.get(spaceKey(me.fingerprint, ref));
    const cam = s.panels[me.index(ref)]?.camera;
    const box = boxes[index];
    let camera: ProbePanel["camera"] = { x0: 0, x1: 0, y0: 0, y1: 0 };
    if (sp !== undefined && cam !== undefined && box !== undefined) {
      const size = { width: box.rect.width, height: box.rect.height };
      if (cam.kind === "2d") {
        const a = panelToData(cam, sp.data.bounds, size, sp.yDown, 0, size.height);
        const c = panelToData(cam, sp.data.bounds, size, sp.yDown, size.width, 0);
        const d = panelToData(cam, sp.data.bounds, size, sp.yDown, 0, 0);
        const e = panelToData(cam, sp.data.bounds, size, sp.yDown, size.width, size.height);
        const xs = [a[0], c[0], d[0], e[0]];
        const ys = [a[1], c[1], d[1], e[1]];
        camera = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      } else if (sp.z !== null) {
        const sph = sphereOf(sp.data.xy, sp.z);
        camera = { x0: sph.center[0] - sph.radius, x1: sph.center[0] + sph.radius, y0: sph.center[1] - sph.radius, y1: sph.center[1] + sph.radius, rot: [cam.yaw, cam.pitch] };
      }
    }
    let nVisible = 0;
    let nSelected = 0;
    if (sp !== undefined && shown !== null) {
      for (let i = 0; i < sp.data.n; i++) {
        const r = sp.data.rows[i] as number;
        if (shown[r] === 1 && (ref.level === undefined || me.split.group.value?.column.codes[r] === ref.level)) {
          nVisible++;
          if (words !== null && (((words[r >>> 5] as number) >>> (r & 31)) & 1) === 1) nSelected++;
        }
      }
    }
    const outline = me.outlineCounts.get(panelKey(ref));
    const facts = colourFacts(me, sp, ref.gene);
    const loaded = sp !== undefined && ready && facts.ready;
    const state: ProbePanel["state"] = me.status.value === "error" ? "error" : !loaded ? "loading" : nVisible === 0 ? "empty" : "ready";
    const img = sp === undefined || (ref.kind !== "section" && ref.kind !== "trekker") ? null : me.images.current(sp.data);
    const al = sp === undefined || img === null ? null : me.images.alignOf(sp.data, img);
    const levels = sp === undefined || img === null ? [] : me.images.levels(sp.data, img);
    return {
      index,
      id: panelKey(ref),
      space: `${ref.kind}:${ref.id}`,
      ...(ref.kind === "section" ? { section: ref.id } : {}),
      ...(ref.gene === undefined ? {} : { label: ref.gene }),
      loaded,
      state,
      ...(state === "empty" ? { reason: "No cells match these filters" } : state === "error" ? { reason: me.error.value ?? "" } : {}),
      nPoints: sp?.data.n ?? (ref.kind === "section" ? (me.sections.find((x) => x.id === ref.id)?.n ?? 0) : me.n),
      nVisible,
      nSelected,
      drawCount: me.renderer.stats?.panelDraws ?? 0,
      colorBy: facts.colorBy,
      ...(facts.color === undefined ? {} : { color: facts.color }),
      camera,
      overlays: {
        highlight: me.highlightIn(ref),
        boundaries: { available: !!sp?.data.boundaries, on: !!sp?.data.boundaries && me.outlines.mode.value !== "off", polygons: outline?.polygons ?? 0, vertices: outline?.vertices ?? 0 },
        molecules: { available: false, on: false, genes: [], points: 0, truncated: false },
      },
      ...(img !== null && al !== null && al.shown ? { image: { id: img.id, level: levels[0] ?? -1, transform: { opacity: al.opacity, dx: al.dx, dy: al.dy, sx: al.sx, sy: al.sy, rot: al.rotation, flipX: al.flipX, flipY: al.flipY } } } : {}),
    };
  });
}

export function linkedReport(me: LinkedSession): PageReport {
  const s = () => me.state.value;
  const plain = (): string => me.tokens.pointNone;
  const label = (column: string, level: number): string => me.groupData.get(column)?.levels[level] ?? String(level);
  return {
    page: "linked_views",
    panels: () => probePanels(me),
    legend: () => {
      const bar = me.bar.value;
      const by = s().panels[0]?.colorBy;
      if (me.genePanels.on.value) return [];
      if (bar !== null) return [{ panel: 0, items: [], bar: { label: bar.label, ramp: RAMP, min: bar.min, max: bar.max, clipped: bar.clipped } }];
      if (by !== undefined && by.kind === "rgb") return [];
      return me.legend.value.length === 0 ? [] : [{ panel: 0, items: me.legend.value.map((i) => ({ label: i.label, color: i.color, count: i.count, hidden: i.hidden })) }];
    },
    selection: () => {
      const sel = s().selection;
      return sel === null ? { n: 0, rows: [], visibleN: 0, source: null } : { n: countSelected(sel), rows: selectedRows(sel), visibleN: me.selected.value, source: me.source.value };
    },
    filters: () => ({
      hidden: Object.fromEntries(Object.entries(s().hidden).map(([column, levels]) => [column, levels.map((l) => label(column, l))])),
      active: s().filters.map((f) => (f.kind === "categorical" ? { kind: "categorical" as const, column: f.column, levels: f.levels.map((l) => label(f.column, l)) } : { ...f })),
      pct: s().appearance.pct,
    }),
    statusLine: () => (me.status.value === "ready" ? { shown: me.shown.value, total: me.n } : null),
    errors: () => {
      const note = me.viewNote.value;
      return [...(me.error.value === null ? [] : [me.error.value]), ...(note !== null && note.kind === "error" ? [note.text] : [])];
    },
    gpu: () => gpuReport(me.renderer),
    drawnRows: (panel) => {
      const sp = spaceAt(me, panel);
      const shown = me.drawn?.shown;
      if (sp === undefined || shown === undefined) return [];
      const out: number[] = [];
      for (let i = 0; i < sp.data.n; i++) if (shown[sp.data.rows[i] as number] === 1) out.push(sp.data.rows[i] as number);
      return out;
    },
    card: () => me.card.report(),
    lastExport: () => me.lastExport.value,
    table: () => me.table.report(),
    tableCells: (rows) => me.table.cells(rows),
    colorOf: (panel, rows) => {
      const sp = spaceAt(me, panel);
      if (sp === undefined) return [];
      const c = me.coloringOf(sp);
      return rows.map((r) => colourOfPoint(c, me.pointIndex(sp, r), plain()));
    },
    drawOrder: (panel, k) => {
      const sp = spaceAt(me, panel);
      if (sp === undefined) return [];
      const order = me.genes.order(sp.data);
      return order === null ? Array.from(sp.data.rows.subarray(0, Math.min(k, sp.data.n))) : Array.from(order.subarray(0, Math.min(k, sp.data.n)), (i) => sp.data.rows[i] as number);
    },
    controls: () => ({
      panels: s().panels.map((p) => `${p.space.kind}:${p.space.id}`),
      columns: me.columns.value,
      enlarged: me.enlarged.value === null ? null : `${me.enlarged.value.kind}:${me.enlarged.value.id}${me.enlarged.value.gene === undefined ? "" : `|${me.enlarged.value.gene}`}`,
      tooltips: me.tooltips.value,
      cloneLayout: me.cloneLayout.value,
      genePanels: { on: me.genePanels.on.value, genes: [...me.genePanels.genes.value], scale: me.genePanels.scale.value, notice: me.genePanels.notice.value },
      trekker: { ...me.trekker.report(), insights: { open: me.insights.inspector.open.value, tab: me.insights.inspector.tab.value }, inspector: me.insights.inspector.report() },
      readout: me.readout.value === null ? null : { withClone: me.readout.value.withClone, rows: me.readout.value.rows.map((r) => ({ rank: r.rank, selected: r.selected, size: r.size })) },
      focused: me.focused.value,
      crossHighlight: me.crossHighlight.value,
      colorBy: me.colorColumn(),
      mode: me.genes.mode.value,
      gene: me.genes.gene.value,
      channels: [...me.genes.channels.value],
      topFirst: me.genes.topFirst.value,
      clip: me.colour.clip.value,
      pointSize: s().appearance.pointSize,
      opacity: s().appearance.opacity,
      pct: s().appearance.pct,
      showAll: me.showAll.value,
      source: me.source.value,
      notice: [me.notice.value, capNote(me)].filter((t) => t !== null).join(" ") || null,
      viewNote: me.viewNote.value,
      /** Where each panel is on the canvas, in pixels, and whether it is a small one of the strip. */
      rects: me.arranged().boxes.map((b) => ({ x: b.rect.x, y: b.rect.y, width: b.rect.width, height: b.rect.height, thumb: b.thumb, visible: b.visible })),
      images: Object.fromEntries(
        me.chosen.value.map((id) => {
          const sec = me.section(id);
          return [id, sec === undefined ? null : (me.images.current(sec)?.id ?? null)];
        }),
      ),
    }),
    summary: () => {
      const sel = s().selection;
      const refs = me.shownPanels();
      return {
        total: me.selected.value,
        composition: me.composition.value.map((r) => ({ level: r.label, count: r.count })),
        coverage: refs.map((ref) => {
          const sp = me.loaded.get(spaceKey(me.fingerprint, ref));
          return sp === undefined || sel === null ? 0 : coveredBy(sel.words, sp.identity ? null : sp.data.rows, null);
        }),
      };
    },
    coords: (panel, rows) => {
      const sp = spaceAt(me, panel);
      if (sp === undefined) return [];
      return rows.map((r) => {
        const i = me.pointIndex(sp, r);
        if (i < 0) return sp.z === null ? [Number.NaN, Number.NaN] : [Number.NaN, Number.NaN, Number.NaN];
        return sp.z === null ? [sp.data.xy[i * 2] as number, sp.data.xy[i * 2 + 1] as number] : [sp.data.xy[i * 2] as number, sp.data.xy[i * 2 + 1] as number, sp.z[i] as number];
      });
    },
  };
}
