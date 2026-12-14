// "Download PNG" of the Motif Network (the Share button of the old page): the network as it is on the screen, with its
// legend, as a file.
import { composeImage, pngOf } from "@cnx/render";
import { exportStyle, saveBlob, stamp } from "../projection/exportpng";
import type { NetworkSession } from "./session";

/** Draws the network again so that the picture is current, puts the legend on it and hands the file to the browser. */
export async function downloadNetworkPng(session: NetworkSession, canvas: HTMLCanvasElement, flush: () => void, scale: number): Promise<string> {
  flush();
  const items = session.legend.value.map((i) => ({ label: i.label, color: i.color, count: i.count, hidden: i.hidden }));
  const title = session.legendTitle.value ?? "";
  const picture = composeImage(canvas, { legend: items.length === 0 ? null : { title, items }, note: null, style: exportStyle(), scale });
  const blob = await pngOf(picture);
  const file = `hla-motif-network-${stamp(new Date())}.png`;
  saveBlob(blob, file);
  return file;
}
