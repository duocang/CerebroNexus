# Linked views page: what was measured and checked (L-01 to L-06)

Machine: i9-12900K, 128 GB, Windows 11, Node 22, R 4.6.1, real Chrome with SwiftShader (no GPU; the page treats the
renderer as software and draws at most 2 panels unless "Show all panels" is ticked, SPT-006 / LNK-C-09). Times are from
the Windows e2e runs, with other jobs running at the same time on the machine (有其它任务同时在跑), so they are
indications, not budgets. Each figure is a single run; none was repeated, so no spread is given.

## Tests that ran

| Suite | Result |
|---|---|
| `test/linked.test.ts` and `test/shell.test.tsx` (vitest) | 50 passed (30 linked, 20 shell), 0 failed |
| `npm run e2e:linked` (`tests/e2e/linked/linked.e2e.mjs`, tiny sample, real R server) | 13 tests in 10 suites, 13 passed, 0 failed, 84.5 s before the merge of rebuild/main; after the merge 13 passed again once the file input was picked by its label |
| `npm run e2e:linked:reference` (`tests/e2e/linked/reference.e2e.mjs`) | 5 data sets, all passed: visium-breast, xenium-prime, cosmx, ms (ran as two batches; the first visium-breast run failed on an assertion that did not allow the barcode read, see issues-linked.md section 3, and passed after the assertion was fixed) |
| The other reference data sets (eae, allen, visium-dlpfc, visium-mouse_brain, visium-prostate) | 未测 |

## Timings (`tests/e2e/linked/reference.e2e.mjs`, projection + first section of each data set)

"Open" is from `goto` to quiet, less the 600 ms quiet window. "Colour" is choosing a numeric column until drawn, less
400 ms. "Clip" is changing the colour range until drawn, less 300 ms. "Select" is the mouse-up of a lasso until the first
animation frame in which both panels show the final count. "Load" is a saved view loaded in a new session until the
page is quiet.

| Data set | Cells (section) | Open | Colour | Clip 1-99 / 2-98 / 5-95 / full | Select | Selected (in section) | Load |
|---|---|---|---|---|---|---|---|
| visium-breast | 7,785 (3,798) | 1.32 s | 0.11 s | 0.15 / 0.10 / 0.17 / 0.15 s | 38 ms | 3,438 (1,731) | 0.14 s |
| xenium-prime | 63,162 (63,162) | 1.42 s | 0.05 s | 0.12 / 0.10 / 0.16 / 0.13 s | 32 ms | 32,347 (32,347) | 0.24 s |
| ms | 660,801 (133,864) | 1.64 s | 0.28 s | 0.14 / 0.12 / 0.11 / 0.13 s | 64 ms | 216,702 (40,138) | 0.26 s |
| cosmx | 793,744 (100,149) | 1.70 s | 0.30 s | 0.16 / 0.24 / 0.14 / 0.20 s | 96 ms | 533,505 (75,598) | 0.30 s |

The selection figure is the time to the first frame with the counts in both panels, as measured by a
`requestAnimationFrame` loop in the page, with the lasso's own mouse moves before it; it is not a frame rate.
A GPU frame rate while panning four panels is 未测 (SwiftShader only).

## Checked against references

| Check | Result |
|---|---|
| L-02: colour range after clipping (1-99%, 2-98%, 5-95%) against a hand calculation | On the 4 reference data sets above, the page's `color.range` equals the type-7 quantile (R `quantile()` default) of the column read from its raw file with the test's own code, to a relative 1e-5, in every panel; the "full range" is the minimum and maximum. On tiny, the same against the raw `nUMI` file (1-99%: 1149 to 7065 in the legend bar) |
| L-02: gene colour range | On tiny, the range of a gene counts the zeros of all cells and equals an independent quantile; every panel uses the same range |
| L-02: a change of range asks R or the store for anything | No request in any of the above runs (the request count before and after the four changes is equal) |
| L-01: selection reaches every panel | On the reference runs `panels[i].nSelected` equals the lasso's row count for the projection and the count of those rows that lie in the section, and `summary.coverage` agrees; on tiny with 4 panels (shown with "Show all panels") the same across a 3-D panel, which is not selected by lasso |
| L-01: no R involved | No `derive` request after a selection. The only request is the static `cells/names.txt.gz` (the barcodes, for "Save view"), at most once |
| L-03: saved view loaded in a new session | The reloaded session has the same panel point counts, colouring and range, cameras and selection rows as the saved one (tiny and the 4 reference data sets). A view of another data set, an unknown field, a barcode or gene that is not there, a 5 MB file and one nested deeper than 10 are refused with the field path, and the page is unchanged (tiny) |
| L-04: link | `#view=...` opens the same view in a new session; none of the page's network requests in the new session (as seen by the browser) contains `view=`, and the address is cleaned of the fragment after it is taken; a damaged link is reported as "cannot be unpacked". A selection too large for 8000 characters gives a link without the selection and a notice (unit test; the e2e uses a selection that fits) |
| L-05: leave and return | On tiny, going to Groups and back gives an equal view (panels, colouring, range, cameras, selection) and the request list has the same length as before; no errors. Reference data sets: 未测 |
| CT-13 | A hidden level is visible again after switching the data set and back (tiny) |

## Screenshots (looked at)

`C:\Users\wangx\Projects\catch\rebuild\l\`: `lnk-c-02-four-panels`, `lnk-c-04-enlarged`, `lnk-c-05-clip-1-99`,
`lnk-c-05-gene`, `lnk-c-06-highlight`, `lnk-c-07-focused`, `lnk-c-08-loaded`, `l-04-link`, `ref-<data set>`.
Two defects seen in them and fixed: the composition card and the colour bar overlapped the thumbnail strip when a panel
was enlarged; the save/load note pushed the canvas down. The saved-view note now sits in a banner over the canvas,
which also covers the first panel labels for as long as it is shown.

## Not measured

- Real GPU frame rate, memory with more than 2 panels on a GPU, 100 panels.
- allen (3.9 M cells, 59 sections), eae (52 sections): 未测 on this page.
- Dark theme, narrow widths, touch.
- Link length on real data sets with a large selection (only the unit test of the fallback).
