// "PNG" on a panel of the Spatial page (SPT-018): that one panel as it is on the screen, with the legend, the names of
// the groups and a note of what it shows, as a file.
import type { ProbePngExport } from "@cnx/bridge";
import { composeImage, cropImage, pngOf } from "@cnx/render";
import type { ExportLabel } from "@cnx/render";
import { RAMPS } from "@cnx/render";
import { RAMP } from "./genes";
import { exportStyle } from "../projection/exportpng";
import type { SpatialSession } from "./session";
import { viewOfPanel } from "./views";

const stamp = (d: Date): string => d.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

/** What the picture of a panel says: the title of the legend, the legend, the names on the points and a note. */
export function panelContent(session: SpatialSession, key: string): { title: string; legend: ProbePngExport["legend"]; labels: ExportLabel[]; note: string | null; name: string } {
  const by = session.state.value.panels[0]?.colorBy;
  const group = by !== undefined && by.kind === "meta" ? session.groupData.get(by.column) : undefined;
  const title = by === undefined ? "" : by.kind === "meta" ? by.column : by.kind === "gene" ? by.gene : by.kind === "rgb" ? by.genes.join(" / ") : "";
  const items = by !== undefined && by.kind === "meta" ? session.legend.value.map((i) => ({ label: i.label, color: i.color, count: i.count, hidden: i.hidden })) : [];
  const sec = session.section(key);
  const box = session.pointer.panelBox(key);
  const cam = session.state.value.panels[session.index(key)]?.camera;
  const hidden = group === undefined ? [] : (session.state.value.hidden[group.name] ?? []);
  const labels =
    sec !== undefined && box !== null && cam !== undefined && cam.kind === "2d" && session.chosen.value.length === 1
      ? session.decor.labelsFor(sec, group, cam, { width: box.width, height: box.height }, hidden).map((l) => ({ text: l.text, x: l.x, y: l.y, size: session.decor.labelSize.value }))
      : [];
  const label = session.defOf(key)?.label ?? null;
  const name = label ?? sec?.name ?? viewOfPanel(key);
  return { title, legend: items.length === 0 ? null : { title, items }, labels, note: label, name };
}

/**
 * Saves the picture of one panel: the canvas is drawn again so it is current, the panel is cut out of it and written on.
 * `settle` is what a page with tiled pictures gives (`settleTiles` over its tile sources): the picture is taken after it.
 */
export async function downloadPanelPng(session: SpatialSession, key: string, canvas: HTMLCanvasElement, flush: () => void, scale: number, settle?: () => Promise<unknown>): Promise<void> {
  const box = session.pointer.panelBox(key);
  if (box === null) return;
  if (settle !== undefined) await settle();
  flush();
  const content = panelContent(session, key);
  const part = cropImage(canvas, box.x * scale, box.y * scale, box.width * scale, box.height * scale);
  const bar = session.genes.bar.value;
  const keys = bar === null ? [] : [{ x: 0, y: 0, label: bar.label, scale: { min: "0", max: String(Number(bar.max.toPrecision(4))), ramp: RAMPS[RAMP] } }];
  const picture = composeImage(part, { keys, legend: content.legend, labels: content.labels, note: content.note, style: exportStyle(), scale });
  const blob = await pngOf(picture);
  const file = `spatial-${content.name.replace(/[^\w.-]+/g, "_")}-${stamp(new Date())}.png`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  session.lastExport.value = { kind: "png", file, width: picture.width, height: picture.height, keys: keys.map((k) => ({ label: k.label, min: k.scale.min, max: k.scale.max })), legend: content.legend, note: content.note, labels: content.labels.map((l) => l.text) };
}
