// ST-16: while one session waits for a long computation, another session's page
// switching goes on. Two sessions on one app: A opens the Immune repertoire page
// of a data set whose repertoire is not read yet (a long computation), B switches
// between pages all the while. The same is run with no workers (the computation
// runs in the process that serves the sessions) and with two.
//
// The data set is a CNX with a large repertoire (CNX_E2E_IMMUNE, a folder; the
// tests are skipped without one):
//
//   CNX_E2E_IMMUNE=<dir>.cnx CNX_E2E_TMP=<temp> node --test ../tests/e2e/stats/tasks.e2e.mjs
import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { startAppOn, startBrowser } from "../projection/harness.mjs";
import { openStats, R_TAB, ready, stats } from "./helpers.mjs";

const SHOTS = process.env.CNX_E2E_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/st2";
const DATA = process.env.CNX_E2E_IMMUNE ?? "C:/Users/wangx/Projects/catch/rebuild/st2/perf/immune187.cnx";
const SKIP = existsSync(DATA) ? false : "no data set with a large repertoire (CNX_E2E_IMMUNE)";
const INFO = '[id="gene_id_conversion-table"] .dataTables_info';

let browser;
before(async () => {
  mkdirSync(SHOTS, { recursive: true });
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
});

/** The other organism on the Gene ID conversion page; the milliseconds until R has answered and the table shows it (a round trip to R and a table of tens of thousands of rows). */
async function switchOrganism(page, to) {
  const before = await page.locator(INFO).innerText();
  const t0 = performance.now();
  await page.locator('[id="gene_id_conversion-organism"]').selectOption(to);
  await page.waitForFunction(([sel, old]) => {
    const e = document.querySelector(sel);
    return e !== null && e.textContent !== old && e.textContent.startsWith("Showing");
  }, [INFO, before], { timeout: 120_000, polling: 10 });
  return performance.now() - t0;
}

const summarise = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return { n: s.length, median: s[Math.floor(s.length / 2)], max: s[s.length - 1] };
};

/** One run: `workers` background processes. */
async function run(workers) {
  process.env.CNX_TASK_WORKERS = String(workers);
  process.env.CNX_HEARTBEAT = "1";
  const app = await startAppOn(DATA);
  try {
    const a = await openStats(browser, app, "data_info");
    const b = await openStats(browser, app, "gene_id_conversion");
    await b.waitForSelector(INFO);
    // B's answers while nothing else happens (the first one is the table's first draw)
    const idle = [];
    let i = 0;
    for (; i < 9; i++) idle.push(await switchOrganism(b, ["human", "mouse"][i % 2]));
    idle.shift();
    // A asks for the repertoire; B switches until A has its figure
    const offset = app.log().length;
    const t0 = performance.now();
    let done = null;
    const opened = (async () => {
      await a.locator('[data-page="immune_repertoire"]').click();
      await a.locator(`[data-tab="${R_TAB.immune_repertoire}"]`).click();
      await ready(a, (s) => s.figures.figure !== undefined && s.figures.figure.traces.length > 0, 180_000);
      done = performance.now() - t0;
    })();
    const during = [];
    await Promise.all([opened, (async () => {
      while (done === null) {
        during.push(await switchOrganism(b, ["human", "mouse"][i++ % 2]));
      }
    })()]);
    const end = app.log().length;
    // the repertoire is read once: a second session's open of the page
    const c = await openStats(browser, app, "immune_repertoire");
    const s = await ready(c, (x) => x.figures.figure !== undefined && x.figures.figure.traces.length > 0, 60_000);
    assert.ok(s.figures.figure.traces.length > 0);
    assert.deepEqual([...a.problems, ...b.problems, ...c.problems], []);
    const stretches = (log) => [...log.matchAll(/\[heartbeat\] the process was busy for ([\d.]+) s/g)].map((m) => Number(m[1]));
    return { workers, busyStretches: stretches(app.log()), duringBusy: stretches(app.log().slice(offset, end)), aOpenMs: done, idle: summarise(idle), during: summarise(during), duringAll: during.map(Math.round) };
  } finally {
    await app.stop();
  }
}

describe("ST-16: long computations do not hold up other sessions", { skip: SKIP }, () => {
  test("with workers, another session's requests are answered while the repertoire is read", async () => {
    const without = await run(0);
    const withWorkers = await run(2);
    const note = process.env.CNX_E2E_LOAD_NOTE ?? "load not measured";
    writeFileSync(`${SHOTS}/tasks-timing.json`, JSON.stringify({ note, without, withWorkers }, null, 2));
    console.log(`ST-16 (${note})\n no workers: ${JSON.stringify(without)}\n 2 workers : ${JSON.stringify(withWorkers)}`);
    // without workers the process that serves the sessions was busy for the length of the computation, with them for the length of one step
    const longest = (r) => Math.max(0, ...r.busyStretches);
    assert.ok(longest(without) > 3, `no workers: the process should have been busy for seconds: ${longest(without)}`);
    assert.ok(longest(withWorkers) < longest(without), `workers: ${longest(withWorkers)} s against ${longest(without)} s`);
    assert.ok(withWorkers.during.max < without.during.max, `B waited ${withWorkers.during.max} ms with workers, ${without.during.max} ms without`);
    assert.ok(withWorkers.during.n >= 2, "B switched pages while A waited");
  });
});
