// C-04: the picture of a panel is the size of the canvas, with the legend and the note drawn on it.
import { describe, expect, it } from "vitest";
import { composeImage, legendRows } from "../src/render/export";
import type { ExportSpec } from "../src/render/export";

interface Op {
  op: string;
  args: unknown[];
  fill: string;
  alpha: number;
  align: string;
}

function recorder(width: number, height: number) {
  const ops: Op[] = [];
  const state = { fillStyle: "", globalAlpha: 1, textAlign: "left", font: "", strokeStyle: "", lineWidth: 1, textBaseline: "" };
  const g = new Proxy(state, {
    get(t, k: string) {
      if (k in t) return (t as Record<string, unknown>)[k];
      if (k === "measureText") return (text: string) => ({ width: text.length * 6 });
      return (...args: unknown[]) => ops.push({ op: k, args, fill: t.fillStyle, alpha: t.globalAlpha, align: t.textAlign });
    },
    set(t, k: string, v) {
      (t as Record<string, unknown>)[k] = v;
      return true;
    },
  });
  const canvas = { width, height, getContext: () => g } as unknown as HTMLCanvasElement;
  return { canvas, ops };
}

const style = { background: "#ffffff", text: "#111111", muted: "#666666", float: "#eeeeee", border: "#cccccc", font: "Arial" };
const items = [
  { label: "B cell", color: "#d95f02", count: 65, hidden: false },
  { label: "NK", color: "#e7298a", count: 58, hidden: true },
];
const spec = (over: Partial<ExportSpec> = {}): ExportSpec => ({ legend: { title: "cell_type", items }, note: "UMAP_1 -4 to 13   UMAP_2 -5 to 8", style, scale: 2, ...over });

describe("composeImage", () => {
  it("is as large as the canvas, with the points on the background", () => {
    const src = { width: 1200, height: 800 } as HTMLCanvasElement;
    const out = recorder(1200, 800);
    const picture = composeImage(src, spec(), () => out.canvas);
    expect(picture.width).toBe(1200);
    expect(picture.height).toBe(800);
    expect(out.ops[0]).toMatchObject({ op: "fillRect", args: [0, 0, 1200, 800], fill: "#ffffff" });
    expect(out.ops[1]?.op).toBe("drawImage");
    expect(out.ops[1]?.args[0]).toBe(src);
  });

  it("writes the title, every label and count, and a dot of each colour, a hidden level dimmed", () => {
    const out = recorder(1200, 800);
    composeImage({ width: 1200, height: 800 } as HTMLCanvasElement, spec(), () => out.canvas);
    const texts = out.ops.filter((o) => o.op === "fillText").map((o) => o.args[0]);
    expect(texts).toEqual(["cell_type", "B cell", "65", "NK", "58", "UMAP_1 -4 to 13   UMAP_2 -5 to 8"]);
    const dots = out.ops.filter((o) => o.op === "fill");
    expect(dots.map((d) => [d.fill, d.alpha])).toEqual([
      ["#d95f02", 1],
      ["#e7298a", 0.35],
    ]);
    // the legend is at the top right, the note at the bottom left
    const arcs = out.ops.filter((o) => o.op === "arc");
    expect((arcs[0]?.args[0] as number) > 600).toBe(true);
    expect((out.ops.filter((o) => o.op === "fillText").at(-1)?.args[1] as number) < 100).toBe(true);
  });

  it("draws no legend when there is none, and no note when it is empty", () => {
    const out = recorder(300, 200);
    composeImage({ width: 300, height: 200 } as HTMLCanvasElement, spec({ legend: null, note: "" }), () => out.canvas);
    expect(out.ops.map((o) => o.op)).toEqual(["fillRect", "drawImage"]);
  });

  it("leaves out the rows that do not fit and says how many", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ label: `L${i}`, color: "#000000", count: i, hidden: false }));
    expect(legendRows(many, 200, 20)).toEqual({ shown: many.slice(0, 9), more: 91 });
    expect(legendRows(many.slice(0, 5), 200, 20)).toEqual({ shown: many.slice(0, 5), more: 0 });
    expect(legendRows(many, 10, 20)).toEqual({ shown: [], more: 100 });
    const out = recorder(600, 300);
    composeImage({ width: 600, height: 300 } as HTMLCanvasElement, spec({ legend: { title: "x", items: many }, note: null }), () => out.canvas);
    const texts = out.ops.filter((o) => o.op === "fillText").map((o) => o.args[0] as string);
    expect(texts.some((t) => /more$/.test(t))).toBe(true);
    expect(texts.length).toBeLessThan(40);
  });
});
