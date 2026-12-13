# VIV-12: tile decoding in `store`

What was built, how it was checked, what was decided on the way, and what was not measured.
Timings are "reference": other jobs were running on the machine, and each number is one run.

## What is there

`srcts/src/store/`

- `tile-response.ts`: `parseTileResponse(body)` reads the body of `GET .../tile/...`
  (u32 `n`, `n` byte counts, the chunks). A count of 0 gives `null`. A body shorter than its
  header, a count too large for the body, a chunk past the end, and trailing bytes are errors.
- `tile-codecs.ts`: LZW (TIFF, MSB first, 9 to 12 bit codes with early change), PackBits, Deflate (zlib, through
  `DecompressionStream`), `toSamples` (bytes to a typed array, with the byte swap for big endian
  data), and predictors 1 and 2 (horizontal differencing, per sample type). No decoder writes more
  than the size the tile can have.
- `tile-jpeg.ts`: JPEG through the browser (`createImageBitmap` then `VideoFrame.copyTo`).
- `tile-j2k.ts`: JPEG 2000 through the OpenJPEG WebAssembly decoder, fetched on demand.
- `tile-decode.ts`: `decodeTile(chunks, spec, decoders)`: per channel decode, strips joined into a
  virtual tile, predictor, samples.
- `worker-core.ts`, `types.ts`: a `tile` task `{kind: "tile", url, spec}`; the answer is one
  `DecodedTile | null` per channel, with the data buffers transferred back to the main thread.
  The task key is `tile|<url>`, so two askers of one tile share one download and decode.

`inst/web/dist/j2k/` holds `openjpeg_decode.js`, `openjpeg_decode.wasm`, `LICENSE_OPENJPEG` and a
README, beside `store-worker.js`. They come from `srcts/assets/j2k/` through `scripts/build.mjs`.
No bundle holds the decoder (`build.test.ts` checks it). A section without a JPEG 2000 level never
asks for these files (`store-tile-worker.test.ts` checks the requests). `DESCRIPTION` has the
OpenJPEG copyright entry.

## The `tile` task contract (for render)

`TileSpec` has `dtype`, `samples`, `byteOrder`, `compression`, `predictor`, `strips`,
`stripHeight`, `tileWidth`, `tileHeight`, `levelWidth`, `levelHeight` and `row` (the tile row).
All of it is in the manifest level. The answer is an array with one entry per requested channel:
`{width, height, samples, data}` or `null`. `data` is a `Uint8Array`, `Uint16Array`, ... by `dtype`,
row major, `samples` interleaved values per pixel.

## Readings of `tile-service.md`

The doc is the parent's, so it was not edited. These are the readings that were implemented:

1. The chunks of a response are `channels x strips`, channel outer and strip inner. The chunk count
   must be a multiple of `strips`, else the tile is refused ("tile response ... chunks").
2. For a strip level `tileWidth` is the level width and `tileHeight` is `stripHeight x strips`.
   The rows of strip `k` of tile row `ty` are `min(stripHeight, levelHeight - (ty*strips+k)*stripHeight)`.
   A missing strip (0 bytes) inside a virtual tile is left as zero rows of that height; a channel
   whose every strip is missing is `null`.
3. A tile that is not a strip tile is decoded as `tileWidth x tileHeight` as the spec says; the
   decoder takes the size of the picture it reads (JPEG, JPEG 2000) or cuts the rows to what the
   bytes hold. Cropping an edge tile to the level is left to `render`, which knows the level size.
4. Zarr chunks arrive already decoded (compression 1), so only `toSamples` runs on them.
5. A JPEG chunk is a complete stream, the tables are already spliced in by R; nothing is spliced
   here.
6. `samples` 1 from a JPEG takes the first channel of the decoder's RGBA, 3 drops the alpha, 4
   keeps it.

## Decisions to know about

- **JPEG 2000 runs inside the store pool workers, not in a separate pool of three.** The pool has
  1 to 4 workers (cores minus 1). Each loads the decoder when its first 34712 chunk arrives.
  A separate pool would mean nested workers and one more copy of every tile; the pool is already
  off the main thread and already bounded. On a 4-core machine the count is 3, as in the task.
  If the owner wants a dedicated pool of three, it is a change inside `worker-core.ts` only.
- **JPEG goes through WebCodecs (`VideoFrame`), no canvas** (`getContext(` is for `render` only).
  A browser without `VideoFrame` gets an error that says so; there is no second route.
- **JPEG is compared to libjpeg with a tolerance, not equal.** Chrome's decoder and libjpeg (the
  one R used) differ in the IDCT and chroma upsampling rounding: 4 (rgb-jpeg) and 6
  (rgb-jpeg-strips) at most on a smooth gradient picture, mean about 0.6. The test accepts a
  largest difference of 8 and a mean under 1. Exact equality is not possible for lossy JPEG
  across two decoders. On a noisy picture the difference was larger (38 and 57 in a first try
  with random pixels); real tissue pictures are not that noisy, but that is not measured.
