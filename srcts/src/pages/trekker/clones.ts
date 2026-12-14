// The clone a cell has under each receptor of the data set (TRK-012, the "Clonotype" lines of the cell inspector): read
// from the clonal files when first asked, as the Clonal UMAP starts, by the gene definition. The Trekker page and the Linked
// views page both show the inspector, and both ask here.
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import { loadReceptor, receptorsOf } from "../clonal/data";
import { CloneIndex } from "./neighbours";
import type { CloneRow } from "./neighbours";

export class CloneLookup {
  private readonly index = new Map<string, Promise<CloneIndex>>();

  constructor(
    private readonly dataset: Dataset,
    private readonly manifest: Manifest,
  ) {}

  /** The clone the cell has under each receptor; none for a data set without one. */
  async of(row: number): Promise<CloneRow[]> {
    const out: CloneRow[] = [];
    for (const r of receptorsOf(this.manifest)) {
      let index = this.index.get(r.receptor);
      if (index === undefined) {
        index = loadReceptor(this.dataset, r, "gene").then((l) => new CloneIndex({ receptor: r.receptor, rows: l.rows, ids: l.ids, nClones: r.n_clones.gene }));
        this.index.set(r.receptor, index);
        index.catch(() => this.index.delete(r.receptor));
      }
      const found = (await index).find(row);
      if (found !== null) out.push(found);
    }
    return out;
  }
}
