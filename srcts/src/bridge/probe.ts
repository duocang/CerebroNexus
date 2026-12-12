// The read-only window for end-to-end tests (spec 11): `window.__cnxProbe`.
// It answers what the page shows, never how it is built, and hands out copies,
// so a test cannot change the page through it.
import { BridgeError } from "./bridge";

export interface RequestRecord {
  /** `array`, `text`, `json`, `packed`, `gene` for the store; `derive` for a derived value. */
  kind: string;
  /** The address fetched, or for `derive` the kind asked for. */
  url: string;
  ok: boolean;
  bytes: number;
  ms: number;
  error?: string;
}

/** A fixed-size record of what was asked for, newest last. */
export class RequestLog {
  private readonly items: RequestRecord[] = [];
  constructor(private readonly capacity = 1000) {}
  add = (record: RequestRecord): void => {
    this.items.push(record);
    if (this.items.length > this.capacity) this.items.splice(0, this.items.length - this.capacity);
  };
  all(): RequestRecord[] {
    return this.items.map((r) => ({ ...r }));
  }
}

export interface ProbePanel {
  index: number;
  /** `projection:<id>` or `section:<id>`. */
  space: string;
  /** Points drawn: after filters and the share of cells shown. */
  points: number;
  colorBy: string;
}

export interface ProbeLegend {
  panel: number;
  items: Array<{ label: string; color: string; count: number; hidden: boolean }>;
}

/** What the page tells the probe; the probe asks again at every call. */
export interface ProbeSource {
  fingerprint(): string | null;
  panels(): readonly ProbePanel[];
  selectedRows(): ArrayLike<number>;
  legend(): readonly ProbeLegend[];
  requests(): readonly RequestRecord[];
}

export interface Probe {
  readonly version: 1;
  fingerprint(): string | null;
  panels(): ProbePanel[];
  selectedRows(): number[];
  legend(): ProbeLegend[];
  requests(): RequestRecord[];
}

const copy = <T>(v: T): T => structuredClone(v);

/** Makes the probe and puts it on `target` as `__cnxProbe`, fixed there: it cannot be replaced, changed or removed. */
export function installProbe(source: ProbeSource, target: object = globalThis): Probe {
  if (Object.prototype.hasOwnProperty.call(target, "__cnxProbe")) throw new BridgeError("the probe is already installed");
  const probe: Probe = Object.freeze({
    version: 1 as const,
    fingerprint: () => source.fingerprint(),
    panels: () => copy([...source.panels()]),
    selectedRows: () => Array.from(source.selectedRows()),
    legend: () => copy([...source.legend()]),
    requests: () => copy([...source.requests()]),
  });
  Object.defineProperty(target, "__cnxProbe", { value: probe, writable: false, configurable: false, enumerable: true });
  return probe;
}
