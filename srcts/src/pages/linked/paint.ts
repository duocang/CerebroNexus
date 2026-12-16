// What the Linked views page works out and draws after a change: the cells
// shown, the flags of the points, the counts, the legend, the colour bar, the
// selection as far as it is drawn, and each panel's space, camera and colouring.
import { computeMask, countShown, legendCounts, levelColors } from "@cnx/derive";
import { pictureRim } from "../spatial/decor";
import { outlineCells } from "../spatial/outlinelayer";
import { outlineRows } from "./outlineRows";
import type { Coloring, PanelSpec } from "@cnx/render";
import { FLAG_HIDDEN, FLAG_SELECTED } from "@cnx/render";
import { countSelected, fitScale } from "@cnx/state";
import type { Selection, ViewState } from "@cnx/state";
import type { GroupData } from "../projection/data";
import { loadGroup } from "../projection/data";
import { gatherCodes, gatherFlags } from "../spatial/data";
import { RAMP } from "../spatial/genes";
import type { LinkedSession } from "./session";
import { panelKey, samePanel } from "./space";
import type { LinkedSpace, PanelRef } from "./space";
import { EVIDENCE_COLOR } from "./trekkerpanel";
import { compositionOf, effectiveSelection } from "./summary";

const MIN_POINT = 2;
/** How large the marker of a cell the pointer is on in another panel is, in pixels. */
const HIGHLIGHT_SIZE = 10;

/** The hidden levels that count now: those of the category the points are coloured by (CT-12). */
export function activeHidden(me: LinkedSession, s: ViewState): Record<string, number[]> {
  const by = s.panels[0]?.colorBy;
  if (by === undefined || by.kind !== "meta" || me.isNumeric(by.column)) return {};
  const levels = s.hidden[by.column];
  return levels === undefined ? {} : { [by.column]: levels };
}

/** The codes of the colour column on the points of a space. */
function codesOf(me: LinkedSession, sp: LinkedSpace, g: GroupData): Uint8Array | Uint16Array {
  if (sp.identity) return g.column.codes as Uint8Array | Uint16Array;
  const key = `${sp.key}|${g.name}`;
  let c = me.gathered.get(key);
  if (c === undefined) {
    c = gatherCodes(g.column.codes, sp.data.rows);
    me.gathered.set(key, c);
  }
  return c;
}

/** A gene of "Separate panels" on the points of a space: from 0 to the largest value of the genes, on a ramp of its own or the shared one (LNK-012). */
function geneOfPanel(me: LinkedSession, sp: LinkedSpace, gene: string, plain: string): Coloring {
  const v = me.genes.values(sp.data, gene);
  if (v === null || v === undefined) return { kind: "none", color: plain };
  const max = Math.max(0, ...me.genePanels.genes.value.map((g) => me.genes.max(sp.data, g)));
  return { kind: "num", values: v, ramp: me.genePanels.rampOf(gene, RAMP), min: 0, max };
}

/** How the points of a space are coloured now; `gene` is the gene of the panel when each gene has one. The Trekker nuclei that fade are see-through. */
export function coloringOf(me: LinkedSession, sp: LinkedSpace, s: ViewState = me.state.value, gene?: string): Coloring {
  const c = colouringOf(me, sp, s, gene);
  if (sp.ref.kind !== "trekker") return c;
  const mask = me.trekker.fadeMask(sp, s.selection !== null);
  return mask === null ? c : me.trekker.fade(c, mask);
}

function colouringOf(me: LinkedSession, sp: LinkedSpace, s: ViewState, gene: string | undefined): Coloring {
  const plain = me.tokens.pointNone;
  if (gene !== undefined && me.genePanels.on.value) return geneOfPanel(me, sp, gene, plain);
  const by = s.panels[0]?.colorBy;
  if (by === undefined || by.kind === "none") return { kind: "none", color: plain };
  if (by.kind === "meta") {
    if (me.isNumeric(by.column)) return me.colour.numberColoring(sp, by.column) ?? { kind: "none", color: plain };
    const g = me.groupData.get(by.column);
    return g === undefined ? { kind: "none", color: plain } : { kind: "cat", codes: codesOf(me, sp, g), colors: g.colors, hidden: s.hidden[g.name] ?? [] };
  }
  const c = me.genes.coloring(sp.data, plain) ?? { kind: "none", color: plain };
  return by.kind === "gene" ? me.colour.clipGene(c, sp.data.exprId, by.gene) : c;
}

