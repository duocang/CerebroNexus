# Gene expression Inspector Panel — Design + Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a collapsible right-side "Expression inspector" next to the UMAP on the Gene expression page, made of small collapsible cards taken from Stitch variants `gene-expression-5-flush-strip-side-inspector` and `gene-expression-6-multi-plot-matrix` (right-hand columns only). Collapsed by default; a pill toggle like the left sidebar's opens it.

**Architecture:** UI: a flex row wrapper around the existing `cerebroCellViewOutput("expression_projection")` with an `<aside id="expression_inspector">` beside it. Server: new auto-sourced files in `inst/viewer/gene_expression/` (`func_inspector.R` pure functions, `obj_inspector.R` reactives, `out_inspector.R` renderUI outputs). All inspector computation is gated on the panel being open (`input$expression_inspector_open`) so a collapsed panel costs nothing. No change to existing reactives, plots or boxes.

**Tech Stack:** R Shiny, shinydashboard/AdminLTE, plain JS, CSS, testthat.

Worktree: `/Users/nuioi/projects/2026_07_01_cerebreNexus/CerebroNexus-uipolish` (branch `feat/ui-polish`). Test command:

```bash
cd /Users/nuioi/projects/2026_07_01_cerebreNexus/CerebroNexus-uipolish
NOT_CRAN=true LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 Rscript -e 'devtools::load_all(quiet=TRUE); testthat::test_file("tests/testthat/<file>.R")'
```

## Decisions (made with the user)

- The existing boxes below the plot (Details of selected cells, Expression levels in selected cells / by group / by gene) stay unchanged. The inspector only adds content.
- Multiple genes: a row of gene chips at the top of the inspector picks the **inspected gene** (default: first selected gene present in the data). Every card follows that single gene, not the mean score. RGB mode: chips are the R/G/B genes.
- Co-expression candidates: the same top-50 most expressed genes the "Expression levels by gene" box uses (`expressionProjectionGeneMeans` / its candidate list); Spearman correlation.
- No invented content: no gene full-name description (the data has none). Gene identity shows symbol + biotype only when the organism's ID table (`viewerGeneIdTable`) resolves it; otherwise symbol only.

## Cards (each a small collapsible card, all expanded by default)

1. **Expression intensity** — gradient bar in the projection's expression colour scale; min / median / max of the inspected gene over the shown cells (mono numbers); "Cells with expr > 0: N (x.x%)".
2. **Target gene** — symbol (+ biotype). If marker-gene results exist: for the first method from `getMethodsForMarkerGenes()` and each grouping in `getGroupsWithMarkerGenes(method)`, find the row(s) whose gene equals the inspected gene; show the best row (smallest adjusted p): group level, adj. p-value, avg log2FC, pct in group (pct.1), pct outside (pct.2). Column detection reuses `markerOverviewColumns()` logic (copy the column-name patterns into a small helper in `func_inspector.R`; do not source marker_genes files). A "Open in Marker genes" text button switches to the `markerGenes` tab. If no marker results contain the gene: one muted line "Not a marker gene in the saved results."
3. **Expression by cluster** — small select of grouping variable (`getGroups()`, default the first); per level: mean expression and % cells > 0, horizontal bars scaled to the max mean, sorted by mean descending, top level highlighted in accent. Show at most 12 levels, then "+N more".
4. **Expression by sample group** — small select of grouping variable (default: a group named like `sample` if present, else the second grouping variable, else the first); per level: median and IQR [q1, q3] as a compact box strip (q1–q3 bar with a median tick on a shared 0–max axis); footer: Kruskal–Wallis p-value across levels (`stats::kruskal.test`) when ≥ 2 levels with ≥ 3 cells each. Max 12 levels.
5. **Gene co-expression** — Spearman r between the inspected gene and each top-50 candidate (excluding itself), over the shown cells; list the 7 with largest |r|: gene, r (signed, accent for positive, muted blue-grey for negative), mean, % expressing. Footer: "Top 50 expressed genes · Spearman · n = N cells".

Performance: cards 1, 3, 4 and 5 use the shown cells (`expression_projection_cells_to_show()`), capped at **20,000 cells** by deterministic even-stride subsampling (`round(seq(1, n, length.out = 20000))`) for statistics; the cap is stated in each footer when applied ("sampled 20,000 of N cells"). Gene vectors come from `viewerExpressionValues(data_set(), cells, genes)` (H5-first, cached). Card 5 reads the 50 candidates once per (dataset, cell set) and caches through the existing per-gene cache path.

## Interaction

