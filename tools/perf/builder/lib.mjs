// What the two adapters (old Builder, new Builder) and the measurement share:
// the Builder's R process run inside the I/O monitor (tools/perf/build/iomon.py),
// the stand-in dialogs, a counter of clicks, timestamps for the phases, and the
// cut of the monitor's series by those timestamps.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";

export const HERE = import.meta.dirname;
export const IOMON = path.resolve(HERE, "..", "build", "iomon.py");

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const now = () => Date.now();

export function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });
}

/**
 * Starts `command` inside the monitor. `onLine` sees every line the command prints (stdout and stderr).
 * `ready` is a RegExp over the output; the promise resolves with the first match.
 */
export function startMonitored({ command, args, env, cwd, series, summary, ready, timeoutMs = 180_000, python = "python" }) {
  const proc = spawn(
    python,
    [IOMON, "--series", series, "--summary", summary, "--quiet", "--", command, ...args],
    { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] },
  );
  let log = "";
  const onData = (d) => (log += d);
  proc.stdout.on("data", onData);
  proc.stderr.on("data", onData);
  const exited = new Promise((r) => proc.once("exit", r));
  const match = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no ${ready} after ${timeoutMs} ms:\n${log}`)), timeoutMs);
    const look = setInterval(() => {
      const m = log.match(ready);
      if (m) {
        clearInterval(look);
        clearTimeout(t);
        resolve(m);
      }
    }, 20);
    proc.once("exit", () => reject(new Error(`stopped before ${ready}:\n${log}`)));
  });
  return {
    proc,
    log: () => log,
    match,
    exited,
    /** Ends the command (the monitor kills everything it started when it ends) and waits for the summary. */
    async stop() {
      proc.kill();
      await exited;
      return existsSync(summary) ? JSON.parse(readFileSync(summary, "utf8")) : null;
    },
  };
}

/** The monitor's series as rows of numbers, `epoch_ms` first. */
export function readSeries(file) {
  const lines = readFileSync(file, "utf8").trim().split("\n");
  const head = lines[0].split("\t");
  return lines.slice(1).map((l) => Object.fromEntries(l.split("\t").map((v, i) => [head[i], Number(v)])));
}

/**
 * What the processes did between two wall-clock times (ms since 1970): the bytes read and written (the
 * counter at the end minus the one at the start; the counters only grow) and the largest sum of working sets.
 * The counters are sampled every quarter second, so each end of the interval is right to about that.
 */
export function slice(rows, fromMs, toMs) {
  const at = (t) => {
    let last = rows[0];
    for (const r of rows) {
      if (r.epoch_ms > t) break;
      last = r;
    }
    return last;
  };
  const a = at(fromMs);
  const b = at(toMs);
  let peak = 0;
  for (const r of rows) if (r.epoch_ms >= fromMs && r.epoch_ms <= toMs && r.rss_sum > peak) peak = r.rss_sum;
  return {
    read: b.read_bytes - a.read_bytes,
    write: b.write_bytes - a.write_bytes,
    peak_rss: peak,
    ms: toMs - fromMs,
  };
}

/** Counts what a person would do: every click, key press group and dialog answer. */
export class Clicks {
  constructor() {
    this.log = [];
  }
  /** `what` names the click; `fn` makes it. */
  async click(what, fn) {
    this.log.push({ t: now(), what });
    return fn();
  }
  get count() {
    return this.log.length;
  }
}

/** The lines of the stand-in dialogs' log: `{t, what: "ask"|"answer", kind}`. */
export function readDialogs(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [t, what, kind] = l.split("\t");
      return { t: Number(t), what, kind };
    });
}

export function freshDir(dir) {
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function writeJson(file, value) {
  writeFileSync(file, JSON.stringify(value, null, 1) + "\n");
}
