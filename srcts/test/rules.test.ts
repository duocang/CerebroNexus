// W-01: each rule of the lint configuration reports a deliberate violation, and
// stays quiet where the rule allows the thing.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import { MODULE_DEPS } from "../eslint.config.mjs";

const root = path.resolve(import.meta.dirname, "..");
const eslint = new ESLint({ cwd: root, ignore: false });

async function rulesFor(code: string, file: string): Promise<string[]> {
  const [res] = await eslint.lintText(code, { filePath: path.join(root, file) });
  return (res?.messages ?? []).map((m) => m.ruleId ?? "parse-error");
}

describe("calls that belong to one module", () => {
  const shiny = "export const f = () => Shiny.setInputValue('a', 1);\n";
  const fetching = "export const f = () => fetch('/x');\n";
  const windowFetching = "export const f = () => window.fetch('/x');\n";
  const context = "export const f = (c: HTMLCanvasElement) => c.getContext('webgl2');\n";

  it("Shiny.* only in bridge", async () => {
    expect(await rulesFor(shiny, "src/ui/a.ts")).toContain("no-restricted-syntax");
    expect(await rulesFor(shiny, "src/store/a.ts")).toContain("no-restricted-syntax");
    expect(await rulesFor(shiny, "src/bridge/a.ts")).not.toContain("no-restricted-syntax");
  });
  it("fetch() only in store", async () => {
    expect(await rulesFor(fetching, "src/ui/a.ts")).toContain("no-restricted-syntax");
    expect(await rulesFor(windowFetching, "src/pages/a.ts")).toContain("no-restricted-syntax");
    expect(await rulesFor(fetching, "src/store/a.ts")).not.toContain("no-restricted-syntax");
  });
  it("WebAssembly.* only in store", async () => {
    const wasm = "export const f = (b: BufferSource) => WebAssembly.instantiate(b);\n";
    expect(await rulesFor(wasm, "src/ui/a.ts")).toContain("no-restricted-syntax");
    expect(await rulesFor(wasm, "src/render/a.ts")).toContain("no-restricted-syntax");
    expect(await rulesFor(wasm, "src/builder/a.ts")).toContain("no-restricted-syntax");
    expect(await rulesFor(wasm, "src/store/a.ts")).not.toContain("no-restricted-syntax");
  });
  it("getContext() only in render", async () => {
    expect(await rulesFor(context, "src/ui/a.ts")).toContain("no-restricted-syntax");
    expect(await rulesFor(context, "src/interact/a.ts")).toContain("no-restricted-syntax");
    expect(await rulesFor(context, "src/render/a.ts")).not.toContain("no-restricted-syntax");
  });
  it("a builder module follows the same calls", async () => {
    expect(await rulesFor(fetching, "src/builder/a.ts")).toContain("no-restricted-syntax");
    expect(await rulesFor(shiny, "src/builder-ui/a.ts")).toContain("no-restricted-syntax");
  });
});

describe("the direction of imports", () => {
  it("a module may import what spec 8.2 lists and nothing else", async () => {
    for (const [mod, allowed] of Object.entries<string[]>(MODULE_DEPS)) {
      for (const other of Object.keys(MODULE_DEPS)) {
        if (other === mod) continue;
        // the main-thread files of the store may import only the types of protocol (test/store.test.ts)
        if (mod === "store" && other === "protocol") continue;
        const code = `import { x } from "@cnx/${other}";\nexport const y = x;\n`;
        const ids = await rulesFor(code, `src/${mod}/a.ts`);
        const flagged = ids.includes("no-restricted-imports");
        expect(flagged, `${mod} importing ${other}`).toBe(!allowed.includes(other));
      }
    }
  });
  it("a relative import is checked as well", async () => {
    const code = 'import { x } from "../render/b";\nexport const y = x;\n';
    expect(await rulesFor(code, "src/store/a.ts")).toContain("no-restricted-imports");
    expect(await rulesFor(code, "src/pages/a.ts")).not.toContain("no-restricted-imports");
  });
  it("a shared module must not import a builder module; a builder module may import any shared one", async () => {
    const toBuilder = 'import { x } from "@cnx/builder";\nexport const y = x;\n';
    expect(await rulesFor(toBuilder, "src/pages/a.ts")).toContain("no-restricted-imports");
    expect(await rulesFor(toBuilder, "src/ui/a.ts")).toContain("no-restricted-imports");
    const toShared = 'import { x } from "@cnx/render";\nexport const y = x;\n';
    expect(await rulesFor(toShared, "src/builder/a.ts")).not.toContain("no-restricted-imports");
  });
});

describe("other rules", () => {
  it("a file of more than 800 lines", async () => {
    const big = "export const a = 1;\n".repeat(801);
    expect(await rulesFor(big, "src/ui/big.ts")).toContain("max-lines");
    const ok = "export const a = 1;\n".repeat(800);
    expect(await rulesFor(ok, "src/ui/ok.ts")).not.toContain("max-lines");
  });
  it("an import cycle", async () => {
    const file = path.join(root, "test/fixtures/cycle/a.ts");
    const [res] = await eslint.lintFiles([file]);
    expect((res?.messages ?? []).map((m) => m.ruleId)).toContain("import-x/no-cycle");
  });
  it("any, and an import that is only a type without `type`", async () => {
    expect(await rulesFor("export const a: any = 1;\n", "src/ui/a.ts")).toContain(
      "@typescript-eslint/no-explicit-any",
    );
    const code = 'import { Foo } from "@cnx/protocol";\nexport const a: Foo | null = null;\n';
    expect(await rulesFor(code, "src/ui/a.ts")).toContain(
      "@typescript-eslint/consistent-type-imports",
    );
  });
});

describe("the same table in the R checker", () => {
  it("MODULE_DEPS agrees with tools/check_rebuild_rules.R", () => {
    let out = "";
    try {
      out = execFileSync(
        "Rscript",
        [
          "-e",
          'Sys.setenv(CNX_RULES_NO_MAIN = "1"); source("tools/check_rebuild_rules.R", local = TRUE); cat(jsonlite::toJSON(lapply(MODULE_DEPS, as.character), auto_unbox = FALSE))',
        ],
        { cwd: path.resolve(root, ".."), encoding: "utf8" },
      );
    } catch {
      return; // no R (or no jsonlite) on this machine: the R job checks it
    }
    const r = JSON.parse(out) as Record<string, string[]>;
    const norm = (t: Record<string, string[]>) =>
      Object.fromEntries(Object.entries(t).map(([k, v]) => [k, [...v].sort()]));
    expect(norm(r)).toEqual(norm(MODULE_DEPS));
  });
});
