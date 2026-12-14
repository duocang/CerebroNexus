// "Download PNG" of the Linked views page: the canvas as it is, with every panel, as a file (LV-14).
import { legendCounts } from "@cnx/derive";
import type { LinkedSession } from "./session";
import type { PanelRef } from "./space";
import { samePanel } from "./space";
import { composeImage, cropImage, pngOf } from "@cnx/render";
import { exportStyle } from "../projection/exportpng";

/** The page legend pools cells across panels. A crop must count only that panel. */
export function exportLegend(session: LinkedSession, panel?: PanelRef) {
  const name = session.categoryColumn();
  if (name === null) return null;
  const items = [...session.legend.value];
  const sp = panel && session.spaceOf(panel);
  const group = session.group(name);
  if (!panel || !sp || !group || !session.drawn) return { title: name, items };
  const mask = new Uint8Array(session.n);
  const levels = session.split.group.value?.column.codes;
  for (const row of sp.data.rows) {
    if (panel.level === undefined || levels?.[row] === panel.level) mask[row] = session.drawn.shown[row]!;
  }
  const counts = legendCounts(group.column, mask);
  return { title: name, items: items.map((item, i) => ({ ...item, count: counts[i]! })) };
}

const stamp = (d: Date): string => d.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

/** Draws the panels again so that the picture is current (after `settle`, when given), and hands the file to the browser. Returns the name and the size of the file. */
export async function downloadPng(
  canvas: HTMLCanvasElement,
  flush: () => void,
  scale: number,
  settle?: () => Promise<unknown>,
  prefix = "linked-views",
  session?: LinkedSession,
  panel?: PanelRef,
): Promise<{ file: string; width: number; height: number }> {
  // a page with tiled pictures waits for the tiles its panels need before the canvas is taken (VIV-907)
  if (settle !== undefined) await settle();
  flush();
  const rect = panel && session?.boxOf(panel)?.rect;
  if (panel && !rect) throw new Error("The selected panel is no longer visible.");
  const source = rect ? cropImage(canvas, rect.x * scale, rect.y * scale, rect.width * scale, rect.height * scale) : canvas;
  const legend = session ? exportLegend(session, panel) : null;
  const refs = session?.shownPanels() ?? [];
  const report = session?.report().panels();
  const notes: { text: string; x: number; y: number; width: number }[] = [];
  const keys = [];
  if (session) {
    for (const box of session.arranged().boxes) {
      const ref = refs[box.index];
      if (!box.visible || !ref || (panel && !samePanel(ref, panel))) continue;
      const label = session.titleOf(ref);
      const c = report?.[box.index]?.camera;
      if (c && !box.thumb) notes.push({
        text: `x ${c.x0.toFixed(2)}…${c.x1.toFixed(2)}, y ${c.y0.toFixed(2)}…${c.y1.toFixed(2)}`,
        x: box.rect.x - (rect?.x ?? 0), y: box.rect.y + box.rect.height - (rect?.y ?? 0), width: box.rect.width,
      });
      keys.push({ label, x: box.rect.x - (rect?.x ?? 0), y: box.rect.y - (rect?.y ?? 0), scale: null });
    }
  }
  const labels = notes.map(({ text, x, y, width }) => ({
    text, x: x + width / 2, y: y - 12, size: Math.min(12, Math.max(1, width - 16) / (text.length * 0.65)),
  }));
  const picture = composeImage(source, { legend, keys, labels, note: null, style: exportStyle(), scale });
  const blob = await pngOf(picture);
  const file = `${prefix}-${stamp(new Date())}.png`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { file, width: picture.width, height: picture.height };
}
