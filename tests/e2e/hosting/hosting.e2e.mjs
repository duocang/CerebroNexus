// A-02: what can be checked on one machine about running the app where a
// platform runs it (docs/rebuild/verify-hosting.md): an app made by
// createShinyApp(), started with runApp(<folder>, port = <the host's>), reached
// through a reverse proxy that puts it under a path prefix.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { ROOT, SAMPLE, settled, startBrowser } from "../projection/harness.mjs";
import { startProxy } from "./proxy.mjs";

const PREFIX = "/content/3f2a9c/hosted/";
let tmp;
let proc;
let log = "";
let appPort;
let proxy;
let browser;

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });

before(async () => {
  tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "cnx-hosting-"));
  appPort = await freePort();
  proc = spawn("Rscript", [path.join(import.meta.dirname, "serve.R"), ROOT, SAMPLE, path.join(tmp, "Hosted app"), String(appPort)], { stdio: ["ignore", "pipe", "pipe"] });
  proc.stdout.on("data", (d) => (log += d));
  proc.stderr.on("data", (d) => (log += d));
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`the app did not start:\n${log}`)), 120_000);
    const look = setInterval(() => {
      if (/Listening on/.test(log)) {
        clearInterval(look);
        clearTimeout(t);
        resolve();
      }
    }, 100);
    proc.on("exit", () => reject(new Error(`the app stopped:\n${log}`)));
  });
  proxy = await startProxy({ prefix: PREFIX, target: appPort });
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await proxy?.stop();
  if (proc) {
    const gone = new Promise((r) => proc.once("exit", r));
    // Rscript starts R as a child: on Windows the child holds the app folder open
    if (process.platform === "win32") spawnSync("taskkill", ["/T", "/F", "/PID", String(proc.pid)]);
    else proc.kill();
    await gone;
  }
  if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
});

async function open(url, { settle = true } = {}) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 720 } });
  page.problems = [];
  page.seen = [];
  page.sockets = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
  });
  page.on("requestfailed", (r) => page.problems.push(`failed: ${r.url()}`));
  page.on("response", (r) => {
    page.seen.push({ url: r.url(), status: r.status() });
    if (r.status() >= 400) page.problems.push(`${r.status()}: ${r.url()}`);
  });
  page.on("websocket", (w) => page.sockets.push(w.url()));
  await page.goto(url, { waitUntil: "networkidle" });
  if (settle) await settled(page);
  return page;
}

describe("the app under a path prefix (Shiny Server, Posit Connect, a company's reverse proxy)", () => {
  test("it starts on the host's port, not on the one config.json names", async () => {
    // runApp(port =) was given; config.json says 8080
    const res = await fetch(`http://127.0.0.1:${appPort}/`);
    assert.equal(res.status, 200);
  });

  test("the page, its script and its data are all fetched under the prefix, and nothing fails", async () => {
    const page = await open(`http://127.0.0.1:${proxy.port}${PREFIX}?page=projection`);
    assert.deepEqual(page.problems, [], "the page raised errors");
    const origin = `http://127.0.0.1:${proxy.port}`;
    const outside = page.seen.filter((r) => !r.url.startsWith(`${origin}${PREFIX}`) && !r.url.startsWith("data:"));
    assert.deepEqual(outside, [], "a request left the prefix");
    for (const part of ["cnx-web/viewer.js", "cnx-web/viewer.css", "cnx-data/", "manifest.json"]) {
      assert.ok(page.seen.some((r) => r.url.includes(part) && r.status === 200), `${part} was not fetched`);
    }
    assert.ok(page.sockets.length >= 1, "no websocket");
    assert.ok(page.sockets.every((u) => new URL(u).pathname.startsWith(PREFIX)), `websocket outside the prefix: ${page.sockets}`);
    // the first panel is drawn from data that came through the prefix
    const panels = await page.evaluate(() => window.__cnxProbe.panels());
    assert.ok(panels[0].nPoints > 0);
    // the app answered nothing the proxy did not see: what reached it had no prefix
    assert.ok(proxy.requests.every((r) => r.inner !== null && !r.inner.startsWith(PREFIX)));
    await page.close();
  });

  test("the address without the trailing slash is sent to the one with it, as the hosts do", async () => {
    const page = await open(`http://127.0.0.1:${proxy.port}${PREFIX.slice(0, -1)}?page=groups`, { settle: false });
    await page.waitForFunction(() => window.__cnxProbe?.page() === "groups");
    assert.deepEqual(page.problems, []);
    assert.ok(page.url().startsWith(`http://127.0.0.1:${proxy.port}${PREFIX}`));
    await page.close();
  });

  test("a page address and a data set address survive the prefix (?page=, ?dataset=)", async () => {
    const page = await open(`http://127.0.0.1:${proxy.port}${PREFIX}?page=groups&dataset=Hosted`, { settle: false });
    await page.waitForFunction(() => window.__cnxProbe?.page() === "groups");
    assert.deepEqual(page.problems, []);
    assert.equal(await page.evaluate(() => window.__cnxProbe.page()), "groups");
    await page.close();
  });
});
