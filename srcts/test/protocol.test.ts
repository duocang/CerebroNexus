// W-02: every array, text and gene record of the fixed sample (tests/
// protocol-samples/tiny.cnx), decoded here, is what R read out of the same
// files (expected.json).
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  chunkPath,
  decodeJson,
  decodeLines,
  elementSize,
  FORMAT_VERSION,
  gunzip,
  inflate,
  isDtype,
  NA_I32,
  parseManifest,
  ProtocolError,
  readGeneIndex,
  readGeneRecord,
  splitPacked,
  typedArray,
  undelta,
} from "@cnx/protocol";
import type { Manifest, PackedPart } from "@cnx/protocol";

const base = path.resolve(import.meta.dirname, "..", "..", "tests", "protocol-samples");

const bytesOf = async (...rel: string[]): Promise<Uint8Array> =>
  new Uint8Array(await readFile(path.join(base, ...rel)));

interface Expected {
  fingerprint: string;
  arrays: Record<string, { dtype: string; values: (number | null)[] }>;
  packed: Record<string, Record<string, (number | null)[]>>;
  texts: Record<string, string[]>;
  json: Record<string, string>;
  genes: Record<string, Record<string, { rows: number[]; values: number[] }>>;
}

interface Res {
  path: string;
  dtype: string;
  codec: "none" | "gzip";
  parts?: PackedPart[];
}

function resources(node: unknown, out: Res[] = []): Res[] {
  if (Array.isArray(node)) {
    for (const x of node) resources(x, out);
  } else if (node !== null && typeof node === "object") {
    const o = node as Record<string, unknown>;
    if (typeof o["path"] === "string" && typeof o["dtype"] === "string" && typeof o["codec"] === "string") {
      out.push(o as unknown as Res);
    }
    for (const v of Object.values(o)) resources(v, out);
  }
  return out;
}

const manifest: Manifest = parseManifest(await bytesOf("tiny.cnx", "manifest.json"));
const expected = JSON.parse(
  new TextDecoder().decode(await bytesOf("expected.json")),
) as Expected;
const all = resources(manifest);

// the expected value is a double with 15 digits of a 32-bit float; null is a missing f32
function same(dtype: string, got: ArrayLike<number>, want: (number | null)[], what: string): void {
  expect(got.length, `${what}: length`).toBe(want.length);
  for (let i = 0; i < want.length; i++) {
    const w = want[i] as number | null;
    const g = got[i] as number;
    if (dtype === "f32") {
      if (w === null) {
        if (!Number.isNaN(g)) expect.fail(`${what}[${i}]: expected NaN, got ${g}`);
      } else if (g !== Math.fround(w)) {
        expect.fail(`${what}[${i}]: expected ${w}, got ${g}`);
      }
    } else if (g !== w) {
      expect.fail(`${what}[${i}]: expected ${w}, got ${g}`);
    }
  }
}

describe("the sample", () => {
  it("is the version this front end reads", () => {
    expect(manifest.version).toBe(FORMAT_VERSION);
    expect(manifest.n_cells).toBe(300);
    expect(expected.fingerprint).toMatch(/^cnx1-[0-9a-f]{32}$/);
  });

  it("has an expected value for every array, text, JSON and packed resource", () => {
    const want = new Set([
      ...Object.keys(expected.arrays),
      ...Object.keys(expected.packed),
      ...Object.keys(expected.texts),
      ...Object.keys(expected.json),
    ]);
    const have = new Set(
      all
        .filter((r) => isDtype(r.dtype) || ["packed", "text", "json"].includes(r.dtype))
        .map((r) => r.path),
    );
    expect(have).toEqual(want);
  });
});

