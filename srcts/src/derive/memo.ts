// Memoization by the identity of the input objects (spec 8.3): the same
// objects give the same answer without the work being done again. A key is
// never built by hand; an input that is not an object (a number, a string)
// goes inside an object that the state already holds.

interface Node<R> {
  has: boolean;
  value: R | undefined;
  next: WeakMap<object, Node<R>>;
}

export interface Memoized<A extends readonly object[], R> {
  (...args: A): R;
  /** How many times the function itself ran. */
  readonly runs: number;
}

/**
 * `fn` with its answers kept for as long as the first input object lives. The
 * answer is returned as it was made, so it must not be changed by the caller.
 */
export function memoize<A extends readonly object[], R>(fn: (...args: A) => R): Memoized<A, R> {
  const root = new WeakMap<object, Node<R>>();
  let runs = 0;
  const wrapped = ((...args: A): R => {
    if (args.length === 0) throw new TypeError("a memoized function needs at least one input object");
    let map = root;
    let node: Node<R> | undefined;
    for (const a of args) {
      node = map.get(a);
      if (node === undefined) {
        node = { has: false, value: undefined, next: new WeakMap() };
        map.set(a, node);
      }
      map = node.next;
    }
    const n = node as Node<R>;
    if (!n.has) {
      runs++;
      n.value = fn(...args);
      n.has = true;
    }
    return n.value as R;
  }) as Memoized<A, R>;
  Object.defineProperty(wrapped, "runs", { get: () => runs });
  return wrapped;
}