/** The cells shown, the flags of the points, the counts, the legend and the selection as far as it is drawn. */
export function derive(me: LinkedSession): void {
  const s = me.state.value;
  const n = me.n;
  const columns = me.columnsMap();
  const mask = computeMask(n, activeHidden(me, s), s.filters, { pct: 100 }, columns, me.rank);
  const shown = s.appearance.pct === 100 ? mask : computeMask(n, activeHidden(me, s), s.filters, s.appearance, columns, me.rank);
  const present = new Uint8Array(n);
  const words = s.selection === null ? null : s.selection.words;
  const seen = [...new Set(me.inView())];
  me.split.apply(me, present, mask, shown, words);
  for (const sp of seen) {
    if (me.split.group.value) continue;
    for (let i = 0; i < sp.data.n; i++) present[sp.data.rows[i] as number] = 1;
    me.renderer.setFlags(sp.key, gatherFlags(mask, words, sp.data.rows, FLAG_HIDDEN, FLAG_SELECTED));
    me.renderer.setOrder(sp.key, me.genePanels.on.value ? null : me.genes.order(sp.data));
  }
  const inView = new Uint8Array(n);
  for (let i = 0; i < n; i++) inView[i] = shown[i] === 1 && present[i] === 1 ? 1 : 0;
  me.memo.drop("linked-rows|");
  me.drawn = { mask, shown, inView };
  me.shown.value = countShown(inView);
  if (me.picker !== null && !me.split.group.value) {
    for (const sp of seen) {
      const skip = new Uint8Array(sp.data.n);
      for (let i = 0; i < sp.data.n; i++) skip[i] = shown[sp.data.rows[i] as number] === 1 ? 0 : 1;
      me.picker.setSkip(sp.key, skip);
    }
  }
  const effective = effectiveSelection(s.selection, inView, me.effective.peek());
  if (effective !== me.effective.peek()) me.effective.value = effective;
  me.selected.value = effective === null ? 0 : countSelected(effective);
  summarise(me, effective);
  me.readClonotypes(effective);
  nicheOf(me, s.selection !== null);
  describeColour(me, s, inView, seen[0]);
  moranOf(me, s);
}

/** The Moran's I of what the Trekker panel is coloured by, when it is a number or a gene (TK-09); the old badge scored the same values on the same places. */
function moranOf(me: LinkedSession, s: ViewState): void {
  const sp = [...me.loaded.values()].find((x) => x.ref.kind === "trekker");
  if (sp === undefined) return;
  const c = colouringOf(me, sp, s, undefined);
  const label = me.bar.peek()?.label;
  if (c.kind !== "num" || label === undefined || me.genePanels.on.value) me.trekker.scoreMoran(sp, "", null, "");
  else me.trekker.scoreMoran(sp, label, c.values, `${c.min}|${c.max}|${c.values.length}|${s.appearance.pct}`);
}

/** The neighbourhood of the nucleus that was clicked: how many nuclei lie within the radius, and what they are (LNK-061). */
function nicheOf(me: LinkedSession, selectionMade: boolean): void {
  const t = me.trekker;
  const sp = [...me.loaded.values()].find((x) => x.ref.kind === "trekker");
  const row = t.pick.value;
  const mask = sp === undefined ? null : t.neighbourhood(sp, selectionMade);
  const at = sp === undefined || row === null ? -1 : t.pointOf(sp, row);
  if (sp === undefined || row === null || mask === null || at < 0) {
    if (t.niche.peek() !== null) t.niche.value = null;
    return;
  }
  const name = me.compositionColumn ?? me.categoryColumn();
  const g = name === null ? undefined : me.groupData.get(name);
  if (name !== null && g === undefined) {
    void loadGroup(me.dataset, me.manifest, name, me.state.value.palette[name]).then(
      (loaded) => {
        if (me.disposed || me.dataset.closed) return;
        me.groupData.set(name, loaded);
        me.push();
      },
      () => undefined,
    );
  }
  const counts = new Map<number, number>();
  let neighbours = 0;
  for (let i = 0; i < sp.data.n; i++) {
    if (mask[i] !== 1 || i === at) continue;
    neighbours++;
    if (g !== undefined) {
      const level = g.column.codes[sp.data.rows[i] as number] as number;
      counts.set(level, (counts.get(level) ?? 0) + 1);
    }
  }
  const levels = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([level, count]) => ({ label: g?.levels[level] ?? String(level), color: g?.colors[level] ?? "", count }));
  t.niche.value = { row, radius: t.radius.value, neighbours, column: g === undefined ? null : name, levels };
}

