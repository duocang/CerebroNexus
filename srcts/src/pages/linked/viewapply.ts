// A view of the Linked views page made from the page, and the page made from a
// view (LNK-080 to LNK-082): what is saved to a file and what the shared link
// carries. Reading a view is all or nothing: the document is checked and every
// column and gene it names is read before anything of the page changes.
import { selectedRows } from "@cnx/state";
import { sectionsOf } from "../spatial/data";
import { isTiledImage } from "../spatial/tilesource";
import { loadGroup, loadNumeric } from "../projection/data";
import { relayoutClones } from "./clonepanel";
import { colourChoices } from "./color";
import { checkNames, documentOf, NAMES_LIMIT, parseView, ViewError } from "./view";
import type { ViewDocument, ViewFacts } from "./view";
import type { LinkedSession } from "./session";
import { panelKey, samePanel } from "./space";

/** The planes and channels of the large pictures of a section, by picture: a view may name only those. */
function tiledFacts(me: LinkedSession, section: string): ViewFacts["sections"][number]["tiled"] {
  const pictures = sectionsOf(me.manifest).find((s) => s.id === section)?.images ?? [];
  return Object.fromEntries(pictures.filter(isTiledImage).map((p) => [p.id, { z: p.size_z, t: p.size_t, channels: p.channels.length }]));
}

/** What a view is checked against: the data set the page has open. */
export function factsOf(me: LinkedSession): ViewFacts {
  const columns: Map<string, ViewFacts["columns"] extends ReadonlyMap<string, infer V> ? V : never> = new Map();
  const tooMany = new Set(colourChoices(me.manifest).filter((c) => c.disabled === true).map((c) => c.value));
  for (const m of me.manifest.meta) {
    if (m.kind === "numeric") columns.set(m.name, { kind: "numeric" });
    else if (m.kind === "categorical") columns.set(m.name, { kind: "categorical", levels: m.counts.length, colorable: !tooMany.has(m.name) });
  }
  return {
    fingerprint: me.fingerprint,
    cells: me.n,
    projections: me.projections,
    sections: me.sections.map((s) => ({ id: s.id, images: s.images.map((i) => i.id), tiled: tiledFacts(me, s.id) })),
    receptors: me.receptors.map((r) => r.id),
    trekker: me.hasTrekker,
    columns,
    expressions: me.manifest.expression.map((e) => e.id),
    firstExpr: me.genes.firstSpace,
  };
}

/** The barcodes of the selected cells, or `null` when nothing is selected or too many are. */
export async function namesOf(me: LinkedSession): Promise<string[] | null> {
  const sel = me.state.value.selection;
  if (sel === null) return null;
  const rows = selectedRows(sel);
  if (rows.length > NAMES_LIMIT) return null;
  const all = await me.dataset.cellNames();
  return Array.from(rows, (r) => all[r] as string);
}

/** The page as a document: the view state and what the state does not hold; `names` are the barcodes of the selection, if they are to be listed. */
export function viewOf(me: LinkedSession, names: string[] | null = null): ViewDocument {
  const e = me.enlarged.value;
  const known = new Set(me.sections.map((s) => s.id));
  return documentOf(me.fingerprint, me.n, me.state.value, {
    columns: me.columns.value,
    enlarged: e === null ? null : { kind: e.kind, id: e.id },
    clip: me.colour.clip.value,
    crossHighlight: me.crossHighlight.value,
    topFirst: me.genes.topFirst.value,
    showAll: me.showAll.value,
    source: me.source.value,
    images: Object.fromEntries(Object.entries(me.images.choice.value).filter(([k]) => known.has(k))),
    align: Object.fromEntries(Object.entries(me.images.align.value).map(([k, v]) => [k, { ...v }])),
    selectionNames: names,
    spaces: {
      cloneLayout: me.cloneLayout.value,
      genePanels: me.genePanels.on.value ? { genes: [...me.genePanels.genes.value], scale: me.genePanels.scale.value } : null,
      enlargedGene: e?.gene ?? null,
      trekker: { dissolve: me.trekker.dissolve.value, evidence: me.trekker.evidence.value, radius: me.trekker.radius.value, pick: me.trekker.pick.value },
    },
  });
}

