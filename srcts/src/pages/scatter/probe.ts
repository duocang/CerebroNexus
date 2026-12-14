import type { ProbeColorBy } from "@cnx/bridge";
import { rampColor, type Coloring } from "@cnx/render";
import { OTHER_COLOR } from "@cnx/ui";
import { pointIndex, type Paint, type Panel } from "./types";

/** Resolve probe colours with the renderer's channel scaling and missing-value fallback. */
export function pointColours(panel: Panel, rows: readonly number[], c: Coloring, missing: string): string[] {
  return rows.map((r) => {
    const i = pointIndex(panel.set, r);
    if (i < 0) return missing;
    if (c.kind === "cat") return c.colors[c.codes[i] as number] ?? OTHER_COLOR;
    if (c.kind === "num") {
      const v = c.values[i] as number;
      return Number.isNaN(v) ? missing : rampColor(c.ramp, v, c.min, c.max);
    }
    if (c.kind === "rgb") {
      const hex = (k: 0 | 1 | 2): string =>
        Math.round(Math.min(1, Math.max(0, (c.values[k][i] as number) / Math.max(c.max[k], 1e-30))) * 255)
          .toString(16)
          .padStart(2, "0");
      return `#${hex(0)}${hex(1)}${hex(2)}`;
    }
    return c.color ?? missing;
  });
}

export function probeCoords(panel: Panel, row: number, mix: number): number[] {
  const i = pointIndex(panel.set, row);
  if (i < 0) return [Number.NaN, Number.NaN];
  const set = panel.set;
  if (set.xy2 === undefined) return [set.xy[i * 2] as number, set.xy[i * 2 + 1] as number];
  return [0, 1].map((k) => (set.xy[i * 2 + k] as number) * (1 - mix) + (set.xy2?.[i * 2 + k] as number) * mix);
}

export function probeColorBy(paint: Paint): ProbeColorBy {
  if (paint.coloring?.kind === "num") return { kind: "number" };
  if (paint.cat !== null) return { kind: "category", column: paint.cat.key };
  return { kind: "none" };
}
