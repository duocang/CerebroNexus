// The two pictures of one shot side by side in one PNG (old on the left, new on the right), with a caption over each.
// Drawn by the browser itself, so that no image library is needed.
export async function composeSideBySide(browser, oldPng, newPng, { oldCaption, newCaption }) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  try {
    const url = (b) => `data:image/png;base64,${b.toString("base64")}`;
    const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    await page.setContent(
      `<body style="margin:0;background:#6b6b6b;font:14px/20px Arial,sans-serif;color:#fff">
<div id="row" style="display:inline-flex;gap:12px;padding:0;align-items:flex-start">
<div><div style="padding:3px 8px;background:#333">${esc(oldCaption)}</div><img id="a" src="${url(oldPng)}" style="display:block"></div>
<div><div style="padding:3px 8px;background:#333">${esc(newCaption)}</div><img id="b" src="${url(newPng)}" style="display:block"></div>
</div></body>`,
    );
    await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
    const box = await page.evaluate(() => {
      const r = document.getElementById("row").getBoundingClientRect();
      return { w: Math.ceil(r.width), h: Math.ceil(r.height) };
    });
    await page.setViewportSize({ width: box.w, height: box.h });
    return await page.screenshot({ clip: { x: 0, y: 0, width: box.w, height: box.h } });
  } finally {
    await ctx.close();
  }
}

/**
 * How much two pictures of the same size differ: the share of pixels that are not equal and the bounding boxes of
 * the cells (a 40 px grid) in which they are. Used to find what changes from one run to the next.
 */
export async function diffPngs(browser, a, b) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 300 } });
  const page = await ctx.newPage();
  try {
    await page.setContent("<body></body>");
    return await page.evaluate(
      async ([ua, ub]) => {
        const load = (u) =>
          new Promise((res, rej) => {
            const i = new Image();
            i.onload = () => res(i);
            i.onerror = rej;
            i.src = u;
          });
        const [ia, ib] = await Promise.all([load(ua), load(ub)]);
        if (ia.naturalWidth !== ib.naturalWidth || ia.naturalHeight !== ib.naturalHeight) return { sizes: [[ia.naturalWidth, ia.naturalHeight], [ib.naturalWidth, ib.naturalHeight]], different: 1, cells: [] };
        const w = ia.naturalWidth;
        const h = ia.naturalHeight;
        const px = (img) => {
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const g = c.getContext("2d");
          g.drawImage(img, 0, 0);
          return g.getImageData(0, 0, w, h).data;
        };
        const da = px(ia);
        const db = px(ib);
        const G = 40;
        const cells = new Map();
        let n = 0;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            if (da[i] !== db[i] || da[i + 1] !== db[i + 1] || da[i + 2] !== db[i + 2]) {
              n++;
              const key = `${Math.floor(x / G) * G},${Math.floor(y / G) * G}`;
              cells.set(key, (cells.get(key) ?? 0) + 1);
            }
          }
        }
        return { sizes: [[w, h]], different: n / (w * h), cells: [...cells].map(([k, v]) => ({ at: k, pixels: v })) };
      },
      [`data:image/png;base64,${a.toString("base64")}`, `data:image/png;base64,${b.toString("base64")}`],
    );
  } finally {
    await ctx.close();
  }
}
