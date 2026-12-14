import type { ColorBy } from "@cnx/state";
import type { SectionGenes } from "./genes";
import type { PanelDef } from "./views";

export function colorFor(g: SectionGenes, lastColumn: string | null, def: PanelDef | undefined): ColorBy {
  const expr = g.firstSpace;
  if (g.mode.value === "gene" && g.gene.value !== null) return { kind: "gene", gene: g.gene.value, expr };
  const c = g.channels.value;
  if (g.mode.value === "rgb" && def?.channel != null && c[def.channel] !== null) return { kind: "gene", gene: c[def.channel] as string, expr };
  if (g.mode.value === "rgb" && c[0] !== null && c[1] !== null && c[2] !== null) return { kind: "rgb", genes: [c[0], c[1], c[2]], expr };
  if (g.mode.value === "groups" && lastColumn !== null) return { kind: "meta", column: lastColumn };
  return { kind: "none" };
}

/** The panel with the colouring `by`, the same panel when it already has it. */
export function setColored<T extends { colorBy: ColorBy }>(panel: T, by: ColorBy): T {
  return JSON.stringify(panel.colorBy) === JSON.stringify(by) ? panel : { ...panel, colorBy: by };
}
