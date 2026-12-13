// From the chunks of a tile response to pixels (docs/rebuild/tile-service.md,
// section 4): one decoded tile for each requested channel, the strips of a
// virtual tile decoded one by one and put one under the next.
import { StoreError } from "./types";
import { inflateZlib, lzwDecode, packbitsDecode, sampleSize, toSamples, undoPredictor } from "./tile-codecs";
import { samplesOfRgba } from "./tile-jpeg";
import type { JpegDecoder } from "./tile-jpeg";
import type { J2kDecoder } from "./tile-j2k";
import type { DecodedTile, SampleArray, TileAnswer, TileSpec } from "./tile-types";

export interface TileDecoders {
  jpeg: JpegDecoder;
  j2k: J2kDecoder;
}

/** The pixels of the channels of a response. */
export async function decodeTile(
  chunks: readonly (Uint8Array | null)[],
  spec: TileSpec,
  decoders: TileDecoders,
): Promise<TileAnswer> {
  const strips = Math.max(1, spec.strips);
  if (chunks.length === 0 || chunks.length % strips !== 0) {
    throw new StoreError(`a tile response has ${chunks.length} chunks, not a multiple of the ${strips} strips of a tile`);
  }
  const out: TileAnswer = [];
  for (let c = 0; c < chunks.length; c += strips) {
    out.push(await decodeChannel(chunks.slice(c, c + strips), spec, decoders));
  }
  return out;
}

async function decodeChannel(
  strips: readonly (Uint8Array | null)[],
  spec: TileSpec,
  decoders: TileDecoders,
): Promise<DecodedTile | null> {
  if (strips.every((s) => s === null)) return null;
  if (strips.length === 1 && spec.strips <= 1) {
    return decodePiece(strips[0] as Uint8Array, spec.tileWidth, spec.tileHeight, spec, decoders);
  }
  const rowsOf = (k: number): number =>
    Math.max(0, Math.min(spec.stripHeight, spec.levelHeight - (spec.row * spec.strips + k) * spec.stripHeight));
  const pieces: (DecodedTile | null)[] = [];
  for (let k = 0; k < strips.length; k++) {
    const bytes = strips[k] ?? null;
    const rows = rowsOf(k);
    pieces.push(bytes === null || rows === 0 ? null : await decodePiece(bytes, spec.levelWidth, rows, spec, decoders));
  }
  const first = pieces.find((p) => p !== null) as DecodedTile;
  const width = first.width;
  let height = 0;
  for (let k = 0; k < pieces.length; k++) height += pieces[k]?.height ?? rowsOf(k);
  const stride = width * spec.samples;
  const data = new (first.data.constructor as new (n: number) => SampleArray)(stride * height);
  let at = 0;
  for (let k = 0; k < pieces.length; k++) {
    const p = pieces[k] ?? null;
    if (p !== null) data.set(p.data.subarray(0, Math.min(p.data.length, stride * p.height)), at * stride);
    at += p?.height ?? rowsOf(k);
  }
  return { width, height, samples: spec.samples, data };
}

/** One tile or one strip: `width` columns and `rows` rows are what it should hold. */
async function decodePiece(
  bytes: Uint8Array,
  width: number,
  rows: number,
  spec: TileSpec,
  decoders: TileDecoders,
): Promise<DecodedTile> {
  const samples = spec.samples;
  if (spec.compression === 7) {
    const picture = await decoders.jpeg(bytes);
    return { width: picture.width, height: picture.height, samples, data: samplesOfRgba(picture, samples) };
  }
  if (spec.compression === 34712) {
    const plane = await decoders.j2k(bytes);
    let data: SampleArray = plane.data;
    if (spec.dtype === "u16" && data instanceof Uint8Array) data = Uint16Array.from(data);
    if (spec.dtype === "u8" && !(data instanceof Uint8Array)) {
      throw new StoreError("A JPEG 2000 tile has 16-bit samples but the picture says 8-bit.");
    }
    return { width: plane.width, height: plane.height, samples, data };
  }
  const size = sampleSize(spec.dtype);
  const wanted = width * rows * samples * size;
  let raw: Uint8Array;
  switch (spec.compression) {
    case 1:
      raw = bytes.subarray(0, wanted);
      break;
    case 5:
      raw = lzwDecode(bytes, wanted);
      break;
    case 8:
    case 32946:
      raw = await inflateZlib(bytes, wanted);
      break;
    case 32773:
      raw = packbitsDecode(bytes, wanted);
      break;
    default:
      throw new StoreError(`TIFF compression ${spec.compression} is not one the Viewer can decode.`);
  }
  const data = toSamples(raw, spec.dtype, spec.byteOrder === "little");
  if (spec.predictor === 2) undoPredictor(data, width, samples);
  const height = Math.min(rows, Math.floor(data.length / (width * samples)));
  return { width, height, samples, data: height === rows ? data : data.subarray(0, height * width * samples) };
}
