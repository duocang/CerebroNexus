// One shot: a fresh browser context at the viewport, the page opened, the state reached, the picture taken once the
// screen has stopped changing. The same code runs for the old and the new Viewer; what differs is in sides.mjs.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { openOld, openNew } from "./sides.mjs";
import { scrollMain } from "./helpers.mjs";

export const ROOT = path.resolve(import.meta.dirname, "..", "..", "..", "..");
const require = createRequire(path.join(ROOT, "srcts", "package.json"));

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Chrome (the system one) on the real GPU, headless, as tools/perf/viewer does; no GPU timing is taken here. */
export async function launchBrowser() {
  const { chromium } = require("playwright-core");
  return chromium.launch({
    channel: process.env.VP_CHROME_CHANNEL ?? "chrome",
    headless: true,
    args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"],
  });
}

const md5 = (buf) => createHash("md5").update(buf).digest("hex");

/**
 * Waits until two pictures taken `interval` ms apart are the same, `need` times in a row: spinners, loading cards and
 * drawing in progress all change the picture, so a picture that holds still is a finished one.
 */
export async function waitStable(page, { timeout = 90_000, interval = 450, need = 3, busyCheck = false, busyCap = timeout } = {}) {
  const t0 = Date.now();
  let last = null;
  let same = 0;
  for (;;) {
    // the old Viewer is busy while the server computes (and its controls arrive after the plot): that is not stable
    const busy = busyCheck && Date.now() - t0 < busyCap && (await page.evaluate(() => document.documentElement.classList.contains("shiny-busy") || [...document.querySelectorAll(".tab-pane.active[id^=shiny-tab-] .recalculating")].some((e) => e.getBoundingClientRect().height > 4)).catch(() => false));
    const buf = await page.screenshot({ caret: "hide" });
    const h = md5(buf);
    same = h === last && !busy ? same + 1 : 0;
    last = h;
    if (same >= need) return Date.now() - t0;
    if (Date.now() - t0 > timeout) throw new Error(`the page did not hold still within ${timeout / 1000} s`);
    await sleep(interval);
  }
}

/** The height the page needs to show all of its content (the scroll container of each Viewer), for the `full` shots. */
async function contentHeight(page, side) {
  return page.evaluate((s) => {
    const el = s === "old" ? document.querySelector(".content-wrapper") : document.querySelector("#cnx-main");
    return el === null ? innerHeight : el.scrollHeight;
  }, side);
}

/**
 * Takes one picture. `shot` is `{ side, server, dataset, pageId, vp: {w, h}, theme, state }` where `state` is the
 * entry of states/<page>.mjs (its `old` or `new` function brings the page into the state).
 * Returns `{ png, notes }`: the picture and what the page reported while it was made (console errors, skipped steps).
 */
export async function takeShot(browser, shot) {
  const { side, server, pageId, vp, theme, state } = shot;
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1, colorScheme: theme });
  const page = await ctx.newPage();
  const notes = [];
  page.on("pageerror", (e) => notes.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") notes.push(`console: ${m.text()}`);
  });
  const c = { page, side, vp, theme, pageId, dataset: shot.dataset, notes, sleep, settle: (o) => waitStable(page, side === "old" ? { busyCheck: true, ...o } : { busyCheck: true, busyCap: 15_000, ...o }) };
  const t0 = Date.now();
  const lap = (what) => process.env.VP_DEBUG && console.log(`    [${side} ${pageId}] ${what} at ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  try {
    await (side === "old" ? openOld(c, server.url) : openNew(c, server.url));
    lap("opened");
    await c.settle();
    lap("settled");
    const act = state[side];
    if (typeof act === "function") {
      const artifact = await act(c);
      if (state.exportPng) {
        if (!Buffer.isBuffer(artifact) || artifact.toString("hex", 0, 8) !== "89504e470d0a1a0a") {
          throw new Error("The Viewer did not export a PNG");
        }
        return { png: artifact, notes };
      }
      lap("state done");
      if (state.keepMouse !== true) await page.mouse.move(vp.w - 2, vp.h - 2);
      await c.settle();
      lap("settled again");
    }
    if (state.scroll !== undefined) {
      await scrollMain(c, state.scroll);
      await c.settle();
    }
    if (state.full === true) {
      const h = Math.min(Math.max(vp.h, (await contentHeight(page, side)) + 4), 6000);
      if (h !== vp.h) {
        await page.setViewportSize({ width: vp.w, height: h });
        await c.settle();
      }
    }
    // what is left to do is only to hold the animations still (a spinner, a caret) for the picture
    const png = await page.screenshot({ animations: "disabled", caret: "hide" });
    return { png, notes };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}
