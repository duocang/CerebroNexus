// The conventions of the stylesheet (spec 8.8): every value comes from a
// variable defined once, the dark theme only gives colour and point variables
// new values, and what the canvas reads is what the defaults in theme.ts say.
// Exit status 1 when one of them is broken.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_TOKENS, OTHER_COLOR, TOKEN_VARIABLES, tokensFrom } from "../src/ui/theme.ts";

// The Viewer's stylesheet defines the variables; the Builder's holds rules only and uses the same variables.
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "");
const css = strip(await readFile(path.resolve(import.meta.dirname, "../src/pages/style.css"), "utf8"));
const builderCss = strip(await readFile(path.resolve(import.meta.dirname, "../src/builder/style.css"), "utf8"));

function block(selector) {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`style.css has no ${selector} block`);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const light = block(":root");
const dark = block(':root[data-theme="dark"]');
const withoutRoot = (text) => text.replace(/:root(\[[^\]]*\])?\s*\{[^}]*\}/g, "");
const rules = withoutRoot(css).replace(/@media[^{]*\{/g, "{") + "\n" + withoutRoot(builderCss).replace(/@media[^{]*\{/g, "{");
const used = new Set([...rules.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]));
const read = new Set([...Object.values(TOKEN_VARIABLES), OTHER_COLOR.slice(4, -1)]);

const problems = [];
for (const v of used) if (!(v in light)) problems.push(`${v} is used but not defined in :root`);
for (const v of Object.keys(light)) if (!used.has(v) && !read.has(v)) problems.push(`${v} is defined but nothing uses it`);
for (const m of rules.matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\(|(?<![\w-])\d*\.?\d+(px|rem|em|s)\b/g)) {
  if (m[0] !== "1em") problems.push(`a rule writes the value ${m[0]}`);
}
for (const v of Object.keys(dark)) {
  if (!(v in light)) problems.push(`${v} is in the dark theme but not in :root`);
  if (!/^--cnx-(color|point)-/.test(v)) problems.push(`${v}: the dark theme only changes colours and points`);
}
const tokens = tokensFrom((v) => light[v] ?? "");
for (const k of Object.keys(DEFAULT_TOKENS)) {
  if (tokens[k] !== DEFAULT_TOKENS[k]) problems.push(`${TOKEN_VARIABLES[k]} is ${tokens[k]} in :root, DEFAULT_TOKENS says ${DEFAULT_TOKENS[k]}`);
}
if (/:root/.test(builderCss)) problems.push("the Builder's stylesheet defines variables: they belong to src/pages/style.css");
if (used.size < 30) problems.push("fewer than 30 variables are used: the stylesheet was not read");

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`style.css and builder/style.css: ${used.size} variables used, ${Object.keys(dark).length} in the dark theme`);
