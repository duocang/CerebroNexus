// VP-01: what the canvas reads from the variables, and how the theme is set. The
// conventions of the stylesheet itself are checked by scripts/check-style.mjs.
import { describe, expect, it } from "vitest";
import { applyTheme, DEFAULT_TOKENS, tokensFrom } from "../src/ui/theme";

describe("the tokens the canvas reads", () => {
  it("are the defaults where the page gives nothing", () => {
    expect(tokensFrom(() => "")).toEqual(DEFAULT_TOKENS);
  });
  it("fall back where a value is missing or wrong", () => {
    const bad: Record<string, string> = { "--cnx-point-size": "huge", "--cnx-point-opacity": "3", "--cnx-point-none": "red", "--cnx-point-boundary": "black", "--cnx-point-molecule": "#12", "--cnx-point-highlight": "dark" };
    expect(tokensFrom((v) => bad[v] ?? "")).toEqual(DEFAULT_TOKENS);
  });
  it("follow the variables", () => {
    const set: Record<string, string> = { "--cnx-point-size": "6", "--cnx-point-opacity": " 0.5 ", "--cnx-point-none": "#112233", "--cnx-point-boundary": "#445566", "--cnx-point-molecule": "#778899", "--cnx-point-highlight": "#abcdef" };
    expect(tokensFrom((v) => set[v] ?? "")).toEqual({ pointSize: 6, pointOpacity: 0.5, pointNone: "#112233", boundary: "#445566", molecule: "#778899", highlight: "#abcdef", surface: DEFAULT_TOKENS.surface });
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
