// The read-only window for the end-to-end tests of the Builder (spec 11,
// `docs/rebuild/contracts.md` 3.1): `window.__bldProbe`. It says what the page
// shows, never how it is built, and hands out copies, so a test cannot change
// the page through it.
import { BridgeError } from "./bridge";
import type { BldJob, BldPicture, DatasetStatus, ValuesState } from "./bldbridge";

/** A problem as the contracts write it: `block` stops the build, `warn` does not. */
export interface ProbeProblem {
  code: string;
  level: "block" | "warn";
  dataset: string | null;
  field: string;
  acknowledged: boolean;
}

export interface ProbeDataset {
  id: string;
  name: string;
  status: DatasetStatus;
  /** Whether the values of the metadata are written; what needs them is offered when they are. */
  values: ValuesState;
  /** The names of the columns and of the projections the file's head lists; `null` until it is read. */
  columns: string[] | null;
  reductions: string[] | null;
  /** What R says of the file of each picture of the sections, in the order of the recipe. */
  pictures: BldPicture[];
  /** The states the data set has shown since the page opened, one after another without repeats. */
  statusHistory: DatasetStatus[];
}

export interface ProbeBuildState {
  enabled: boolean;
  blocking: number;
  running: boolean;
  phase: string;
  /** The phases shown since the page opened: a build that ended adds `done` or `failed`. */
  phases: string[];
  /** The user names of the login accounts (never the passwords). */
  accounts: string[];
}

/** The output bar's summary, as far as the page has one. */
export interface ProbeOutput {
  name: string | null;
  kind: string | null;
  dir: string | null;
  datasets: number;
}

/** The preview of the open data set, as far as the page can say: numbers and names, never the objects behind them. */
export interface ProbePreview {
  dataset: string;
  /** Which of the two views is drawn: the projection, or the spatial sections. */
  kind: "projection" | "spatial";
  /** The sections drawn, by name (empty for the projection). */
  sections: string[];
  tiles?: { pictures: number; requests: number; delivered: number; cancelled: number; errors: number };
  loadedPictures?: string[];
  placements?: { region: string | null; size: number; opacity: number; rotation: number }[];
  status: "loading" | "ready" | "error";
  /** Cells in the data set, and cells drawn after the filters; equal while nothing is filtered. */
  cells: number;
  drawn: number;
  projection: string | null;
  colorBy: string | null;
  legend: Array<{ label: string; color: string; count: number }>;
  /** What the store has asked of the server for the preview so far: every file, once. */
  requests: number;
  errors: string[];
}

/** What the open page tells the probe about itself. */
export interface BuilderProbeSource {
  /** `null` until R has sent the first state. */
  recipe(): { version: number; json: string } | null;
  problems(): ProbeProblem[];
  datasets(): ProbeDataset[];
  jobs(): BldJob[];
  buildState(): ProbeBuildState | null;
  output(): ProbeOutput | null;
  /** `null` when the open data set has no preview (yet). */
  preview(): ProbePreview | null;
  /** The data set whose page is open. */
  selected(): string | null;
  /** The text of the notice, e.g. why a change was refused. */
  notice(): string | null;
  connected(): boolean;
  errors(): string[];
}

export interface BuilderProbe {
  readonly version: 1;
  readonly recipe: { version: number; json: string } | null;
  readonly problems: ProbeProblem[];
  readonly datasets: ProbeDataset[];
  readonly jobs: BldJob[];
  readonly buildState: ProbeBuildState | null;
  readonly output: ProbeOutput | null;
  readonly preview: ProbePreview | null;
  readonly selected: string | null;
  readonly notice: string | null;
  readonly connected: boolean;
  readonly errors: string[];
}

const copy = <T>(v: T): T => structuredClone(v);

/** Makes the probe and puts it on `target` as `__bldProbe`, fixed there: it cannot be replaced, changed or removed. */
export function installBuilderProbe(source: BuilderProbeSource, target: object = globalThis): BuilderProbe {
  if (Object.prototype.hasOwnProperty.call(target, "__bldProbe")) throw new BridgeError("the Builder probe is already installed");
  const probe: BuilderProbe = Object.freeze({
    version: 1 as const,
    get recipe() {
      return copy(source.recipe());
    },
    get problems() {
      return copy(source.problems());
    },
    get datasets() {
      return copy(source.datasets());
    },
    get jobs() {
      return copy(source.jobs());
    },
    get buildState() {
      return copy(source.buildState());
    },
    get output() {
      return copy(source.output());
    },
    get preview() {
      return copy(source.preview());
    },
    get selected() {
      return source.selected();
    },
    get notice() {
      return source.notice();
    },
    get connected() {
      return source.connected();
    },
    get errors() {
      return [...source.errors()];
    },
  });
  Object.defineProperty(target, "__bldProbe", { value: probe, writable: false, configurable: false, enumerable: true });
  return probe;
}