function summarise(me: LinkedSession, effective: Selection | null): void {
  if (effective === null) {
    me.composition.value = [];
    return;
  }
  const name = me.compositionColumn ?? me.categoryColumn();
  const g = name === null ? undefined : me.groupData.get(name);
  if (g === undefined) {
    me.composition.value = [];
    if (name !== null && countSelected(effective) > 0) {
      void loadGroup(me.dataset, me.manifest, name, me.state.value.palette[name]).then(
        (loaded) => {
          if (me.disposed || me.dataset.closed) return;
          me.groupData.set(name, loaded);
          me.push();
        },
        () => undefined,
      );
    }
    return;
  }
  me.composition.value = compositionOf(g, effective);
}

/** The legend of a category, or the colour bar of a number or a gene. */
function describeColour(me: LinkedSession, s: ViewState, inView: Uint8Array, first: LinkedSpace | undefined): void {
  const by = s.panels[0]?.colorBy;
  const g = by !== undefined && by.kind === "meta" ? me.groupData.get(by.column) : undefined;
  me.legend.value =
    g === undefined || me.isNumeric(g.name)
      ? []
      : Array.from(legendCounts(g.column, inView), (count, i) => ({ label: g.levels[i] as string, color: g.colors[i] as string, count, hidden: (s.hidden[g.name] ?? []).includes(i) }));
  let bar: LinkedSession["bar"]["value"] = null;
  if (by !== undefined && by.kind === "meta" && me.isNumeric(by.column)) {
    const r = me.colour.numberRange(by.column);
    if (r !== undefined) bar = { label: by.column, min: r.lo, max: r.hi, clipped: r.clipped };
  } else if (by !== undefined && by.kind === "gene" && first !== undefined && me.genePanels.on.value) {
    // each gene has panels: one range, 0 to the largest value of the genes, is what they share (LNK-012)
    const genes = me.genePanels.genes.value;
    if (genes.length > 0 && genes.every((g) => me.genes.values(first.data, g) !== undefined)) bar = { label: "Shared expression range", min: 0, max: Math.max(0, ...genes.map((g) => me.genes.max(first.data, g))), clipped: false };
  } else if (by !== undefined && by.kind === "gene" && first !== undefined) {
    const r = me.colour.geneRange(first.data.exprId, by.gene);
    if (r !== undefined) bar = { label: by.gene, min: r.lo, max: r.hi, clipped: r.clipped };
  }
  const now = me.bar.peek();
  if (bar?.label !== now?.label || bar?.min !== now?.min || bar?.max !== now?.max || bar?.clipped !== now?.clipped) me.bar.value = bar;
}

/** The marker of the cell the pointer is on, in a panel other than the one it is in. */
function highlightLayer(me: LinkedSession, sp: LinkedSpace, id: string): PanelSpec["overlay"] | undefined {
  const row = me.hovered.value;
  if (!me.crossHighlight.value || row < 0) return undefined;
  const i = me.pointIndex(sp, row);
  if (i < 0) return undefined;
  const kept = me.marks.get(id);
  if (kept !== undefined && kept.row === row) return kept.layer;
  const layer = { points: { xy: Float32Array.of(sp.data.xy[i * 2] as number, sp.data.xy[i * 2 + 1] as number), color: me.tokens.highlight, size: HIGHLIGHT_SIZE, opacity: 1 } };
  me.marks.set(id, { row, layer });
  return layer;
}

/** The cell the pointer is on in a panel is marked in the others: its row if this panel has a point for it. */
export function highlightIn(me: LinkedSession, ref: PanelRef): number[] {
  const sp = me.spaceOf(ref);
  const row = me.hovered.value;
  // the panel the pointer is in marks nothing of its own: the pointer is on the cell
  if (sp === undefined || row < 0 || !me.crossHighlight.value || (me.panelUnderPointer !== null && samePanel(me.panelUnderPointer, ref))) return [];
  return me.pointIndex(sp, row) < 0 ? [] : [row];
}

