// What the Spatial page lays over the cells (SPT-902): the molecule points of the genes the reader chose. They are read
// only for a section in view and only once a gene is chosen. The outlines of the cells are `CellOutlines` (VIV-16); this
// class only says whether a section in view has them.
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import type { PackedPart } from "@cnx/protocol";
import type { OverlayLayer } from "@cnx/render";
import type { Tokens } from "@cnx/ui";
import { GeneNames } from "../expression/genes";
import { baseOf } from "./data";
import type { SectionData } from "./data";
import { checkMolecules, moleculePoints } from "./overlaydata";
import type { MoleculeData } from "./overlaydata";

/** The size of a molecule in CSS pixels. */
const MOLECULE_SIZE = 2;

/** What the last draw of a section's panel laid over it. */
export interface OverlayDrawn {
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

export class SectionOverlays {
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

  // ---- the layer of a panel ----

  /** What to lay over the panel of a section: the molecules of the chosen genes. What is not read yet is asked for and left out until it arrives. */
  layer(sec: SectionData, tokens: Tokens): OverlayLayer | undefined {
    const info: OverlayDrawn = { genes: [], points: 0 };
    const layer: OverlayLayer = {};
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
    return layer.points === undefined ? undefined : layer;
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
