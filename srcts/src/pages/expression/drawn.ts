// What the Gene expression page has drawn, as plain data: a panel with the
// values behind its colours, the columns of expression that the card and the
// table show, and what the probe tells of both.
import type { ProbePanel } from "@cnx/bridge";
import { rampColor } from "@cnx/render";
import type { Coloring, PanelSpec } from "@cnx/render";
import { panelToData, sphereOf } from "@cnx/state";
import type { Camera } from "@cnx/state";
import type { SpaceData } from "../projection/data";
import { probeLines, probeSpace } from "../projection/trajectoryspace";

/** The ramp every continuous colouring uses. */
export const RAMP = "viridis";

/** One panel as drawn: what it is called, what colours it, and the values behind the colours. */
export interface Drawn {
  facet?: { key: string; visible: number };
  id: string;
  label: string;
  genes: string[];
  rect: PanelSpec["rect"];
  coloring: Coloring;
  range: [number, number];
  values: Float32Array | null;
  order: Uint32Array | null;
}

/** A column of expression the card and the table show: the value of every cell, as the picture has it. */
export interface ExprColumn {
  /** The name of the column in the table and on the card. */
  name: string;
  /** What the chart panel of the column is called. */
  label: string;
  /** The genes it is the mean of (one for a gene on its own). */
  genes: string[];
  values: Float32Array;
  /** The colour of a channel in RGB mode. */
  color: string | null;
}

/** `wanted` made into names that are not in `taken` and differ from each other: a repeat gets a suffix (EXP-024). */
export function uniqueNames(wanted: readonly string[], taken: ReadonlySet<string>): string[] {
  const used = new Set(taken);
  return wanted.map((w) => {
    let name = w;
    for (let i = 1; used.has(name); i++) name = i === 1 ? `${w} (expression)` : `${w} (expression ${i})`;
    used.add(name);
    return name;
  });
}

/** The colour (`#rrggbb`) each panel draws for these rows. */
export function colorOfRows(panel: Drawn | undefined, rows: readonly number[], none: string): string[] {
  if (panel === undefined) return [];
  const c = panel.coloring;
  if (c.kind === "none") return rows.map(() => none);
  if (c.kind === "num") return rows.map((i) => rampColor(c.ramp, c.values[i] as number, c.min, c.max));
  if (c.kind === "rgb") {
    return rows.map((i) => {
      const hex = (k: 0 | 1 | 2): string => Math.round(Math.min(1, Math.max(0, (c.values[k][i] as number) / Math.max(c.max[k], 1e-30))) * 255).toString(16).padStart(2, "0");
      return `#${hex(0)}${hex(1)}${hex(2)}`;
    });
  }
  return [];
}

export interface PanelFacts {
  space: SpaceData | null;
  spaceId: string;
  camera: Camera | null;
  status: "loading" | "ready" | "error";
  n: number;
  shown: number;
  selected: number;
  drawCount: number;
}

/** The panels as the probe reports them. */
export function probePanelsOf(rows: readonly Drawn[], f: PanelFacts): ProbePanel[] {
  const sp = f.space;
  const cam = f.camera;
  return rows.map((r, index) => {
    let camera: ProbePanel["camera"] = { x0: 0, x1: 0, y0: 0, y1: 0 };
    const size = { width: r.rect.width, height: r.rect.height };
    if (sp !== null && cam !== null && cam.kind === "2d") {
      const a = panelToData(cam, sp.bounds, size, false, 0, size.height);
      const b = panelToData(cam, sp.bounds, size, false, size.width, 0);
      camera = { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) };
    } else if (sp !== null && sp.z !== null && cam !== null && cam.kind === "3d") {
      const sph = sphereOf(sp.xy, sp.z);
      camera = { x0: sph.center[0] - sph.radius, x1: sph.center[0] + sph.radius, y0: sph.center[1] - sph.radius, y1: sph.center[1] + sph.radius, rot: [cam.yaw, cam.pitch] };
    }
    const kind = r.coloring.kind === "num" ? "gene" : r.coloring.kind === "rgb" ? "rgb" : "none";
    const ready = f.status === "ready";
    const empty = ready && f.shown === 0;
    return {
      index,
      id: r.id,
      space: probeSpace(f.space, f.spaceId),
      loaded: ready,
      state: f.status === "error" ? "error" : empty ? "empty" : ready ? "ready" : "loading",
      ...(empty ? { reason: "No cells match these filters" } : {}),
      ...probeLines(sp),
      nPoints: f.n,
      nVisible: r.facet?.visible ?? f.shown,
      nSelected: f.selected,
      drawCount: f.drawCount,
      colorBy: kind === "none" ? { kind } : { kind, genes: r.genes },
      ...(r.label === "" ? {} : { label: r.label }),
      ...(r.coloring.kind === "none" ? {} : { color: { ramp: r.coloring.kind === "num" ? RAMP : "rgb", range: r.range } }),
      camera,
    } satisfies ProbePanel;
  });
}
