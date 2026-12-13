// JPEG tiles (TIFF compression 7, 8-bit): the browser's own decoder, in the
// worker. The pixels are read back with WebCodecs (`VideoFrame.copyTo`), which
// needs no canvas; a browser without it cannot read JPEG tiles, and says so.
import { StoreError } from "./types";

/** Decoded pixels, 4 bytes each (R, G, B, A). */
export interface Rgba {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export type JpegDecoder = (bytes: Uint8Array) => Promise<Rgba>;

export const decodeJpegWithBrowser: JpegDecoder = async (bytes) => {
  if (typeof createImageBitmap === "undefined" || typeof VideoFrame === "undefined") {
    throw new StoreError("This browser cannot decode JPEG tiles (it has no WebCodecs VideoFrame).");
  }
  let bitmap: ImageBitmap;
  try {
    // no colour conversion: the numbers in the file are the values of the picture
    bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: "image/jpeg" }), {
      colorSpaceConversion: "none",
    });
  } catch (e) {
    throw new StoreError(`a JPEG tile is damaged: ${e instanceof Error ? e.message : String(e)}`);
  }
  const frame = new VideoFrame(bitmap, { timestamp: 0 });
  try {
    const rgba = new Uint8Array(bitmap.width * bitmap.height * 4);
    await frame.copyTo(rgba, { format: "RGBA" });
    return { width: bitmap.width, height: bitmap.height, rgba };
  } finally {
    frame.close();
    bitmap.close();
  }
};

/** `samples` interleaved 8-bit samples of an RGBA picture: 1 takes the first, 3 drops alpha. */
export function samplesOfRgba(p: Rgba, samples: 1 | 3 | 4): Uint8Array {
  const n = p.width * p.height;
  if (samples === 4) return p.rgba;
  const out = new Uint8Array(n * samples);
  if (samples === 1) {
    for (let i = 0; i < n; i++) out[i] = p.rgba[4 * i] as number;
  } else {
    for (let i = 0; i < n; i++) {
      out[3 * i] = p.rgba[4 * i] as number;
      out[3 * i + 1] = p.rgba[4 * i + 1] as number;
      out[3 * i + 2] = p.rgba[4 * i + 2] as number;
    }
  }
  return out;
}
