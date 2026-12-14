// What the tests share: opening a picture in a page, showing views, and comparing the panel with the reference.
import assert from "node:assert/strict";
import { bytesOf, openPage } from "./harness.mjs";

export const PANEL = { width: 256, height: 192 };
export const RECT = { x: 8, y: 6, ...PANEL };
export const CANVAS = { width: PANEL.width + 16, height: PANEL.height + 12 };
export const SHEAR = [1, 0.2, 0.15, 1, 12, 7];

let counter = 0;
/** A fingerprint of the protocol's shape, unique to a picture and a run. */
export const fingerprint = () => `cnx1-${(++counter).toString(16).padStart(32, "0")}`;

/** A share of the panel's pixels. */
export const share = (d) => d.over2 / d.total;

/** Whether the view maps pixels to device pixels by a whole number (or its inverse) with no turn or shear: the case where a pixel is expected to be exact. */
export function exactView(view, matrix, dpr) {
  const s = view.scale * dpr;
  const whole = (v) => Math.abs(v - Math.round(v)) < 1e-9 || Math.abs(1 / v - Math.round(1 / v)) < 1e-9;
  return (view.rotation ?? 0) === 0 && (matrix === undefined || (matrix[1] === 0 && matrix[2] === 0 && matrix[0] === 1 && matrix[3] === 1)) && whole(s);
}

/**
 * Opens `served` in a new page of `browser` (device pixel ratio `dpr`), as one panel `p` on a canvas just larger than it unless
 * `panels` says otherwise. The object it returns shows views and compares them with the reference of the node side.
 */
export async function start({ browser, service, lib, served, dpr = 1, matrix, panels, canvas, batch, budget, maxInflight, edit, background, fp = fingerprint(), size, section }) {
  service.add(fp, served);
  const page = await openPage(browser, service, { dpr, ...(size === undefined ? {} : size) });
  const p = panels ?? [{ id: "p", rect: RECT, view: { scale: 1, center: [served.picture.width / 2, served.picture.height / 2] } }];
  const info = await page.evaluate((i) => window.viv.open(i), {
    fingerprint: fp,
    ...(section === undefined ? {} : { section }),
    picture: served.picture,
    ...(matrix === undefined ? {} : { matrix }),
    canvas: canvas ?? CANVAS,
    panels: p,
    ...(batch === undefined ? {} : { batch }),
    ...(budget === undefined ? {} : { tileBudgetBytes: budget }),
    ...(maxInflight === undefined ? {} : { maxInflight }),
    ...(edit === undefined ? {} : { edit }),
    ...(background === undefined ? {} : { background }),
  });
  let layer = lib.applyEdit(lib.layerOf(served.picture, matrix), edit ?? {});
  const ctx = {
    page,
    info,
    served,
    fp,
    dpr,
    matrix,
    panels: p,
    get layer() {
      return layer;
    },
    /** The log of this page's tile requests so far. */
    requests: () => service.log.filter((e) => e.fp === fp),
    counters: () => page.evaluate(() => window.viv.counters()),
    /** Sets views (by panel id) and waits until every tile they need has arrived. */
    async show(views, edit) {
      if (edit !== undefined) {
        layer = lib.applyEdit(layer, edit);
        await page.evaluate((e) => window.viv.edit(e), edit);
      }
      if (views !== undefined) await page.evaluate((v) => window.viv.view(v), views);
      const st = await ctx.settle();
      return st;
    },
    async settle() {
      const st = await page.evaluate(() => window.viv.settle());
      assert.equal(st.timedOut, false, "the tiles did not arrive in time");
      assert.equal(st.complete, true, `${st.waiting} tiles of the view are missing`);
      return st;
    },
    /** Applies an edit to the layer on both sides, without waiting. */
    async edit(e) {
      layer = lib.applyEdit(layer, e);
      await page.evaluate((x) => window.viv.edit(x), e);
    },
    /** The panel as drawn, the reference for `view`, and their difference. */
    async diff(view, id = "p", over = undefined) {
      const panel = p.find((x) => x.id === id);
      const snap = bytesOf(await page.evaluate((r) => window.viv.snapshot(r), panel.rect));
      const ref = lib.reference(served.fixture, over ?? layer, { width: panel.rect.width, height: panel.rect.height }, dpr, view);
      assert.equal(snap.data.length, ref.pixels.length, "the panel and the reference differ in size");
      const d = lib.compare(snap.data, ref.pixels, snap.width);
      return { ...d, frac: d.over2 / d.total, level: ref.level, snap, ref };
    },
    /** Shows `view` and asserts the panel matches the reference: exactly (max 1) for whole-number scales, else by the share of pixels over 2. */
    async check(view, label = "", { id = "p", exact, limit, layer: over } = {}) {
      await ctx.show({ [id]: view });
      const d = await ctx.diff(view, id, over);
      const canvas2d = info.backend === "canvas2d";
      const must = exact ?? exactView(view, matrix, dpr);
      const lim = limit ?? (canvas2d ? 0.01 : 0.005);
      if (must) assert.ok(d.max <= 1, `${label}: the largest difference is ${d.max}, expected at most 1`);
      else assert.ok(d.frac <= lim, `${label}: ${(d.frac * 100).toFixed(3)}% of the pixels differ by more than 2 (limit ${lim * 100}%)`);
      return d;
    },
    async close() {
      assert.deepEqual(page.problems, [], "the page raised errors");
      await page.closeAll();
    },
  };
  return ctx;
}
