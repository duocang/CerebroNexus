// Starts the system Chrome with a software WebGL2 and loads the render module
// into a blank page. The tests skip when there is no Chrome (or no WebGL2).
import path from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import type { Browser, Page } from "playwright-core";

const SRC = path.resolve(import.meta.dirname, "../../src");
const ARGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];

export async function bundlePage(): Promise<string> {
  const out = await build({
    entryPoints: [path.resolve(import.meta.dirname, "page-lib.ts")],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "L",
    platform: "browser",
    target: "es2022",
    alias: { "@cnx": SRC },
  });
  return out.outputFiles[0]?.text ?? "";
}

export interface Session {
  browser: Browser;
  page: Page;
}

/** Chrome without any WebGL: `getContext("webgl2")` gives null, the case of the Canvas 2D renderer (FP-11). */
const NO_WEBGL_ARGS = ["--disable-3d-apis"];

export async function openSession(script: string): Promise<Session | null> {
  return open(script, ARGS, true);
}

/** A page of a Chrome that cannot make a WebGL2 context; null when this machine has no Chrome (or Chrome makes one anyway). */
export async function openSessionWithoutWebgl(script: string): Promise<Session | null> {
  return open(script, NO_WEBGL_ARGS, false);
}

async function open(script: string, args: string[], webgl2: boolean): Promise<Session | null> {
  // CNX_NO_BROWSER=1: do not start Chrome at all (the pixel tests skip), for machines that are busy with measurements
  if (process.env.CNX_NO_BROWSER === "1") return null;
  let browser: Browser;
  try {
    browser = await chromium.launch({ channel: "chrome", headless: true, args });
  } catch {
    return null;
  }
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
  await page.setContent("<!doctype html><html><body style='margin:0'></body></html>");
  await page.addScriptTag({ content: script });
  const ok = await page.evaluate(() => {
    try {
      return document.createElement("canvas").getContext("webgl2") !== null;
    } catch {
      return false;
    }
  });
  if (ok !== webgl2) {
    await browser.close();
    return null;
  }
  return { browser, page };
}
