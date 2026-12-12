// VP-01: the stylesheet takes every value from a variable defined once, the dark
// theme only gives colour variables new values, and what the canvas reads
// from the variables is what the defaults say.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyTheme, DEFAULT_TOKENS, OTHER_COLOR, TOKEN_VARIABLES, tokensFrom } from "../src/ui/theme";

const css = readFileSync(path.resolve(import.meta.dirname, "../src/pages/style.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function block(selector: string): Record<string, string> {
  const at = css.indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1] as string, (m[2] as string).trim()]));
}

const light = block(":root");
const dark = block(':root[data-theme="dark"]');
const rules = css
  .replace(/:root(\[[^\]]*\])?\s*\{[^}]*\}/g, "")
  .replace(/@media[^{]*\{/g, "{");

describe("the stylesheet", () => {
  it("defines every variable the rules use", () => {
    const used = new Set([...rules.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1] as string));
    expect(used.size).toBeGreaterThan(30);
    expect([...used].filter((v) => !(v in light))).toEqual([]);
  });
  it("has no variable that nothing uses", () => {
    const used = new Set([...rules.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1] as string));
    // the point defaults are read by the canvas, the colour of "Other" by a dot, not by a rule
    const read = new Set([...Object.values(TOKEN_VARIABLES), OTHER_COLOR.slice(4, -1)]);
    expect(Object.keys(light).filter((v) => !used.has(v) && !read.has(v))).toEqual([]);
  });
  it("writes no colour and no length in a rule", () => {
    const left = [...rules.matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\(|(?<![\w-])\d*\.?\d+(px|rem|em|s)\b/g)]
      .map((m) => m[0])
      .filter((x) => x !== "1em");
    expect(left).toEqual([]);
  });
  it("gives the dark theme colours and points only, and every one of them exists in the light theme", () => {
    expect(Object.keys(dark).length).toBeGreaterThan(10);
    for (const v of Object.keys(dark)) {
      expect(v in light, v).toBe(true);
      expect(/^--cnx-(color|point)-/.test(v), v).toBe(true);
    }
  });
});

describe("the tokens the canvas reads", () => {
  it("are what the defaults say", () => {
    expect(tokensFrom((v) => light[v] ?? "")).toEqual(DEFAULT_TOKENS);
  });
  it("fall back where a value is missing or wrong", () => {
    const bad: Record<string, string> = { "--cnx-point-size": "huge", "--cnx-point-opacity": "3", "--cnx-point-none": "red" };
    expect(tokensFrom((v) => bad[v] ?? "")).toEqual(DEFAULT_TOKENS);
  });
  it("follow the variables", () => {
    const set: Record<string, string> = { "--cnx-point-size": "6", "--cnx-point-opacity": " 0.5 ", "--cnx-point-none": "#112233" };
    expect(tokensFrom((v) => set[v] ?? "")).toEqual({ pointSize: 6, pointOpacity: 0.5, pointNone: "#112233" });
  });
});

describe("applyTheme", () => {
  function fakeMedia(matches: boolean) {
    const listeners = new Set<(e: { matches: boolean }) => void>();
    const media = {
      matches,
      addEventListener: (_: string, f: (e: { matches: boolean }) => void) => listeners.add(f),
      removeEventListener: (_: string, f: (e: { matches: boolean }) => void) => listeners.delete(f),
    };
    return { media: media as unknown as MediaQueryList, flip: (m: boolean) => listeners.forEach((f) => f({ matches: m })), size: () => listeners.size };
  }
  const root = () => ({ dataset: {} as Record<string, string> }) as unknown as HTMLElement;

  it("sets only the data-theme of the root, and says so once per change", () => {
    const r = root();
    let n = 0;
    applyTheme("dark", r, null, () => n++);
    applyTheme("dark", r, null, () => n++);
    expect(r.dataset.theme).toBe("dark");
    applyTheme("light", r, null, () => n++);
    expect(r.dataset.theme).toBe("light");
    expect(n).toBe(2);
  });
  it("follows the system in auto mode until it is stopped", () => {
    const r = root();
    const m = fakeMedia(true);
    let n = 0;
    const stop = applyTheme("auto", r, m.media, () => n++);
    expect(r.dataset.theme).toBe("dark");
    m.flip(false);
    expect(r.dataset.theme).toBe("light");
    stop();
    expect(m.size()).toBe(0);
    m.flip(true);
    expect(r.dataset.theme).toBe("light");
    expect(n).toBe(2);
  });
});