- Toggle: a 24px round pill on the left edge of the inspector (same look as the left sidebar toggle in custom.css ~4751-4795, mirrored chevron). Click toggles `.is-open` on the wrapper, updates `aria-expanded`, and sets `Shiny.setInputValue('expression_inspector_open', bool, {priority:'event'})`. Around the width transition dispatch `window` CustomEvent `cerebro:sidebar-move` `{phase:'start'}` / `{phase:'end'}` (end on `transitionend` of the aside width, or a 450 ms timeout) so the WebGL canvas glides and does one resize at the end.
- Collapsed: aside width 0, content `inert`/hidden; only the pill shows. Open: width 340px (`--c-inspector-width`). Below 992px viewport: the inspector stacks under the plot (full width) instead of beside it; the pill becomes a full-width "Expression inspector" header button.
- Default collapsed on every page load. Open state is remembered for the browser session in `sessionStorage['cerebro.expressionInspector']`.
- Card collapse: each card header is a `<button aria-expanded>` with a chevron; toggling hides the card body (CSS class `.is-collapsed`), purely client-side; state kept in the DOM across server re-renders by keying cards with `data-card` and re-applying collapsed state after `shiny:value` for `expression_inspector_UI`.
- Empty states: no gene selected → "Select a gene to inspect its expression." Gene not in data → chip shown struck-through with "not in this data set".

## File structure

- Create `inst/viewer/gene_expression/func_inspector.R` — pure functions (testable, no reactives):
  - `inspectorSampleCells(cells, cap = 20000L)` → list(cells, sampled = logical, n_total)
  - `inspectorIntensity(values)` → list(min, median, max, n_pos, n, pct_pos)
  - `inspectorByGroup(values, groups, max_levels = 12L)` → data.frame(level, n, mean, pct_pos, q1, median, q3) sorted by mean desc, plus attr `more` = count of dropped levels
  - `inspectorKruskal(values, groups)` → p-value or NA (needs ≥ 2 levels with ≥ 3 cells)
  - `inspectorMarkerColumns(df)` → list(gene, group, logfc, padj, pct1, pct2) or NULL (patterns as in marker_genes/server.R `markerOverviewColumns`)
  - `inspectorMarkerHit(results_list, gene)` → one-row data.frame(method, grouping, level, padj, logfc, pct1, pct2) or NULL; `results_list` is a named list of data.frames
  - `inspectorCoexpression(target, candidates, top = 7L)` → data.frame(gene, r, mean, pct_pos) sorted by |r| desc; `target` numeric vector, `candidates` named list of numeric vectors of equal length; constant vectors give r = NA and are dropped
  - `inspectorSampleGroupDefault(groups)` → name
- Create `inst/viewer/gene_expression/obj_inspector.R` — reactives, all `req(isTRUE(input$expression_inspector_open))`: `expression_inspector_genes()`, `expression_inspector_gene()` (from `input$expression_inspector_gene`, validated against genes), `expression_inspector_cells()`, `expression_inspector_values()`, `expression_inspector_marker_hit()` (bindCache on dataset + gene), `expression_inspector_coexpression()`.
- Create `inst/viewer/gene_expression/out_inspector.R` — `output$expression_inspector_UI <- renderUI(...)` building the chips and five cards; `outputOptions(..., suspendWhenHidden = TRUE)`; `observeEvent(input$expression_inspector_open_markers, updateTabItems(session, "sidebar", "markerGenes"))` (check the real sidebar menu id in the viewer).
- Modify `inst/viewer/gene_expression/UI.R:103-116` — wrap the plot column content: `div(class = "cn-ge-split", div(class = "cn-ge-main", <existing feedback + cerebroCellViewOutput>), tags$aside(id = "expression_inspector", class = "cn-ge-inspector", toggle button, div(class = "cn-ge-inspector-body", uiOutput("expression_inspector_UI"))))` plus the inline inspector script (toggle, sessionStorage, card collapse, gene chip clicks → `Shiny.setInputValue('expression_inspector_gene', ...)`).
- Modify `inst/viewer/www/custom.css` — `.cn-ge-*` and `.cn-insp-*` rules (cards: white, 1px hairline, 8px radius, 12px padding, uppercase 11px header labels, mono numbers; accent `var(--c-amber)`).
- Tests: create `tests/testthat/test-gene-expression-inspector.R`.

## Tasks

### Task 1: Pure functions (`func_inspector.R`) — TDD

