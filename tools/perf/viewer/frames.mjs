// Visual timing from the screen itself, the same for every Viewer: Chrome's screencast gives a frame (with the
// compositor's time) whenever the picture changes; a helper page decodes them and compares the area of the
// projection with the picture before the action and the picture at the end.
//
//   first_ms   the first frame in which a quarter of what will change in the area has changed
//   visual_ms  the first frame after which the area no longer differs from the final picture
//              (both from the moment of the action; null when the area did not change)

/** Collects the frames of one page until `stop()`. */
export async function recordFrames(page) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", (f) => {
    frames.push({ t: f.metadata.timestamp, data: f.data });
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  const size = page.viewportSize();
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 60, maxWidth: size.width, maxHeight: size.height, everyNthFrame: 1 });
  return {
    frames,
    async stop() {
      await cdp.send("Page.stopScreencast").catch(() => {});
      await cdp.detach().catch(() => {});
    },
  };
}

/** Waits until no frame has come for `quietMs` (and `minMs` have passed since `since`), or `maxMs` ran out. */
export async function waitQuiet(rec, since, { quietMs = 1200, minMs = 1500, maxMs = 90_000 } = {}) {
  const start = Date.now();
  for (;;) {
    const last = rec.frames.length > 0 ? rec.frames[rec.frames.length - 1].t * 1000 : since * 1000;
    const idle = Date.now() - Math.max(last, since * 1000);
    if (idle >= quietMs && Date.now() - since * 1000 >= minMs) return;
    if (Date.now() - start > maxMs) return;
    await new Promise((r) => setTimeout(r, 50));
  }
}

const analyse = async ({ frames, t0, region }) => {
  const W = 160;
  const H = 100;
  const grab = async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }));
    const c = new OffscreenCanvas(W, H);
    const g = c.getContext("2d", { willReadFrequently: true });
    const sx = (region.x / region.vw) * bmp.width;
    const sy = (region.y / region.vh) * bmp.height;
    const sw = (region.w / region.vw) * bmp.width;
    const sh = (region.h / region.vh) * bmp.height;
    g.drawImage(bmp, sx, sy, sw, sh, 0, 0, W, H);
    bmp.close();
    return g.getImageData(0, 0, W, H).data;
  };
  const diff = (a, b) => {
    let n = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 24) n++;
    }
    return n;
  };
  if (frames.length === 0) return { frames: 0, first_ms: null, visual_ms: null, changed: 0 };
  const px = [];
  for (const f of frames) px.push(await grab(f.data));
  let pre = 0;
  for (let i = 0; i < frames.length; i++) if (frames[i].t <= t0) pre = i;
  const final = px[px.length - 1];
  const total = diff(px[pre], final);
  const out = { frames: frames.length, changed: total, first_ms: null, visual_ms: null };
  if (total < 40) return out;
  for (let i = pre + 1; i < frames.length; i++) {
    if (diff(px[pre], px[i]) >= total / 4) {
      out.first_ms = (frames[i].t - t0) * 1000;
      break;
    }
  }
  let k = -1;
  for (let i = frames.length - 1; i > pre; i--) {
    if (diff(px[i], final) >= 40) {
      k = i;
      break;
    }
  }
  const settle = frames[Math.max(Math.min(k + 1, frames.length - 1), pre + 1)];
  out.visual_ms = (settle.t - t0) * 1000;
  return out;
};

/** The numbers of one action. `region` is `{x, y, w, h, vw, vh}` in the page's pixels. */
export async function measureFrames(helper, frames, t0, region) {
  return helper.evaluate(analyse, { frames, t0, region });
}
