# Gene expression page: what was measured (G-01 to G-08)

Machine: i9-12900K, 128 GB, Windows 11, Chrome 158 with SwiftShader (the e2e harness has no real GPU path), Node 22.
Drawing times below are therefore for waiting on the page to be quiet, not for the GPU; they say nothing about frame
rates. Real-GPU timing of this page is not measured.

Other jobs were running on the machine during every measurement of G-06 to G-08 (other agents' builds and tests), so
every number is noisy and should be read as an order of magnitude. Where a comparison is made it was run interleaved
with the other side, back to back, three to five times; where no such pair exists the cell says "not measured".

## Numbers

| What | Result | How |
|---|---|---|
| Type-ahead over 30,000 gene names | 0.64 ms per search | `test/expression.test.ts`, 30,000 synthetic names, mean of repeated searches (vitest, Node) |
| Order of the cells for "highest expression on top" | 13 ms for 1,000,000 cells | same file, counting sort in 65,536 bins |
| One gene chosen until the page is quiet | 544 to 702 ms on all 11 data sets, of which 400 ms is the quiet window the test waits for; the largest (allen) 702 ms, 1m 557 ms | `reference.e2e.mjs`, the time from pressing Add to the end of the quiet window |
| Mean of 10 genes (R derive `expr_mean`) until quiet | 0.5 s (visium, xenium-prime), 0.9 to 1.5 s (cosmx, ms, eae, tcell, 1m), 4.4 s (allen); 500 ms of each is the quiet window | same, from the end of the Add to the derive answer and the redraw |
| A gene whose block is already read, drawn again | 48 ms from pressing Add to the next draw (includes probe round trips); no new data request | `expression.e2e.mjs`, EXP-C-10 |

### G-06 to G-08 (measured with other jobs running)

| What | Result | How |
|---|---|---|
| Violins of 20 levels over 1,000,000 cells, the means of 3 genes over 1,000,000 cells, the card of a gene over 1,000,000 cells | 159 ms, 12 ms, 8 ms (synthetic values, 30 % non-zero) | `test/expression-cells.test.ts`, vitest on Node, one run |
| Bar chart after the charts come into view (3 genes, no filter: from the gene index, no cell read) | 550 to 854 ms on the 10 data sets below allen, 1,147 ms on allen; 300 ms of it is the quiet window of the test and 150 ms the settle delay of the page | `reference.e2e.mjs`, EXP-C-16, one run |
| Violins of 9 genes by a group column after the column is chosen (the 9 gene blocks and the column are read, then one violin pass per gene) | 1.0 to 1.8 s (visium, xenium-prime, 6 to 26 levels), 2.0 to 4.0 s (cosmx, ms, tcell, eae, 1m), 8.6 s (allen, 59 levels); 450 ms of each is the waiting of the test and the page | same |
| Changing between two genes whose blocks are read, 1m (1.3 M cells), time to the next draw, 5 changes | before this work 90 to 118 ms; now 92 to 157 ms (no charts in view), 85 to 130 ms (charts in view), 81 to 114 ms (a change 250 ms after the one before, while the charts of the one before are being made) | interleaved runs of the commit before this work and this one, `change.mjs` (a scratch script, not in the repository) |
| The same on allen | before 130 to 170 ms; now 129 to 201 ms (no charts), 117 to 225 ms (charts in view), 124 to 193 ms (overlapping) | same |
| The same on the tiny sample (EXP-C-10, includes probe round trips) | before 91, 72, 58 ms; now 69, 75, 78 ms (and 68, 81, 83, 78 in other runs) | `expression.e2e.mjs`, interleaved |
| One gene chosen until quiet | 588 to 670 ms on the 10 data sets below allen, 822 ms allen; 400 ms of it is the quiet window | `reference.e2e.mjs` in the same run; the first table row (544 to 702 ms) was measured earlier with different load, a pair of runs with the commit before this work was **not** made, so no claim is made for or against a change |
| Mean of 10 genes until quiet | 0.56 s (visium, xenium-prime, dlpfc), 0.9 to 2.4 s (breast, cosmx, tcell, eae, ms, 1m), 8.7 s (allen) | same; the R side did not change, and these runs were slower than the row above because of the load; **not** compared with a pair |

Budget of spec 10.5 for changing a gene ("not slower than the old baseline by 5 % or 50 ms"): the old Viewer has no
measured baseline for changing a gene (`baseline-viewer.md` says so), so the budget cannot be judged against it; it is
**not measured**. What is measured is this page against its own commit before G-06 to G-08 (rows above): the ranges
of the two sides overlap on all three data sets (tiny 58 to 91 ms before and 68 to 83 ms now; 1m 90 to 118 ms before and
81 to 157 ms now; allen 130 to 170 ms before and 117 to 225 ms now), the medians are within 10 ms on the tiny sample.
Three to five changes per side is too few to call a difference of a few tens of ms; the 100 ms guess ("100 ms for a
cached block") is met on the tiny sample and is not met on allen (before or after).

The charts are made after the page has been left alone for 150 ms and after the next frame, and only while they are in
view. Without that, the first build of this work took 300 to 400 ms per change on 1m and 1.1 s on allen when the charts
were in view, because the violin pass ran before the frame was drawn (a measured regression, fixed). What remains: a
violin pass over n cells is one block on the main thread (about 160 ns per cell: 160 ms for 1,000,000 cells in the unit
test), so an interaction that starts while it runs waits for it; this was not measured on the data sets with the
pointer moving. A worker for the passes is not done.

## What was checked against the numeric references (tests/reference/*.json), all 11 data sets

- The colour range of one gene equals the gene's maximum in the reference (1e-4 relative); the range comes from the
  gene index, no chunk is read for it.
- The colour the page draws at the 10 fixed cells equals the viridis colour of the reference value (one 8-bit step).
- Three genes: no `derive` request; colours equal the mean of the three reference values (one step).
- Ten genes: exactly one `derive` request (`expr_mean`); colours equal the mean of the ten reference values (four
  steps, the allowance for the file being float32); nine genes after that: no further request; the same ten again:
  no further request (G-05, second request not computed again).
- RGB: each channel is the reference value over that gene's own maximum (one step).
- Draw order: for every pair of the 10 cells the higher value is drawn later; switching the option off gives the data
  set's own order.

Result: 11 of 11 pass; the tiny sample passes EXP-C-01, 04, 05, 06, 08 and 10; 14 unit tests.

## What was checked for G-06 to G-08

- Bar chart (EXP-022): on all 11 data sets the mean of each of three genes equals `values[gene].sum / n_cells` of
  `tests/reference/<name>.json` (1e-4 relative). With no filter the bars come from the gene index and read no cell.
- Group violins (EXP-021): on all 11 data sets, nine genes (those the first level's head of
  `tests/reference/stats/<name>/most-expressed-genes.json` names), grouped by the first column of that file that the
  page offers: the number of cells of the level equals the level count in `tests/reference/<name>.json` and the share
  of cells with a value above zero equals `pct` of the reference table (1e-3 absolute, in percent).
- On the tiny sample the violins' `n`, `mean`, `median` and `pct` per group, the bar means and the selected-against-rest
  counts equal what the test computes from the page's own table values and the sample's group codes (EXP-C-14).
- Selection, filters, card and table (EXP-C-11 to 13, CT-06, CT-08, CT-10, CT-16): see `contracts.md`; the CSV R makes
  has the same columns and values (0.01) as the page's table.
- Gene card (EXP-005, EXP-C-15): its maximum is the top of the colour range when the gene is then chosen; it reads one
  block, no block twice, and changes nothing of the view.
- 11 of 11 data sets pass the existing checks and the new ones (22 tests), the tiny sample passes 19 tests in
  `npm run e2e:expression`, the Projection (21) and Spatial (7) tiny e2e still pass.

## Not done or limited

- Selection, filters, the cell card, the table, the three charts and the gene card are on this page now (G-06 to
  G-08). Not done: EXP-025 (the selected-cells chart by a chosen variable, as PRJ-005); the "selected against the
  others" violins of RGB mode use the selected and the other colour, not the channel colour; the Settings drawer holds
  only the filters.
- Draw order is kept per space, so with several panels the first panel's order is used.
- Only the viridis ramp; no ramp choice.
- Timings on the real GPU, and with the pointer moving while the charts are made: not measured. Frame rates: not
  measured. Allen's 59-level violins (8.6 s) and the mean of 10 genes (8.7 s) are not profiled.
- Filters are only checked in the charts with a categorical filter (EXP-C-14).
- The mean of 10 genes in `allen` (4.4 s) is dominated by R reading the ten gene blocks; not profiled.
