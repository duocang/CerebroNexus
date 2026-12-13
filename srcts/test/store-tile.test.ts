// VIV-12: the chunks of a tile response become pixels (docs/rebuild/tile-service.md).
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createJ2kDecoder } from "../src/store/tile-j2k";
import { decodeTile } from "../src/store/tile-decode";
import { lzwDecode, packbitsDecode } from "../src/store/tile-codecs";
import { parseTileResponse } from "@cnx/store";
import type { SampleType, TileSpec } from "@cnx/store";
import { compress, lzwEncode, makeSamples, packbitsEncode, responseBody, specOf, storedBytes } from "./helpers/tile-encoders";

const TILES = path.resolve(import.meta.dirname, "fixtures", "tiles");
const J2K = path.resolve(import.meta.dirname, "fixtures", "j2k");
const ASSETS = path.resolve(import.meta.dirname, "..", "assets", "j2k");

const noJpeg = () => Promise.reject(new Error("no JPEG here"));
const noJ2k = () => Promise.reject(new Error("no JPEG 2000 here"));
const decoders = { jpeg: noJpeg, j2k: noJ2k };

describe("the response body", () => {
  it("is split into chunks, a chunk of 0 bytes is null", () => {
    const a = new Uint8Array([1, 2, 3]);
    const b = new Uint8Array([9]);
    const chunks = parseTileResponse(responseBody([a, null, b]));
    expect(chunks.map((c) => (c === null ? null : [...c]))).toEqual([[1, 2, 3], null, [9]]);
  });

  it("refuses a body that does not add up", () => {
    expect(() => parseTileResponse(new Uint8Array([1, 0]))).toThrow(/shorter than its header/);
    expect(() => parseTileResponse(new Uint8Array([2, 0, 0, 0, 1, 0, 0, 0]))).toThrow(/lists 2 chunks/);
    const body = responseBody([new Uint8Array([1, 2, 3])]);
    expect(() => parseTileResponse(body.subarray(0, body.length - 1))).toThrow(/ends before chunk 0/);
    expect(() => parseTileResponse(new Uint8Array([...body, 7]))).toThrow(/after its last chunk/);
  });
});

describe("the codecs", () => {
  it("LZW and PackBits give back the bytes", () => {
    const data = new Uint8Array(20000);
    for (let i = 0; i < data.length; i++) data[i] = (i * 7) % 13 === 0 ? i & 255 : (i >> 5) & 255;
    expect([...lzwDecode(lzwEncode(data), data.length)]).toEqual([...data]);
    expect([...packbitsDecode(packbitsEncode(data), data.length)]).toEqual([...data]);
  });

  it("never write more than they were asked for, whatever the stream says", () => {
    const junk = new Uint8Array(5000);
    for (let i = 0; i < junk.length; i++) junk[i] = (i * 2654435761) >>> 24;
    expect(lzwDecode(junk, 100).length).toBeLessThanOrEqual(100);
    expect(packbitsDecode(new Uint8Array([0x81, 7, 0x81, 7]), 5).length).toBe(5);
    expect(packbitsDecode(new Uint8Array([0x81]), 5).length).toBe(0);
    const big = lzwEncode(new Uint8Array(100000));
    expect(lzwDecode(big, 1000).length).toBe(1000);
  });
});

const TYPES: SampleType[] = ["u8", "i8", "u16", "i16", "u32", "i32", "f32"];

describe("every compression, sample type, byte order and predictor", () => {
  for (const compression of [1, 5, 8, 32946, 32773]) {
    for (const dtype of TYPES) {
      for (const little of [true, false]) {
        for (const predictor of [1, 2] as const) {
          // the predictor works on integers; a float predictor is another thing (refused by the R side)
          if (predictor === 2 && dtype === "f32") continue;
          it(`compression ${compression} ${dtype} ${little ? "little" : "big"} predictor ${predictor}`, async () => {
            const spec = specOf({ dtype, compression, predictor, byteOrder: little ? "little" : "big" });
            const values = makeSamples(dtype, 16 * 16, 3);
            const chunk = compress(storedBytes(values, 16, 1, little, predictor), compression);
            const [tile] = await decodeTile([chunk], spec, decoders);
            expect(tile?.width).toBe(16);
            expect(tile?.height).toBe(16);
            expect(Array.from(tile?.data ?? [])).toEqual(Array.from(values));
          });
        }
      }
    }
  }

  it("an interleaved colour tile has the predictor per sample", async () => {
    const values = makeSamples("u8", 16 * 16 * 3, 5);
    for (const compression of [1, 5, 8, 32773]) {
      const spec = specOf({ dtype: "u8", samples: 3, compression, predictor: 2 });
      const [tile] = await decodeTile([compress(storedBytes(values, 16, 3, true, 2), compression)], spec, decoders);
      expect(tile?.samples).toBe(3);
      expect(Array.from(tile?.data ?? [])).toEqual(Array.from(values));
    }
  });
});