/** Reads what the document names that the page has not read yet; a gene that the data set lacks is an error. */
async function prepare(me: LinkedSession, doc: ViewDocument): Promise<void> {
  const s = doc.state;
  const by = s.panels[0]?.colorBy;
  const groups = new Set<string>(Object.keys(s.hidden));
  const numbers = new Set<string>();
  for (const f of s.filters) (f.kind === "categorical" ? groups : numbers).add(f.column);
  if (by !== undefined && by.kind === "meta") (me.manifest.meta.some((m) => m.name === by.column && m.kind === "numeric") ? numbers : groups).add(by.column);
  if (by !== undefined && (by.kind === "gene" || by.kind === "rgb")) {
    await me.genes.open();
    const wanted = by.kind === "gene" ? [by.gene] : by.genes;
    wanted.forEach((g, i) => {
      if (me.genes.resolve(g) === null) throw new ViewError(`The view is not valid: $.state.panels[0].colorBy.${by.kind === "gene" ? "gene" : `genes[${i}]`} "${g}" is not a gene of this data set.`);
    });
    me.genes.missing.value = [];
  }
  const panels = doc.options.spaces.genePanels;
  if (panels !== null) {
    await me.genes.open();
    panels.genes.forEach((g, i) => {
      if (me.genes.resolve(g) === null) throw new ViewError(`The view is not valid: $.options.spaces.genePanels.genes[${i}] "${g}" is not a gene of this data set.`);
    });
  }
  const reading: Promise<void>[] = [];
  for (const g of groups) if (!me.groupData.has(g)) reading.push(loadGroup(me.dataset, me.manifest, g, s.palette[g]).then((d) => void me.groupData.set(g, d)));
  for (const c of numbers) {
    if (by !== undefined && by.kind === "meta" && by.column === c) reading.push(me.colour.load(c));
    if (!me.numbers.has(c) && s.filters.some((f) => f.column === c)) reading.push(loadNumeric(me.dataset, me.manifest, c).then((d) => void me.numbers.set(c, d)));
  }
  await Promise.all(reading);
}

/** Puts a checked document on the page: panels, cameras, colouring, filters, hidden levels, the selection and the layout. */
export async function applyView(me: LinkedSession, doc: ViewDocument): Promise<void> {
  await prepare(me, doc);
  if (me.disposed || me.dataset.closed) return;
  const s = doc.state;
  const o = doc.options;
  const by = s.panels[0]?.colorBy ?? { kind: "none" as const };
  me.usePalette(s.palette);
  me.images.choice.value = { ...o.images };
  me.images.align.value = { ...o.align };
  me.colour.clip.value = o.clip;
  me.crossHighlight.value = o.crossHighlight;
  me.genes.topFirst.value = o.topFirst;
  me.showAll.value = o.showAll;
  me.columns.value = o.columns;
  const x = o.spaces;
  me.trekker.dissolve.value = x.trekker.dissolve;
  me.trekker.evidence.value = x.trekker.evidence;
  me.trekker.radius.value = x.trekker.radius;
  me.trekker.pick.value = x.trekker.pick;
  if (me.cloneLayout.value !== x.cloneLayout) {
    me.cloneLayout.value = x.cloneLayout;
    relayoutClones(me, x.cloneLayout);
  }
  me.genePanels.on.value = x.genePanels !== null && by.kind === "gene";
  me.genePanels.scale.value = x.genePanels?.scale ?? "shared";
  me.genePanels.set(me.genePanels.on.value && x.genePanels !== null ? x.genePanels.genes.map((g) => me.genes.resolve(g) ?? g) : [], s.panels.length);
  me.updateNotice();
  me.stripLeft.value = 0;
  me.scrollTop = 0;
  me.hovered.value = -1;
  me.beforeFocus = null;
  me.focused.value = false;
  me.card.close();
  me.genes.mode.value = by.kind === "gene" ? "gene" : by.kind === "rgb" ? "rgb" : "groups";
  me.genes.gene.value = by.kind === "gene" ? (me.genes.resolve(by.gene) ?? null) : null;
  me.genes.channels.value = by.kind === "rgb" ? [me.genes.resolve(by.genes[0]), me.genes.resolve(by.genes[1]), me.genes.resolve(by.genes[2])] : [null, null, null];
  me.genes.missing.value = [];
  if (by.kind === "meta") me.lastColumn = by.column;
  for (const p of s.panels) me.homed.add(panelKey(p.space));
  me.source.value = o.source;
  me.state.value = { ...s, palette: me.state.value.palette };
  const big = o.enlarged === null ? null : { ...o.enlarged, ...(x.enlargedGene === null || !me.genePanels.on.value ? {} : { gene: x.enlargedGene }) };
  me.enlarged.value = s.panels.length >= 2 && big !== null && me.allPanels().some((r) => samePanel(r, big)) ? big : null;
  me.load();
  me.push();
}

/** Reads a document from text and puts it on the page; on an error nothing of the page has changed. */
export async function loadView(me: LinkedSession, text: string): Promise<ViewDocument> {
  const doc = parseView(text, factsOf(me));
  if (doc.options.selectionNames !== null) checkNames(doc, await me.dataset.cellNames());
  await applyView(me, doc);
  return doc;
}
