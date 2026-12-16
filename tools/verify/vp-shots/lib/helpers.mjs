// What the state files of states/ share: finding the plot, drawing on it, and operating the controls of each Viewer.
// Every function takes the context `c` of a shot (`c.page` is the Playwright page, `c.side` is "old" or "new").
import { NotOffered } from "./notoffered.mjs";

/** The tab pane of the page that is open (old) or the main area (new). */
export const mainSel = (c) => (c.side === "old" ? ".tab-pane.active[id^=shiny-tab-]" : "#cnx-main");

/** The bounding box of the largest visible canvas of the page, or of `inside` (a selector in the main area). */
export async function plotBox(c, inside = "") {
  return c.page.evaluate(
    ([root, within]) => {
      const area = document.querySelector(root);
      const scope = within === "" ? area : area.querySelector(within);
      const cs = [...scope.querySelectorAll("canvas")].filter((e) => e.getClientRects().length > 0).sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight);
      if (cs.length === 0) throw new Error("no canvas on the page");
      const r = cs[0].getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    },
    [mainSel(c), inside],
  );
}

const pointIn = (b, [fx, fy]) => [b.x + b.w * fx, b.y + b.h * fy];

/** A lasso round a rectangle given as fractions of the plot: from [x0, y0] to [x1, y1]. */
export async function lassoRect(c, [x0, y0], [x1, y1], box) {
  const b = box ?? (await plotBox(c));
  const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0 + 0.001]];
  await c.page.mouse.move(...pointIn(b, pts[0]));
  await c.page.mouse.down();
  for (const p of pts.slice(1)) await c.page.mouse.move(...pointIn(b, p), { steps: 6 });
  await c.page.mouse.up();
}

/**
 * The pixel of a drawn cell nearest to a point of the plot (fractions): the plot area is cut out of a screenshot and
 * searched for a saturated pixel whose neighbours are saturated too (the centre of a dot). Returns page coordinates.
 */
export async function findDot(c, f, box) {
  const b = box ?? (await plotBox(c));
  const clip = { x: Math.max(0, b.x), y: Math.max(0, b.y), width: Math.min(b.w, c.vp.w - b.x), height: Math.min(b.h, c.vp.h - b.y) };
  const png = await c.page.screenshot({ clip });
  const target = [clip.width * f[0], clip.height * f[1]];
  const found = await c.page.evaluate(
    async ([url, tx, ty]) => {
      const img = new Image();
      await new Promise((res, rej) => {
        img.onload = res;
        img.onerror = rej;
        img.src = url;
      });
      const cv = document.createElement("canvas");
      cv.width = img.naturalWidth;
      cv.height = img.naturalHeight;
      const g = cv.getContext("2d");
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, cv.width, cv.height).data;
      const sat = (x, y) => {
        const i = (y * cv.width + x) * 4;
        return Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 90;
      };
      let best = null;
      for (let y = 2; y < cv.height - 2; y++) {
        for (let x = 2; x < cv.width - 2; x++) {
          if (!(sat(x, y) && sat(x - 1, y) && sat(x + 1, y) && sat(x, y - 1) && sat(x, y + 1))) continue;
          const dist = (x - tx) ** 2 + (y - ty) ** 2;
          if (best === null || dist < best.dist) best = { x, y, dist };
        }
      }
      return best;
    },
    [`data:image/png;base64,${png.toString("base64")}`, target[0], target[1]],
  );
  if (found === null) throw new Error("no drawn cell found in the plot");
  return [clip.x + found.x, clip.y + found.y];
}

/** Moves the mouse to a cell near a point of the plot (fractions) and waits for a hover card to come. */
export async function hoverAt(c, f, box) {
  const [x, y] = await findDot(c, f, box);
  await c.page.mouse.move(x - 6, y - 6);
  await c.page.mouse.move(x, y, { steps: 4 });
  await c.sleep(900);
}

export async function clickAt(c, f, box) {
  const [x, y] = await findDot(c, f, box);
  await c.page.mouse.move(x, y);
  await c.page.mouse.click(x, y);
  await c.sleep(900);
}

/** Old Viewer: sets a selectize by the label (or the value) of the option. */
export async function oldSelect(c, id, which) {
  const ok = await c.page.evaluate(
    ([i, w]) => {
      const s = document.getElementById(i)?.selectize;
      if (!s) return `no control ${i}`;
      const keys = Object.keys(s.options);
      const key = keys.find((k) => k === w || String(s.options[k].label ?? s.options[k].text ?? k) === w) ?? keys.find((k) => String(s.options[k].label ?? s.options[k].text ?? k).startsWith(w));
      if (key === undefined) return `no option ${w} in ${i}: ${keys.slice(0, 8).join(",")}`;
      s.setValue(key);
      return "ok";
    },
    [id, which],
  );
  if (ok !== "ok") throw new Error(ok);
  await c.sleep(500);
}

/** New Viewer: the drop-down with this label, the option that starts with `option`. */
export async function newChoose(c, label, option) {
  const box = c.page.locator(".cnx-select", { has: c.page.locator(".cnx-label", { hasText: label }) }).first();
  await box.locator("button").first().click();
  await c.page.locator("[role=option]", { hasText: option }).first().click();
  await c.sleep(500);
}

/** Either Viewer: pick `option` of the control called `label` (`ids` gives the id of the old selectize). */
export const pick = (c, label, option, oldId) => (c.side === "old" ? oldSelect(c, oldId, option) : newChoose(c, label, option));

