// The messages between the Builder's page and R (spec 6.12.1), and nothing
// else. The page sends each change as `bld_edit` and each request as
// `bld_action` (JSON text in one input each); R answers with `bld_state` and
// `bld_jobs`. The page keeps no copy of its own: what it shows is the last
// state R sent.
import type { Recipe } from "@cnx/protocol";
import { BridgeError } from "./bridge";
import type { ShinyPort } from "./bridge";

/** What a data set shows in the data set bar (spec 6.11). */
export type DatasetStatus = "queued" | "probing" | "ingesting" | "configurable" | "ready" | "blocked" | "failed" | "changed" | "relink";
export const DATASET_STATUSES: readonly DatasetStatus[] = ["queued", "probing", "ingesting", "configurable", "ready", "blocked", "failed", "changed", "relink"];

export type IssueLevel = "blocking" | "warning";

export interface BldIssue {
  code: string;
  level: IssueLevel;
  /** The data set it belongs to; `null` for a problem of the output. */
  dataset: string | null;
  field: string;
  message: string;
  fact: string;
  acknowledged: boolean;
}

export interface BldDataset {
  id: string;
  name: string;
  status: DatasetStatus;
  /** Why, for the states that need the user (the first blocking problem, the error). */
  detail: string | null;
}

/** What the build button may do: `enabled` is the only thing the button looks at. */
export interface BldBuild {
  enabled: boolean;
  blocking: number;
  /** Warnings the user has not acknowledged. */
  warnings: number;
  running: boolean;
}

/** R's answer to one request of this page. */
export interface BldReply {
  rid: number | null;
  ok: boolean;
  error: string | null;
}

export interface BldState {
  /** How often the recipe has been changed. */
  version: number;
  recipe: Recipe;
  /** The recipe as the text of `recipe.json`. */
  json: string;
  issues: BldIssue[];
  datasets: BldDataset[];
  build: BldBuild;
  /** Present when this state answers a request of this page. */
  reply: BldReply | null;
}

export type JobState = "queued" | "running" | "done" | "failed" | "cancelled";
const JOB_STATES: readonly JobState[] = ["queued", "running", "done", "failed", "cancelled"];

export interface BldJob {
  id: string;
  step: string;
  dataset: string | null;
  state: JobState;
  /** It was in the cache when it was asked for. */
  cached: boolean;
  /** Share done, 0 to 1; `null` until the step says. */
  progress: number | null;
  phase: string | null;
  error: string | null;
}

