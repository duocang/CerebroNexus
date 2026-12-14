// What the scripts that read the OLD Viewer (baseline cc06cf5e8) through a browser share. The old Viewer is started
// by the caller (closed mode, `launchCerebro(crb_file_to_load = c(<name> = <demo .crb>, ...))`); its address is
// CNX_OLD_URL (default http://127.0.0.1:8801/). Nothing here touches the baseline's files.
import { createRequire } from "node:module";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
const require = createRequire(path.join(ROOT, "srcts", "package.json"));
export const { chromium } = require("playwright-core");
export const OLD = process.env.CNX_OLD_URL ?? "http://127.0.0.1:8801/";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch() {
  return chromium.launch({ channel: process.env.CNX_E2E_CHANNEL ?? "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
}

export async function open(browser, url, { width = 1440, height = 900 } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: "networkidle" });
  return page;
}

/** Picks a data set in the old Viewer's selector (the first one is open at the start). */
export async function pickDataset(page, name) {
  await page.click(".selectize-input");
  await page.click(`.selectize-dropdown .option:text-is("${name}")`);
  await sleep(4000);
}
