// B-13l: the real windowed list, with no imported data or worker involved.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { ROOT, startBrowser } from "./harness.mjs";

test("BI-P01, BI-P02: select the last valid section and exclude invalid coordinates", async t => {
  const src = path.join(ROOT, "srcts");
  const require = createRequire(path.join(src, "package.json"));
  const bundle = await require("esbuild").build({
    stdin: { resolveDir: src, loader: "tsx", contents: `
      import { render } from "preact";
      import { Sections } from "./src/builder/spatial/sections";
      const sections = Array.from({length: 59}, (_, i) => ({name: "Slide " + (i + 1), n: 20}));
      const recipe = {id: "d01", name: "many", source: {kind: "example", id: "x"}};
      const start = performance.now();
      render(<Sections source={{sections}} recipe={recipe} columns={[]}
        errors={["Slide 60: invalid coordinates"]} edit={edit => window.lastEdit = edit} />, document.body);
      window.sectionMountMs = performance.now() - start;
    ` },
    tsconfig: path.join(src, "tsconfig.json"), bundle: true, write: false,
    format: "esm", jsx: "automatic", jsxImportSource: "preact",
  });
  const browser = await startBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.addStyleTag({ path: path.join(ROOT, "inst/web/dist/builder.css") });
  await page.addScriptTag({ type: "module", content: bundle.outputFiles[0].text });
  await page.getByText("Spatial sections (59 of 59)").click();
  console.log("59-section synchronous mount ms", await page.evaluate(() => window.sectionMountMs));
  assert.match(await page.getByRole("alert").innerText(), /Slide 60/);
  const list = page.getByRole("list", { name: "Sections to include" });
  await list.getByText(/Slide 1 ·/).waitFor();
  await list.evaluate(node => { node.scrollTop = node.scrollHeight; });
  await list.getByText(/Slide 59 ·/).waitFor();
  assert.ok(await list.getByRole("listitem").count() <= 13);
  assert.equal(await list.getByText(/Slide 60/).count(), 0);
  await list.getByText(/Slide 59 ·/).click();
  assert.deepEqual(await page.evaluate(() => window.lastEdit.value),
    Array.from({length: 58}, (_, i) => "Slide " + (i + 1)));
  if (process.env.CNX_E2E_SHOTS) await page.screenshot({path: path.join(process.env.CNX_E2E_SHOTS, "sections-59.png")});
});
