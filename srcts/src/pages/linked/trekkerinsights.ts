// The Trekker insights on the Linked views page (TRK-012 to TRK-015, LNK-061): the cell inspector of the nucleus that was
// clicked, the data and QC numbers and the Moran's I table, which the Trekker page shows under its picture. The numbers are
// the Trekker page's own: the same files, the same inspector, the same tabs; only the neighbourhood and the title come from
// what this page colours by, as the old Linked views page counted them.
import { computed } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";
import type { Bridge } from "@cnx/bridge";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import { CloneLookup } from "../trekker/clones";
import { loadField, loadTrekker } from "../trekker/data";
import type { Info, TrekkerData } from "../trekker/data";
import type { InsightsHost } from "../trekker/insightsview";
import { Inspector } from "../trekker/inspector";
import type { Neighbourhood } from "../trekker/neighbours";
import type { LinkedSession } from "./session";
import type { LinkedSpace } from "./space";
import { trekkerPictures } from "./trekkerpicture";

export class LinkedInsights implements InsightsHost {
  readonly inspector: Inspector;
  readonly info: ReadonlySignal<Info>;
  private data: TrekkerData | null = null;
  private fields: Array<{ label: string; values: Float32Array }> | null = null;
  private asked: Promise<void> | null = null;
  private readonly dataset: Dataset;
  private readonly manifest: Manifest;

  constructor(
    private readonly me: LinkedSession,
    private readonly bridge: Pick<Bridge, "derive"> | null,
  ) {
    this.dataset = me.dataset;
    this.manifest = me.manifest;
    const trekker = me.trekker;
    this.info = computed(() => trekker.info.value);
    const clones = new CloneLookup(this.dataset, this.manifest);
    this.inspector = new Inspector(
      this.dataset,
      this.manifest,
      me.reader,
      () => this.data,
      () => trekker.conf,
      () => this.everyField(),
      () => this.titleOf(),
      (i) => this.around(i),
      (row) => clones.of(row),
    );
    // the neighbours are known a moment after the click (the column they are counted by may have to be read), and change with the radius
    trekker.niche.subscribe(() => void this.inspector.refresh());
  }

  /** Reads the nuclei and the QC record once. */
  ensure(): Promise<void> {
    this.asked ??= Promise.all([this.me.trekker.ensure(), loadTrekker(this.dataset, this.manifest)]).then(([, data]) => {
      this.data = data;
    });
    this.asked.catch(() => (this.asked = null));
    return this.asked;
  }

  /** The Trekker panel was loaded: reads the QC record, and puts the app's and the data set's picture behind the nuclei. */
  async open(sp: LinkedSpace): Promise<void> {
    const me = this.me;
    void this.ensure().then(() => me.push(), (e: unknown) => me.fail(e));
    const pictures = await trekkerPictures(sp, this.manifest, this.dataset.fingerprint, this.bridge);
    sp.data.images = pictures.map((picture) => ({ ...picture, opacity: picture.opacity ?? 0.5 }));
    sp.data.pictures = sp.data.images;
  }

  private async everyField(): Promise<Array<{ label: string; values: Float32Array }>> {
    if (this.fields === null) {
      const entry = this.manifest.trekker;
      const out: Array<{ label: string; values: Float32Array }> = [];
      for (const f of entry?.fields ?? []) out.push({ label: f.label, values: await loadField(this.dataset, f, entry?.n ?? 0) });
      this.fields = out;
    }
    return this.fields;
  }

  /** The level of the column the page counts neighbours by, for the title of the inspector (the old card is named by it). */
  private titleOf(): ((i: number) => string) | null {
    const d = this.data;
    const name = this.me.compositionColumn ?? this.me.categoryColumn();
    const g = name === null ? undefined : this.me.groupData.get(name);
    if (d === null || g === undefined) return null;
    return (i) => g.levels[g.column.codes[d.rows[i] as number] as number] ?? "Cell";
  }

  /** The neighbours of nucleus `i` as the readout of the page counted them, once it has. */
  private around(i: number): Neighbourhood | null {
    const n = this.me.trekker.niche.value;
    const d = this.data;
    if (n === null || d === null || n.row !== d.rows[i]) return null;
    return { radius: n.radius, total: n.neighbours, rows: n.levels.map((l) => ({ label: l.label, n: l.count, share: n.neighbours === 0 ? 0 : l.count / n.neighbours })), by: n.column ?? "cell type" };
  }

  /** Shows the nucleus that is cell `row` of the data set, or nothing for a click on empty space. */
  async show(row: number | null): Promise<void> {
    if (row === null) {
      this.inspector.clear();
      return;
    }
    await this.ensure();
    const d = this.data;
    if (d === null) return;
    const i = d.rows.indexOf(row);
    if (i < 0) {
      this.inspector.clear();
      return;
    }
    const e = this.manifest.trekker?.evidence?.find((x) => x.cell === i);
    await this.inspector.show(row, i, e === undefined ? null : e.res);
  }

  examples(): Array<{ class: string; n: number | null; url: string }> {
    return (this.manifest.trekker?.examples ?? []).map((e) => ({ class: e.class, n: e.n, url: this.dataset.url(e.res) }));
  }

  hasGenes(): boolean {
    return this.manifest.expression.length > 0;
  }

  /** "Show in plot" of the Moran's I table: the panels are coloured by the gene. */
  async setGene(gene: string | null): Promise<void> {
    if (gene === null) return;
    await this.me.setMode("gene");
    this.me.genes.pickGene(gene);
  }

  pictureName(): string | null {
    const img = this.manifest.trekker?.image as { label?: string } | null | undefined;
    return img === null || img === undefined ? null : (img.label ?? "picture");
  }
}
