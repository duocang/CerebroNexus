# JPEG 2000 decoder of the tile reader

`openjpeg_decode.js` and `openjpeg_decode.wasm` are the decode-only WebAssembly
build of [OpenJPEG](https://github.com/uclouvain/openjpeg) published as
`@cornerstonejs/codec-openjpeg` 1.3.6 (`dist/openjpegwasm_decode.js` and
`dist/openjpegwasm_decode.wasm`, unmodified; source:
<https://github.com/cornerstonejs/codecs>, package licence MIT). Xenium writes
its morphology images as JPEG 2000 tiles (TIFF compression 34712) of 16-bit
samples, which no browser decodes by itself.

| file | SHA-256 |
| --- | --- |
| `openjpeg_decode.js` | `8e6d4ea409ed817ee08aed0c440048616091781fce5b22b81c7cd850d80937b5` |
| `openjpeg_decode.wasm` | `5aff4e65444480a402898fe7369a9d2bc77e8181f858fc0d10150b2dabf07dee` |

OpenJPEG is distributed under the BSD 2-clause licence (`LICENSE_OPENJPEG`).

They are the files of the 8.8.0 branch, unchanged. `scripts/build.mjs` copies
this folder to `inst/web/dist/j2k/`; no bundle contains them. A store worker
(`src/store/worker-core.ts`) loads the script and the module from `j2k/` beside
its own script the first time it meets a JPEG 2000 tile, never for any other
picture.

To update: `npm pack @cornerstonejs/codec-openjpeg@<version>`, copy the two
files above over these, and refresh the hashes here.
