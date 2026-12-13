# Spatial page: what was measured and checked (SP-01 to SP-08)

Machine: i9-12900K, 128 GB, Windows 11, Node 22, R 4.6.1, real Chrome 158 with SwiftShader (no GPU; the page treats the
renderer as software and draws at most 2 panels, SPT-006). Times are from the Windows e2e runs, with other jobs running
at the same time on the machine, so they are indications, not budgets.

## Timings (`tests/e2e/spatial/reference.e2e.mjs`, 9 spatial data sets)

| What | Result |
|---|---|
| Page open until quiet (first section read and drawn, 600 ms of it is the quiet window the test waits for) | 1.5 to 1.7 s on all 9 data sets, allen (3.9 M cells, 59 sections) 1.7 s |
| One gene chosen on a section until drawn (reads the gene's block, gathers the section's cells, draws) | 0.7 s (xenium-prime) to 1.7 s (allen section of 69,235 cells); the quiet window of 400 ms is in it |
| Moran's I, from the choice of the gene until the number is in the corner | 1.2 to 3.5 s; the request to R alone 0.13 to 2.3 s (128 ms to 393 ms on visium and xenium-prime, 0.5 to 1.2 s on cosmx/ms/eae, 2.3 s for allen's section of 69,235 cells where the gene's block is read first) |

R does the neighbour search on a sample of at most 2000 cells, so the work does not grow with the section; what grows is
reading the gene's cells out of the chunks.

## Checked against references

- The panels hold the cells of their sections (`nPoints` = the section's count in the manifest) and no section without a
  panel is read, on all 9 data sets.
- One gene: the range of the colour is the gene's maximum in the numeric reference (1e-4 relative), and the colour at
  every fixed reference cell that lies in the section equals the viridis colour of the reference value (one 8-bit step).
  Every reference cell belongs to some section; the sections with the most of them were chosen.
- Three genes (RGB): each channel is the reference value over that gene's own maximum (one step).
- Moran's I: the number in the corner equals the old function's score on the same cells, three decimals and the
  sample note (`tests/reference/spatial/<name>.json`, made by `tools/reference/capture_moran.R` from the old
  `morans_i()`), in 20 sections of the 9 data sets. R's own test (`test-vapp-derive-moran.R`) compares the full value
  with the reference to 1e-6 on the same 20 sections, and with a matrix version of the formula on random points.
  One request to R per section and gene; the same section and gene again are not asked; a grid and the RGB mode show none.
- Tiny sample (`tests/e2e/spatial/spatial.e2e.mjs`): SPT-C-01, 02, 03, 05, 06; the grid reads only the sections in
  view (narrow canvas); alignment of a picture and a reset to the preset send no request.
- 21 unit tests of the Spatial page (`srcts/test/spatial.test.ts`) including the gathering of gene values onto a
  section's points and the colouring of two sections whose cells are different subsets.

## Not done or limited

- Sample and ROI selection (SPT-007, 008), outlines of groups (SPT-016), group labels (SPT-017), the dark-picture
  outline (SPT-018), the thumbnail on pointing at a section in the list (SPT-003), the projection panel in the grid
  (SPT-004), splitting by a column (SPT-009): not on the page.
- RGB is the merged layout only; separate channel panels are not done.
- PNG download and "Focus selection" are not on the Spatial page.
- The first-screen budget of a grid of 59 sections was checked on the tiny sample (narrow canvas, only the section in
  view is read) and by unit test; the real allen data set opens as the single first section (its author did not set
  a grid) and the 2-panel software cap meant a 59-section grid was not drawn on real data in this run.
- No GPU run; all drawing was with SwiftShader.
- Boundaries and molecule points (SP-05) are in a separate branch.