/** Clicks the first visible element of `selector` whose text contains `text` (any text if empty). */
export async function clickText(c, selector, text = "") {
  const ok = await c.page.evaluate(
    ([s, t]) => {
      const el = [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length > 0).find((e) => (e.innerText || e.value || e.getAttribute("aria-label") || e.title || "").includes(t));
      if (!el) return false;
      el.click();
      return true;
    },
    [selector, text],
  );
  if (!ok) throw new Error(`nothing to click: ${selector} "${text}"`);
  await c.sleep(700);
}

/** Opens the Settings drawer (the old Viewer calls it Settings as well). */
export async function openSettings(c, oldId) {
  if (c.side === "old") await c.page.locator(`#${oldId}`).click();
  else await c.page.locator(".cnx-settings-button").click();
  await c.sleep(900);
}

/** Closes what is open on top of the page (drawer, dialog, menu) with Escape. */
export async function escape(c) {
  await c.page.keyboard.press("Escape");
  await c.sleep(500);
}

/** Scrolls the page's scroll container to the bottom (`to` = a fraction, 1 is the end). */
export async function scrollMain(c, to = 1) {
  await c.page.evaluate(
    ([s, f]) => {
      const el = s === "old" ? document.querySelector(".content-wrapper") : document.querySelector("#cnx-main");
      el.scrollTop = (el.scrollHeight - el.clientHeight) * f;
    },
    [c.side, to],
  );
  await c.sleep(700);
}

/** Opens the "Info" dialog of the page. */
export async function openInfo(c, oldId) {
  if (c.side === "old") await c.page.locator(`#${oldId}`).click();
  else await c.page.locator(".cnx-page-info, .cnx-info-button").first().click();
  await c.sleep(900);
}

/** Opens the Share dialog of the page. */
export async function openShare(c) {
  if (c.side === "old") await c.page.locator(".tab-pane.active[id^=shiny-tab-] .cerebro-toolbar-share").first().click();
  else {
    if ((await c.page.locator(".cnx-share-button").count()) === 0) throw new NotOffered("the new page has no Share button");
    await c.page.locator(".cnx-share-button").first().click();
  }
  await c.sleep(900);
}

/** Opens the narrow screen's navigation (the sidebar slides in). */
export async function openNav(c) {
  if (c.side === "old") await c.page.locator("a.sidebar-toggle").click();
  else await c.page.locator("button.cnx-nav-toggle").click();
  await c.sleep(900);
}

/** New Viewer: the drop-down that shows `current` now, set to the option that starts with `option`. */
export async function newChooseFrom(c, current, option) {
  await c.page.locator(".cnx-select-button", { hasText: new RegExp(`^\\s*${current}\\s*$`) }).first().click();
  await c.page.locator("[role=option]", { hasText: option }).first().click();
  await c.sleep(500);
}

/** Old Viewer: types into a selectize and takes the first match; the new Viewer: types into its gene box and presses Enter. */
export async function addGenes(c, genes, oldId) {
  for (const g of genes) {
    if (c.side === "old") {
      const input = c.page.locator(`#${oldId}-selectized`);
      await input.click();
      await input.fill(g);
      await c.sleep(1200);
      await c.page.keyboard.press("Enter");
    } else {
      const input = c.page.locator("#cnx-gene-input");
      await input.fill(g);
      await c.sleep(600);
      await c.page.keyboard.press("Enter");
    }
    await c.sleep(1200);
  }
  await c.page.mouse.click(5, 5).catch(() => undefined);
}

/** Either Viewer: puts the focus in a multi-select or gene field so its list opens. Old: the selectize with this id; new: the field under the label. */
export async function openField(c, oldId, label) {
  if (c.side === "old") {
    await c.page.evaluate((i) => document.getElementById(i)?.selectize?.focus(), oldId);
  } else {
    await c.page.locator(`.cnx-chips:has(label:text("${label}")) input[role=combobox], .cnx-geneselector:has(label:text("${label}")) input[role=combobox]`).first().focus();
  }
  await c.sleep(700);
}

/** New Viewer: hovers the n-th row of the open gene list (the old Viewer: the n-th option of the open dropdown). */
export async function hoverGeneRow(c, n = 2) {
  if (c.side === "old") {
    const o = c.page.locator(".selectize-dropdown .option").nth(n);
    await o.hover();
  } else {
    await c.page.locator(".cnx-gene-list .cnx-gene").nth(n).hover();
    const preview = c.page.locator(".cnx-gene-preview");
    await preview.waitFor({ state: "visible", timeout: 15_000 });
    if (!(await preview.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    }))) throw new Error("Gene preview clipped by the viewport");
  }
  await c.sleep(900);
}

// Capture the same portion of a scrollable settings drawer on both sides.
export function settingsSection(oldId, title, dataset) {
  const show = async (c) => {
    await openSettings(c, oldId);
    const heading = c.page.locator(c.side === "old"
      ? ".cerebro-settings-drawer:visible .cerebro-settings-heading > span:first-child"
      : ".cnx-drawer:visible .cnx-section > header > h4").filter({ hasText: new RegExp("^" + (c.side === "new" && title === "Group filters" ? "Filters" : title) + "$") }).first();
    await heading.waitFor({ state: "visible", timeout: 15000 });
    await heading.evaluate(node => node.scrollIntoView({ block: "start" }));
    await c.sleep(600);
  };
  return { desc: "Settings at " + title, old: show, new: show, ...(dataset ? { dataset } : {}) };
}
