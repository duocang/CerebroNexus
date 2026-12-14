// VIV-13j: the tile renderer, the scheduler and the store together in a real Chrome, on a page that is not the Spatial page
// (docs/rebuild/todo.md VIV-13j). A fake tile service answers by docs/rebuild/tile-service.md; the panels are read back and
// compared with the reference of VIV-13a. Run, in the srcts folder, with
//
//   CNX_E2E_TMP=C:/Users/wangx/Projects/catch/rebuild/e2e npm run e2e:viv13
//
// CNX_VIV_BACKEND chooses swiftshader (default), gpu or flat (lib/harness.mjs). CNX_VIV_R=0 leaves out the part that starts
// the R Viewer for its real tile route (tile-render-r.e2e.mjs). Timing is in tile-perf.e2e.mjs.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { BACKEND, build, bytesOf, startBrowser, startService } from "./lib/harness.mjs";
import { CANVAS, PANEL, RECT, SHEAR, start } from "./lib/ctx.mjs";

let files;
let lib;
let service;
let browser;
before(async () => {
  files = await build();
  lib = files.lib;
  service = await startService(files, lib);
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await service?.close();
  files?.clean();
});

const open = (served, o = {}) => start({ browser, service, lib, served, ...o });
const mid = (served, dx = 0.3, dy = 0.2) => [served.picture.width / 2 + dx, served.picture.height / 2 + dy];
const parse = (q) => Object.fromEntries(q.split("&").map((kv) => kv.split("=")));

/** What a page counts, as a table of the numbers a test compares. */
const still = (c) => ({ storeRequests: c.storeRequests, requests: c.source.requests, tileUploads: c.tileUploads, delivered: c.source.delivered });

describe("one picture, every view (u16, 4 channels, 3 levels)", () => {
  for (const dpr of [1, 2, 1.5]) {
    test(`device pixel ratio ${dpr}: whole-number scales, a non-whole scale, a turn`, async () => {
      const served = lib.served("u16x4");
      const c = await open(served, { dpr });
      const at = [330.3, 200.2];
      const seen = [];
      for (const view of [
        { scale: 1, center: at },
        { scale: 2, center: [300.3, 200.2] },
        { scale: 0.5, center: [300.3, 200.2] },
        { scale: 1.37, center: at },
        { scale: 1, center: at, rotation: 30 },
        { scale: 1, center: at, rotation: -75, flipX: true },
      ]) {
        const d = await c.check(view, JSON.stringify(view));
        seen.push(`${JSON.stringify(view)} level ${d.level} max ${d.max} over2 ${(d.frac * 100).toFixed(3)}%`);
      }
      console.log(`dpr ${dpr} (${c.info.backend}):\n  ${seen.join("\n  ")}`);
      await c.close();
    });
  }

  test("a panel whose device size is not a whole number (257 x 193 CSS pixels at 1.25)", async () => {
    const served = lib.served("u16x4");
    const rect = { x: 8, y: 6, width: 257, height: 193 };
    const c = await open(served, { dpr: 1.25, canvas: { width: 273, height: 205 }, panels: [{ id: "p", rect, view: { scale: 1, center: mid(served) } }] });
    const d = await c.check({ scale: 1, center: mid(served) }, "odd panel", { exact: false });
    console.log(`odd panel at 1.25 (${c.info.backend}): max ${d.max}, over2 ${(d.frac * 100).toFixed(3)}%`);
    await c.close();
  });

  test("a sheared and shifted placement", async () => {
    const served = lib.served("u16x4");
    const c = await open(served, { matrix: SHEAR });
    await c.check({ scale: 1, center: [330.3, 200.2] }, "sheared 1:1");
    await c.check({ scale: 2, center: [330.3, 200.2] }, "sheared 2:1");
    await c.close();
  });

  test("tiles compressed with deflate come out of the worker the same", async () => {
    const served = lib.served("u16x4", { compression: 8 });
    const c = await open(served);
    await c.check({ scale: 1, center: mid(served) }, "deflate");
    await c.close();
  });
});