describe("arrays", () => {
  const arrays = all.filter((r) => isDtype(r.dtype));
  it("decode to the values R wrote, for every dtype in the sample", async () => {
    expect(new Set(arrays.map((r) => r.dtype))).toEqual(new Set(["u8", "u16", "u32", "i32", "f32"]));
    for (const r of arrays) {
      const dtype = r.dtype as "u8" | "u16" | "u32" | "i32" | "f32";
      const bytes = await inflate(await bytesOf("tiny.cnx", r.path), r.codec);
      const a = typedArray(dtype, bytes);
      const want = expected.arrays[r.path];
      expect(want, r.path).toBeDefined();
      same(dtype, a, want!.values, r.path);
    }
  });

  it("holds a missing i32 and a missing f32 as the format says", () => {
    const i32 = [
      ...Object.values(expected.arrays).filter((v) => v.dtype === "i32").map((v) => v.values),
      ...Object.values(expected.packed).flatMap((parts) => Object.values(parts)),
    ];
    const f32 = Object.values(expected.arrays).filter((v) => v.dtype === "f32");
    expect(i32.some((v) => v.includes(NA_I32))).toBe(true);
    expect(f32.some((v) => v.values.includes(null))).toBe(true);
  });

  it("share the buffer when aligned and copy when not", () => {
    const raw = new Uint8Array(16);
    new Float32Array(raw.buffer).set([1, 2, 3, 4]);
    const view = typedArray("f32", raw.subarray(4, 12));
    expect(Array.from(view)).toEqual([2, 3]);
    expect(view.buffer).toBe(raw.buffer);
    const odd = new Uint8Array(13);
    new Uint8Array(odd.buffer, 1, 8).set(new Uint8Array(new Float32Array([5, 6]).buffer));
    const copy = typedArray("f32", odd.subarray(1, 9));
    expect(Array.from(copy)).toEqual([5, 6]);
    expect(copy.buffer).not.toBe(odd.buffer);
  });

  it("refuse a length that is not a whole number of elements", () => {
    expect(() => typedArray("u32", new Uint8Array(5))).toThrow(ProtocolError);
    expect(elementSize("f64")).toBe(8);
    expect(isDtype("png")).toBe(false);
  });
});

describe("packed files", () => {
  it("split into the parts R read, as views", async () => {
    const packed = all.filter((r) => r.dtype === "packed");
    expect(packed.length).toBeGreaterThan(0);
    for (const r of packed) {
      const bytes = await bytesOf("tiny.cnx", r.path);
      const parts = splitPacked(bytes, r.parts!);
      const want = expected.packed[r.path]!;
      expect(Object.keys(parts)).toEqual(Object.keys(want));
      for (const p of r.parts!) {
        same(p.dtype, parts[p.name]!, want[p.name]!, `${r.path}:${p.name}`);
        expect(parts[p.name]!.buffer).toBe(bytes.buffer);
      }
    }
  });

  it("are refused when the parts do not fill the file", () => {
    const parts: PackedPart[] = [{ name: "a", dtype: "u32", n: 3 }];
    expect(() => splitPacked(new Uint8Array(8), parts)).toThrow(/shorter/);
    expect(() => splitPacked(new Uint8Array(16), parts)).toThrow(/more than/);
  });
});

describe("text and JSON", () => {
  it("every text resource gives its lines", async () => {
    for (const r of all.filter((x) => x.dtype === "text")) {
      const lines = decodeLines(await inflate(await bytesOf("tiny.cnx", r.path), r.codec));
      expect(lines, r.path).toEqual(expected.texts[r.path]);
    }
  });

  it("every JSON resource parses to what its text says", async () => {
    for (const r of all.filter((x) => x.dtype === "json")) {
      const bytes = await inflate(await bytesOf("tiny.cnx", r.path), r.codec);
      expect(decodeJson(bytes), r.path).toEqual(JSON.parse(expected.json[r.path]!));
    }
  });

  it("line splitting", () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    expect(decodeLines(enc(""))).toEqual([]);
    expect(decodeLines(enc("a\nb\n"))).toEqual(["a", "b"]);
    expect(decodeLines(enc("a\n\nb"))).toEqual(["a", "", "b"]);
    expect(decodeLines(enc("Zürich\n细胞\n"))).toEqual(["Zürich", "细胞"]);
  });
});

