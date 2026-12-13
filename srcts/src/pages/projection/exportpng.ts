// "Download PNG" (PRJ-133): the panel as it is on the screen, with its legend and
// the extent of the data, as a file.
import type { ProbePngExport } from "@cnx/bridge";
import { composeImage, pngOf } from "@cnx/render";
import type { ExportStyle } from "@cnx/render";
import type { ProjectionSession } from "./session";

/** The colours and the font of the theme in force, as the stylesheet gives them. */
export function exportStyle(root: Element = document.documentElement): ExportStyle {
  const css = getComputedStyle(root);
  const get = (v: string, fallback: string) => css.getPropertyValue(v).trim() || fallback;
  return {
    background: get("--cnx-color-canvas", "#ffffff"),
    text: get("--cnx-color-text", "#1c1c1e"),
    muted: get("--cnx-color-muted", "#6b6b70"),
    float: get("--cnx-color-float", "rgba(255, 255, 255, 0.9)"),
    border: get("--cnx-color-border", "#e0e0e0"),
    font: get("--cnx-font-family", "-apple-system, BlinkMacSystemFont, \"Segoe UI\", Arial, sans-serif"),
  };
}

export const stamp = (d: Date): string => d.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

/** Hands a file to the browser as a download. */
export function saveBlob(blob: Blob, file: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The note at the bottom left of a picture: the axes and the extent of the data. */
export function extentNote(sp: { axes: readonly string[]; bounds: ReadonlyArray<readonly [number, number]> }): string {
  const range = (axis: string, [lo, hi]: readonly [number, number]) => `${axis} ${Number(lo.toPrecision(4))} to ${Number(hi.toPrecision(4))}`;
  return [range(sp.axes[0] ?? "x", sp.bounds[0] as readonly [number, number]), range(sp.axes[1] ?? "y", sp.bounds[1] as readonly [number, number])].join("   ");
}

/** What the picture says: the legend of the colour column, and the extent of the axes. */
export function exportContent(session: ProjectionSession): { title: string; legend: ProbePngExport["legend"]; note: string | null; name: string } {
  const panel = session.state.value.panels[0];
  const sp = panel === undefined ? undefined : session.spaceOf(panel.space.id);
  const title = panel?.colorBy.kind === "meta" ? panel.colorBy.column : "";
  const items = session.legend.value.map((i) => ({ label: i.label, color: i.color, count: i.count, hidden: i.hidden }));
  const note = sp === undefined ? null : extentNote(sp);
  return { title, legend: items.length === 0 ? null : { title, items }, note, name: sp?.name ?? "projection" };
}

/**
 * Saves the picture of the panel: draws it again so it is current, puts the
 * legend and the note on it, and hands the file to the browser. The picture
 * is as large as the canvas is in device pixels.
 */
export async function downloadPng(session: ProjectionSession, canvas: HTMLCanvasElement, flush: () => void, scale: number): Promise<void> {
  flush();
  const content = exportContent(session);
  const picture = composeImage(canvas, { legend: content.legend, note: content.note, style: exportStyle(), scale });
  const blob = await pngOf(picture);
  const file = `projection-${content.name.replace(/[^\w.-]+/g, "_")}-${stamp(new Date())}.png`;
  saveBlob(blob, file);
  session.lastExport.value = { kind: "png", file, width: picture.width, height: picture.height, legend: content.legend, note: content.note };
}
