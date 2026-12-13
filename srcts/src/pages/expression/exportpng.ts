// "Download PNG" of the Gene expression page (FP-13): the panels as they are on the screen, each with its
// name and the colour scale of its values, and the extent of the data, as a file. The same drawing as the
// Projection page's (`composeImage`), so the two pictures are made alike.
import type { ProbePngExport } from "@cnx/bridge";
import { composeImage, pngOf, RAMPS } from "@cnx/render";
import type { ExportKey } from "@cnx/render";
import { exportStyle, extentNote, saveBlob, stamp } from "../projection/exportpng";
import { RAMP } from "./drawn";
import type { ExpressionSession } from "./session";

/** NO_GENE as the panel label says it while no gene is chosen. */
const NONE_CHOSEN = "No gene chosen";

const shown = (v: number): string => String(Number(v.toPrecision(4)));

/** What the picture says: for every panel its name and the ends of its scale, and the extent of the axes. */
export function exportContent(session: ExpressionSession): { keys: ExportKey[]; note: string | null; name: string; facts: NonNullable<ProbePngExport["keys"]> } {
  const space = session.currentSpace();
  const rgb = session.rgbOn.value;
  const keys = session.drawn.value.map((p): ExportKey => {
    const label = p.label === "" ? NONE_CHOSEN : p.label;
    // a panel with no gene, and the panels of RGB (their colours are the channels), have no scale to draw
    const scale = p.genes.length > 0 && p.range[1] > 0 && !rgb ? { min: shown(p.range[0]), max: shown(p.range[1]), ramp: RAMPS[RAMP] } : null;
    return { x: p.rect.x, y: p.rect.y, label, scale };
  });
  return {
    keys,
    note: space === null ? null : extentNote(space),
    name: space?.name ?? "expression",
    facts: keys.map((k) => ({ label: k.label, min: k.scale?.min ?? null, max: k.scale?.max ?? null })),
  };
}

/** Saves the picture: draws the canvas again so it is current, writes the names and scales on it and hands the file to the browser. */
export async function downloadExpressionPng(session: ExpressionSession, canvas: HTMLCanvasElement, flush: () => void, scale: number): Promise<void> {
  flush();
  const content = exportContent(session);
  const picture = composeImage(canvas, { legend: null, keys: content.keys, note: content.note, style: exportStyle(), scale });
  const blob = await pngOf(picture);
  const file = `gene-expression-${content.name.replace(/[^\w.-]+/g, "_")}-${stamp(new Date())}.png`;
  saveBlob(blob, file);
  session.tools.lastExport.value = { kind: "png", file, width: picture.width, height: picture.height, legend: null, note: content.note, keys: content.facts };
}
