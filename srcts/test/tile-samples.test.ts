// VIV-11: the bodies of the tile route that R made (tests/protocol-samples/tile/,
// written by make-tile-samples.R; the R test asks the route again and compares)
// are read here the way R reads them: the same chunks, the same bytes, the same
// samples.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { decodeTile } from "../src/store/tile-decode";
import { parseTileResponse } from "@cnx/store";
import { specOf } from "./helpers/tile-encoders";

const DIR = path.resolve(import.meta.dirname, "..", "..", "tests", "protocol-samples", "tile");

interface Sample {
  name: string;
  query: string;
  body: string;
  tile_w: number;
  tile_h: number;
  strips: number;
  chunk_bytes: number[];
  chunk_md5: (string | null)[];
  values: (number[] | null)[];
}

const LIST = path.join(DIR, "samples.json");
const samples = JSON.parse(readFileSync(LIST, "utf8")).cases as Sample[];
const noDecoder = () => Promise.reject(new Error("no decoder is needed for stored samples"));

describe("the samples of the tile protocol", () => {
  it("are there", () => {
    expect(samples.length).toBeGreaterThanOrEqual(5);
  });

  for (const sample of samples) {
    it(`${sample.name}: the chunks, their bytes and their samples are what R says`, async () => {
      const body = new Uint8Array(readFileSync(path.join(DIR, sample.body)));
      const chunks = parseTileResponse(body);
      expect(chunks.map((c) => (c === null ? 0 : c.byteLength))).toEqual(sample.chunk_bytes);
      chunks.forEach((chunk, i) => {
        if (chunk === null) {
          expect(sample.chunk_md5[i]).toBeNull();
          expect(sample.values[i]).toBeNull();
          return;
        }
        expect(createHash("md5").update(chunk).digest("hex")).toBe(sample.chunk_md5[i]);
        const copy = chunk.slice();
        expect(Array.from(new Uint16Array(copy.buffer, 0, copy.byteLength / 2))).toEqual(sample.values[i]);
      });

      // decoded: one tile per channel, the strips of a virtual tile joined
      const query = new URLSearchParams(sample.query);
      const row = Number(query.get("y"));
      const spec = specOf({
        strips: sample.strips,
        stripHeight: sample.strips > 1 ? 16 : sample.tile_h,
        tileWidth: sample.tile_w,
        tileHeight: sample.tile_h,
        levelWidth: sample.strips > 1 ? sample.tile_w : 40,
        levelHeight: sample.strips > 1 ? (query.get("l") === "0" ? 70 : 35) : 30,
        row,
      });
      const perChannel = chunks.length / sample.strips;
      for (let c = 0; c < perChannel; c++) {
        const mine = chunks.slice(c * sample.strips, (c + 1) * sample.strips);
        const [tile] = await decodeTile(mine, spec, { jpeg: noDecoder, j2k: noDecoder });
        const stored = sample.values.slice(c * sample.strips, (c + 1) * sample.strips).flatMap((v) => v ?? []);
        expect(tile).not.toBeNull();
        expect(tile?.width).toBe(sample.tile_w);
        expect(Array.from(tile?.data.subarray(0, stored.length) ?? [])).toEqual(stored);
      }
    });
  }
});
