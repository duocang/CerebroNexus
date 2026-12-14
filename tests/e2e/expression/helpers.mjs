// What the Gene expression e2e tests share: a page on the app, the gene input and the colour ramp.
import { canvasBox, openSettings, settled } from "../projection/harness.mjs";

/** A page on the Gene expression page of a started app, settled. */
export async function openExpression(browser, app, dataset = "a") {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
  });
  await page.goto(`${app.url}?page=gene_expression&dataset=${dataset}`, { waitUntil: "networkidle" });
  await settled(page, 500);
  return page;
}

/** Types the text into the gene input and presses Enter (a field of chips takes the names typed); waits until the page is quiet. */
export async function addGenes(page, text, quiet = 600) {
  await page.locator("#cnx-gene-input").fill(text);
  await page.locator("#cnx-gene-input").press("Enter");
  // like selectize, the field keeps its list open after a name is taken; leave it so that the pop-up does not cover the plot
  await page.locator("#cnx-gene-input").press("Escape");
  await settled(page, quiet);
}

/** Takes every gene away: "None" in the label's row (shown from two genes), or the cross of the one chip. */
export async function clearGenes(page, quiet = 600) {
  const none = page.locator(".cnx-geneselector .cnx-field-tools button", { hasText: "None" });
  if ((await none.count()) > 0) await none.click();
  else await page.locator(".cnx-geneselector .cnx-field-chips .cnx-tag button").click();
  await settled(page, quiet);
}

/** Picks a mode of the "Display mode" drop-down. */
export async function displayMode(page, option) {
  await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: "Display mode" }) }).locator("button").click();
  await page.locator("[role=option]", { hasText: option }).first().click();
  await settled(page, 600);
}

/** Opens the genes pop-up (the list shows while the focus is in the gene field). */
export async function showGeneList(page) {
  await page.locator("#cnx-gene-input").focus();
}

export const check = async (page, label, on) => {
  // the three modes are one drop-down now, and the switch of the drawer is "Highest expression on top"
  if (label === "A panel for each gene") return displayMode(page, on ? "Separate panels" : "Mean expression");
  if (label === "RGB co-expression") return displayMode(page, on ? "RGB co-expression" : "Mean expression");
  if (label === "Highest expression on top") {
    await openSettings(page);
    const sw = page.locator(".cnx-switch", { hasText: label }).locator("input");
    if ((await sw.isChecked()) !== on) await sw.click();
    await settled(page, 600);
    return undefined;
  }
  const box = page.locator("label", { hasText: label }).locator("input").first();
  if ((await box.isChecked()) !== on) await box.click();
  await settled(page, 600);
};

export const state = (page) =>
  page.evaluate(() => {
    const p = window.__cnxProbe;
    return { panels: p.panels(), controls: p.controls(), legend: p.legend(), requests: p.requests(), errors: p.errors() };
  });

/** The `/expr/` requests among the probe's requests that read gene data (not the names or the index). */
export const chunkRequests = (requests) => requests.filter((r) => /\/expr\//.test(r.url) && !/genes\.txt|index\.bin/.test(r.url));
export const deriveRequests = (requests) => requests.filter((r) => r.kind === "derive");

const VIRIDIS = ["#440154", "#482878", "#3e4989", "#31688e", "#26828e", "#1f9e89", "#35b779", "#6ece58", "#b5de2b", "#fde725"];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** The colour of a value on viridis between min and max, built here from the stops with 256 steps as the renderer does. */
export function viridis(value, min, max) {
  const t = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const i = Math.round(t * 255);
  const u = (i / 255) * (VIRIDIS.length - 1);
  const k = Math.min(VIRIDIS.length - 2, Math.floor(u));
  const f = u - k;
  const a = rgb(VIRIDIS[k]);
  const b = rgb(VIRIDIS[k + 1]);
  return a.map((x, c) => Math.round(x + (b[c] - x) * f));
}

export const channels = (hex) => rgb(hex);

/** Each channel within one 8-bit step. */
export function sameColour(got, want, what) {
  const g = channels(got);
  for (let c = 0; c < 3; c++) if (Math.abs(g[c] - want[c]) > 1) throw new Error(`${what}: ${got} against [${want}]`);
}

export const charts = (page) => page.evaluate(() => window.__cnxProbe.charts());
export const chartOf = async (page, id) => (await charts(page)).find((c) => c.id === id);

/** Brings the charts under the picture into view (they are made when they are seen) and waits for the named ones. */
export async function showCharts(page, ...ids) {
  await page.locator(".cnx-summary").scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelector("#cnx-main")?.scrollTo(0, 1e6));
  await page.waitForFunction((want) => want.every((id) => window.__cnxProbe.charts().some((c) => c.id === id)), ids, { timeout: 30_000 });
  await settled(page, 300);
}

/** The pixel of a row on the canvas of the first panel, from its coordinates and the camera. */
export async function pixelOf(page, row) {
  const [[x, y]] = await page.evaluate((r) => window.__cnxProbe.coords(0, [r]), row);
  const cam = (await state(page)).panels[0].camera;
  const b = await canvasBox(page);
  return [b.x + ((x - cam.x0) / (cam.x1 - cam.x0)) * b.w, b.y + ((cam.y1 - y) / (cam.y1 - cam.y0)) * b.h];
}

/** The rows whose coordinates lie in a box of the canvas given as fractions, for the camera the panel has now. */
export async function rowsInBox(page, xy, from, to) {
  const cam = (await state(page)).panels[0].camera;
  const rows = [];
  for (let r = 0; r < xy.length / 2; r++) {
    const fx = (xy[r * 2] - cam.x0) / (cam.x1 - cam.x0);
    const fy = (cam.y1 - xy[r * 2 + 1]) / (cam.y1 - cam.y0);
    if (fx >= from[0] && fx <= to[0] && fy >= from[1] && fy <= to[1]) rows.push(r);
  }
  return rows;
}

/** The table of the selected cells as rows of text, by column name, read from the probe. */
export async function tableRows(page) {
  await page.waitForFunction(() => window.__cnxProbe.table().open && !window.__cnxProbe.table().loading, undefined, { timeout: 30_000 });
  const t = await page.evaluate(() => window.__cnxProbe.table());
  const cells = await page.evaluate((n) => window.__cnxProbe.tableCells(Array.from({ length: n }, (_, i) => i)), t.nRows);
  return { columns: t.columns, rows: cells.map((r) => Object.fromEntries(r.map((v, i) => [t.columns[i], v]))) };
}

/** R's quantile of type 7, as the charts use it. */
export function quantile7(sorted, p) {
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  return sorted[lo] + (h - lo) * ((sorted[Math.min(sorted.length - 1, lo + 1)] ?? sorted[lo]) - sorted[lo]);
}
