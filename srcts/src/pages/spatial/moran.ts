// The Moran's I of the gene on the one section in view (SPT-015): how clustered
// the gene's expression is in the plane. R works it out (spec 9.3), once for a
// section and a gene; the page keeps what R said, so showing it again asks nothing.
import { signal } from "@preact/signals";
import type { Bridge } from "@cnx/bridge";

/** What the number means, for the information button. */
export const MORAN_INFO =
  "Moran's I tells how clustered a gene's expression is across the section, using each cell's 6 nearest neighbours. Close to +1: high and low cells sit in patches. Close to 0: no spatial structure. Negative: high and low cells alternate.";

export class MoranShown {
  /** The text for the corner of the canvas, or `null` when there is none to show. */
  readonly text = signal<string | null>(null);
  private readonly answers = new Map<string, Promise<string>>();
  private key = "";

  constructor(
    private readonly bridge: Bridge | null,
    private readonly fingerprint: string,
  ) {}

  /**
   * Shows the value for a gene on the cells of a section, or hides it for `null`. `only` names the cells of the section
   * that are in view when the view is a part of it: the columns and the levels they have (a sample, a ROI, a split).
   */
  show(section: string | null, gene: string | null, only: ReadonlyArray<{ column: string; level: string }> = []): void {
    if (this.bridge === null || section === null || gene === null) {
      this.key = "";
      this.text.value = null;
      return;
    }
    const key = `${section}\u0001${gene}\u0001${JSON.stringify(only)}`;
    if (key === this.key) return;
    this.key = key;
    let p = this.answers.get(key);
    if (p === undefined) {
      this.text.value = null;
      p = this.bridge.derive({ fingerprint: this.fingerprint, kind: "morans_i", params: only.length === 0 ? { section, gene } : { section, gene, only: only.map((o) => ({ column: o.column, level: o.level })) } }).then((res) => words(res));
      this.answers.set(key, p);
      p.catch(() => this.answers.delete(key));
    }
    void p.then(
      (t) => {
        if (this.key === key) this.text.value = t;
      },
      () => {
        if (this.key === key) this.text.value = null;
      },
    );
  }
}

/** The number to three places, with how many cells it was worked out on when that was a sample. */
export function words(res: Record<string, unknown>): string {
  const value = res.value;
  if (typeof value !== "number") return "not enough cells";
  const n = typeof res.n === "number" ? res.n : 0;
  const of = typeof res.of === "number" ? res.of : n;
  return `${value.toFixed(3)}${of > n ? ` (${n}-cell subsample)` : ""}`;
}