- **8-bit JPEG 2000**: a stream of 8-bit samples under a manifest `dtype` `u16` is widened to
  `Uint16Array` without scaling; a 16-bit stream under `u8` is an error.
- **The OpenJPEG glue is evaluated with `new Function`** with `process` hidden, so that the
  Emscripten code does not take the node worker for a place to read files. `WebAssembly.` is used
  only in `store` (rule `wasm-only-in-store`).

## Checks

Fixtures: `srcts/test/fixtures/tiles/` has 11 cases made by `make-tiles.R` with the R writer
helpers of the repository (`tests/testthat/helper-img-tiff.R`, read only): the stored bytes are
R's and the expected samples are R's reference values. Compressions 1, 8 (Deflate), 7 (JPEG);
`u8`, `u16`, `f32`, `i16` (big endian too), strips, RGB.
`srcts/test/fixtures/j2k/` has a 64 x 64 16-bit and a 64 x 64 8-bit codestream (from the 8.8.0
branch).

| Check | How | Result |
|---|---|---|
| LZW, PackBits, Deflate, none: every dtype, both byte orders, predictors 1 and 2, strips, missing chunks | `store-tile.test.ts`, encoders in `test/helpers/tile-encoders.ts` | equal sample for sample |
| R fixtures (none, Deflate, big endian, strips, RGB) | `store-tile.test.ts` | equal sample for sample |
| JPEG, R fixtures | `store-tile.test.ts` with the browser decoder in a real Chrome (`store-tile-browser.test.ts`) | largest difference 4 and 6, see above |
| JPEG 2000 16-bit and 8-bit fixtures | node (wasm in a node worker) and Chrome | equal sample for sample |
| damaged data, unknown compression, no Deflate in the browser, missing JPEG 2000 files | `store-tile.test.ts` | errors with clear text |
| `tile` task over real worker threads and HTTP | `store-tile-worker.test.ts` | 404 and 409 reach the caller as `StoreError` with the status |
| no main-thread long task while decoding | `store-tile-browser.test.ts`, Chrome, real Web Workers | 0 long tasks in every run (see numbers) |
| `wasm-only-in-store` | `tools/check_rebuild_rules.R` | passes |

Chrome runs need Chrome installed (`playwright-core`, `channel: "chrome"`); the tests skip with
`CNX_NO_BROWSER=1` or when there is no Chrome.

### Numbers (reference)

Chrome, real Web Workers, 3 workers, a busy machine, a single run each:

| What | Result |
|---|---|
| JPEG 2000, 90 tiles of 64 x 64 16-bit | 80 ms and 226 ms in two runs (0.9 and 2.5 ms a tile); 0 long tasks; longest frame gap 18 and 19 ms |
| LZW, 24 tiles of 1,024 x 1,024 u16, predictor 2 | 402 and 633 ms in all; 0 long tasks; longest frame gap 17 to 34 ms |
| Deflate, same | 267 and 714 ms in all; 0 long tasks; longest frame gap 18 to 23 ms |
| PackBits, same | 520 and 1,385 ms in all; 0 long tasks; longest frame gap 18 to 22 ms |
| **JPEG 2000, one tile of 1,024 x 1,024, 16-bit, lossless** (615,195 bytes) | **first tile with the decoder loading 126 to 258 ms in four runs; the others: median 113 ms (fastest 100, slowest 125), 233 ms (139 to 413) and 160 ms (130 to 226) in three of the runs**, every sample equal to the source. The old measurement was 40 to 200 ms. This is the time seen from the page: download from a local server, decode in a worker, transfer back. The decode alone is not separated. |

The 1,024 x 1,024 codestream is made by `srcts/test/fixtures/j2k/make-big-j2k.R` (terra, GDAL
`JP2OpenJPEG`, lossless) and is not committed. It is a synthetic picture with a smooth part and
a little noise; the size of a real tissue codestream differs. The test is
`CNX_J2K_BIG=<folder> npx vitest run test/store-tile-browser.test.ts`.

## Not done, not measured

- **Not measured**: the decode time of a tile in a real section (a real browser opening a real
  JPEG 2000 file); the time of the decoder alone; the cost of the first `WebAssembly.instantiate`
  apart from the first tile (the first tile above includes it); any number on a quiet machine;
  JPEG decode time; memory use of 3 decoder instances.
- **Not done**: a fallback JPEG decoder for a browser without WebCodecs; Zstd / LZMA / WebP
  compressions (not in the manifest list); JPEG 2000 with more than one component (the decoder
  refuses it with a clear error); JPEG 2000 with 8-bit data and `samples` 3.
- **Not compared to Python zarr** (no such fixture in this branch).
- On a busy machine the full `npm run test` (all cores) failed one render side test in each of
  four runs, a different one each time (`spatialparity`, `overlays`, `spatial`, `linked`), also with
  the Chrome tests skipped; each passes alone, and the whole suite passes with
  `npx vitest run --maxWorkers=3` (58 files, 1,056 tests, 90 s, run with the 1,024 x 1,024 test on).
  They are timing sensitive tests of the render side, not touched here; the cause is load, not
  shown to be unrelated to this work beyond that.
