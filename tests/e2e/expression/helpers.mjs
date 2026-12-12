// What the Gene expression e2e tests share: a page on the app, the gene input and the colour ramp.
import { settled } from "../projection/harness.mjs";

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

/** Types the text into the gene input and presses Add; waits until the page is quiet. */
export async function addGenes(page, text, quiet = 600) {
  await page.locator("#cnx-gene-input").fill(text);
  await page.locator(".cnx-gene-entry button", { hasText: "Add" }).click();
  await settled(page, quiet);
}

export async function clearGenes(page, quiet = 600) {
  await page.locator(".cnx-gene-entry button", { hasText: "Clear" }).click();
  await settled(page, quiet);
}

export const check = async (page, label, on) => {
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
