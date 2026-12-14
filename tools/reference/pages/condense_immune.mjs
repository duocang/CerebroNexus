// FP-04: the numbers of the OLD Viewer's immune tabs, as little data as the e2e test needs.
//
//   node condense_immune.mjs <capture.json> <out.json> [<clonal.json>]
//
// `capture.json` comes from capture_immune_old.mjs; `clonal.json` (optional) is {receptor: legend text} of the old
// Clonal projection. The output is tests/reference/content/pages/<name>.immune.json: only the old numbers, no new ones.
import { readFileSync, writeFileSync } from "node:fs";

const [capture, out, clonal] = process.argv.slice(2);
if (capture === undefined || out === undefined) throw new Error("usage: node condense_immune.mjs <capture.json> <out.json> [<clonal.json>]");
const C = JSON.parse(readFileSync(capture, "utf8"));
const round = (v) => (typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v);
const rounded = (a) => a.map(round);
const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;

const R = { source: "old Viewer (baseline cc06cf5e8), tools/reference/pages/capture_immune_old.mjs", chains: C.chains };

// Abundance: one line per sample (or group), as the x and y of the points
R.abundance = {};
for (const k of Object.keys(C).filter((k) => k.startsWith("abundance/"))) {
  const a = C[k];
  R.abundance[k.slice("abundance/".length)] = { series: a.series, x: a.x.map(rounded), y: a.y.map(rounded) };
}
// Homeostasis and Isotype: the stacked bars, series by category
R.bars = {};
for (const [name, key] of [["homeostasis/aa", "homeostasis/aa"], ["homeostasis/gene", "homeostasis/gene"], ["isotype", "isotype"]]) {
  const b = C[key];
  R.bars[name] = b.type === "empty" ? { empty: b.message } : { categories: b.categories, series: b.series, values: b.values.map(rounded) };
}
// Diversity: per group the number of bootstrap points and their mean; the box is one trace over the groups
{
  const d = C["diversity/aa"];
  R.diversity = {
    groups: Object.fromEntries(d.filter((t) => t.type === "scatter").map((t) => [t.name, { n: t.y.length, mean: round(mean(t.y)) }])),
    boxX: d.find((t) => t.type === "box")?.x ?? null,
  };
}
// Clone Sharing: the two bars
R.sharing = Object.fromEntries(C.sharing.filter((t) => t.type === "bar").map((t) => [t.name, t.y[0]]));
// Paired Scatter: the points of each class (trace)
R.scatter = Object.fromEntries(C.scatter.map((t) => [t.name, t.x.length]));
// Compare: the clones named in the legend with the weight in brackets, and the number of traces
R.compare = C.compare === null || C.compare === undefined ? null : { traces: C.compare.length, legend: C.compare.filter((t) => /\(\d/.test(t.name ?? "")).map((t) => t.name) };
// SizeDist: the points of each trace
R.sizedist = C.sizedist.map((t) => (t.x ?? []).length);
if (clonal !== undefined) {
  const L = JSON.parse(readFileSync(clonal, "utf8"));
  R.clonal = Object.fromEntries(
    Object.entries(L).map(([receptor, text]) => [
      receptor,
      Object.fromEntries([...text.matchAll(/([A-Za-z][A-Za-z ]*?(?: \([^()]*X[^()]*\))?) \((\d+)\)/g)].map((m) => [m[1].trim(), Number(m[2])])),
    ]),
  );
}
writeFileSync(out, JSON.stringify(R, null, 1) + "\n");
console.log(`wrote ${out}`);
