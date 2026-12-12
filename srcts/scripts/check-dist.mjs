// Builds into a temporary folder and compares it with the committed
// inst/web/dist/: the same files, byte for byte. Exit status 1 when they differ.
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildAll, DEFAULT_OUT } from "./build.mjs";

async function listFiles(dir, base = dir) {
  const out = [];
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listFiles(p, base)));
    else out.push(path.relative(base, p).split(path.sep).join("/"));
  }
  return out.sort();
}

export async function compareDist(committed = DEFAULT_OUT) {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "cnx-dist-"));
  try {
    await buildAll(tmp);
    const built = await listFiles(tmp);
    const have = await listFiles(committed);
    const problems = [];
    for (const f of built) {
      if (!have.includes(f)) problems.push(`missing in inst/web/dist: ${f}`);
    }
    for (const f of have) {
      if (!built.includes(f)) problems.push(`not produced by the build: ${f}`);
    }
    for (const f of built.filter((x) => have.includes(x))) {
      const a = await readFile(path.join(tmp, f));
      const b = await readFile(path.join(committed, f));
      if (!a.equals(b)) problems.push(`differs from the build: ${f}`);
    }
    return problems;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const problems = await compareDist();
  if (problems.length) {
    for (const p of problems) console.error(p);
    console.error("inst/web/dist is out of date: run `npm run build` in srcts/ and commit the result");
    process.exit(1);
  }
  console.log("inst/web/dist matches the build");
}
