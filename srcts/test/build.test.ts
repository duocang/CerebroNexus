// W-01: the build is a function of the sources; the two entries share a chunk.
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildAll } from "../scripts/build.mjs";
import { compareDist } from "../scripts/check-dist.mjs";

const dirs: string[] = [];
const text = (dir: string, name: string) => readFile(path.join(dir, name), "utf8");
async function tmp(): Promise<string> {
  const d = await mkdtemp(path.join(os.tmpdir(), "cnx-build-test-"));
  dirs.push(d);
  return d;
}
afterAll(async () => {
  await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
});

describe("build", () => {
  it("makes the viewer, the builder and a shared chunk", async () => {
    const out = await buildAll(await tmp());
    const files = (await readdir(out)).sort();
    expect(files).toContain("viewer.js");
    expect(files).toContain("builder.js");
    const shared = files.filter((f) => f.startsWith("shared-"));
    const viewer = await text(out, "viewer.js");
    const builder = await text(out, "builder.js");
    // the two applications load the same copy of what they share; other chunks are shared with the workers
    expect(shared.filter((f) => viewer.includes(f) && builder.includes(f)).length).toBeGreaterThanOrEqual(1);
  });

  it("has the JPEG 2000 decoder beside the store worker, and no bundle holds it", async () => {
    const out = await buildAll(await tmp());
    const files = (await readdir(path.join(out, "j2k"))).sort();
    expect(files).toEqual(["LICENSE_OPENJPEG", "README.md", "openjpeg_decode.js", "openjpeg_decode.wasm"]);
    for (const f of (await readdir(out)).filter((x) => x.endsWith(".js"))) {
      expect(await text(out, f)).not.toContain("ENVIRONMENT_IS_NODE");
    }
  });

  it("gives the same bytes twice", async () => {
    const a = await buildAll(await tmp());
    const b = await buildAll(await tmp());
    for (const f of await readdir(a, { recursive: true })) {
      if ((await stat(path.join(a, f))).isDirectory()) continue;
      expect((await readFile(path.join(a, f))).equals(await readFile(path.join(b, f)))).toBe(true);
    }
  });

  it("the committed inst/web/dist is what the sources build", async () => {
    expect(await compareDist()).toEqual([]);
  });
});
