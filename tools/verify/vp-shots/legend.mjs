// Exercise the shared legend independently of the columns offered by any particular data set.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { ROOT, launchBrowser } from "./lib/browser.mjs";

const require = createRequire(path.join(ROOT, "srcts/package.json"));
const out = process.env.CNX_E2E_SHOTS;
if (!out) throw new Error("Set CNX_E2E_SHOTS to a screenshot directory");
mkdirSync(out, { recursive: true });
const built = await require("esbuild").build({
  bundle: true, write: false, jsx: "automatic", jsxImportSource: "preact",
  stdin: {
    resolveDir: path.join(ROOT, "srcts"), loader: "tsx",
    contents: `import { render } from "preact";
      import { Legend } from "./src/ui/legend";
      const items = Array.from({length: 30}, (_, i) => ({
        label: "Cluster " + (i + 1), color: "hsl(" + i * 137 + ",60%,45%)", count: 99 + i, hidden: false,
      }));
      const groups = {title: "Sample", items: items.map((item, i) => ({...item, label: "S" + (i + 1)}))};
      render(<Legend title="Cell type" items={items} groups={groups} onToggle={() => {}} onIsolate={() => {}} />, document.body);`,
  },
});
const browser = await launchBrowser();
try {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.addStyleTag({ path: path.join(ROOT, "inst/web/dist/viewer.css") });
    await page.addScriptTag({ content: built.outputFiles[0].text });
    const more = page.locator(".cnx-legend-more");
    const groups = page.locator(".cnx-legend-groups");
    assert.equal(await groups.locator(".cnx-legend-group").count(), 24);
    assert.equal(await groups.locator(".cnx-legend-count").textContent(), "+6 more");
    for (const mode of ["collapsed", "expanded"]) {
      await page.locator(".cnx-legend").screenshot({ path: path.join(out, "legend-" + mode + "-" + width + ".png") });
      assert.equal(await groups.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return rect.bottom <= innerHeight && rect.right <= innerWidth && el.contains(document.elementFromPoint(rect.left + 2, rect.top + 2));
      }), true, mode + " split row at " + width);
      await more.click();
    }
    assert.equal(await more.getAttribute("aria-expanded"), "false");
    await page.close();
  }
} finally {
  await browser.close();
}
