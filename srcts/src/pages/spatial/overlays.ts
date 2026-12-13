// What the Spatial page lays over the cells (SPT-901, SPT-902): the outlines of the cells that are drawn, and the
// molecule points of the genes the reader chose. Each is read only for a section in view and only once it is asked
// for: the boundaries when the switch is on, the molecules when a gene is chosen.
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import type { PackedPart } from "@cnx/protocol";
import type { OverlayLayer } from "@cnx/render";
import type { Tokens } from "@cnx/ui";
import { GeneNames } from "../expression/genes";
import { baseOf, pointOf } from "./data";
import type { SectionData } from "./data";
import { checkBoundaries, checkMolecules, moleculePoints, outlineOf, sameBytes, visiblePolygons } from "./overlaydata";
import type { BoundaryData, MoleculeData, Outline } from "./overlaydata";

/** Opacity of the outlines, and the size of a molecule in CSS pixels. */
const OUTLINE_OPACITY = 0.85;
const MOLECULE_SIZE = 2;

/** What the last draw of a section's panel laid over it. */
export interface OverlayDrawn {
  polygons: number;
  vertices: number;
  /** The genes chosen that the section has, in the spelling of its dictionary. */
  genes: string[];
  points: number;
}

export interface OverlayHooks {
  /** Something arrived or was chosen: draw again. */
  changed: () => void;
  failed: (e: unknown) => void;
  live: () => boolean;
}

/** The cells of a section whose outline is on show, with the visibility they were cut for. */
interface Cut {
  visible: Uint8Array;
  outline: Outline;
}

export class SectionOverlays {
  /** The switch of the outlines. */
  readonly boundaries = signal(false);
  /** The switch of the molecules: the gene box shows once it is on, and the dictionaries are read. */
  readonly molecules = signal(false);
  /** The genes whose molecules are drawn, as the dictionaries of the sections in view spell them. */
  readonly genes = signal<string[]>([]);
  /** Names that were typed and no section in view has. */
  readonly missing = signal<string[]>([]);
  /** The genes to choose from: those of the sections in view that have molecules; `null` until they are read. */
  readonly names = signal<GeneNames | null>(null);
  /** Some section in view has outlines, or molecules. */
  readonly hasBoundaries = signal(false);
  readonly hasMolecules = signal(false);
  /** Said when the molecules of a section in view are a sample of all of them (spec 4.8). */
  readonly sample = signal<string | null>(null);
  /** What each section was last drawn with. */
  readonly drawn = new Map<string, OverlayDrawn>();

  private view: SectionData[] = [];
  private viewKey = "";
  private disposed = false;
  private readonly bounds = new Map<string, BoundaryData | Promise<void>>();
  private readonly cuts = new Map<string, Cut>();
  private readonly inside = new Map<string, { rows: Uint32Array; bytes: Uint8Array }>();
  private readonly dictionaries = new Map<string, GeneNames | Promise<void>>();
  private readonly files = new Map<string, MoleculeData | Promise<void>>();
  private readonly slices = new Map<string, { xy: Float32Array; points: number }>();

  constructor(
    private readonly dataset: Dataset,
    private readonly hooks: OverlayHooks,
  ) {}

  dispose(): void {
    this.disposed = true;
  }

  private live(): boolean {
    return !this.disposed && this.hooks.live();
  }

  // ---- what the sections in view offer ----

  /** The sections in view are these: the controls offer what they have. */
  sync(sections: SectionData[]): void {
    const key = sections.map((s) => s.id).join("|");
    if (key === this.viewKey) return;
    this.viewKey = key;
    this.view = sections;
    const withMolecules = sections.filter((s) => s.molecules !== null);
    this.hasBoundaries.value = sections.some((s) => s.boundaries !== null);
    this.hasMolecules.value = withMolecules.length > 0;
    const parts = withMolecules.flatMap((s) => (s.molecules?.truncated === true ? [`${s.name}: ${s.molecules.n.toLocaleString("en-US")} of ${s.molecules.total_count.toLocaleString("en-US")}`] : []));
    this.sample.value = parts.length === 0 ? null : `A sample of the molecules is drawn (${parts.join("; ")}).`;
    this.readDictionaries();
  }

