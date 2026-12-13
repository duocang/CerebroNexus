// The states each data set has shown since the page opened, for the probe
// (`statusHistory`). It is a record for tests to read; nothing on the page is
// decided from it.
import type { BldState, DatasetStatus } from "@cnx/bridge";

export class StatusLog {
  private readonly seen = new Map<string, DatasetStatus[]>();
  private readonly seenPhases: string[] = [];

  record(state: BldState | null): void {
    if (state === null) return;
    if (this.seenPhases[this.seenPhases.length - 1] !== state.build.phase) this.seenPhases.push(state.build.phase);
    for (const d of state.datasets) {
      const list = this.seen.get(d.id) ?? [];
      if (list[list.length - 1] !== d.status) list.push(d.status);
      this.seen.set(d.id, list);
    }
  }

  /** The phases the build has shown, in order (a build that ends shows `done` or `failed`). */
  phases(): string[] {
    return [...this.seenPhases];
  }

  of(id: string): DatasetStatus[] {
    return [...(this.seen.get(id) ?? [])];
  }
}
