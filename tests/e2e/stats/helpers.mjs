// What the statistics pages' e2e tests share: a page opened on one page of the
// app, the probe's `stats()` and the numeric references of the old
// implementation (tests/reference/stats).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { ROOT } from "../projection/harness.mjs";

/** The folder with the sample data sets as `<name>.cnx`, or null. */
export function sampleFolder() {
  const wanted = [process.env.CNX_E2E_CNX, "C:/Users/wangx/Projects/data/large-examples/cnx"];
  return wanted.find((d) => d !== undefined && d !== "" && existsSync(d)) ?? null;
}

export const reference = (name, page) => JSON.parse(readFileSync(path.join(ROOT, "tests", "reference", "stats", name, `${page}.json`), "utf8"));

/** A page on a started app, opened on `page` of data set `dataset`; its console errors are written down in `problems`. */
/** The tab of a page whose first tab is a scatter page: the one that holds what R serves. */
export const R_TAB = { immune_repertoire: "Repertoire statistics", hla_tcr_motifs: "Association and QC" };

export async function openStats(browser, app, page, dataset = "a", viewport = { width: 1200, height: 900 }) {
  const p = await browser.newPage({ viewport });
  p.problems = [];
  p.on("pageerror", (e) => p.problems.push(`pageerror: ${e.message}`));
  p.on("console", (m) => {
    if (m.type() === "error") p.problems.push(`console: ${m.text()}`);
  });
  await p.goto(`${app.url}?page=${page}&dataset=${dataset}`, { waitUntil: "networkidle" });
  if (R_TAB[page] !== undefined) await p.locator(`[data-tab="${R_TAB[page]}"]`).click();
  await ready(p);
  return p;
}

/** The probe's `stats()`. */
export const stats = (page) => page.evaluate(() => window.__cnxProbe.stats());

/** Waits until the page says it is ready (`stats().ready`) and, when `check` is given, until `check(stats)` holds. */
export async function ready(page, check = () => true, timeout = 60_000) {
  const t0 = Date.now();
  for (;;) {
    const s = await stats(page);
    if (s.error !== undefined) throw new Error(`the page failed: ${s.error}`);
    if (s.ready === true && check(s)) return s;
    if (Date.now() - t0 > timeout) throw new Error(`the page was not ready in ${timeout} ms: ${JSON.stringify(s).slice(0, 600)}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** The requests the page has made, as the probe lists them. */
export const requests = (page) => page.evaluate(() => window.__cnxProbe.requests());

/** The files of a zip as `{ name: text }`, read from its central directory (stored or deflated entries). */
export function readZip(file) {
  const b = readFileSync(file);
  let end = b.length - 22;
  while (end >= 0 && b.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip: no end of central directory");
  const n = b.readUInt16LE(end + 10);
  let at = b.readUInt32LE(end + 16);
  const out = {};
  for (let i = 0; i < n; i++) {
    if (b.readUInt32LE(at) !== 0x02014b50) throw new Error("bad central directory entry");
    const method = b.readUInt16LE(at + 10);
    const size = b.readUInt32LE(at + 20);
    const nameLength = b.readUInt16LE(at + 28);
    const extra = b.readUInt16LE(at + 30);
    const comment = b.readUInt16LE(at + 32);
    const local = b.readUInt32LE(at + 42);
    const name = b.toString("utf8", at + 46, at + 46 + nameLength);
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const data = b.subarray(start, start + size);
    out[name] = (method === 0 ? data : inflateRawSync(data)).toString("utf8");
    at += 46 + nameLength + extra + comment;
  }
  return out;
}

/** The rows of a CSV the package writes: quoted fields with doubled quotes, line breaks allowed inside quotes. */
export function csvRows(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}
