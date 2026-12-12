// Start-up of the Builder (B-01): milliseconds from the start of the R process
// to its first "Listening on", and from the start of the page request to the
// page being operable (`#bld-app[data-ready=true]`), over several runs.
//   node measure.mjs [runs] [setup file of R code]
// Prints one JSON object.
import { readFileSync } from "node:fs";
import os from "node:os";
import { openBuilder, startBrowser, startBuilder } from "./harness.mjs";

const runs = Number(process.argv[2] ?? 5);
const setup = process.argv[3] ? readFileSync(process.argv[3], "utf8") : null;
const browser = await startBrowser();
const rows = [];
try {
  for (let i = 0; i < runs; i++) {
    const app = await startBuilder({ setup });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const t0 = performance.now();
    await page.goto(app.address, { waitUntil: "commit" });
    await page.waitForSelector("#bld-app[data-ready=true]", { timeout: 30_000 });
    const pageMs = performance.now() - t0;
    rows.push({ listeningMs: Math.round(app.listeningMs), pageMs: Math.round(pageMs), totalMs: Math.round(app.listeningMs + pageMs) });
    await page.close();
    await app.stop();
  }
} finally {
  await browser.close();
}
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const version = browser.version();
console.log(
  JSON.stringify(
    {
      machine: { cpu: os.cpus()[0]?.model, logical: os.cpus().length, ramGB: Math.round(os.totalmem() / 2 ** 30), platform: `${os.type()} ${os.release()}`, browser: `Chrome ${version}`, node: process.version },
      runs: rows,
      median: { listeningMs: median(rows.map((r) => r.listeningMs)), pageMs: median(rows.map((r) => r.pageMs)), totalMs: median(rows.map((r) => r.totalMs)) },
    },
    null,
    2,
  ),
);