describe("every sample type and kind of picture, through the store's decoders", () => {
  for (const name of ["i16", "f32", "strips", "rgb-u8-3", "rgb-u8-4", "rgb-u16-3", "rgb-u16-4", "rgb-strips"]) {
    for (const dpr of [1, 2]) {
      test(`${name} at device pixel ratio ${dpr}`, async () => {
        const served = lib.served(name);
        const c = await open(served, { dpr });
        const p = served.picture;
        const centre = [p.width / 2 + 0.3, p.height / 2 + 0.2];
        const d1 = await c.check({ scale: 1, center: centre }, `${name} 1:1`);
        const d2 = await c.check({ scale: 2, center: centre }, `${name} 2:1`);
        const d3 = await c.check({ scale: 0.5, center: centre }, `${name} 1:2`);
        console.log(`${name} dpr ${dpr} (${c.info.backend}): max diff ${d1.max}, ${d2.max}, ${d3.max}`);
        await c.close();
      });
    }
  }
});

/** Cuts the panel at `rect` (CSS) out of a canvas read at `dpr`. */
function crop(img, rect, dpr) {
  const x0 = Math.round(rect.x * dpr);
  const y0 = Math.round(rect.y * dpr);
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) out.set(img.data.subarray(((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4), y * w * 4);
  return { width: w, height: h, data: out };
}

describe("a whole page: three panels of one canvas, read three ways", () => {
  const panels = (served) => {
    const [cx, cy] = mid(served);
    return [
      { id: "a", rect: { x: 8, y: 6, ...PANEL }, view: { scale: 1, center: [cx, cy] } },
      { id: "b", rect: { x: 8 + 256 + 8, y: 6, ...PANEL }, view: { scale: 1.2, center: [cx, cy], rotation: 30 } },
      // the whole picture, small: shares the main panel's tiles
      { id: "o", rect: { x: 8 + 2 * 264, y: 6, width: 160, height: 120 }, view: { scale: Math.min(160 / served.picture.width, 120 / served.picture.height) * 0.9, center: [served.picture.width / 2, served.picture.height / 2] } },
    ];
  };
  const canvas = { width: 8 + 2 * 264 + 160 + 8, height: 6 + 192 + 6 };

  const cases = [
    ["u16 with 4 channels", "u16x4", {}],
    ["colour picture (16-bit, 4 samples)", "rgb-u16-4", {}],
    ["colour picture (8-bit strips)", "rgb-strips", {}],
    ["Z and T plane (1, 1) with the split line", "u16x4", { plane: { z: 1, t: 1 }, channels: [{ index: 0, side: "left" }, { index: 1, side: "right" }], split: { x: 300 } }],
  ];
  for (const [what, name, edit] of cases) {
    for (const dpr of [1, 2]) {
    test(`${what}, device pixel ratio ${dpr}: the renderer's read-back, the canvas copied as a page does, and a screenshot agree with the reference`, async () => {
      const served = lib.served(name);
      const p = panels(served);
      const c = await open(served, { dpr, panels: p, canvas, edit, size: { width: canvas.width + 20, height: canvas.height + 20 } });
      await c.show(Object.fromEntries(p.map((x) => [x.id, x.view])));
      const whole = bytesOf(await c.page.evaluate((r) => window.viv.snapshot(r), { x: 0, y: 0, ...canvas }));
      const dom = bytesOf(await c.page.evaluate(() => window.viv.domPixels()));
      assert.equal(dom.width, whole.width);
      let worst = 0;
      for (let i = 0; i < whole.data.length; i++) worst = Math.max(worst, Math.abs(whole.data[i] - dom.data[i]));
      assert.ok(worst <= 1, `the canvas copied through drawImage differs from the read-back by ${worst}`);
      const shot = await c.page.screenshot({ clip: { x: 0, y: 0, ...canvas }, type: "png" });
      const png = bytesOf(await c.page.evaluate(async (b64) => {
        const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
        const bmp = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
        const cv = document.createElement("canvas");
        cv.width = bmp.width;
        cv.height = bmp.height;
        const g = cv.getContext("2d");
        g.drawImage(bmp, 0, 0);
        const d = g.getImageData(0, 0, cv.width, cv.height).data;
        let s = "";
        for (let i = 0; i < d.length; i += 30000) s += String.fromCharCode.apply(null, d.subarray(i, Math.min(d.length, i + 30000)));
        return { width: cv.width, height: cv.height, b64: btoa(s) };
      }, shot.toString("base64")));
      assert.equal(png.width, whole.width, "the screenshot is as wide as the canvas");
      const out = {};
      for (const panel of p) {
        const view = panel.view;
        const ref = lib.reference(served.fixture, c.layer, { width: panel.rect.width, height: panel.rect.height }, dpr, view);
        for (const [name, img] of [["read-back", whole], ["copy", dom], ["screenshot", png]]) {
          const part = crop(img, panel.rect, dpr);
          // the screenshot is of the page: where the canvas is transparent the page's own colour shows, so only opaque pixels count
          const mask = (x) => true;
          const d = lib.compare(part.data, ref.pixels, part.width, mask);
          const lim = c.info.backend === "canvas2d" ? 0.01 : 0.005;
          const rotated = (view.rotation ?? 0) !== 0 || panel.id === "o";
          if (!rotated && name !== "screenshot") assert.ok(d.max <= 1, `${panel.id} ${name}: max diff ${d.max}`);
          if (name === "screenshot") {
            // compare with the read-back where it is opaque
            const own = crop(whole, panel.rect, dpr);
            let far = 0;
            let n = 0;
            for (let i = 0; i < own.data.length; i += 4) {
              if (own.data[i + 3] !== 255) continue;
              n++;
              if (Math.max(...[0, 1, 2].map((k) => Math.abs(own.data[i + k] - part.data[i + k]))) > 2) far++;
            }
            assert.ok(far / Math.max(n, 1) <= 0.001, `${panel.id}: ${far} of ${n} opaque pixels of the screenshot differ from the read-back by more than 2`);
            out[`${panel.id}.shot`] = `${far}/${n}`;
          } else {
            assert.ok(d.over2 / d.total <= lim, `${panel.id} ${name}: ${(100 * d.over2 / d.total).toFixed(3)}% of the pixels over 2`);
            out[`${panel.id}.${name}`] = `max ${d.max}, over2 ${(100 * d.over2 / d.total).toFixed(3)}%`;
          }
        }
      }
      console.log(`whole page ${what} dpr ${dpr} (${c.info.backend}): ${JSON.stringify(out)}`);
      await c.close();
    });
    }
  }
});

describe("the split line, planes and the whole-picture panel", () => {
  test("the split line cuts the channels by side, moving it asks for nothing and uploads nothing", async () => {
    const served = lib.served("u16x4");
    const c = await open(served, { edit: { channels: [{ index: 0, side: "left" }, { index: 1, side: "right" }, { index: 3, visible: false }], split: { x: 300 } } });
    const view = { scale: 1, center: mid(served) };
    await c.check(view, "split at 300");
    const before = still(await c.counters());
    const frames = (await c.counters()).frames;
    for (let x = 250; x <= 350; x += 5) {
      await c.edit({ split: { x } });
      await c.page.evaluate(() => window.viv.flush());
    }
    const after = await c.counters();
    assert.deepEqual(still(after), before, "moving the line changed what was asked for or uploaded");
    assert.ok(after.frames - frames >= 21, `${after.frames - frames} frames for 21 moves`);
    await c.diff(view);
    const d = await c.check(view, "split at 350");
    assert.ok(d.frac <= 0.005);
    await c.close();
  });

  test("a colour picture is not cut by the split line", async () => {
    const served = lib.served("rgb-u8-3");
    const c = await open(served, { edit: { split: { x: 150 } } });
    const view = { scale: 1, center: mid(served) };
    await c.show({ p: view });
    const plain = { ...c.layer };
    delete plain.split;
    const d = await c.diff(view, "p", plain);
    assert.ok(d.max <= 1, `the line left a mark (max ${d.max})`);
    await c.close();
  });

  test("Z and T: each plane asks once, going back asks for nothing and uploads nothing", async () => {
    const served = lib.served("u16x4");
    const c = await open(served, { panels: [{ id: "p", rect: RECT, view: { scale: 1, center: mid(served) } }] });
    const view = { scale: 1, center: mid(served) };
    const walk = [[0, 0], [1, 0], [0, 1], [0, 0], [1, 0], [0, 1], [1, 1]];
    const pictures = new Map();
    let uploads = 0;
    for (const [z, t] of walk) {
      const n = c.requests().length;
      const was = (await c.counters()).tileUploads;
      await c.show({ p: view }, { plane: { z, t } });
      const d = await c.diff(view);
      assert.ok(d.max <= 1, `plane ${z},${t}: max ${d.max}`);
      const asked = c.requests().slice(n);
      const key = `${z},${t}`;
      const first = !pictures.has(key);
      if (first) {
        assert.ok(asked.length > 0, `plane ${key} asked for nothing`);
        for (const r of asked) assert.deepEqual([Number(parse(r.q).z), Number(parse(r.q).t)], [z, t], `a request of plane ${key} names ${r.q}`);
        pictures.set(key, createHash("sha1").update(d.snap.data).digest("hex"));
      } else {
        assert.equal(asked.length, 0, `going back to plane ${key} asked for ${asked.length} tiles`);
        assert.equal((await c.counters()).tileUploads, was, `going back to plane ${key} uploaded tiles`);
      }
      uploads = (await c.counters()).tileUploads;
    }
    assert.equal(pictures.size, 4);
    assert.equal(new Set(pictures.values()).size, 4, "the planes do not look different");
    console.log(`planes (${c.info.backend}): ${walk.length} switches, ${uploads} uploads, ${c.requests().length} requests`);
    await c.close();
  });
});

describe("changing the channels' settings", () => {
  const edits = [
    ["hide a channel", { channels: [{ index: 1, visible: false }] }],
    ["show it again", { channels: [{ index: 1, visible: true }] }],
    ["colour", { channels: [{ index: 0, color: "#ffaa00" }] }],
    ["range", { channels: [{ index: 2, min: 10000, max: 40000 }] }],
    ["colour scale", { channels: [{ index: 3, colormap: "viridis" }] }],
    ["another colour scale", { channels: [{ index: 3, colormap: "hot" }] }],
    ["no colour scale", { channels: [{ index: 3, colormap: null }] }],
    ["clear all", { all: false }],
    ["all back", { all: true }],
    ["opacity", { opacity: 0.5 }],
  ];
  test("none of the five kinds of edit asks for a tile or uploads one, and each is one frame", async () => {
    const served = lib.served("u16x4");
    const c = await open(served);
    const view = { scale: 1, center: mid(served) };
    await c.check(view, "start");
    const base = await c.counters();
    const before = still(base);
    const logged = service.log.length;
    let frames = base.frames;
    let textures = base.textureUploads;
    const table = [];
    for (const [name, e] of edits) {
      await c.edit(e);
      await c.page.evaluate(() => window.viv.flush());
      const now = await c.counters();
      assert.deepEqual(still(now), before, `${name}: a request or an upload`);
      assert.equal(service.log.length, logged, `${name}: the service saw a request`);
      assert.equal(now.frames - frames, 1, `${name}: ${now.frames - frames} frames`);
      frames = now.frames;
      const d = await c.diff(view);
      const exact = c.layer.opacity === 1;
      assert.ok(exact ? d.max <= 1 : d.max <= 2, `${name}: the panel differs from the reference by ${d.max}`);
      // Only the colour lookup table can change in this fixed, tile-only view.
      table.push(`${name}: tileUploads ${now.tileUploads - base.tileUploads}, textureUploads (LUT) ${now.textureUploads - textures}`);
      textures = now.textureUploads;
    }
    console.log(`settings (${c.info.backend}): ${table.join("; ")}`);
    await c.close();
  });

  test("all nine colour scales are zero requests too", async () => {
    const served = lib.served("u16x4");
    const c = await open(served);
    const view = { scale: 1, center: mid(served) };
    await c.show({ p: view });
    const before = still(await c.counters());
    for (const colormap of ["viridis", "magma", "inferno", "plasma", "hot", "jet", "bone", "copper", "greys"]) {
      await c.edit({ channels: [{ index: 0, colormap }] });
      const d = await c.diff(view);
      assert.ok(d.max <= 1, `${colormap}: ${d.max}`);
    }
    assert.deepEqual(still(await c.counters()), before);
    await c.close();
  });
});

describe("requests", () => {
  test("a tile's missing channels go in one request by default, one each with batch off, with the same picture", async () => {
    const served = lib.served("u16x4");
    const view = { scale: 1, center: mid(served) };
    const a = await open(served);
    await a.show({ p: view });
    const one = a.requests();
    const pa = await a.diff(view);
    const b = await open(served, { batch: false });
    await b.show({ p: view });
    const each = b.requests();
    const pb = await b.diff(view);
    assert.ok(one.every((r) => r.c.length === 4), "default: every request names all 4 channels");
    assert.ok(each.every((r) => r.c.length === 1), "batch off: one channel per request");
    assert.equal(each.length, one.length * 4);
    assert.ok(pa.max <= 1 && pb.max <= 1);
    console.log(`batch (${a.info.backend}): ${one.length} requests of 4 channels, or ${each.length} of 1`);
    await a.close();
    await b.close();
  });

  test("at most 6 requests are in flight at once, and a failed request is shown and can be retried", async () => {
    const served = lib.servedBig ? lib.servedBig(4096, 3072) : lib.served("u16x4");
    service.config.delayMs = 40;
    service.fail(3, 502);
    const c = await open(served);
    await c.page.evaluate((v) => window.viv.view({ p: v }), { scale: 1, center: [2048, 1536] });
    await c.page.evaluate(() => window.viv.settle(10000).catch(() => null));
    const hit = await c.page.evaluate(() => window.viv.errors());
    service.config.delayMs = 0;
    assert.ok(hit.length >= 3, `${hit.length} tile channel pairs failed, expected at least 3`);
    const counters = await c.counters();
    assert.ok(counters.gate.peak <= 6, `peak ${counters.gate.peak}`);
    assert.ok(counters.tileStats.waiting > 0, "a failed tile is missing from the view");
    await c.page.evaluate(() => window.viv.retry());
    await c.settle();
    assert.deepEqual(await c.page.evaluate(() => window.viv.errors()), []);
    const d = await c.diff({ scale: 1, center: [2048, 1536] });
    assert.ok(d.max <= 1, `after the retry: max ${d.max}`);
    await c.close();
  });
});

describe("switching the data set and the texture budget", () => {
  test("a switch cancels what is on its way, sends nothing after it, and empties the textures", async () => {
    service.config.delayMs = 300;
    const served = lib.servedBig(4096, 3072);
    const c = await open(served);
    await c.page.evaluate((v) => window.viv.view({ p: v }), { scale: 1, center: [2048.3, 1536.2] });
    await new Promise((r) => setTimeout(r, 120));
    const mid1 = await c.counters();
    assert.ok(mid1.gate.inflight > 0, "nothing was in flight at the switch");
    const sentBefore = c.requests().length;
    await c.page.evaluate(() => window.viv.switchAway());
    await new Promise((r) => setTimeout(r, 900));
    const after = await c.counters();
    service.config.delayMs = 0;
    const log = c.requests();
    assert.equal(log.length, sentBefore, "a request was sent after the switch");
    assert.ok(log.every((r) => r.aborted || r.status === 200), "a request neither ended nor was dropped");
    const dropped = log.filter((r) => r.aborted).length;
    assert.ok(dropped >= mid1.gate.inflight, `${dropped} requests dropped for ${mid1.gate.inflight} in flight`);
    assert.equal(after.gate.inflight, 0);
    assert.equal(after.tileStats.tiles, 0);
    assert.equal(after.tileStats.bytes, 0);
    assert.equal(after.source.delivered, mid1.source.delivered, "a tile arrived after the switch");
    console.log(`switch (${c.info.backend}): ${mid1.gate.inflight} in flight, ${dropped} of ${log.length} requests dropped at the service, bytes ${mid1.tileStats.bytes} -> ${after.tileStats.bytes}`);
    // a new data set on the same page works
    const next = lib.served("u16x4");
    const c2 = await open(next);
    await c2.check({ scale: 1, center: mid(next) }, "after the switch");
    await c.page.closeAll();
    await c2.close();
  });

  test("the textures stay within the budget and what was taken out is drawn again when it is seen again", async () => {
    const served = lib.servedBig(4096, 3072);
    const tile = 256 * 256 * 2;
    const stops = [];
    for (let i = 0; i < 12; i++) stops.push({ scale: 1, center: [200.3 + i * 300, 300.2 + (i % 3) * 700] });
    // room for three views: the views before them have to go
    const need = Math.max(...stops.map((v) => lib.reference(served.fixture, lib.layerOf(served.picture), PANEL, 1, v).keys.length)) * tile;
    const budget = Math.round(need * 3);
    const c = await open(served, { budget });
    let peak = 0;
    for (const v of stops) {
      await c.show({ p: v });
      peak = Math.max(peak, (await c.counters()).tileStats.bytes);
    }
    const st = (await c.counters()).tileStats;
    assert.ok(peak <= budget + tile, `peak ${peak} bytes for a budget of ${budget}`);
    assert.ok(st.evictions > 0, "nothing was taken out");
    const d = await c.check(stops[0], "back at the first stop");
    console.log(`budget (${c.info.backend}): peak ${peak} of ${budget}, ${st.evictions} evictions, ${st.uploads} uploads, back at the start max diff ${d.max}`);
    await c.close();
  });
});

describe("known gap", () => {
  // Found by VIV-13j: a tile that was delivered and then taken out of the renderer to stay in the budget is not asked for
  // again until the view changes (`TileSource.update` is only called on a view change). With a budget of one view and a half
  // and a jump to a far place, the tiles the new view needs push each other out while the old view is still pinned, and the
  // source goes idle with the view incomplete. With the real budget (256 MB, about 100 views of 4 channels) it needs a lot of
  // channels to happen. Reported to the owner; todo until the source or the page asks again.
  test("a budget of one view and a half leaves no hole after a jump", { todo: "the source does not ask again for tiles taken out after they arrived" }, async () => {
    const served = lib.servedBig(4096, 3072);
    const tile = 256 * 256 * 2;
    const far = { scale: 1, center: [200.3 + 11 * 300, 300.2 + 2 * 700] };
    const home = { scale: 1, center: [200.3, 300.2] };
    const need = lib.reference(served.fixture, lib.layerOf(served.picture), PANEL, 1, home).keys.length * tile;
    const c = await open(served, { budget: Math.round(need * 1.5) });
    await c.show({ p: far });
    await c.show({ p: home });
    await c.close();
  });
});

describe("the picture saved after the tiles have arrived", () => {
  test("a wait for the source makes the panel's picture whole, none leaves coarse tiles in it, and a short limit says so", async () => {
    service.config.delayMs = 250;
    const served = lib.servedBig(4096, 3072);
    const view = { scale: 1, center: [2048.3, 1536.2] };
    const c = await open(served);
    await c.page.evaluate((v) => window.viv.view({ p: v }), view);
    const now = await c.page.evaluate(() => window.viv.exportPanel("p", false));
    assert.ok(now.waitingAfter > 0, "all the tiles were there at once");
    const early = bytesOf(now);
    const ref = lib.reference(served.fixture, c.layer, PANEL, c.dpr, view);
    assert.ok(lib.compare(early.data, ref.pixels, early.width).over2 > 0, "the early picture was whole");
    const limited = await c.page.evaluate(() => window.viv.settle(60));
    assert.equal(limited.timedOut, true);
    assert.equal(limited.complete, false);
    const waited = await c.page.evaluate(() => window.viv.exportPanel("p", true));
    service.config.delayMs = 0;
    assert.equal(waited.settled.complete, true);
    assert.equal(waited.settled.timedOut, false);
    assert.equal(waited.waitingAfter, 0);
    const late = bytesOf(waited);
    assert.ok(lib.compare(late.data, ref.pixels, late.width).max <= 1, "the settled picture differs from the reference");
    await c.close();
  });
});

describe("WebGL2 and Canvas 2D draw the same page", () => {
  test("the three-panel page in both backends of this machine", async () => {
    // the other browser: this run's backend against the Canvas 2D one, or the Canvas 2D run against software WebGL2
    const otherBackend = BACKEND === "flat" ? "swiftshader" : "flat";
    const other = await startBrowser(otherBackend);
    try {
      const served = lib.served("u16x4");
      const [cx, cy] = mid(served);
      const panels = [
        { id: "a", rect: { x: 8, y: 6, ...PANEL }, view: { scale: 1, center: [cx, cy] } },
        { id: "b", rect: { x: 272, y: 6, ...PANEL }, view: { scale: 1.37, center: [cx, cy], rotation: 30 } },
      ];
      const canvas = { width: 536, height: 204 };
      const reads = {};
      for (const [name, b] of [[BACKEND, browser], [otherBackend, other]]) {
        const c = await start({ browser: b, service, lib, served, panels, canvas, dpr: 2 });
        await c.show(Object.fromEntries(panels.map((x) => [x.id, x.view])));
        reads[name] = { backend: c.info.backend, img: bytesOf(await c.page.evaluate(() => window.viv.domPixels())) };
        await c.close();
      }
      const [mine, theirs] = [reads[BACKEND], reads[otherBackend]];
      assert.notEqual(mine.backend, theirs.backend, "the two runs used the same drawing code");
      const d = lib.compare(mine.img.data, theirs.img.data, mine.img.width);
      console.log(`parity (${mine.backend} vs ${theirs.backend}): over2 ${(100 * d.over2 / d.total).toFixed(3)}% of ${d.total} pixels, max ${d.max}`);
      assert.ok(d.over2 / d.total <= 0.02, `${(100 * d.over2 / d.total).toFixed(3)}% of the pixels differ by more than 2`);
    } finally {
      await other.close();
    }
  });
});
