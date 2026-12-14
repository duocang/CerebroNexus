// VIV-13j: the same page on the real tile route of the R Viewer (R/vapp_tile_service.R). The page and the route are one
// origin (a small proxy in front of the app); the picture is a 1536 x 1024 TIFF of 4 channels in 256-pixel tiles written by
// the R tests' own writer, whose samples are a formula, so the panel is compared with the formula's reference and not with
// anything R made. CNX_VIV_R=0 skips this file.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { startAppOn } from "../projection/harness.mjs";
import { build, ROOT, startBrowser, startService, tmpDir } from "./lib/harness.mjs";
import { start } from "./lib/ctx.mjs";

const skip = process.env.CNX_VIV_R === "0" ? "CNX_VIV_R=0" : false;
let files;
let lib;
let app;
let proxy;
let plain;
let browser;
let served;
before(async () => {
  if (skip !== false) return;
  files = await build();
  lib = files.lib;
  const dir = tmpDir("cnx-viv-r");
  mkdirSync(dir, { recursive: true });
  const made = spawnSync("Rscript", [path.join(import.meta.dirname, "lib", "make-rtiff.R"), ROOT, dir], { encoding: "utf8", timeout: 180_000 });
  assert.equal(made.status, 0, `make-rtiff.R failed:\n${made.stdout}\n${made.stderr}`);
  app = await startAppOn(path.join(dir, "rtiff.cnx"));
  const u = new URL(app.url);
  proxy = await startService(files, lib, { upstream: { host: u.hostname, port: Number(u.port) } });
  plain = await startService(files, lib);
  browser = await startBrowser();
  const picture = app.a.manifest.spatial.sections[0].images[0];
  served = { fixture: lib.servedRTiff(picture.width, picture.height, picture.channels.length, picture.levels.length, 256).fixture, picture, compression: 1 };
});
after(async () => {
  await browser?.close();
  await proxy?.close();
  await plain?.close();
  await app?.stop();
  files?.clean();
});

const section = () => app.a.manifest.spatial.sections[0].id;
const open = (o = {}) => start({ browser, service: proxy, lib, served, fp: app.a.fingerprint, section: section(), ...o });
const parse = (q) => Object.fromEntries(q.split("&").map((kv) => kv.split("=")));
const still = (c) => ({ storeRequests: c.storeRequests, requests: c.source.requests, tileUploads: c.tileUploads, delivered: c.source.delivered });

describe("the real tile route", { skip }, () => {
  for (const dpr of [1, 2]) {
    test(`the panel drawn from R's tiles is the formula's picture (device pixel ratio ${dpr})`, async () => {
      const c = await open({ dpr });
      const centre = [served.picture.width / 2 + 0.3, served.picture.height / 2 + 0.2];
      const t0 = Date.now();
      const first = await c.check({ scale: 1, center: centre }, "1:1");
      const ms = Date.now() - t0;
      const second = await c.check({ scale: 0.25, center: centre }, "1:4, the coarsest level");
      const third = await c.check({ scale: 2, center: [300.3, 200.2] }, "2:1 at the corner");
      const log = c.requests();
      assert.ok(log.length > 0 && log.every((r) => r.status === 200), `statuses ${[...new Set(log.map((r) => r.status))]}`);
      console.log(`R route dpr ${dpr} (${c.info.backend}): first view settled in ${ms} ms with ${log.length} requests (level ${first.level}), max diff ${first.max} / ${second.max} / ${third.max}, ${log.reduce((n, r) => n + r.bytes, 0)} bytes`);
      await c.close();
    });
  }

  test("changing the channels' settings asks R for nothing", async () => {
    const c = await open();
    const view = { scale: 1, center: [served.picture.width / 2 + 0.3, served.picture.height / 2 + 0.2] };
    await c.check(view, "start");
    const before = still(await c.counters());
    const seen = proxy.log.length;
    for (const e of [{ channels: [{ index: 0, visible: false }] }, { channels: [{ index: 0, visible: true }] }, { channels: [{ index: 1, color: "#ffaa00" }] }, { channels: [{ index: 2, min: 5000, max: 20000 }] }, { channels: [{ index: 3, colormap: "magma" }] }, { all: false }, { all: true }]) {
      await c.edit(e);
      const d = await c.diff(view);
      assert.ok(d.max <= 1, `${JSON.stringify(e)}: ${d.max}`);
    }
    assert.deepEqual(still(await c.counters()), before);
    assert.equal(proxy.log.length, seen, "R saw a request");
    await c.close();
  });

  test("the fake service and R answer the same requests the same way", async () => {
    plain.add(app.a.fingerprint, { ...served, section: section() });
    const base = (s) => `${s.origin}/cnx-data/tile/${app.a.fingerprint}/${section()}/${served.picture.id}`;
    const queries = [
      "l=0&x=1&y=1&c=0,2",
      "l=1&x=0&y=0&c=0,1,2,3",
      "l=2&x=0&y=0&c=3",
      "l=0&x=5&y=3&c=1",
      "l=0&x=0&y=0",
      // refused
      "l=9&x=0&y=0&c=0",
      "l=0&x=6&y=0&c=0",
      "l=0&x=0&y=4&c=0",
      "l=0&x=0&y=0&c=4",
      "l=0&x=0&y=0&c=0,0",
      "l=0&x=0&y=0&c=x",
      "l=0&x=-1&y=0&c=0",
      "l=0&y=0&c=0",
    ];
    const rows = [];
    for (const q of queries) {
      const [r, f] = await Promise.all([fetch(`${base(proxy)}?${q}`), fetch(`${base(plain)}?${q}`)]);
      assert.equal(r.status, f.status, `${q}: R says ${r.status}, the fake service ${f.status}`);
      if (r.status === 200) {
        const [a, b] = [new Uint8Array(await r.arrayBuffer()), new Uint8Array(await f.arrayBuffer())];
        assert.equal(a.length, b.length, `${q}: ${a.length} bytes from R, ${b.length} from the fake service`);
        assert.ok(Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0, `${q}: the bytes differ`);
        assert.equal(r.headers.get("content-type"), "application/octet-stream");
        assert.match(r.headers.get("cache-control") ?? "", /immutable/);
      }
      rows.push(`${q} -> ${r.status}`);
    }
    console.log(`R and the fake service agree on ${queries.length} requests: ${rows.join("; ")}`);
  });
});