describe("gzip", () => {
  it("refuses bytes that are not gzip", async () => {
    await expect(gunzip(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow(ProtocolError);
  });
  it("leaves a resource without a codec as it is", async () => {
    const b = new Uint8Array([1, 2, 3]);
    expect(await inflate(b, "none")).toBe(b);
  });
});

describe("expression", () => {
  it("gives every gene of every feature space the rows and values R read", async () => {
    expect(manifest.expression.length).toBeGreaterThan(0);
    for (const e of manifest.expression) {
      const genes = decodeLines(await inflate(await bytesOf("tiny.cnx", e.genes.path), "gzip"));
      expect(genes.length).toBe(e.n_genes);
      const index = readGeneIndex(await bytesOf("tiny.cnx", e.index.path), e.index.parts as PackedPart[]);
      const chunks = new Map<number, Uint8Array>();
      const want = expected.genes[e.id]!;
      for (let g = 0; g < genes.length; g++) {
        const nnz = index.nnz[g]!;
        const rec = want[genes[g]!]!;
        expect(rec, genes[g]).toBeDefined();
        let chunk = chunks.get(index.chunk[g]!);
        if (nnz > 0 && chunk === undefined) {
          const p = chunkPath(e.chunk_path, index.chunk[g]!);
          chunk = await gunzip(await bytesOf("tiny.cnx", p));
          chunks.set(index.chunk[g]!, chunk);
        }
        const got = readGeneRecord(chunk ?? new Uint8Array(0), index.offset[g]!, nnz);
        expect(Array.from(got.rows), `${e.id} ${genes[g]} rows`).toEqual(rec.rows);
        same("f32", got.values, rec.values, `${e.id} ${genes[g]} values`);
        // the index agrees with the record
        expect(nnz).toBe(rec.rows.length);
        const max = Math.max(0, ...got.values);
        if (nnz > 0) expect(index.max[g]).toBe(Math.fround(max));
      }
    }
  });

  it("names a chunk by thousands and by number", () => {
    const t = "expr/000/c/{d}/{n}.bin.gz";
    expect(chunkPath(t, 0)).toBe("expr/000/c/000/000000.bin.gz");
    expect(chunkPath(t, 16)).toBe("expr/000/c/000/000016.bin.gz");
    expect(chunkPath(t, 1234)).toBe("expr/000/c/001/001234.bin.gz");
    expect(chunkPath(t, 1234567)).toBe("expr/000/c/1234/1234567.bin.gz");
  });

  it("a gene without values needs no chunk", () => {
    const r = readGeneRecord(new Uint8Array(0), 0, 0);
    expect(r.rows.length + r.values.length).toBe(0);
  });

  it("a chunk shorter than the index says is refused", () => {
    expect(() => readGeneRecord(new Uint8Array(15), 0, 2)).toThrow(/shorter/);
  });

  it("rows are restored from differences", () => {
    expect(Array.from(undelta(new Uint32Array([3, 1, 1, 5])))).toEqual([3, 4, 5, 10]);
    expect(Array.from(undelta(new Uint32Array([7])))).toEqual([7]);
    expect(Array.from(undelta(new Uint32Array([])))).toEqual([]);
  });
});

describe("manifest", () => {
  const enc = (o: unknown) => new TextEncoder().encode(JSON.stringify(o));
  it("a version other than the one read is refused with the way out", () => {
    expect(() => parseManifest(enc({ format: "cnx", version: 2 }))).toThrow(/export it again/);
  });
  it("something that is not a manifest is refused", () => {
    expect(() => parseManifest(enc({ format: "other", version: 1 }))).toThrow(/not a CNX/);
    expect(() => parseManifest(enc(null))).toThrow(/not a CNX/);
  });
});
