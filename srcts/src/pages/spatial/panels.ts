// The panels of the Spatial page: which views the choices ask for (sections, parts of a section, the channels of an
// RGB colouring, a projection beside the sections), and the data of a projection laid out as a panel.
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import { loadSpace } from "../projection/data";
import { sectionsOf } from "./data";
import type { SectionData } from "./data";
import { embeddingKey, panelKey, viewKey } from "./views";
import type { PanelDef, ViewDef } from "./views";

const CHANNEL_LETTER = ["R", "G", "B"] as const;

export interface PanelChoices {
  /** The sections that have a panel. */
  ids: readonly string[];
  /** The views of the one section in view, when a sample, a ROI or a split divides it. */
  views: (section: string) => ViewDef[];
  /** The projection that is a panel of the grid, or `null`. */
  embedding: string | null;
  projections: ReadonlyArray<{ id: string; name: string }>;
  sections: ReadonlyArray<{ id: string; name: string }>;
  /** The RGB channels drawn apart, or none. */
  channels: ReadonlyArray<0 | 1 | 2>;
  genes: ReadonlyArray<string | null>;
}

/** The panels in the order they are laid out: the projection first, then each view, once for each channel. */
export function makeDefs(c: PanelChoices): PanelDef[] {
  const defs: PanelDef[] = [];
  const whole = (id: string): ViewDef => ({ key: viewKey({ section: id, sample: null, roi: null, split: null }), section: id, sample: null, roi: null, split: null, label: c.sections.find((s) => s.id === id)?.name ?? null });
  const views = c.ids.length === 1 ? c.views(c.ids[0] as string) : c.ids.map(whole);
  if (c.ids.length > 1 && c.embedding !== null) {
    const key = embeddingKey(c.embedding);
    const label = c.projections.find((p) => p.id === c.embedding)?.name ?? c.embedding;
    defs.push({ key, view: { key, section: key, sample: null, roi: null, split: null, label }, channel: null, label });
  }
  const channels: Array<0 | 1 | 2 | null> = c.channels.length > 0 ? [...c.channels] : [null];
  for (const v of views) {
    for (const ch of channels) {
      const label = ch === null ? v.label : `${CHANNEL_LETTER[ch]}: ${c.genes[ch] ?? ""}${v.label === null ? "" : ` · ${v.label}`}`;
      defs.push({ key: panelKey(v.key, ch), view: v, channel: ch, label });
    }
  }
  return defs;
}

/** A projection as the panel of a grid: every cell, and a point of the same size at any zoom. */
export async function loadEmbedding(dataset: Dataset, manifest: Manifest, id: string, label: string | null, rank: Uint32Array, pointSize: number): Promise<SectionData> {
  const sp = await loadSpace(dataset, manifest, id);
  const n = manifest.n_cells;
  const rows = new Uint32Array(n);
  for (let i = 0; i < n; i++) rows[i] = i;
  return {
    id: embeddingKey(id),
    name: sp.name,
    label,
    exprId: sectionsOf(manifest).find((s) => s.expr_id != null)?.expr_id ?? "",
    n,
    rows,
    xy: sp.xy,
    bounds: sp.bounds,
    pointSize: 0,
    fixedSize: pointSize,
    yDown: false,
    images: [],
    pictures: [],
    presets: null,
    boundaries: null,
    molecules: null,
    rank,
  };
}
