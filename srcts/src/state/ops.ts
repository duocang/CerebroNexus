// The functions that change a view state. Each returns a new object and leaves
// the one it was given as it was; what did not change is shared.
import { STATE_VERSION, StateError } from "./types";
import type { Appearance, Camera, Camera2D, Camera3D, ColorBy, Filter, PanelState, Selection, SpaceRef, ViewState } from "./types";

export const DEFAULT_APPEARANCE: Appearance = Object.freeze({
  pointSize: 1,
  opacity: 1,
  pct: 100,
  imageOpacity: 1,
});

export function defaultCamera(): Camera2D {
  return { kind: "2d", cx: 0, cy: 0, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false };
}

export function defaultCamera3d(): Camera3D {
  return { kind: "3d", yaw: 30, pitch: 20, zoom: 1, target: [0, 0, 0] };
}

export function newPanel(space: SpaceRef, colorBy: ColorBy = { kind: "none" }, camera: Camera = defaultCamera()): PanelState {
  return { space, colorBy, camera };
}

export function initialState(dataset: string, page: string, panels: PanelState[] = []): ViewState {
  return {
    v: STATE_VERSION,
    dataset,
    page,
    panels,
    filters: [],
    hidden: {},
    selection: null,
    appearance: { ...DEFAULT_APPEARANCE },
    palette: {},
    imageViews: {},
  };
}

function panelAt(s: ViewState, i: number): PanelState {
  const p = s.panels[i];
  if (p === undefined) throw new StateError(`there is no panel ${i}`);
  return p;
}

function withPanel(s: ViewState, i: number, change: (p: PanelState) => PanelState): ViewState {
  const p = panelAt(s, i);
  const panels = s.panels.slice();
  panels[i] = change(p);
  return { ...s, panels };
}

export const setPage = (s: ViewState, page: string): ViewState => (s.page === page ? s : { ...s, page });

export const addPanel = (s: ViewState, panel: PanelState): ViewState => ({ ...s, panels: [...s.panels, panel] });

export function removePanel(s: ViewState, i: number): ViewState {
  panelAt(s, i);
  return { ...s, panels: s.panels.filter((_, k) => k !== i) };
}

export const setSpace = (s: ViewState, i: number, space: SpaceRef): ViewState =>
  withPanel(s, i, (p) => ({ ...p, space }));

export const setColorBy = (s: ViewState, i: number, colorBy: ColorBy): ViewState =>
  withPanel(s, i, (p) => ({ ...p, colorBy }));

export const setCamera = (s: ViewState, i: number, camera: Camera): ViewState =>
  withPanel(s, i, (p) => ({ ...p, camera }));

/** Hides exactly these levels of a column; an empty list shows them all. */
export function setHidden(s: ViewState, column: string, levels: readonly number[]): ViewState {
  const hidden = { ...s.hidden };
  if (levels.length === 0) delete hidden[column];
  else hidden[column] = [...new Set(levels)].sort((a, b) => a - b);
  return { ...s, hidden };
}

/** Hides a level that is shown and shows one that is hidden. */
export function toggleHidden(s: ViewState, column: string, level: number): ViewState {
  const now = s.hidden[column] ?? [];
  return setHidden(s, column, now.includes(level) ? now.filter((l) => l !== level) : [...now, level]);
}

/** Adds a filter, or replaces the one on the same column. */
export function setFilter(s: ViewState, filter: Filter): ViewState {
  const at = s.filters.findIndex((f) => f.column === filter.column);
  const filters = s.filters.slice();
  if (at < 0) filters.push(filter);
  else filters[at] = filter;
  return { ...s, filters };
}

export const removeFilter = (s: ViewState, column: string): ViewState => ({
  ...s,
  filters: s.filters.filter((f) => f.column !== column),
});

/** Selects rows (0-based, any order, repeats allowed) out of `n` cells. */
export function selectRows(s: ViewState, n: number, rows: Iterable<number>): ViewState {
  const words = new Uint32Array((n + 31) >>> 5);
  for (const r of rows) {
    if (!Number.isInteger(r) || r < 0 || r >= n) throw new StateError(`row ${r} is not one of the ${n} cells`);
    words[r >>> 5] = ((words[r >>> 5] as number) | (1 << (r & 31))) >>> 0;
  }
  return { ...s, selection: { n, words } };
}

export const setSelection = (s: ViewState, selection: Selection | null): ViewState => ({ ...s, selection });

export const clearSelection = (s: ViewState): ViewState => (s.selection === null ? s : { ...s, selection: null });

/** The selected rows, ascending. */
export function selectedRows(sel: Selection): number[] {
  const out: number[] = [];
  for (let w = 0; w < sel.words.length; w++) {
    let bits = sel.words[w] as number;
    while (bits !== 0) {
      const low = bits & -bits;
      out.push((w << 5) + (31 - Math.clz32(low)));
      bits ^= low;
    }
  }
  return out;
}

export function countSelected(sel: Selection): number {
  let n = 0;
  for (const w of sel.words) {
    let v = w;
    v -= (v >>> 1) & 0x55555555;
    v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
    n += (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }
  return n;
}

export const setAppearance = (s: ViewState, patch: Partial<Appearance>): ViewState => ({
  ...s,
  appearance: { ...s.appearance, ...patch },
});

/** The colours the user chose for the levels of a column; `null` goes back to the data set's. */
export function setPalette(s: ViewState, column: string, colors: readonly string[] | null): ViewState {
  const palette = { ...s.palette };
  if (colors === null) delete palette[column];
  else palette[column] = [...colors];
  return { ...s, palette };
}
