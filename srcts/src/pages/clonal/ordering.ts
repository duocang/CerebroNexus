// Putting the groups of the Immune repertoire page in order by hand (IMR-006). R updates a static select.
// Its options are displayed as movable items. This script makes the items
// movable (dragging, or Alt with the arrow keys) and keeps the order in the text as a JSON array, which R reads. It
// works on the document, so that the list R draws again is movable at once.

/** `values` with the item at `from` taken out and put where `to` says (an index of the list it is taken out of). */
export function moveItem<T>(values: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= values.length) return [...values];
  const out = [...values];
  const [item] = out.splice(from, 1) as [T];
  out.splice(Math.max(0, Math.min(out.length, to)), 0, item);
  return out;
}

const LIST = "ul.cnx-order-list";

const itemsOf = (list: Element): HTMLElement[] => [...list.querySelectorAll<HTMLElement>(":scope > li")];

/** The order in the list is what the hidden text says, for R. */
function publish(list: HTMLElement): void {
  const id = list.dataset.input;
  const field = id === undefined ? null : (list.ownerDocument.getElementById(id) as HTMLInputElement | null);
  if (field === null) return;
  field.value = JSON.stringify(itemsOf(list).map((li) => li.dataset.value ?? ""));
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function place(list: HTMLElement, item: HTMLElement, index: number): void {
  const others = itemsOf(list).filter((li) => li !== item);
  const before = others[Math.max(0, Math.min(others.length, index))] ?? null;
  list.insertBefore(item, before);
}

/** Makes the lists of the document movable. Returns what takes it away again. */
export function installOrdering(doc: Document = document): () => void {
  const observers: MutationObserver[] = [];
  for (const list of doc.querySelectorAll<HTMLElement>(LIST)) {
    const box = list.closest("details");
    const choices = box?.querySelector("select");
    if (!box || !choices) continue;
    const draw = (): void => {
      const items = Array.from(choices.options, (option) => {
        const item = doc.createElement("li");
        item.draggable = true;
        item.tabIndex = 0;
        item.dataset.value = option.value;
        item.textContent = option.textContent;
        return item;
      });
      list.replaceChildren(...items);
      box.hidden = items.length < 2;
    };
    if (!list.childElementCount) draw();
    const observer = new MutationObserver(draw);
    observer.observe(choices, { childList: true });
    observers.push(observer);
  }
  let held: HTMLElement | null = null;
  const listOf = (e: Event): HTMLElement | null => (e.target instanceof Element ? e.target.closest<HTMLElement>(LIST) : null);
  const itemOf = (e: Event): HTMLElement | null => (e.target instanceof Element ? e.target.closest<HTMLElement>(`${LIST} > li`) : null);

  const start = (e: Event): void => {
    const item = itemOf(e);
    if (item === null) return;
    held = item;
    item.classList.add("cnx-dragging");
    const de = e as DragEvent;
    if (de.dataTransfer !== null) {
      de.dataTransfer.effectAllowed = "move";
      de.dataTransfer.setData("text/plain", item.dataset.value ?? "");
    }
  };
  const over = (e: Event): void => {
    const list = listOf(e);
    if (held === null || list === null || held.parentElement !== list) return;
    e.preventDefault();
    const target = itemOf(e);
    if (target === null || target === held) return;
    // the item takes the place of what it is dragged over: before it when it comes from below, after it from above
    place(list, held, itemsOf(list).indexOf(target));
  };
  const drop = (e: Event): void => {
    const list = listOf(e);
    if (held === null || list === null) return;
    e.preventDefault();
    publish(list);
  };
  const end = (): void => {
    held?.classList.remove("cnx-dragging");
    held = null;
  };
  const key = (e: Event): void => {
    const ke = e as KeyboardEvent;
    const item = itemOf(e);
    const list = listOf(e);
    if (item === null || list === null || !ke.altKey) return;
    const dir = ke.key === "ArrowUp" ? -1 : ke.key === "ArrowDown" ? 1 : 0;
    if (dir === 0) return;
    ke.preventDefault();
    const at = itemsOf(list).indexOf(item);
    place(list, item, at + dir);
    item.focus();
    publish(list);
  };
  const events: Array<[string, (e: Event) => void]> = [
    ["dragstart", start],
    ["dragover", over],
    ["drop", drop],
    ["dragend", end],
    ["keydown", key],
  ];
  for (const [name, handler] of events) doc.addEventListener(name, handler);
  return () => {
    for (const observer of observers) observer.disconnect();
    for (const [name, handler] of events) doc.removeEventListener(name, handler);
  };
}
