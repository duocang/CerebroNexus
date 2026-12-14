// B-13e: picture files of the spatial sections, in a real browser against the
// real R server: chosen in the (stand-in) system dialog, typed, or uploaded;
// looked at once; a picture that cannot be used is a blocking problem BI-X03
// with the reason. The page is read through `window.__bldProbe` only.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { ROOT, startBrowser, startBuilder } from "./harness.mjs";

const here = import.meta.dirname;
const H5AD = path.join(ROOT, "tests", "testthat", "fixtures", "anndata", "small_csr.h5ad");

let browser;
before(async () => {
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
});

const ready = (page) => page.waitForSelector("#bld-app[data-ready=true]", { timeout: 30_000 });
const probe = (page, read) => page.evaluate(`(${read.toString()})(window.__bldProbe)`);
const action = (page, body) =>
  page.evaluate((body) => window.Shiny.setInputValue("bld_action", JSON.stringify({ rid: 9000 + Math.floor(Math.random() * 900), ...body }), { priority: "event" }), body);
const edit = (page, p, value) =>
  page.evaluate(([p, value]) => window.Shiny.setInputValue("bld_edit", JSON.stringify({ rid: 9000 + Math.floor(Math.random() * 900), path: p, value }), { priority: "event" }), [p, value]);
const pictures = (page) => probe(page, (p) => p.datasets[0].pictures);
const x03 = (page) => probe(page, (p) => p.problems.filter((q) => q.code === "BI-X03").map((q) => [q.dataset, q.field, q.level]));
const waitFor = (page, fn, arg, timeout = 30_000) => page.waitForFunction(fn, arg, { timeout, polling: 50 });
const set = (page, label, file, section = "S") => action(page, { action: "set_picture", dataset: "d01", section, label, path: file });
/** Wait until the picture of this label is in the state, and say it. */
const picture = async (page, label, timeout = 30_000) => {
  await waitFor(page, (l) => window.__bldProbe.datasets[0]?.pictures.some((x) => x.label === l), label, timeout);
  return (await pictures(page)).find((x) => x.label === label);
};
const whenSettled = async (page, label, want, timeout = 60_000) => {
  await waitFor(page, ([l, w]) => window.__bldProbe.datasets[0]?.pictures.some((x) => x.label === l && (w === "error" ? x.error !== null : x.error === null && x.kind !== null && x.width !== null)), [label, want], timeout);
  return (await pictures(page)).find((x) => x.label === label);
};

