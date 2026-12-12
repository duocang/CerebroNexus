// The data sets the page can show, and the one that is open. Opening another
// closes the one before, which cancels what it still waits for; nothing of it
// reaches the new one.
import { ProtocolError } from "@cnx/protocol";
import type { DatasetEntry } from "@cnx/protocol";
import type { Store } from "@cnx/store";
import { Dataset } from "./dataset";

export type CatalogListener = (current: Dataset | null, previous: Dataset | null) => void;

export class Catalog {
  private list: DatasetEntry[] = [];
  private open: Dataset | null = null;
  private readonly listeners = new Set<CatalogListener>();

  constructor(private readonly store: Store) {}

  /** The data sets on offer, in the order the server gave. */
  entries(): readonly DatasetEntry[] {
    return this.list;
  }

  /** The open data set, if any. */
  current(): Dataset | null {
    return this.open;
  }

  /**
   * Replaces the list (a `cnx_datasets` message). The open data set stays open
   * if it is still on the list, and is closed if it is not.
   */
  setEntries(entries: readonly DatasetEntry[]): void {
    this.list = [...entries];
    const cur = this.open;
    if (cur !== null && !this.list.some((e) => e.key === cur.key && e.fingerprint === cur.fingerprint)) {
      this.close();
    }
  }

  /** Opens the data set with this key and closes the one that was open. */
  select(key: string): Dataset {
    const entry = this.list.find((e) => e.key === key);
    if (entry === undefined) throw new ProtocolError(`there is no data set ${key}`);
    const cur = this.open;
    if (cur !== null && cur.fingerprint === entry.fingerprint && cur.key === entry.key) return cur;
    const next = new Dataset(entry, this.store);
    this.open = next;
    cur?.close();
    this.notify(next, cur);
    return next;
  }

  /** Closes the open data set. */
  close(): void {
    const cur = this.open;
    if (cur === null) return;
    this.open = null;
    cur.close();
    this.notify(null, cur);
  }

  onChange(listener: CatalogListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(current: Dataset | null, previous: Dataset | null): void {
    for (const l of [...this.listeners]) l(current, previous);
  }
}