  setMolecules(on: boolean): void {
    this.molecules.value = on;
    this.readDictionaries();
    this.hooks.changed();
  }

  /** Reads the dictionaries of the sections in view, once the molecules are switched on. */
  private readDictionaries(): void {
    if (!this.molecules.peek()) return;
    for (const sec of this.view) {
      const id = baseOf(sec);
      if (sec.molecules === null || this.dictionaries.has(id)) continue;
      const done = this.dataset.text(sec.molecules.genes).then(
        (lines) => {
          if (!this.live()) return;
          this.dictionaries.set(id, new GeneNames(lines));
          this.offer();
          this.hooks.changed();
        },
        (e: unknown) => {
          this.dictionaries.delete(id);
          if (this.live()) this.hooks.failed(e);
        },
      );
      this.dictionaries.set(id, done);
    }
    this.offer();
  }

  /** The genes to choose from: those of every section in view, once each. */
  private offer(): void {
    const seen = new Set<string>();
    const all: string[] = [];
    let ready = false;
    for (const sec of this.view) {
      const d = this.dictionaries.get(baseOf(sec));
      if (d === undefined || d instanceof Promise) continue;
      ready = true;
      for (const g of d.names) {
        const key = g.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          all.push(g);
        }
      }
    }
    const now = this.names.peek();
    if (!ready || (now !== null && now.size === all.length && now.names.every((g, i) => g === all[i]))) return;
    this.names.value = new GeneNames(all);
  }

  // ---- choosing genes (SPT-902) ----

  /** Genes typed or pasted: the ones some section has are added, the others are told. */
  addText(text: string): void {
    const names = this.names.value;
    if (names === null) return;
    const { found, missing } = names.parse(text);
    this.missing.value = missing;
    const next = [...this.genes.value];
    for (const i of found) {
      const g = names.names[i] as string;
      if (!next.includes(g)) next.push(g);
    }
    this.set(next);
  }

  toggle(gene: string): void {
    this.missing.value = [];
    const now = this.genes.value;
    this.set(now.includes(gene) ? now.filter((g) => g !== gene) : [...now, gene]);
  }

  clear(): void {
    this.missing.value = [];
    this.set([]);
  }

  private set(genes: string[]): void {
    this.genes.value = genes;
    this.hooks.changed();
  }

  setBoundaries(on: boolean): void {
    this.boundaries.value = on;
    this.hooks.changed();
  }

  // ---- the layer of a panel ----

  /**
   * What to lay over the panel of a section: the outlines of the cells with `shown[row]` set, and the molecules of the
   * chosen genes. What is not read yet is asked for and left out until it arrives.
   */
  layer(sec: SectionData, shown: Uint8Array, tokens: Tokens): OverlayLayer | undefined {
    const info: OverlayDrawn = { polygons: 0, vertices: 0, genes: [], points: 0 };
    const layer: OverlayLayer = {};
    const b = this.boundaries.value && sec.boundaries !== null ? this.readBoundaries(sec) : undefined;
    if (b !== undefined) {
      const cut = this.cut(sec, b, shown);
      info.polygons = cut.outline.polygons;
      info.vertices = cut.outline.vertices;
      layer.lines = { xy: b.xy, segments: cut.outline.segments, color: tokens.boundary, opacity: OUTLINE_OPACITY };
    }
    if (this.molecules.value && this.genes.value.length > 0 && sec.molecules !== null) {
      const m = this.readMolecules(sec);
      if (m !== undefined) {
        const codes = this.codes(m.names);
        info.genes = codes.map((c) => m.names.names[c] as string);
        const cut = this.slice(baseOf(sec), m.data, codes);
        info.points = cut.points;
        layer.points = { xy: cut.xy, color: tokens.molecule, size: MOLECULE_SIZE, opacity: 1 };
      }
    }
    this.drawn.set(sec.id, info);
    return layer.lines === undefined && layer.points === undefined ? undefined : layer;
  }

  /** The outlines of a section, once they are here. */
  private readBoundaries(sec: SectionData): BoundaryData | undefined {
    const id = baseOf(sec);
    const have = this.bounds.get(id);
    if (have !== undefined) return have instanceof Promise ? undefined : have;
    const info = sec.boundaries;
    if (info === null) return undefined;
    const done = this.dataset.packed({ ...info.res, parts: info.res.parts as PackedPart[] }).then(
      (parts) => {
        if (!this.live()) return;
        this.bounds.set(id, checkBoundaries(parts, info.n_polygons, info.n_vertices));
        this.hooks.changed();
      },
      (e: unknown) => {
        this.bounds.delete(id);
        if (this.live()) this.hooks.failed(e);
      },
    );
    this.bounds.set(id, done);
    return undefined;
  }

  /** The polygons whose cells are drawn; the same arrays again while the same cells are drawn. */
  private cut(sec: SectionData, b: BoundaryData, shown: Uint8Array): Cut {
    const id = sec.id;
    const visible = visiblePolygons(b, shown);
    // a view that holds some of the section's cells outlines only those (a sample, a ROI)
    if (baseOf(sec) !== sec.id) {
      const inside = this.members(sec, b);
      for (let p = 0; p < visible.length; p++) if (inside[p] === 0) visible[p] = 0;
    }
    const old = this.cuts.get(id);
    if (old !== undefined && sameBytes(old.visible, visible)) return old;
    const cut = { visible, outline: outlineOf(b, visible) };
    this.cuts.set(id, cut);
    return cut;
  }

  /** One byte for each polygon: its cell is one of the view's cells. Made once for a view. */
  private members(sec: SectionData, b: BoundaryData): Uint8Array {
    const have = this.inside.get(sec.id);
    if (have !== undefined && have.rows === sec.rows) return have.bytes;
    const bytes = new Uint8Array(b.cell.length);
    for (let p = 0; p < bytes.length; p++) bytes[p] = pointOf(sec.rows, b.cell[p] as number) >= 0 ? 1 : 0;
    this.inside.set(sec.id, { rows: sec.rows, bytes });
    return bytes;
  }

  /** The molecules of a section and its dictionary, once both are here. */
  private readMolecules(sec: SectionData): { data: MoleculeData; names: GeneNames } | undefined {
    const info = sec.molecules;
    if (info === null) return undefined;
    const id = baseOf(sec);
    const d = this.dictionaries.get(id);
    const f = this.files.get(id);
    if (f === undefined) {
      const done = this.dataset.packed({ ...info.res, parts: info.res.parts as PackedPart[] }).then(
        async (parts) => {
          const names = await this.dataset.text(info.genes);
          if (!this.live()) return;
          this.files.set(id, checkMolecules(parts, info.n, names.length));
          this.hooks.changed();
        },
        (e: unknown) => {
          this.files.delete(id);
          if (this.live()) this.hooks.failed(e);
        },
      );
      this.files.set(id, done);
    }
    if (d === undefined || d instanceof Promise || f === undefined || f instanceof Promise) return undefined;
    return { data: f, names: d };
  }

  /** The codes, ascending, of the chosen genes in the dictionary of a section. */
  private codes(names: GeneNames): number[] {
    const out = new Set<number>();
    for (const g of this.genes.value) {
      const at = names.find(g);
      if (at >= 0) out.add(at);
    }
    return [...out].sort((a, b) => a - b);
  }

  /** The points of these genes; one gene is a piece of the file's array, and the same piece is given again. */
  private slice(id: string, data: MoleculeData, codes: number[]): { xy: Float32Array; points: number } {
    const key = `${id}|${codes.join(",")}`;
    let s = this.slices.get(key);
    if (s === undefined) {
      s = moleculePoints(data, codes);
      this.slices.set(key, s);
    }
    return s;
  }
}
