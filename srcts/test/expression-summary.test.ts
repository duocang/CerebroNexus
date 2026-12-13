// The charts of the selected cells by one variable and the colours of RGB (EXP-025, FP-07).
import { describe, expect, it } from "vitest";
import { CHANNEL_COLORS, REST_COLOR, SELECTED_COLOR, SELECTED_LEVELS, selectedAgainstRest, violinsOf } from "../src/pages/expression/summary";
import { barsOfSelected, countSelected, violinsOfSelected } from "../src/pages/expression/variable";

const selection = { n: 8, words: Uint32Array.from([0b00110110]) };
const group = { name: "g", column: { kind: "categorical" as const, codes: Uint8Array.from([0, 0, 1, 1, 2, 2, 0, 1]), nLevels: 3 }, levels: ["a", "b", "c"], colors: ["#111111", "#222222", "#333333"], naLevel: null };

describe("the selected cells by a variable", () => {
  it("counts the selected cells of each level, and leaves out the cells that are not drawn", () => {
    expect(countSelected(group.column, selection, null, 8)).toEqual([1, 1, 2]);
    expect(countSelected(group.column, selection, Uint8Array.from([1, 1, 1, 0, 1, 0, 1, 1]), 8)).toEqual([1, 1, 1]);
  });

  it("draws a bar for each level that has a selected cell, in the colour of the level", () => {
    const made = barsOfSelected(group, selection, null, 8, "g");
    expect(made.spec.categories).toEqual(["a", "b", "c"]);
    expect(made.spec.categoryColors).toEqual(["#111111", "#222222", "#333333"]);
    expect(made.probe.panels[0]?.stats["count"]).toEqual([1, 1, 2]);
    const some = barsOfSelected(group, { n: 8, words: Uint32Array.from([0b00000100]) }, null, 8, "g");
    expect(some.spec.categories).toEqual(["b"]);
    expect(barsOfSelected(group, { n: 8, words: Uint32Array.from([0]) }, null, 8, "g").probe.empty).toBe("No cell");
  });

  it("compares a number between the selected cells and the others, with the name of the variable on the axis", () => {
    const values = Float32Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
    const made = violinsOfSelected("score", values, selection, null, 8);
    const p = made.probe.panels[0];
    expect(p?.categories).toEqual([...SELECTED_LEVELS]);
    expect(p?.stats["n"]).toEqual([4, 4]);
    expect(p?.stats["mean"]).toEqual([4, 5]);
    expect(made.spec.yTitle).toBe("score");
    expect(made.spec.panels[0]?.colors).toEqual([SELECTED_COLOR, REST_COLOR]);
  });
});

describe("selected against the others in RGB mode", () => {
  it("colours the violins of a channel with the colour of the channel, the others with the selected and the other colour", () => {
    const values = Float32Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
    const input = { group: selectedAgainstRest(selection, 8), levels: SELECTED_LEVELS, colors: [SELECTED_COLOR, REST_COLOR], mask: null };
    const made = violinsOf(
      [
        { label: "R · a", values, color: CHANNEL_COLORS[0] },
        { label: "mean", values, color: null },
      ],
      input,
      "in_selection",
    );
    expect(made.spec.panels[0]?.colors).toEqual([CHANNEL_COLORS[0], CHANNEL_COLORS[0]]);
    expect(made.spec.panels[1]?.colors).toEqual([SELECTED_COLOR, REST_COLOR]);
  });
});
