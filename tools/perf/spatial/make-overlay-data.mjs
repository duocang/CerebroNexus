// A copy of a .cnx data set that has cell boundaries and molecule points on one section, made up for measuring what
// they cost (FP-02): none of the large demo data sets carries them. The outlines are regular polygons round each cell
// of the section, the molecules random points of random genes, both in the packed layout of spec 4.8. The copy shares
// the big folders of the source (`expr`, the pictures) through junctions, so it is small and quick to make.
//
//   node tools/perf/spatial/make-overlay-data.mjs <source.cnx> <target.cnx> [--section <id>] [--vertices 6] [--molecules 200000] [--genes 60]
//
// With no `--section` the section with the most cells is taken. The numbers of what was written are printed as JSON.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const args = process.argv.slice(2);
const [source, target] = args;
if (source === undefined || target === undefined) throw new Error("usage: make-overlay-data.mjs <source.cnx> <target.cnx> [--section id] [--vertices n] [--molecules n] [--genes n]");
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const vertices = Number(opt("vertices", 6));
const molecules = Number(opt("molecules", 200_000));
const genes = Number(opt("genes", 60));

// a small deterministic generator, so that two runs make the same files
let seed = 12345;
const random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

const md5 = (buf) => `md5:${createHash("md5").update(buf).digest("hex")}`;
const packed = (parts) => {
  const bytes = parts.map((p) => Buffer.from(p.array.buffer, p.array.byteOffset, p.array.byteLength));
  return { data: Buffer.concat(bytes), parts: parts.map((p) => ({ name: p.name, dtype: p.dtype, n: p.array.length })) };
};

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
// the big folders are junctions to the source, the rest is copied
for (const name of readdirSync(source)) {
  const from = path.join(source, name);
  const to = path.join(target, name);
  if (name === "expr" || name === "cells") symlinkSync(path.resolve(from), to, "junction");
  else if (name === "spatial") {
    mkdirSync(to);
    for (const sec of readdirSync(from)) {
      mkdirSync(path.join(to, sec));
      for (const f of readdirSync(path.join(from, sec))) {
        const a = path.join(from, sec, f);
        if (statSync(a).isDirectory()) symlinkSync(path.resolve(a), path.join(to, sec, f), "junction");
        else cpSync(a, path.join(to, sec, f));
      }
    }
  } else cpSync(from, to, { recursive: true });
}

const manifest = JSON.parse(readFileSync(path.join(target, "manifest.json"), "utf8"));
const sections = manifest.spatial.sections;
const want = opt("section", null);
const section = want === null ? [...sections].sort((a, b) => b.n - a.n)[0] : sections.find((s) => s.id === want);
if (section === undefined) throw new Error("no such section");
const dir = path.join(target, "spatial", section.id);
const raw = readFileSync(path.join(dir, "xy.f32"));
const xy = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
const rows = new Uint32Array(readFileSync(path.join(dir, "rows.u32")).buffer.slice(0));
const n = rows.length;
const [[x0, x1], [y0, y1]] = section.bounds;

// outlines: a regular polygon of `vertices` corners round each cell, about as wide as the spacing of the cells
const radius = 0.45 * Math.sqrt(((x1 - x0) * (y1 - y0)) / n);
const cell = new Uint32Array(n);
const start = new Uint32Array(n + 1);
const poly = new Float32Array(n * vertices * 2);
for (let i = 0; i < n; i++) {
  cell[i] = rows[i];
  start[i] = i * vertices;
  for (let k = 0; k < vertices; k++) {
    const a = (2 * Math.PI * k) / vertices;
    poly[(i * vertices + k) * 2] = xy[i * 2] + radius * Math.cos(a);
    poly[(i * vertices + k) * 2 + 1] = xy[i * 2 + 1] + radius * Math.sin(a);
  }
}
start[n] = n * vertices;
const b = packed([
  { name: "cell", dtype: "u32", array: cell },
  { name: "start", dtype: "u32", array: start },
  { name: "xy", dtype: "f32", array: poly },
]);
writeFileSync(path.join(dir, "bounds.bin"), b.data);
section.boundaries = { res: { path: `spatial/${section.id}/bounds.bin`, dtype: "packed", parts: b.parts, bytes: b.data.length, hash: md5(b.data), codec: "none" }, n_polygons: n, n_vertices: n * vertices };

// molecules: points of `genes` genes, the points of a gene together, in the order of the genes
const per = Math.floor(molecules / genes);
const total = per * genes;
const gene = new Uint32Array(total);
const mstart = new Uint32Array(genes + 1);
const mxy = new Float32Array(total * 2);
for (let g = 0; g < genes; g++) {
  mstart[g] = g * per;
  for (let k = 0; k < per; k++) {
    gene[g * per + k] = g;
    mxy[(g * per + k) * 2] = x0 + random() * (x1 - x0);
    mxy[(g * per + k) * 2 + 1] = y0 + random() * (y1 - y0);
  }
}
mstart[genes] = total;
const m = packed([
  { name: "gene", dtype: "u32", array: gene },
  { name: "start", dtype: "u32", array: mstart },
  { name: "xy", dtype: "f32", array: mxy },
]);
writeFileSync(path.join(dir, "mol.bin"), m.data);
const dictionary = gzipSync(Buffer.from(Array.from({ length: genes }, (_, g) => `M${String(g + 1).padStart(4, "0")}`).join("\n") + "\n"));
writeFileSync(path.join(dir, "mol.genes.txt.gz"), dictionary);
section.molecules = {
  res: { path: `spatial/${section.id}/mol.bin`, dtype: "packed", parts: m.parts, bytes: m.data.length, hash: md5(m.data), codec: "none" },
  genes: { path: `spatial/${section.id}/mol.genes.txt.gz`, dtype: "text", bytes: dictionary.length, hash: md5(dictionary), codec: "gzip" },
  n: total,
  total_count: total * 5,
  truncated: true,
};
writeFileSync(path.join(target, "manifest.json"), JSON.stringify(manifest));
if (!existsSync(path.join(target, "manifest.json"))) throw new Error("not written");
console.log(JSON.stringify({ target, section: section.id, cells: n, polygons: n, vertices: n * vertices, molecules: total, genes }));
