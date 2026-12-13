// "Separate panels" of the Linked views colour menu (LNK-012, LNK-006, LNK-C-09): each gene of a list gets a panel of
// every chosen space, genes in the outer loop, so that a row of panels is one gene in each space. The panels of all
// genes and spaces together are at most twelve; the list of genes is cut to what fits, and the page says so.
import { signal } from "@preact/signals";
import type { RampName } from "@cnx/render";
import type { SpaceRef } from "@cnx/state";
import type { PanelRef } from "./space";

/** The most panels the genes and the spaces make together. */
export const PANEL_LIMIT = 12;

export type PanelScale = "shared" | "distinct";
export const PANEL_SCALES: ReadonlyArray<{ value: PanelScale; label: string }> = [
  { value: "shared", label: "Shared scale" },
  { value: "distinct", label: "Distinct colours" },
];
export const isPanelScale = (x: unknown): x is PanelScale => x === "shared" || x === "distinct";

/** The ramps of "Distinct colours": one for each gene in turn, as in the old workspace (Reds, Blues, Greens, YlOrRd). */
export const DISTINCT_RAMPS: readonly (readonly string[])[] = [
  ["#fff5f0", "#fcbba1", "#fb6a4a", "#cb181d", "#67000d"],
  ["#f7fbff", "#c6dbef", "#6baed6", "#2171b5", "#08306b"],
  ["#f7fcf5", "#c7e9c0", "#74c476", "#238b45", "#00441b"],
  ["#ffffcc", "#fed976", "#fd8d3c", "#e31a1c", "#800026"],
];

/** How many genes there is room for next to `spaces` spaces. */
export const genesFit = (spaces: number): number => Math.max(1, Math.floor(PANEL_LIMIT / Math.max(1, spaces)));

/** The genes that fit, and what to tell when some do not. */
export function fitGenes(genes: readonly string[], spaces: number): { genes: string[]; notice: string | null } {
  const room = genesFit(spaces);
  if (genes.length <= room) return { genes: [...genes], notice: null };
  return {
    genes: genes.slice(0, room),
    notice: `Separate panels: ${genes.length} genes in ${spaces} ${spaces === 1 ? "space" : "spaces"} would make ${genes.length * spaces} panels; at most ${PANEL_LIMIT} are drawn, so the first ${room} ${room === 1 ? "gene is" : "genes are"} shown.`,
  };
}

/** The panels: a panel of every gene in every space, the genes in the outer loop; at most twelve. */
export function expandPanels(spaces: readonly SpaceRef[], genes: readonly string[]): PanelRef[] {
  const out: PanelRef[] = [];
  for (const gene of genes) for (const s of spaces) out.push({ ...s, gene });
  return out.slice(0, PANEL_LIMIT);
}

export class GenePanels {
  readonly on = signal(false);
  readonly genes = signal<string[]>([]);
  readonly scale = signal<PanelScale>("shared");
  /** What was left out of the panels, said in words; `null` when all fit. */
  readonly notice = signal<string | null>(null);
  /** The genes as they were asked for, before they were cut to what fits. */
  private wanted: string[] = [];

  /** The ramp of a gene's panels. */
  rampOf(gene: string, shared: RampName): RampName | readonly string[] {
    if (this.scale.value === "shared") return shared;
    const at = Math.max(0, this.genes.value.indexOf(gene));
    return DISTINCT_RAMPS[at % DISTINCT_RAMPS.length] as readonly string[];
  }

  /** The panels of the spaces, one for each space when the colouring is not one gene to a panel. */
  expand(spaces: readonly SpaceRef[]): PanelRef[] {
    return this.on.value && this.genes.value.length > 0 ? expandPanels(spaces, this.genes.value) : [...spaces];
  }

  /** Sets the genes and cuts them to what fits next to `spaces` spaces; the notice tells if some were left out. */
  set(genes: readonly string[], spaces: number): void {
    this.wanted = [...genes];
    const f = fitGenes(genes, spaces);
    this.genes.value = f.genes;
    this.notice.value = f.notice;
  }

  /** The number of spaces changed: the list may not fit any more. */
  refit(spaces: number): void {
    const f = fitGenes(this.wanted, spaces);
    if (f.genes.length !== this.genes.value.length) this.genes.value = f.genes;
    this.notice.value = f.notice;
  }
}
