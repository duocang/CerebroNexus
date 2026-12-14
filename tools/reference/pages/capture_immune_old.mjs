// FP-04: what the immune repertoire tabs of the OLD Viewer (baseline cc06cf5e8) hold, read from its Shiny outputs and
// plotly figures, for each clone definition, chain and tab. Start the old Viewer first (see lib.mjs).
//
//   node capture_immune_old.mjs <data set name in the old Viewer> <out.json>
//
// condense_immune.mjs turns the output into tests/reference/content/pages/<name>.immune.json.
import { launch, open, sleep, OLD } from "./lib.mjs";
import { writeFileSync } from "node:fs";
const ds = process.argv[2] ?? "pbmc";
const out = process.argv[3] ?? `old-immune-${ds}.json`;
const b = await launch();
const p = await open(b, OLD);
await sleep(3000);
if (ds !== "pbmc") {
  await p.click(".selectize-input");
  await p.click(`.selectize-dropdown .option:text-is("${ds}")`);
  await sleep(4000);
}
await p.click('a[data-value="immune_repertoire"]');
await p.waitForSelector('a[data-value="Abundance"]', { timeout: 120000 });
await sleep(4000);
const val = (id) => p.evaluate((id) => { const v = Shiny.shinyapp.$values[id]; return v === undefined ? null : v; }, id);
const plotly = (id) => p.evaluate((id) => {
  const el = document.getElementById(id); const g = el && (el.classList.contains("js-plotly-plot") ? el : el.querySelector(".js-plotly-plot"));
  if (!g || !g.data) return null;
  return g.data.map((t) => ({ type: t.type, name: t.name, x: t.x, y: t.y, text: t.text, customdata: t.customdata }));
}, id);
const setSel = async (id, v) => { if (v == null) return; await p.evaluate(([id, v]) => { const el = document.getElementById(id); if (el && el.selectize) el.selectize.setValue(v); else Shiny.setInputValue(id, v); }, [id, v]); };
const result = {};
const go = async (tab, ms = 6000) => { if (!(await p.$(`a[data-value="${tab}"]`))) { result[`missing:${tab}`] = true; return; } await p.click(`a[data-value="${tab}"]`); await sleep(ms); };
const defs = ["gene", "nt", "aa", "strict"];
await go("Abundance");
for (const d of defs) {
  await setSel("ir_cloneCall", d); await sleep(4000);
  result[`abundance/${d}/both`] = await val("ir_plot_clonalAbundance");
}
await setSel("ir_cloneCall", "aa"); await sleep(3000);
const chains = await p.$$eval("#ir_chain option", (o) => o.map((x) => x.value));
result.chains = chains;
for (const c of chains.filter((c) => c !== "both")) {
  await setSel("ir_chain", c); await sleep(9000);
  result[`abundance/aa/${c}`] = await val("ir_plot_clonalAbundance");
}
await setSel("ir_chain", "both"); await sleep(2000);
await p.evaluate(() => { const el = [...document.querySelectorAll("input[type=checkbox]")].find((e) => /scale/i.test(e.id)); if (el) el.click(); });
await sleep(3000);
result["abundance/aa/both/scaled"] = await val("ir_plot_clonalAbundance");
await go("Homeostasis");
result["homeostasis/aa"] = await val("ir_plot_clonalHomeostasis");
await setSel("ir_cloneCall", "gene"); await sleep(3500);
result["homeostasis/gene"] = await val("ir_plot_clonalHomeostasis");
await go("Isotype");
result["isotype"] = result["missing:Isotype"] ? null : await val("ir_plot_isotype");
await go("Diversity", 15000);
result["diversity/aa"] = await plotly("ir_plot_clonalDiversity");
await go("Clone Sharing", 8000);
result["sharing"] = await plotly("ir_plot_cloneSharing");
await go("Paired Scatter", 9000);
result["scatter"] = await plotly("ir_plot_pairedScatter");
await go("Compare", 9000);
for (let i = 0; i < 20 && !(await plotly("ir_plot_clonalCompare")); i++) await sleep(1500);
result["compare"] = await plotly("ir_plot_clonalCompare");
await go("SizeDist", 12000);
result["sizedist"] = await plotly("ir_plot_clonalSizeDistribution");
result.problems = p.problems;
writeFileSync(out, JSON.stringify(result));
console.log(Object.entries(result).map(([k, v]) => `${k}: ${JSON.stringify(v).slice(0, 160)}`).join("\n"));
await b.close();
