// Whether a picture is dark, from a small copy of it (a 2D canvas is made only in the render module).
/** A picture is dark when its mean brightness, with transparent pixels counted as the white page, is below this. */
const DARK_PICTURE_LUMA = 0.35;

/** Whether a picture is dark (a fluorescence image), from a 16 x 16 copy of it. Unknown (no canvas, a stand-in picture) is not dark. */
export function pictureIsDark(picture: CanvasImageSource): boolean {
  if (typeof document === "undefined") return false;
  try {
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 16;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (g === null) return false;
    g.drawImage(picture, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data;
    let sum = 0;
    for (let k = 0; k < d.length; k += 4) {
      const a = (d[k + 3] as number) / 255;
      sum += (a * (0.2126 * (d[k] as number) + 0.7152 * (d[k + 1] as number) + 0.0722 * (d[k + 2] as number))) / 255 + (1 - a);
    }
    return sum / (d.length / 4) < DARK_PICTURE_LUMA;
  } catch {
    return false;
  }
}