describe("channels and strips", () => {
  it("a chunk of 0 bytes is a tile that is not there, not a tile of zeros", async () => {
    const values = makeSamples("u16", 256, 9);
    const chunk = storedBytes(values, 16, 1, true, 1);
    const answer = await decodeTile([null, chunk, null], specOf(), decoders);
    expect(answer.map((t) => t !== null)).toEqual([false, true, false]);
    expect(Array.from(answer[1]?.data ?? [])).toEqual(Array.from(values));
  });

  it("a tile cut short gives the rows it has", async () => {
    const values = makeSamples("u16", 256, 9);
    const chunk = storedBytes(values, 16, 1, true, 1).subarray(0, 16 * 2 * 5 + 7);
    const [tile] = await decodeTile([chunk], specOf(), decoders);
    expect(tile?.height).toBe(5);
  });

  for (const compression of [1, 5, 8, 32773]) {
    it(`strips of compression ${compression} are put one under the next, missing ones are skipped`, async () => {
      // a level 40 x 30 in strips of 8 rows, 16 to a virtual tile: 4 strips are there (8+8+8+6 rows)
      const spec = specOf({
        compression,
        strips: 16,
        stripHeight: 8,
        tileWidth: 40,
        tileHeight: 128,
        predictor: 2,
      });
      const plane = makeSamples("u16", 40 * 30, 11);
      const chunks = (c: number): (Uint8Array | null)[] => {
        const out: (Uint8Array | null)[] = [];
        for (let k = 0; k < 16; k++) {
          const rows = Math.max(0, Math.min(8, 30 - k * 8));
          if (rows === 0) out.push(null);
          else out.push(compress(storedBytes(plane.subarray(k * 320, k * 320 + rows * 40) as never, 40, 1, true, 2), c));
        }
        return out;
      };
      const [tile] = await decodeTile([...chunks(compression)], spec, decoders);
      expect(tile?.width).toBe(40);
      expect(tile?.height).toBe(30);
      expect(Array.from(tile?.data ?? [])).toEqual(Array.from(plane));
      // two channels
      const both = await decodeTile([...chunks(compression), ...chunks(compression)], spec, decoders);
      expect(both).toHaveLength(2);
      expect(Array.from(both[1]?.data ?? [])).toEqual(Array.from(plane));
    });
  }

  it("an empty strip inside a virtual tile leaves its rows zero", async () => {
    const spec = specOf({ strips: 4, stripHeight: 4, tileWidth: 8, tileHeight: 16, levelWidth: 8, levelHeight: 16 });
    const strip = storedBytes(makeSamples("u16", 32, 2), 8, 1, true, 1);
    const [tile] = await decodeTile([strip, null, strip, strip], spec, decoders);
    expect(tile?.height).toBe(16);
    expect(Array.from(tile?.data.subarray(32, 64) ?? []).every((v) => v === 0)).toBe(true);
    expect(Array.from(tile?.data.subarray(64, 96) ?? [])).toEqual(Array.from(makeSamples("u16", 32, 2)));
  });

  it("refuses a response whose chunks do not match the strips", async () => {
    const spec = specOf({ strips: 4, stripHeight: 4, tileHeight: 16 });
    await expect(decodeTile([new Uint8Array(4), new Uint8Array(4), new Uint8Array(4)], spec, decoders)).rejects.toThrow(
      /not a multiple/,
    );
    await expect(decodeTile([], spec, decoders)).rejects.toThrow(/not a multiple/);
  });

  it("says which compression it cannot read", async () => {
    await expect(decodeTile([new Uint8Array(4)], specOf({ compression: 99 }), decoders)).rejects.toThrow(/compression 99/);
  });

  it("says so when the browser has no Deflate", async () => {
    vi.stubGlobal("DecompressionStream", undefined);
    try {
      await expect(decodeTile([new Uint8Array(4)], specOf({ compression: 8 }), decoders)).rejects.toThrow(
        "This browser cannot decompress Deflate tiles.",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says so when a Deflate tile is damaged", async () => {
    await expect(decodeTile([new Uint8Array([1, 2, 3, 4, 5, 6])], specOf({ compression: 8 }), decoders)).rejects.toThrow(
      /Deflate tile is damaged/,
    );
  });
});

interface Case {
  spec: TileSpec;
  expected: number[][];
}

describe("tiles written by the R test helper (values read back by the R side)", async () => {
  const names = (await readdir(TILES)).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
  expect(names.length).toBeGreaterThan(5);
  for (const name of names) {
    // JPEG is the browser's to decode: store-tile-browser.test.ts
    if (name.includes("jpeg")) continue;
    it(name, async () => {
      const body = new Uint8Array(await readFile(path.join(TILES, `${name}.bin`)));
      const c = JSON.parse(await readFile(path.join(TILES, `${name}.json`), "utf8")) as Case;
      const answer = await decodeTile(parseTileResponse(body), c.spec, decoders);
      expect(answer).toHaveLength(c.expected.length);
      answer.forEach((tile, i) => {
        expect(tile).not.toBeNull();
        expect(Array.from(tile?.data ?? [])).toEqual(c.expected[i]);
      });
    });
  }
});

describe("JPEG 2000 (OpenJPEG, loaded when a tile needs it)", () => {
  const source = () => {
    const loads = { script: 0, wasm: 0 };
    return {
      loads,
      source: {
        script: async () => {
          loads.script++;
          return readFile(path.join(ASSETS, "openjpeg_decode.js"), "utf8");
        },
        wasm: async () => {
          loads.wasm++;
          const b = await readFile(path.join(ASSETS, "openjpeg_decode.wasm"));
          return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
        },
      },
    };
  };

  it("loads nothing before the first tile, and once for all", async () => {
    const s = source();
    const j2k = createJ2kDecoder(s.source);
    expect(s.loads).toEqual({ script: 0, wasm: 0 });
    const tile16 = new Uint8Array(await readFile(path.join(J2K, "j2k-uint16-64.j2k")));
    const spec = specOf({ compression: 34712, tileWidth: 64, tileHeight: 64, levelWidth: 64, levelHeight: 64 });
    const many = await Promise.all(Array.from({ length: 4 }, () => decodeTile([tile16], spec, { jpeg: noJpeg, j2k })));
    expect(s.loads).toEqual({ script: 1, wasm: 1 });
    for (const [tile] of many) {
      expect(tile?.data).toBeInstanceOf(Uint16Array);
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) expect(tile?.data[y * 64 + x]).toBe((x * 997 + y * 313) % 65536);
      }
    }
  });

  it("8-bit tiles stay 8-bit", async () => {
    const j2k = createJ2kDecoder(source().source);
    const tile8 = new Uint8Array(await readFile(path.join(J2K, "j2k-uint8-64.j2k")));
    const spec = specOf({ dtype: "u8", compression: 34712, tileWidth: 64, tileHeight: 64 });
    const [tile] = await decodeTile([tile8], spec, { jpeg: noJpeg, j2k });
    expect(tile?.data).toBeInstanceOf(Uint8Array);
    expect(tile?.data[5 * 64 + 7]).toBe((7 * 3 + 5 * 2) % 256);
  });

  it("a damaged tile fails its own tile, and a missing decoder says so", async () => {
    const j2k = createJ2kDecoder(source().source);
    const spec = specOf({ compression: 34712 });
    await expect(decodeTile([new Uint8Array([1, 2, 3, 4])], spec, { jpeg: noJpeg, j2k })).rejects.toThrow(/damaged/);
    const missing = createJ2kDecoder({ script: () => Promise.reject(new Error("HTTP 404")), wasm: () => Promise.reject(new Error("HTTP 404")) });
    await expect(decodeTile([new Uint8Array([1, 2, 3, 4])], spec, { jpeg: noJpeg, j2k: missing })).rejects.toThrow(
      /JPEG 2000 decoder did not start: HTTP 404/,
    );
  });
});
