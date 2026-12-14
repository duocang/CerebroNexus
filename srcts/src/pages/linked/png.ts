// "Download PNG" of the Linked views page: the canvas as it is, with every panel, as a file (LV-14).
import { composeImage, pngOf } from "@cnx/render";
import { exportStyle } from "../projection/exportpng";

const stamp = (d: Date): string => d.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

/** Draws the panels again so that the picture is current (after `settle`, when given), and hands the file to the browser. Returns the name and the size of the file. */
export async function downloadPng(
  canvas: HTMLCanvasElement,
  flush: () => void,
  scale: number,
  settle?: () => Promise<unknown>,
  prefix = "linked-views",
): Promise<{ file: string; width: number; height: number }> {
  // a page with tiled pictures waits for the tiles its panels need before the canvas is taken (VIV-907)
  if (settle !== undefined) await settle();
  flush();
  const picture = composeImage(canvas, { legend: null, note: null, style: exportStyle(), scale });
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
