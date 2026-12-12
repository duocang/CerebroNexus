// The gene names of a feature space: finding a gene by its name in any case,
// reading a pasted list, and searching a list of tens of thousands as the
// user types (EXP-003, EXP-004). The names are read once.

/** Genes in a pasted list are separated by commas, semicolons or white space. */
export const GENE_SEPARATORS = /[\s,;]+/;

export class GeneNames {
  private readonly lower: string[];
  private readonly first = new Map<string, number>();

  constructor(readonly names: readonly string[]) {
    this.lower = names.map((n) => n.toLowerCase());
    for (let i = 0; i < this.lower.length; i++) {
      const key = this.lower[i] as string;
      if (!this.first.has(key)) this.first.set(key, i);
    }
  }

  get size(): number {
    return this.names.length;
  }

  /** The number of the gene with this name, whatever the case; `-1` if there is none. */
  find(name: string): number {
    return this.first.get(name.trim().toLowerCase()) ?? -1;
  }

  /** The genes of a typed or pasted list: the ones the data set has (in its spelling, once each, in the order written) and the names it does not have. */
  parse(text: string): { found: number[]; missing: string[] } {
    const found: number[] = [];
    const missing: string[] = [];
    const seen = new Set<number>();
    for (const word of text.split(GENE_SEPARATORS)) {
      if (word === "") continue;
      const at = this.find(word);
      if (at < 0) {
        if (!missing.includes(word)) missing.push(word);
      } else if (!seen.has(at)) {
        seen.add(at);
        found.push(at);
      }
    }
    return { found, missing };
  }

  /**
   * The genes whose name has the query in it, the exact match first, then those
   * that start with it, then the rest; each group in the data set's order.
   * An empty query lists the first genes.
   */
  search(query: string, limit = 1000): number[] {
    const q = query.trim().toLowerCase();
    if (q === "") return Array.from({ length: Math.min(limit, this.names.length) }, (_, i) => i);
    const exact: number[] = [];
    const prefix: number[] = [];
    const inside: number[] = [];
    for (let i = 0; i < this.lower.length; i++) {
      const name = this.lower[i] as string;
      const at = name.indexOf(q);
      if (at < 0) continue;
      if (at === 0) (name.length === q.length ? exact : prefix).push(i);
      else inside.push(i);
    }
    return exact.concat(prefix, inside).slice(0, limit);
  }
}
