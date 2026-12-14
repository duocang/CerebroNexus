// What the Trekker panel of the Linked views page adds to a panel of cells (LNK-061 to LNK-063): the neighbourhood of a
// nucleus that was clicked, the least confidently placed nuclei dissolved into the background, and the marks on the
// nuclei that have positioning evidence. The numbers are the Trekker page's own (`pages/trekker`): the same files, the
// same confidence, the same fade.
import { signal } from "@preact/signals";
import type { Signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { Coloring } from "@cnx/render";
import type { Info } from "../trekker/data";
import { loadConf, loadInfo } from "../trekker/data";
import { fadedCat, fadedValues, leastConfident } from "../trekker/colouring";
import { moransI } from "../trekker/moran";
import type { LinkedSpace } from "./space";

export const NICHE_MIN = 50;
export const NICHE_MAX = 500;
export const NICHE_STEP = 25;
export const NICHE_DEFAULT = 250;
export const DISSOLVE_MAX = 95;
export const DISSOLVE_STEP = 5;
/** The marks on the nuclei that have evidence, as on the Trekker page. */
export const EVIDENCE_COLOR = "#111111";

/** The points within `radius` of point `centre`, the edge included, and the centre itself: a mask over the points. */
export function nicheMask(xy: Float32Array, centre: number, radius: number): Uint8Array {
  const n = xy.length / 2;
  const out = new Uint8Array(n);
  const cx = xy[centre * 2] as number;
  const cy = xy[centre * 2 + 1] as number;
  if (Number.isNaN(cx) || Number.isNaN(cy)) return out;
  const r2 = radius * radius;
  for (let i = 0; i < n; i++) {
    const dx = (xy[i * 2] as number) - cx;
    const dy = (xy[i * 2 + 1] as number) - cy;
    if (dx * dx + dy * dy <= r2) out[i] = 1;
  }
  return out;
}

export interface NicheReadout {
  /** The cell that was clicked. */
  row: number;
  radius: number;
  /** The nuclei within the radius, the clicked one not counted. */
  neighbours: number;
  /** The column the neighbours are counted by, and how many of them are in each level, largest first. */
  column: string | null;
  levels: Array<{ label: string; color: string; count: number }>;
}

export class LinkedTrekker {
  /** The share of the least confidently placed nuclei that are dissolved, in percent (LNK-062). */
  readonly dissolve = signal(0);
  /** The marks on the nuclei that have a picture of their evidence: on when the data set has any, as the old page opened. */
  readonly evidence: Signal<boolean>;
  /** The radius of the neighbourhood, in the units of the tissue coordinates, which the data set gives in µm (LNK-061). */
  readonly radius = signal(NICHE_DEFAULT);
  /** The cell of the nucleus that was clicked; the neighbourhood is of this one. */
  readonly pick = signal<number | null>(null);
  readonly niche = signal<NicheReadout | null>(null);
  readonly info = signal<Info>({});
  /** The Moran's I of what the Trekker panel is coloured by, when that is a number or a gene (TK-09). */
  readonly moran = signal<{ label: string; value: number } | null>(null);
  private moranKey = "";
  /** The positioning numbers of each nucleus, by name; empty before they are read or when the data set has none. */
  conf: Record<string, ArrayLike<number>> = {};
  private asked: Promise<void> | null = null;
  private readonly evidenceCells: Uint32Array;
  private memo: { key: string; mask: Uint8Array | null } = { key: "", mask: null };
  private nicheMemo: { key: string; mask: Uint8Array | null } = { key: "", mask: null };

  constructor(
    private readonly dataset: Dataset,
    private readonly manifest: Manifest,
  ) {
    this.evidenceCells = Uint32Array.from((manifest.trekker?.evidence ?? []).map((e) => e.cell));
    this.evidence = signal(this.evidenceCells.length > 0);
  }

  /** Reads the positioning numbers and the QC record once. */
  ensure(): Promise<void> {
    this.asked ??= Promise.all([loadConf(this.dataset, this.manifest), loadInfo(this.dataset, this.manifest)]).then(([conf, info]) => {
      this.conf = conf;
      this.info.value = info;
    });
    this.asked.catch(() => (this.asked = null));
    return this.asked;
  }

  /** Scores the colouring of the nuclei, once for each colouring: `values` are the numbers on the points of the space, or `null` when the colouring is not a number. */
  scoreMoran(sp: LinkedSpace, label: string, values: ArrayLike<number> | null, key: string): void {
    if (values === null) {
      this.moranKey = "";
      if (this.moran.peek() !== null) this.moran.value = null;
      return;
    }
    const k = `${sp.key}|${label}|${key}`;
    if (k === this.moranKey) return;
    this.moranKey = k;
    const v = moransI(sp.data.xy, values);
    this.moran.value = v === null ? null : { label, value: v };
  }

  hasConfidence(): boolean {
    return this.conf["prop_top"] !== undefined;
  }

  hasEvidence(): boolean {
    return this.evidenceCells.length > 0;
  }

  /** The nucleus of a point of the space. */
  private nucleusOf(sp: LinkedSpace, point: number): number {
    return sp.nucleus === null || sp.nucleus === undefined ? point : (sp.nucleus[point] as number);
  }

  /** The nuclei that are dissolved now, as a mask over the points; `null` for none. */
  dissolved(sp: LinkedSpace): Uint8Array | null {
    const pct = this.dissolve.value;
    const conf = this.conf["prop_top"];
    if (pct <= 0 || conf === undefined) return null;
    const key = `${sp.key}|${pct}`;
    if (this.memo.key !== key) {
      const mask = leastConfident(conf, pct);
      let out: Uint8Array | null = mask;
      if (mask !== null && sp.nucleus !== null && sp.nucleus !== undefined) {
        const byPoint = new Uint8Array(sp.data.n);
        for (let i = 0; i < byPoint.length; i++) byPoint[i] = mask[sp.nucleus[i] as number] as number;
        out = byPoint;
      }
      this.memo = { key, mask: out };
    }
    return this.memo.mask;
  }

  /** The neighbourhood of the nucleus that was clicked, as a mask over the points; `null` when there is none or a selection is made. */
  neighbourhood(sp: LinkedSpace, selectionMade: boolean): Uint8Array | null {
    const row = this.pick.value;
    if (row === null || selectionMade) return null;
    const key = `${sp.key}|${row}|${this.radius.value}`;
    if (this.nicheMemo.key !== key) {
      const at = this.pointOf(sp, row);
      this.nicheMemo = { key, mask: at < 0 ? null : nicheMask(sp.data.xy, at, this.radius.value) };
    }
    return this.nicheMemo.mask;
  }

  /** The point of a cell in the space, or -1. */
  pointOf(sp: LinkedSpace, row: number): number {
    const rows = sp.data.rows;
    let lo = 0;
    let hi = rows.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const v = rows[mid] as number;
      if (v === row) return mid;
      if (v < row) lo = mid + 1;
      else hi = mid - 1;
    }
    return -1;
  }

  /** What fades: the dissolved nuclei, and with a neighbourhood, everything outside it. */
  fadeMask(sp: LinkedSpace, selectionMade: boolean): Uint8Array | null {
    const a = this.dissolved(sp);
    const b = this.neighbourhood(sp, selectionMade);
    if (a === null && b === null) return null;
    if (b === null) return a;
    const out = new Uint8Array(sp.data.n);
    for (let i = 0; i < out.length; i++) out[i] = b[i] === 0 || (a !== null && a[i] === 1) ? 1 : 0;
    return out;
  }

  /** A colouring with the faded nuclei see-through (categories), or missing so that they take the neutral colour (numbers). */
  fade(c: Coloring, mask: Uint8Array): Coloring {
    if (c.kind === "cat") {
      const f = fadedCat({ key: "", title: "", codes: c.codes, levels: c.colors, colors: c.colors }, mask, c.hidden ?? []);
      return { kind: "cat", codes: f.codes, colors: f.colors, hidden: f.hidden };
    }
    if (c.kind === "num") return { ...c, values: fadedValues(c.values, mask) };
    return c;
  }

  /** The places of the nuclei that carry positioning evidence, in the panel's coordinates. */
  evidenceXy(sp: LinkedSpace): Float32Array {
    const inverse = new Map<number, number>();
    if (sp.nucleus !== null && sp.nucleus !== undefined) sp.nucleus.forEach((k, i) => inverse.set(k, i));
    const out: number[] = [];
    for (const k of this.evidenceCells) {
      const i = sp.nucleus === null || sp.nucleus === undefined ? k : (inverse.get(k) ?? -1);
      if (i < 0 || i >= sp.data.n) continue;
      out.push(sp.data.xy[i * 2] as number, sp.data.xy[i * 2 + 1] as number);
    }
    return Float32Array.from(out);
  }

  /** The nucleus a cell is, for the files that are by nucleus. */
  nucleusOfRow(sp: LinkedSpace, row: number): number {
    const at = this.pointOf(sp, row);
    return at < 0 ? -1 : this.nucleusOf(sp, at);
  }

  report(): { dissolve: number; evidence: boolean; radius: number; pick: number | null; moran: { label: string; value: number } | null; niche: { neighbours: number; column: string | null; levels: Array<{ level: string; count: number }> } | null } {
    const n = this.niche.value;
    return { dissolve: this.dissolve.value, evidence: this.evidence.value, radius: this.radius.value, pick: this.pick.value, moran: this.moran.value, niche: n === null ? null : { neighbours: n.neighbours, column: n.column, levels: n.levels.map((l) => ({ level: l.label, count: l.count })) } };
  }
}
