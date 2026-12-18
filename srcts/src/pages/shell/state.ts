// What the shell knows: the data sets on offer, the open one, the pages it
// shows, the page that is open. It holds no data and asks R for nothing:
// switching data set is a switch in the catalog, the manifest comes from the
// store (spec 8.2, SHL-303).
import { batch, computed, signal } from "@preact/signals";
import type { ReadonlySignal, Signal } from "@preact/signals";
import type { Catalog, Dataset } from "@cnx/dataset";
import type { DatasetEntry, Manifest } from "@cnx/protocol";
import { HOME_PAGE, initialDataset, resolvePage, visiblePages } from "./pages";
import type { PageInfo, Where } from "./pages";

/** The page that takes the link of the address. */
const LINK_PAGE = "linked_views";

export interface ShellOptions {
  onDatasetReady?: (page: string, dataset: Dataset, manifest: Manifest) => void;
  /** The author's choice of data set and of first page. */
  initialDataset?: string | null;
  initialPage?: string;
  /** Whether the app lets visitors upload (the top of the Data info page). */
  upload?: boolean;
  where?: Where;
  /** What the address's fragment carried (`#view=...`): a page may take it once, as the start of its view. */
  link?: string | null;
}

/** The Preferences of the sidebar: they hold for every data set and every page. */
export interface Preferences {
  /** Whether the plots are drawn with WebGL2 (on) or on a 2D canvas (off); a page that is open is drawn again when it changes. */
  readonly gpu: Signal<boolean>;
  /** Whether a browser without a GPU (or with GPU acceleration off) draws every panel the reader picked; the Split by rows of the pages show the same switch. */
  readonly showAllPanels: Signal<boolean>;
  /** Whether a cell's details show while the pointer is over it; a click still pins them. */
  readonly tooltips: Signal<boolean>;
  /** Whether Gene expression draws the highest values on top. */
  readonly highestOnTop: Signal<boolean>;
}

export interface Shell {
  readonly prefs: Preferences;
  readonly entries: ReadonlySignal<readonly DatasetEntry[]>;
  readonly datasetKey: ReadonlySignal<string | null>;
  /** The pages of the open data set; empty until its manifest has been read. */
  readonly pages: ReadonlySignal<readonly PageInfo[]>;
  readonly page: ReadonlySignal<string>;
  readonly notice: ReadonlySignal<string | null>;
  /** Why the open data set could not be read, if so. */
  readonly error: ReadonlySignal<string | null>;
  readonly loading: ReadonlySignal<boolean>;
  /** The colours the user chose for the levels of grouping columns, of the open data set; every page uses them (SHL-601). */
  readonly palette: ReadonlySignal<Readonly<Record<string, readonly string[]>>>;
  /** Sets the colours of a column's levels; `null` goes back to the data set's. */
  setPalette(column: string, colors: readonly string[] | null): void;
  setEntries(entries: readonly DatasetEntry[]): void;
  selectDataset(key: string): void;
  goto(page: string): void;
  dismissNotice(): void;
  /** The fragment of the address the app was opened with; handed out once, and gone as soon as the reader goes elsewhere. */
  takeLink(): string | null;
  /** A page leaves the text of its view here when it goes away, and finds it when it comes back; a switch of data set forgets them all (CT-13). */
  keepView(fingerprint: string, page: string, text: string): void;
  keptView(fingerprint: string, page: string): string | null;
}

export function createShell(catalog: Catalog, options: ShellOptions = {}): Shell {
  const where: Where = options.where ?? { page: null, dataset: null, asked: false };
  const entries = signal<readonly DatasetEntry[]>([]);
  const datasetKey = signal<string | null>(null);
  const manifestPages = signal<readonly string[] | null>(null);
  const wanted = signal<string>(where.page ?? options.initialPage ?? HOME_PAGE);
  const notice = signal<string | null>(null);
  const error = signal<string | null>(null);
  // The address's page is tried once, for the first data set; later switches keep the page in use where it exists (SHL-203).
  let firstOpen = true;
  let session: string | null = null;
  // the choices are kept for each data set, so that switching away and back keeps them
  const palettes = new Map<string, Record<string, string[]>>();
  const palette = signal<Record<string, string[]>>({});
  let link = options.link ?? null;
  const kept = new Map<string, string>();

  const pages = computed<readonly PageInfo[]>(() => (manifestPages.value === null ? [] : visiblePages(manifestPages.value)));
  const resolved = computed(() => (pages.value.length === 0 ? { page: wanted.value } : resolvePage(wanted.value, pages.value)));
  const page = computed(() => resolved.value.page);

  function open(key: string): void {
    kept.clear();
    if (session !== null && session !== key) link = null;
    session = key;
    const ds = catalog.select(key);
    batch(() => {
      datasetKey.value = key;
      palette.value = palettes.get(key) ?? {};
      manifestPages.value = null;
      error.value = null;
    });
    void ds.manifest().then(
      (m) => {
        if (ds.closed) return;
        batch(() => {
          manifestPages.value = m.pages;
          const r = resolvePage(wanted.value, pages.value);
          // the start page is tried once, quietly; a page that a later switch takes away is said (SHL-203, SHL-206)
          if (r.notice !== undefined && !firstOpen) notice.value = r.notice;
          options.onDatasetReady?.(r.page, ds, m);
          firstOpen = false;
          wanted.value = r.page;
          // a link is for the page it names: if the page is not there, the link is not kept for another one
          if (r.page !== LINK_PAGE) link = null;
        });
      },
      (e: unknown) => {
        if (ds.closed) return;
        error.value = e instanceof Error ? e.message : String(e);
      },
    );
  }

  return {
    prefs: { gpu: signal(true), showAllPanels: signal(false), tooltips: signal(true), highestOnTop: signal(true) },
    entries,
    datasetKey,
    pages,
    page,
    notice,
    error,
    loading: computed(() => datasetKey.value !== null && manifestPages.value === null && error.value === null),
    palette,
    setPalette(column, colors) {
      const key = datasetKey.value;
      if (key === null) return;
      const next = { ...palette.value };
      if (colors === null) delete next[column];
      else next[column] = [...colors];
      palettes.set(key, next);
      palette.value = next;
    },
    setEntries(list) {
      entries.value = list;
      catalog.setEntries(list);
      const cur = datasetKey.value;
      if (cur !== null && list.some((e) => e.key === cur)) return;
      const first = initialDataset(list, where, session, options.initialDataset ?? null);
      if (first.notice !== undefined) notice.value = first.notice;
      if (first.key !== null) open(first.key);
      else datasetKey.value = null;
    },
    selectDataset(key) {
      if (key !== datasetKey.value && entries.value.some((e) => e.key === key)) open(key);
    },
    keepView(fingerprint, page, text) {
      // a page that goes away because the data set was switched has nothing to keep: the views of the old data set are not the new one's
      if (catalog.current()?.fingerprint === fingerprint) kept.set(`${fingerprint}|${page}`, text);
    },
    keptView(fingerprint, page) {
      return kept.get(`${fingerprint}|${page}`) ?? null;
    },
    takeLink() {
      const taken = link;
      link = null;
      return taken;
    },
    goto(next) {
      if (next !== LINK_PAGE) link = null;
      notice.value = null;
      wanted.value = next;
    },
    dismissNotice() {
      notice.value = null;
    },
  };
}