describe("pictures of the sections", () => {
  let app;
  let page;
  let pics;
  let answer;
  let resolveUpload;
  const uploadAddress = new Promise((resolve) => (resolveUpload = resolve));
  const files = (name) => path.join(pics, name);
  before(async () => {
    const tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "bld-pics-"));
    pics = path.join(tmp, "pics").replace(/\\/g, "/");
    mkdirSync(pics, { recursive: true });
    answer = path.join(tmp, "pick-image.txt");
    writeFileSync(answer, "");
    process.env.CNX_E2E_PICS = pics;
    process.env.CNX_E2E_PICK_IMAGE_FILE = answer;
    app = await startBuilder({ setup: readFileSync(path.join(here, "pictures.R"), "utf8") });
    // the address R gives this page for uploads is in the state it sends: read it off the socket, which
    // has to be done before the page opens it
    page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.problems = [];
    page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
    });
    page.on("websocket", (ws) =>
      ws.on("framereceived", ({ payload }) => {
        try {
          const found = JSON.parse(String(payload))?.custom?.bld_state?.upload?.url;
          if (typeof found === "string") resolveUpload(found);
        } catch {
          // not a message of ours
        }
      }),
    );
    await page.goto(app.address, { waitUntil: "load" });
    await ready(page);
    await action(page, { action: "add_sources", paths: [H5AD] });
    await waitFor(page, () => window.__bldProbe.datasets.length === 1 && ["configurable", "ready"].includes(window.__bldProbe.datasets[0].status), null, 120_000);
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("a data set has no pictures to begin with, and says so", async () => {
    assert.deepEqual(await pictures(page), []);
    assert.deepEqual(await x03(page), []);
  });

  test("the dialog chooses the file of a section's picture: its size, bytes and kind come with the state, nothing is copied", async () => {
    writeFileSync(answer, files("ok.png"));
    const t0 = Date.now();
    await action(page, { action: "pick_picture", dataset: "d01", section: "S", label: "HE" });
    const facts = await whenSettled(page, "HE", "ok");
    console.log(`dialog to facts: ${Date.now() - t0} ms (the stand-in dialog takes a second)`);
    assert.deepEqual({ ...facts }, { section: "S", label: "HE", width: 40, height: 30, bytes: readFileSync(files("ok.png")).length, kind: "rgb", error: null });
    const recipe = JSON.parse(await probe(page, (p) => p.recipe.json));
    const images = recipe.datasets[0].spatial.images;
    assert.equal(images.length, 1);
    assert.equal(images[0].file.path.replace(/\\/g, "/"), files("ok.png").replace(/\\/g, "/"));
    assert.deepEqual(await x03(page), []);
    // the run's folder holds no copy of the picture
    const copies = [];
    const look = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) look(path.join(dir, e.name));
        else if (e.name === "ok.png" && !path.join(dir, e.name).replace(/\\/g, "/").startsWith(pics)) copies.push(path.join(dir, e.name));
      }
    };
    look(app.tmp);
    assert.deepEqual(copies, []);
  });

  test("a dialog that is cancelled changes nothing", async () => {
    writeFileSync(answer, "");
    const version = await probe(page, (p) => p.recipe.version);
    await action(page, { action: "pick_picture", dataset: "d01", section: "S", label: "Cancelled" });
    await page.waitForTimeout(2500);
    assert.equal(await probe(page, (p) => p.recipe.version), version);
    assert.equal((await pictures(page)).length, 1);
  });

  test("a typed path puts a JPEG and a TIFF in; the TIFF is described by its reader in a process of its own", async () => {
    await set(page, "jpg", files("ok.jpg"));
    const jpg = await whenSettled(page, "jpg", "ok");
    assert.deepEqual([jpg.width, jpg.height, jpg.kind], [24, 16, "rgb"]);
    await set(page, "tif", files("t.tif"));
    const tif = await whenSettled(page, "tif", "ok");
    assert.deepEqual([tif.width, tif.height, tif.kind], [40, 30, "tiled"]);
    assert.deepEqual(await x03(page), []);
  });

  test("every kind of file that cannot be used is BI-X03, with the reason in the picture and the problem", async () => {
    await set(page, "cut", files("cut.png"));
    const cut = await whenSettled(page, "cut", "error");
    assert.match(cut.error, /cut short/);
    assert.deepEqual([cut.width, cut.height, cut.bytes, cut.kind], [null, null, null, null]);
    await set(page, "disguised", files("disguised.png"));
    assert.match((await whenSettled(page, "disguised", "error")).error, /says PNG and its content is JPEG/);
    // the end of this one is not in the last bytes: the process that reads the whole file says it
    await set(page, "padded", files("padded.jpg"));
    assert.match((await whenSettled(page, "padded", "error")).error, /cut short/);
    await set(page, "gone", files("not-there.png"));
    await page.waitForTimeout(500);
    assert.equal((await pictures(page)).some((x) => x.label === "gone"), false, "a file that is not there is refused, not put in the recipe");
    const problems = await probe(page, (p) => p.problems.filter((q) => q.code === "BI-X03"));
    assert.equal(problems.length, 3);
    for (const q of problems) assert.deepEqual([q.dataset, q.field, q.level], ["d01", "spatial.images", "block"]);
    assert.equal(await probe(page, (p) => p.buildState.enabled), false, "the build is stopped by them");
  });

  test("a file that goes away after it was chosen is a problem, and comes back when it does", async () => {
    const copy = files("temp.png");
    writeFileSync(copy, readFileSync(files("ok.png")));
    await set(page, "temp", copy);
    await whenSettled(page, "temp", "ok");
    const { renameSync } = await import("node:fs");
    renameSync(copy, `${copy}.away`);
    await action(page, { action: "sync" });
    assert.match((await whenSettled(page, "temp", "error")).error, /temp\.png is not there/);
    renameSync(`${copy}.away`, copy);
    await action(page, { action: "sync" });
    await whenSettled(page, "temp", "ok");
  });

  test("a second file for the same section and label replaces the first, and the others are as they were", async () => {
    const before = (await pictures(page)).length;
    await set(page, "HE", files("ok.jpg"));
    await waitFor(page, () => window.__bldProbe.datasets[0].pictures.find((x) => x.label === "HE")?.width === 24, null);
    assert.equal((await pictures(page)).length, before);
    const recipe = JSON.parse(await probe(page, (p) => p.recipe.json));
    assert.equal(recipe.datasets[0].spatial.images[0].file.path.replace(/\\/g, "/"), files("ok.jpg").replace(/\\/g, "/"));
  });

  test("an upload goes to sources/ of the run, is chosen as the picture, and is let go of when the recipe does not refer to it", async () => {
    // the address R gave this page is in the state it sends: read it off the socket
    await action(page, { action: "sync" });
    const url = await uploadAddress;
    assert.ok(url, "R gave the page an upload address");
    const png = readFileSync(files("ok.png"));
    const stored = await page.evaluate(
      async ([url, bytes, size]) => {
        const query = new URLSearchParams({ id: "e2eupload1", name: "up.png", offset: "0", size: String(size), done: "1", purpose: "picture" });
        const r = await fetch(`${url}&${query.toString()}`, { method: "POST", body: new Uint8Array(bytes) });
        return r.json();
      },
      [url, [...png], png.length],
    );
    assert.equal(stored.ok, true, JSON.stringify(stored));
    assert.equal(stored.path, "sources/up.png");
    assert.equal(await probe(page, (p) => p.datasets.length), 1, "it is not a data set");
    const found = () => {
      const hits = [];
      const look = (dir) => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
          if (e.isDirectory()) look(path.join(dir, e.name));
          else if (e.name === "up.png") hits.push(path.join(dir, e.name));
        }
      };
      look(app.tmp);
      return hits;
    };
    assert.equal(found().length, 1);
    assert.ok(found()[0].replace(/\\/g, "/").includes("/sources/"));
    await set(page, "up", stored.path);
    const up = await whenSettled(page, "up", "ok");
    assert.deepEqual([up.width, up.height, up.kind], [40, 30, "rgb"]);
    // the recipe refers to it: it stays
    await page.waitForTimeout(800);
    assert.equal(found().length, 1);
    await edit(page, ["datasets", "d01", "spatial", "images"], null);
    await waitFor(page, () => window.__bldProbe.datasets[0].pictures.length === 0, null);
    const end = Date.now() + 5000;
    while (found().length > 0 && Date.now() < end) await page.waitForTimeout(100);
    assert.equal(found().length, 0, "the upload was let go of: " + JSON.stringify(found()));
  });

  test("the page had no error and no message that did not fit", async () => {
    assert.deepEqual(page.problems, []);
    assert.deepEqual(await probe(page, (p) => p.errors), []);
  });
});
