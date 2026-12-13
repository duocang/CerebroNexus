// JPEG 2000 tiles (TIFF compression 34712, Xenium's morphology images): no
// browser decodes 16-bit JPEG 2000, so OpenJPEG built to WebAssembly does, in
// the store's workers. Neither the script nor the module is loaded until a
// worker meets a JPEG 2000 tile, so a picture without any never downloads them.
import { StoreError } from "./types";
import type { J2kSource } from "./tile-types";

/** The grey plane one JPEG 2000 tile decodes to. */
export interface J2kPlane {
  width: number;
  height: number;
  data: Uint8Array | Uint16Array;
}

interface OpenJpegModule {
  J2KDecoder: new () => {
    getEncodedBuffer(length: number): Uint8Array;
    decode(): void;
    getFrameInfo(): { width: number; height: number; componentCount: number; bitsPerSample?: number };
    getDecodedBuffer(): Uint8Array;
    delete(): void;
  };
}

type Factory = (options: { wasmBinary: Uint8Array; print: () => void; printErr: () => void }) => Promise<OpenJpegModule>;

export type J2kDecoder = (bytes: Uint8Array) => Promise<J2kPlane>;

/** A decoder that loads OpenJPEG from `source` the first time it is used. */
export function createJ2kDecoder(source: J2kSource): J2kDecoder {
  let ready: Promise<OpenJpegModule> | null = null;
  const start = async (): Promise<OpenJpegModule> => {
    try {
      const [script, wasm] = await Promise.all([source.script(), source.wasm()]);
      // The script is Emscripten's: it defines `OpenJPEGWASM`. `process` is
      // hidden from it so that it does not take a worker thread of node for a
      // place to read files from.
      const make = new Function("process", `${script}\n;return OpenJPEGWASM;`) as (p: undefined) => Factory;
      return await make(undefined)({ wasmBinary: new Uint8Array(wasm), print: () => undefined, printErr: () => undefined });
    } catch (e) {
      ready = null; // the next tile tries again
      throw new StoreError(`The JPEG 2000 decoder did not start: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  return async (bytes) => {
    ready ??= start();
    const module = await ready;
    const decoder = new module.J2KDecoder();
    try {
      decoder.getEncodedBuffer(bytes.byteLength).set(bytes);
      decoder.decode();
      const frame = decoder.getFrameInfo();
      if (frame.componentCount === 0 || frame.width === 0 || frame.height === 0) {
        throw new Error("the stream holds no picture");
      }
      if (frame.componentCount !== 1) {
        throw new StoreError(`A JPEG 2000 tile has ${frame.componentCount} components; one grey plane is supported.`);
      }
      const copy = decoder.getDecodedBuffer().slice();
      const count = frame.width * frame.height;
      const wide = frame.bitsPerSample !== undefined ? frame.bitsPerSample > 8 : copy.byteLength >= count * 2;
      return {
        width: frame.width,
        height: frame.height,
        data: wide ? new Uint16Array(copy.buffer, 0, count) : new Uint8Array(copy.buffer, 0, count),
      };
    } catch (e) {
      if (e instanceof StoreError) throw e;
      throw new StoreError(`a JPEG 2000 tile is damaged: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      decoder.delete();
    }
  };
}
