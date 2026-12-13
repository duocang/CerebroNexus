// What a redraw of the Spatial page may keep from the one before: a camera move changes none of the masks, the counts
// or the flags, so they are made again only when what they are made of is not the same objects (or the same text).

export class Memo {
  private readonly slots = new Map<string, { deps: readonly unknown[]; value: unknown }>();

  /** The value for `slot`, from `make` when `deps` are not the very same values as when it was last made. */
  get<T>(slot: string, deps: readonly unknown[], make: () => T): T {
    const have = this.slots.get(slot);
    if (have !== undefined && have.deps.length === deps.length && have.deps.every((d, i) => Object.is(d, deps[i]))) return have.value as T;
    const value = make();
    this.slots.set(slot, { deps: [...deps], value });
    return value;
  }

  /** Forgets the slots of a view that left, so they do not pile up. */
  drop(prefix: string): void {
    for (const k of [...this.slots.keys()]) if (k.startsWith(prefix)) this.slots.delete(k);
  }
}