/** Gives each panel in view its space, camera and colouring. */
export function draw(me: LinkedSession): void {
  const s = me.state.value;
  const refs = me.shownPanels();
  const now = new Set<string>();
  const hot = me.hovered.value;
  const from = hot < 0 ? null : me.panelUnderPointer;
  me.outlineCounts.clear();
  me.tiles.begin();
  for (const b of me.arranged().boxes) {
    const ref = refs[b.index];
    const sp = ref === undefined ? undefined : me.spaceOf(ref);
    const panel = ref === undefined ? undefined : s.panels[me.index(ref)];
    if (ref === undefined || sp === undefined || panel === undefined || !b.visible) continue;
    const id = panelKey(ref);
    const cam = panel.camera;
    const rect = b.rect;
    const size = me.base.pointSize * s.appearance.pointSize * (b.thumb ? 0.5 : 1);
    const scale = cam.kind === "2d" ? fitScale(sp.data.bounds, rect) * cam.zoom : 1;
    const spec: PanelSpec = {
      space: me.split.key(sp, ref),
      border: me.border.value,
      rect,
      camera: cam,
      coloring: coloringOf(me, sp, s, ref.gene),
      size: me.autoSize.value ? (sp.identity ? Math.max(1, me.base.pointSize) : Math.max(MIN_POINT, sp.data.pointSize * scale)) : sp.identity ? Math.max(1, size) : Math.max(MIN_POINT, sp.data.pointSize * scale * s.appearance.pointSize),
      opacity: s.appearance.opacity,
      share: s.appearance.pct / 100,
      dimUnselected: s.selection !== null,
    };
    if ((sp.ref.kind === "section" || sp.ref.kind === "trekker") && cam.kind === "2d" && !b.thumb) {
      const first = sp.data.images[0];
      const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
      const across = first === undefined ? 0 : first.levels[0].width * Math.hypot(first.affine[0], first.affine[1]) * scale * dpr;
      const layer = me.images.layer(sp.data, across);
      if (layer !== undefined) {
        spec.image = layer;
        if (me.darkOutline.value && me.images.isDark(sp.data)) {
          const rim = pictureRim(spec.size);
          if (rim) spec.rim = rim;
        }
      }
      // a large tiled picture goes through the tile pipeline; a panel that is a thumbnail asks for none
      const tiles = sp.ref.kind === "section" ? me.tiles.forPanel(id, sp.data, rect, cam, s.imageViews) : undefined;
      if (tiles !== undefined) spec.tiles = tiles;
    }
    if (cam.kind === "2d" && !b.thumb && (from === null || !samePanel(from, ref))) {
      const over = highlightLayer(me, sp, id);
      if (over !== undefined) spec.overlay = over;
    }
    // the nuclei with positioning evidence are marked, unless the cell the pointer is on in another panel is (one layer of points a panel)
    if (spec.overlay === undefined && sp.ref.kind === "trekker" && cam.kind === "2d" && !b.thumb && me.trekker.evidence.value && me.trekker.hasEvidence()) {
      spec.overlay = { points: { xy: me.trekker.evidenceXy(sp), color: EVIDENCE_COLOR, size: Math.max(3, spec.size * 0.5), opacity: 0.9 } };
    }
    if (sp.ref.kind === "section" && sp.data.boundaries && cam.kind === "2d" && !b.thumb) {
      const shown = outlineRows(me, ref);
      if (shown) {
        const cells = outlineCells(me, id, sp.data, cam, rect, shown, spec.coloring);
        if (cells) spec.overlay = { ...spec.overlay, cells };
        const counts = me.outlines.drawn.get(sp.data.id);
        if (counts) me.outlineCounts.set(id, counts);
      }
    }
    me.renderer.setPanel(id, spec);
    me.renderer.invalidate(id);
    if (spec.tiles !== undefined) me.tiles.overview(id, spec, me.tokens.surface);
    now.add(id);
  }
  me.tiles.end();
  for (const old of me.shownPanelIds) if (!now.has(old)) {
    me.memo.drop(`outline-color|${old}`);
    me.memo.drop(`outline-focus|${old}`);
    me.renderer.removePanel(old);
  }
  me.shownPanelIds = now;
}

/** The colours the reader chose for the levels of a column: the points and the legend take them. */
export function usePalette(me: LinkedSession, palette: Readonly<Record<string, readonly string[]>>): void {
  const mine = me.state.value.palette;
  const same = Object.keys(palette).length === Object.keys(mine).length && Object.entries(palette).every(([k, v]) => mine[k]?.length === v.length && v.every((c, i) => mine[k]?.[i] === c));
  if (same) return;
  me.state.value = { ...me.state.value, palette: Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, [...v]])) };
  for (const [name, g] of me.groupData) {
    const meta = me.manifest.meta.find((m) => m.name === name);
    const given = meta?.kind === "categorical" ? (meta.colors ?? null) : null;
    g.colors = levelColors(g.levels.length, given, me.state.value.palette[name]);
  }
  if (me.status.value === "ready") me.push();
}
