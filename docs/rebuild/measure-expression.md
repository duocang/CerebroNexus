# Gene expression page: what was measured (G-01 to G-05)

Machine: i9-12900K, 128 GB, Windows 11, Chrome 158 with SwiftShader (the e2e harness has no real GPU path), Node 22.
Drawing times below are therefore for waiting on the page to be quiet, not for the GPU; they say nothing about frame
rates. Real-GPU timing of this page is not measured.

## Numbers

| What | Result | How |
|---|---|---|
| Type-ahead over 30,000 gene names | 0.64 ms per search | `test/expression.test.ts`, 30,000 synthetic names, mean of repeated searches (vitest, Node) |
| Order of the cells for "highest expression on top" | 13 ms for 1,000,000 cells | same file, counting sort in 65,536 bins |
| One gene chosen until the page is quiet | 544 to 702 ms on all 11 data sets, of which 400 ms is the quiet window the test waits for; the largest (allen) 702 ms, 1m 557 ms | `reference.e2e.mjs`, the time from pressing Add to the end of the quiet window |
| Mean of 10 genes (R derive `expr_mean`) until quiet | 0.5 s (visium, xenium-prime), 0.9 to 1.5 s (cosmx, ms, eae, tcell, 1m), 4.4 s (allen); 500 ms of each is the quiet window | same, from the end of the Add to the derive answer and the redraw |
| A gene whose block is already read, drawn again | 48 ms from pressing Add to the next draw (includes probe round trips); no new data request | `expression.e2e.mjs`, EXP-C-10 |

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

## Not done or limited

- Selection, filters, the cell card and the table are not on this page yet.
- Draw order is kept per space, so with several panels the first panel's order is used.
- Only the viridis ramp; no ramp choice.
- G-06 (summary charts), G-07 (hover preview) and G-08 (the full contract and performance pass) are not done.
- The mean of 10 genes in `allen` (4.4 s) is dominated by R reading the ten gene blocks; not profiled.
