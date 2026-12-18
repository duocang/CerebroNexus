// Builds the two entries into inst/web/dist/ (or the folder given as the
// first argument). Output is a function of the sources and the lock file only:
// no timestamps, no absolute paths, no source maps.
import { build } from "esbuild";
import { cp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

export const DEFAULT_OUT = path.resolve(root, "..", "inst", "web", "dist");

export async function buildAll(outdir = DEFAULT_OUT) {
  await rm(outdir, { recursive: true, force: true });
  const result = await build({
    metafile: true,
    absWorkingDir: root,
    entryPoints: {
      viewer: "src/pages/viewer.ts",
      "viewer-start": "src/pages/viewer-start.ts",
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
  // The host loads viewer.css for both entries; esbuild also emits a copy for the dynamic entry.
  await rm(path.join(outdir, "viewer-start.css"), { force: true });
  // Advertise the viewer's static imports only. Worker and optional
  // modules must remain demand-loaded.
  const viewer = Object.values(result.metafile.outputs).find((file) => file.entryPoint === "src/pages/viewer.ts");
  const imports = viewer.imports.filter((i) => i.kind === "import-statement").map((i) => path.basename(i.path));
  await writeFile(path.join(outdir, "viewer-imports.txt"), imports.join("\n") + "\n");
  // The JPEG 2000 decoder (OpenJPEG, BSD 2-clause) is not part of any bundle:
  // a store worker loads it from `j2k/` beside its script, when a tile needs it.
  await cp(path.join(root, "assets", "j2k"), path.join(outdir, "j2k"), { recursive: true });
  return outdir;
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const out = await buildAll(process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_OUT);
  console.log(`built into ${out}`);
}