export interface BuilderBridge {
  /** Called with every state R sends. */
  onState(callback: (state: BldState) => void): void;
  onJobs(callback: (jobs: BldJob[]) => void): void;
  /** Called with `true` when the connection is up and `false` when it is lost. */
  onConnection(callback: (up: boolean) => void): void;
  /** Messages that do not fit the protocol are reported here instead of thrown into Shiny's handler. */
  onFault(callback: (message: string) => void): void;
  /** Ask R to change the recipe at `path`; `value` `null` removes the key. Returns the number the answer will carry. */
  edit(path: readonly string[], value: unknown): number;
  /** Ask R to do something (`sync`, and the actions of the tasks that follow). */
  action(name: string, params?: Record<string, unknown>): number;
  connected(): boolean;
  close(): void;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const orNull = <T>(v: unknown, ok: (x: unknown) => x is T, what: string): T | null => {
  if (v === null || v === undefined) return null;
  if (!ok(v)) throw new BridgeError(`${what} is not the right kind of value`);
  return v;
};

function need<T>(o: Record<string, unknown>, key: string, ok: (x: unknown) => x is T, where: string): T {
  const v = o[key];
  if (!ok(v)) throw new BridgeError(`${where}.${key} is missing or of the wrong kind`);
  return v;
}

const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isArray = (v: unknown): v is unknown[] => Array.isArray(v);

function parseIssue(x: unknown, i: number): BldIssue {
  const where = `bld_state.issues[${i}]`;
  if (!isObject(x)) throw new BridgeError(`${where} is not an object`);
  const level = need(x, "level", isText, where);
  if (level !== "blocking" && level !== "warning") throw new BridgeError(`${where}.level is ${level}`);
  return {
    code: need(x, "code", isText, where),
    level,
    dataset: orNull(x.dataset, isText, `${where}.dataset`),
    field: need(x, "field", isText, where),
    message: need(x, "message", isText, where),
    fact: need(x, "fact", isText, where),
    acknowledged: need(x, "acknowledged", isBool, where),
  };
}

function parseDataset(x: unknown, i: number): BldDataset {
  const where = `bld_state.datasets[${i}]`;
  if (!isObject(x)) throw new BridgeError(`${where} is not an object`);
  const status = need(x, "status", isText, where);
  if (!(DATASET_STATUSES as readonly string[]).includes(status)) throw new BridgeError(`${where}.status is ${status}`);
  return {
    id: need(x, "id", isText, where),
    name: need(x, "name", isText, where),
    status: status as DatasetStatus,
    detail: orNull(x.detail, isText, `${where}.detail`),
  };
}

function parseReply(x: unknown): BldReply | null {
  if (x === undefined || x === null) return null;
  if (!isObject(x)) throw new BridgeError("bld_state.reply is not an object");
  return {
    rid: orNull(x.rid, isNumber, "bld_state.reply.rid"),
    ok: need(x, "ok", isBool, "bld_state.reply"),
    error: orNull(x.error, isText, "bld_state.reply.error"),
  };
}

/** `bld_state` as the page uses it; anything that does not fit the protocol is a `BridgeError`. */
export function parseState(payload: unknown): BldState {
  if (!isObject(payload)) throw new BridgeError("bld_state is not an object");
  const json = need(payload, "recipe", isText, "bld_state");
  let recipe: unknown;
  try {
    recipe = JSON.parse(json);
  } catch {
    throw new BridgeError("bld_state.recipe is not JSON");
  }
  if (!isObject(recipe) || recipe.recipe !== 1 || !isArray(recipe.datasets)) throw new BridgeError("bld_state.recipe is not a recipe");
  const build = need(payload, "build", isObject, "bld_state");
  return {
    version: need(payload, "version", isNumber, "bld_state"),
    recipe: recipe as unknown as Recipe,
    json,
    issues: need(payload, "issues", isArray, "bld_state").map(parseIssue),
    datasets: need(payload, "datasets", isArray, "bld_state").map(parseDataset),
    build: {
      enabled: need(build, "enabled", isBool, "bld_state.build"),
      blocking: need(build, "blocking", isNumber, "bld_state.build"),
      warnings: need(build, "warnings", isNumber, "bld_state.build"),
      running: need(build, "running", isBool, "bld_state.build"),
    },
    reply: parseReply(payload.reply),
  };
}

/** `bld_jobs` as a list of jobs. */
export function parseJobs(payload: unknown): BldJob[] {
  if (!isObject(payload) || !isArray(payload.jobs)) throw new BridgeError("bld_jobs has no list of jobs");
  return payload.jobs.map((x, i) => {
    const where = `bld_jobs.jobs[${i}]`;
    if (!isObject(x)) throw new BridgeError(`${where} is not an object`);
    const state = need(x, "state", isText, where);
    if (!(JOB_STATES as readonly string[]).includes(state)) throw new BridgeError(`${where}.state is ${state}`);
    const progress = orNull(x.progress, isNumber, `${where}.progress`);
    return {
      id: need(x, "id", isText, where),
      step: need(x, "step", isText, where),
      dataset: orNull(x.dataset, isText, `${where}.dataset`),
      state: state as JobState,
      cached: need(x, "cached", isBool, where),
      progress: progress === null ? null : Math.min(1, Math.max(0, progress)),
      phase: orNull(x.phase, isText, `${where}.phase`),
      error: orNull(x.error, isText, `${where}.error`),
    };
  });
}

export function createBuilderBridge(port: ShinyPort): BuilderBridge {
  const stateListeners: Array<(s: BldState) => void> = [];
  const jobListeners: Array<(j: BldJob[]) => void> = [];
  const connectionListeners: Array<(up: boolean) => void> = [];
  const faultListeners: Array<(m: string) => void> = [];
  let rid = 0;
  let up = port.connected?.() ?? false;
  let closed = false;

  const fault = (message: string) => {
    if (faultListeners.length === 0) console.error(`cnx builder bridge: ${message}`);
    for (const f of faultListeners) f(message);
  };
  const send = (name: string, body: Record<string, unknown>): number => {
    if (closed) throw new BridgeError("the bridge is closed");
    if (!up) throw new BridgeError("not connected to R");
    const id = ++rid;
    port.send(name, JSON.stringify({ rid: id, ...body }));
    return id;
  };
  // a page that has just opened, or has reconnected, asks for what R holds
  const sync = () => {
    try {
      send("bld_action", { action: "sync" });
    } catch (e) {
      fault((e as Error).message);
    }
  };

  port.onMessage("bld_state", (payload) => {
    if (closed) return;
    try {
      const state = parseState(payload);
      for (const f of stateListeners) f(state);
    } catch (e) {
      fault((e as Error).message);
    }
  });
  port.onMessage("bld_jobs", (payload) => {
    if (closed) return;
    try {
      const jobs = parseJobs(payload);
      for (const f of jobListeners) f(jobs);
    } catch (e) {
      fault((e as Error).message);
    }
  });
  port.onConnect(() => {
    if (closed) return;
    up = true;
    for (const f of connectionListeners) f(true);
    sync();
  });
  port.onDisconnect(() => {
    if (closed) return;
    up = false;
    for (const f of connectionListeners) f(false);
  });
  if (up) sync();

  return {
    onState: (cb) => void stateListeners.push(cb),
    onJobs: (cb) => void jobListeners.push(cb),
    onConnection: (cb) => void connectionListeners.push(cb),
    onFault: (cb) => void faultListeners.push(cb),
    edit: (path, value) => send("bld_edit", { path: [...path], value: value === undefined ? null : value }),
    action: (name, params = {}) => send("bld_action", { ...params, action: name }),
    connected: () => up,
    close() {
      closed = true;
    },
  };
}