- [ ] Write tests in `tests/testthat/test-gene-expression-inspector.R` sourcing `inst/viewer/gene_expression/func_inspector.R` into a new env (`sys.source`). Cover:
  - `inspectorSampleCells(1:10, cap = 4)` → 4 cells incl. first and last, `sampled = TRUE`, `n_total = 10`; under the cap returns input unchanged, `sampled = FALSE`.
  - `inspectorIntensity(c(0, 0, 1, 3))` → min 0, median 0.5, max 3, n_pos 2, pct_pos 50.
  - `inspectorByGroup(c(0,1,2,3,4,5), c("a","a","b","b","c","c"))` → levels c, b, a in that order; means 4.5, 2.5, 0.5; pct_pos for a = 50; with `max_levels = 2` → 2 rows and `attr(,"more") == 1`.
  - `inspectorKruskal` returns a p in (0,1) for three well-separated groups of 5; NA when only one level has ≥ 3 cells.
  - `inspectorMarkerColumns` on a data.frame with columns `cell_type, gene, p_val, avg_log2FC, pct.1, pct.2, p_val_adj` maps all six; returns NULL without a gene column.
  - `inspectorMarkerHit(list(cell_type = df), "MS4A1")` returns the row with the smallest padj and `level` from the group column; NULL for a gene not present.
  - `inspectorCoexpression(t, list(A = t, B = -t, C = rep(1, n), D = noise))` → A r = 1 first or B r = -1 (|r| ties keep input order), C dropped, ≤ top rows; mean and pct_pos computed on the candidate.
  - `inspectorSampleGroupDefault(c("seurat_clusters","sample","cell_type"))` → "sample"; `c("a","b")` → "b"; `"a"` → "a".
- [ ] Run, confirm failures; implement; run, confirm pass. Commit `feat(expression): inspector summary functions`.

### Task 2: Reactives and outputs (`obj_inspector.R`, `out_inspector.R`)

- [ ] Write a `testServer`-style test (follow the patterns in `tests/testthat/test-gene-expression-panel-modes.R` that stub `data_set`, `expression_selected_genes`, `expression_projection_cells_to_show`, `getGroups`, `getMetaData`, `viewerExpressionValues`) asserting: with `expression_inspector_open = FALSE` the output is not computed (stubbed `viewerExpressionValues` call counter stays 0); with it TRUE and two genes, the HTML contains two chips, `data-card="intensity"`, `"by-cluster"`, `"by-sample"`, `"coexpression"`, `"target"`, and the intensity numbers from the stub data; switching `expression_inspector_gene` to the second gene changes the intensity numbers.
- [ ] Implement the reactives and `renderUI`. Escape all gene and group names via htmltools tags (never paste raw HTML). Group selects inside cards are `selectInput("expression_inspector_cluster_group", NULL, ...)` and `selectInput("expression_inspector_sample_group", NULL, ...)` (small, `selectize = FALSE`).
- [ ] Run tests; commit `feat(expression): inspector reactives and cards`.

### Task 3: Layout, toggle, card collapse (UI.R + CSS + script)

- [ ] Modify UI.R as in File structure. Keep every existing id and class; the existing tests asserting `#expression_projection_cell_view_host`, `.cerebro-viz-col`, the summary gate and boxes below must still pass. Run `test-gene-expression-panel-modes.R`, `test-gene-dataset-transition.R`, `test-viewer-deferred-pages.R`, `test-app-idle-pages.R` (whichever exist and run headless).
- [ ] CSS: `.cn-ge-split { display:flex; align-items:stretch; gap:0; min-width:0 }`, `.cn-ge-main { flex:1 1 auto; min-width:0 }`, `.cn-ge-inspector { position:relative; flex:0 0 auto; width:0; transition: width var(--motion-base) var(--ease) }`, `.cn-ge-split.is-open .cn-ge-inspector { width: var(--c-inspector-width, 340px) }`, body overflow-y auto with max-height equal to the plot height; pill toggle mirrored from the sidebar pill; cards; `@media (max-width: 991px)` stacked layout. Respect `prefers-reduced-motion` (no width transition).
- [ ] Script: toggle (aria, sessionStorage, Shiny input, `cerebro:sidebar-move` start/end), card collapse persistence across re-render, chip click → `expression_inspector_gene`, "Open in Marker genes" button → `Shiny.setInputValue('expression_inspector_open_markers', Date.now(), {priority:'event'})`. Bind document-level listeners once.
- [ ] Commit `feat(expression): collapsible inspector beside the plot`.

### Task 4: Verification

- [ ] Restart the dev app (`inst/app.R`/CSS bundle changes need it) and check in a browser: default collapsed; open → canvas glides and resizes, cards render for CD79A-like genes in the PBMC demo; multi-gene chips switch; card collapse survives a gene change; narrow viewport stacking; Marker genes link switches tab.
- [ ] Run the new test file plus the gene-expression tests listed above; then `scripts/precheck.sh fast`.
