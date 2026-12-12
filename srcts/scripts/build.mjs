// Builds the two entries into inst/web/dist/ (or the folder given as the
// first argument). Output is a function of the sources and the lock file only:
// no timestamps, no absolute paths, no source maps.
import { build } from "esbuild";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

export const DEFAULT_OUT = path.resolve(root, "..", "inst", "web", "dist");

export async function buildAll(outdir = DEFAULT_OUT) {
  await rm(outdir, { recursive: true, force: true });
  await build({
    absWorkingDir: root,
    entryPoints: {
      viewer: "src/pages/viewer.ts",
      builder: "src/builder/index.ts",
      "store-worker": "src/store/worker.ts",
      "pick-worker": "src/interact/worker.ts",
    },
    outdir,
    bundle: true,
    splitting: true,
    format: "esm",
    target: "es2022",
    minify: true,
    sourcemap: false,
    legalComments: "none",
    charset: "utf8",
    chunkNames: "shared-[hash]",
    entryNames: "[name]",
    jsx: "automatic",
    jsxImportSource: "preact",
    logLevel: "warning",
  });
  return outdir;
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const out = await buildAll(process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_OUT);
  console.log(`built into ${out}`);
}
