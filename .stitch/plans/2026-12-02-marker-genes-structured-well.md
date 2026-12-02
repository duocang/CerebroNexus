# Marker genes "Structured Well" Restyle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the Marker genes page after Stitch variant `marker-genes-6-structured-well` (Stitch screen `e577fc9a05e24c59bd6351ba6b91487c`), restyle every DataTable the same way, and add four new UI elements, without changing how any result is computed.

**Architecture:** Visual changes are CSS in `inst/viewer/www/custom.css` plus the cell styles that `prettifyTable()` already emits (and its client-side mirror in `selection-table.js`). New elements are a read-only line in the server-rendered overview, an optional `actions` slot in the shared `cerebroResultPage()` heading, and inline JS in `marker_genes/UI.R` (fullscreen, export, column-group header row). No reactive, data, or computation logic changes.

**Tech Stack:** R Shiny + shinydashboard, DT (DataTables), shinyWidgets, plain browser JS, testthat, node fixtures.

Worktree: `/Users/nuioi/projects/2026_07_01_cerebreNexus/CerebroNexus-uipolish` (branch `feat/ui-polish`). Hot-reload app on http://127.0.0.1:5920. Changes under `inst/viewer/**` reload automatically. Changes to `shiny_UI.R` structure need an app restart.

Out of scope (deliberately): the global font swap to Geist (would bundle a font file), filter-row "Filter..." placeholders (DT owns them), the sidebar "active dot", the duplicate "Filter Subgroup" dropdown (already hidden on this page), invented copy ("Validated CD antigens", "Statistical pipeline synchronized", "Sorted by adjusted p-value": the table's default order is not guaranteed to be padj).

Run single test files with:

```bash
cd /Users/nuioi/projects/2026_07_01_cerebreNexus/CerebroNexus-uipolish
LANG=en_US.UTF-8 Rscript -e 'devtools::load_all(quiet=TRUE); testthat::test_file("tests/testthat/<file>.R")'
```

---

### Task 1: Table cell styles in `prettifyTable()` (all DataTables)

Bars become accent orange; grouping columns get a colour dot plus normal text instead of a full-cell fill; logical columns render as a small badge.

**Files:**
- Modify: `inst/viewer/utility_functions.R:3289` (`bar_col`), `:3337-3351` (`palette_colors`), `:3361-3370` (logicals)
- Test: `tests/testthat/test-utility_functions.R` (append)

- [ ] **Step 1: Write the failing tests** (append to `tests/testthat/test-utility_functions.R`)

```r
test_that("highlighted tables use accent bars, group dots and logical badges", {
  env <- viewer_runtime_env(new.env())
  env$getGroups <- function() "cell_type"
  env$getCellCycle <- function() character()
  env$reactive_colors <- function() list(cell_type = c(B = "#ffb000", T = "#00a0a0"))
  table <- data.frame(
    cell_type = c("B", "T"),
    pct.1 = c(0.5, 0.9),
    on_cell_surface = c(TRUE, FALSE)
  )
  dt <- env$prettifyTable(
    table, filter = "none", dom = "t",
    color_highlighting = TRUE, number_formatting = TRUE
  )
  js <- paste(dt$x$options$rowCallback, collapse = "\n")
  expect_match(js, "#f97316", fixed = TRUE)
  expect_false(grepl("#2f6fd6", js, fixed = TRUE))
  expect_match(js, "radial-gradient(circle, #ffb000 4px", fixed = TRUE)
  expect_false(grepl("background-color\\W+#ffb000", js))
  defs <- dt$x$options$columnDefs
  badge <- Filter(function(d) identical(d$targets, 2L), defs)
  expect_length(badge, 1L)
  expect_match(as.character(badge[[1L]]$render), "cn-bool", fixed = TRUE)
})

test_that("logical badges are off without colour highlighting", {
  env <- viewer_runtime_env(new.env())
  env$getGroups <- function() character()
  env$getCellCycle <- function() character()
  dt <- env$prettifyTable(
    data.frame(x = c(TRUE, FALSE)), filter = "none", dom = "t",
    color_highlighting = FALSE
  )
  defs <- dt$x$options$columnDefs
  expect_false(any(vapply(defs, function(d) !is.null(d$render), logical(1))))
})
```

- [ ] **Step 2: Run and confirm FAIL**

Run the single-file command with `test-utility_functions.R`. Expected: the first test fails on `#f97316` / `radial-gradient` / `badge` length 0.

- [ ] **Step 3: Implement**

In `prettifyTable()`, replace the `bar_col` line (3289):

```r
    ## Bars share the accent with the ramps: one warm signal per table.
    bar_col <- ramp_hi
```

Replace the `formatStyle` call inside `palette_colors()` (3343-3348):

```r
          table <- table %>%
            DT::formatStyle(
              i,
              ## A colour dot before the label instead of a full-cell fill:
              ## the group colour stays, the text stays readable.
              backgroundImage = DT::styleEqual(
                names(colors),
                sprintf("radial-gradient(circle, %s 4px, transparent 4.5px)", colors)
              ),
              backgroundRepeat = "no-repeat",
              backgroundSize = "10px 10px",
              backgroundPosition = "10px center",
              paddingLeft = "26px",
              fontWeight = "600"
            )
```

Replace the logicals block (3361-3370):

```r
    ## logicals: a small badge, green for TRUE, muted for FALSE.
    if (length(columns_logical)) {
      table$x$options$columnDefs <- c(
        table$x$options$columnDefs,
        list(list(
          targets = as.integer(columns_logical - 1L),
          render = DT::JS(
            "function(d, t) {",
            "  if (t !== 'display' || d === null) return d;",
            "  var v = String(d).toLowerCase() === 'true';",
            "  return '<span class=\"cn-bool cn-bool-' + v + '\">' + String(d).toLowerCase() + '</span>';",
            "}"
          )
        ))
      )
    }
```

(`up_col` / `down_col` stay defined but unused by tables; delete them only if `R CMD check` / lintr flags it.)

- [ ] **Step 4: Run and confirm PASS**, then run the whole file again to make sure the ramp tests (`0.8503`/`0.8797`) still pass.

- [ ] **Step 5: Commit**

```bash
git add inst/viewer/utility_functions.R tests/testthat/test-utility_functions.R
git commit -m "feat(tables): accent bars, group dots, logical badges"
```

### Task 2: Mirror the cell styles in the client selection table

**Files:**
- Modify: `inst/viewer/www/selection-table.js` (`numberStyle` bar colour ~line 83; categorical style ~line 270)
- Test: `tests/testthat/fixtures/selection-table.js:22-24` (run via `test-viewer-node-fixtures.R`)

- [ ] **Step 1: Update the fixture to the new expectation**

```js
p = T.numericProfile(col('pct_counts', [0, 50, 100]), 3);
assert.ok(/linear-gradient\(90deg,transparent 50\.0%,#f80 50\.0%\)/.test(
  T.numberStyle(50, p, { accent: '#f80', signal: '#00f' })));
```

- [ ] **Step 2: Run** `test-viewer-node-fixtures.R`, expect FAIL (bar still uses `signal`).

- [ ] **Step 3: Implement.** In `numberStyle`, change `colors.signal` to `colors.accent`. In the categorical branch:

```js
            style = 'background-image:radial-gradient(circle, ' + color + ' 4px, transparent 4.5px);' +
              'background-repeat:no-repeat;background-size:10px 10px;background-position:10px center;' +
              'padding-left:26px;font-weight:600;';
```

- [ ] **Step 4: Run, expect PASS.**

- [ ] **Step 5: Commit** `fix(tables): selection table matches table styles`

### Task 3: Global DataTable CSS

**Files:** Modify `inst/viewer/www/custom.css` after line 4207 (end of the second DataTables pass).

- [ ] **Step 1: Add the rules**

```css
/* Numbers in the mono face (the comment above promised it). */
body table.dataTable tbody td[style*="text-align: right"] {
  font-family: var(--font-mono);
  font-size: 12.5px;
}
/* Logical values as badges (prettifyTable renders the span). */
body table.dataTable .cn-bool {
  display: inline-block;
  min-width: 40px;
  padding: 1px 8px;
  border-radius: var(--r-xs);
  font: 500 11.5px/18px var(--font-mono);
  text-align: center;
}
body table.dataTable .cn-bool-true {
  background: #e8f5ec;
  color: #1f7a3f;
  border: 1px solid #c6e6d0;
}
body table.dataTable .cn-bool-false {
  background: var(--c-surface-2);
  color: var(--c-text-3);
  border: 1px solid var(--c-border);
}
```

- [ ] **Step 2: Verify in browser** (Marker genes, Most expressed genes, Groups, Enriched pathways): numbers mono, orange bars, dot + label in group columns, green `true` badges. No test.

- [ ] **Step 3: Commit** `style(tables): mono numbers and logical badges`

### Task 4: Marker overview styling (stat tiles, segmented rail, inset volcano)

**Files:** Modify `inst/viewer/www/custom.css` (`.cn-mk-*` block, lines 4288-4380).

- [ ] **Step 1: Replace / extend the rules**

```css
/* Segmented control: one inset track, the active group as a raised thumb. */
.cn-mk-rail {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  margin-bottom: 12px;
  background: var(--c-surface-2);
  border: 1px solid var(--c-border);
  border-radius: var(--r-sm);
  max-width: 100%;
}
.cn-mk-rail-btn {
  height: 26px;
  border: 1px solid transparent;
  border-radius: var(--r-xs);
  background: transparent;
}
.cn-mk-rail-btn:hover { background: var(--c-surface-3); }
.cn-mk-rail-btn.is-active {
  background: var(--c-surface);
  border-color: var(--c-amber-200);
  color: var(--c-amber-700);
  box-shadow: var(--shadow-1);
}
.cn-mk-rail-count { font-family: var(--font-mono); }

/* Stat tiles: hairline boxes, mono figures. */
.cn-mk-summary { border-right: 0; padding-right: 0; gap: 10px; }
.cn-mk-stat {
  padding: 10px 12px;
  border: 1px solid var(--c-border);
  border-radius: var(--r-sm);
  background: var(--c-surface);
}
.cn-mk-stat-label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.cn-mk-stat-value { font-family: var(--font-mono); font-size: 20px; }
.cn-mk-stat-detail { font-family: var(--font-mono); font-size: 11.5px; }

/* The volcano in its own inset well. */
.cn-mk-volcano {
  padding: 10px 14px 6px;
  border: 1px solid var(--c-border);
  border-radius: var(--r-md);
  background: var(--c-surface);
}
.cn-mk-overview-body { align-items: stretch; }
```

- [ ] **Step 2: Run** `test-marker-overview.R` (markup is unchanged, must still PASS). Check the page at 1280 px and 1024 px wide.

- [ ] **Step 3: Commit** `style(markers): boxed stats, segmented rail, volcano well`

### Task 5: Compact switch row with shorter labels

Applies to Marker genes and Enriched pathways (both use `cerebroResultTableControls`).

**Files:**
- Modify: `inst/viewer/utility_functions.R:6496-6516` (labels)
- Modify: `inst/viewer/www/custom.css` (new rule)
- Test: `tests/testthat/test-result-page-controls.R` (append)

- [ ] **Step 1: Failing test**

```r
test_that("result table switches use short labels", {
  env <- viewer_runtime_env(new.env())
  html <- as.character(env$cerebroResultTableControls(
    "marker_genes", data.frame(cell_type = "B", gene = "MS4A1"), TRUE
  ))
  expect_match(html, "All subgroups (no pre-filtering)", fixed = TRUE)
  expect_match(html, "Auto number format", fixed = TRUE)
  expect_match(html, "Highlight values", fixed = TRUE)
  expect_false(grepl("Automatically format numbers:", html, fixed = TRUE))
})
```

(If `viewer_runtime_env` does not expose `cerebroResultTableControls`, load `utility_functions.R` the way the existing tests at line 240+ of that file do.)

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement.** Labels: `"All subgroups (no pre-filtering)"`, `"Auto number format"`, `"Highlight values"`. Add a class to the first column: `shiny::column(12, class = "cn-result-switches", ...)`, and CSS:

```css
.cn-result-switches {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px 20px;
  padding: 4px 0 8px;
  font-size: 12.5px;
  color: var(--c-text-2);
}
.cn-result-switches .form-group { margin: 0; }
```

- [ ] **Step 4: Run** `test-result-page-controls.R`, `test-marker-page-controls.R`, `test-result-page-loader.R`: PASS.

- [ ] **Step 5: Commit** `style(results): one compact row of table switches`

### Task 6: "Showing N markers for X" line

**Files:**
- Modify: `inst/viewer/marker_genes/server.R` (`markerOverviewUI`, ~line 376)
- Modify: `inst/viewer/www/custom.css`
- Test: `tests/testthat/test-marker-overview.R` (append)

- [ ] **Step 1: Failing test** (reuse the fixture/loader at the top of `test-marker-overview.R`; `results` is its 3-B-cell table)

```r
test_that("the overview says how many markers the table shows", {
  html <- as.character(env$markerOverviewUI(results, TRUE, FALSE, "B cells"))
  expect_match(
    html,
    'class="cn-mk-showing"[\\s\\S]{0,120}Showing[\\s\\S]{0,40}>3<[\\s\\S]{0,60}markers for[\\s\\S]{0,40}B cells',
    perl = TRUE
  )
  all <- as.character(env$markerOverviewUI(results, TRUE, TRUE, NULL))
  expect_match(all, "across all subgroups", fixed = TRUE)
})
```

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement.** Add a helper above `markerOverviewUI` and append it as the last child of the `cn-mk-overview` div:

```r
markerOverviewShowing <- function(n, subgroup) {
  div(
    class = "cn-mk-showing",
    tags$span(
      class = "cn-mk-showing-chip",
      "Showing ", tags$strong(format(n, big.mark = ",")),
      if (length(subgroup) == 1L) {
        tagList(" markers for ", tags$strong(subgroup))
      } else {
        " markers across all subgroups"
      }
    )
  )
}
```

and in `markerOverviewUI`: `markerOverviewShowing(nrow(rows), if (filtered) subgroup)`.

CSS:

```css
.cn-mk-showing { padding-top: 12px; }
.cn-mk-showing-chip {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 3px 10px;
  border: 1px solid var(--c-amber-200);
  border-radius: var(--r-xs);
  background: var(--c-amber-50);
  color: var(--c-amber-700);
  font-size: 12.5px;
}
.cn-mk-showing-chip::before {
  content: ""; width: 6px; height: 6px; border-radius: 50%;
  background: var(--c-amber); margin-right: 4px;
}
.cn-mk-showing-chip strong { font-family: var(--font-mono); font-weight: 600; }
```

- [ ] **Step 4: Run** `test-marker-overview.R`: PASS.

- [ ] **Step 5: Commit** `feat(markers): say how many markers are shown`

### Task 7: Heading actions: fullscreen and Export view

`cerebroResultPage()` gets an optional `actions` argument rendered at the right of the heading. Marker genes passes two buttons. Fullscreen uses the Fullscreen API on the page's box. **Export view** downloads the volcano plot as PNG (the inline SVG, rasterised at 2x with computed styles inlined), named `marker_genes_<group>.png`. No new dependency (a full-panel screenshot would need html2canvas; out of scope).

**Files:**
- Modify: `inst/viewer/shiny_UI.R:74-108`
- Modify: `inst/viewer/marker_genes/UI.R:277-295` and `marker_genes_script` (lines 15-275)
- Modify: `inst/viewer/www/custom.css`
- Test: `tests/testthat/test-marker-overview.R` (append, next to the `cerebroResultPage` source test at 120-153)

- [ ] **Step 1: Failing test** (load `cerebroResultPage` the same way the 120-153 test does)

```r
test_that("result pages can carry heading actions", {
  html <- as.character(cerebroResultPage(
    "T", "c", "r", "i",
    actions = tags$button(id = "act", "Go")
  ))
  expect_match(
    html,
    'cerebro-viz-page-heading[\\s\\S]{0,80}<h1>T</h1>[\\s\\S]{0,120}cerebro-page-actions[\\s\\S]{0,60}id="act"',
    perl = TRUE
  )
  no_act <- as.character(cerebroResultPage("T", "c", "r", "i"))
  expect_false(grepl("cerebro-page-actions", no_act, fixed = TRUE))
})
```

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement `actions`.** Signature gains `actions = NULL`; the heading becomes:

```r
    div(
      class = "cerebro-viz-page-heading",
      h1(title),
      if (!is.null(actions)) div(class = "cerebro-page-actions", actions)
    ),
```

CSS:

```css
.cerebro-viz-page-heading:has(.cerebro-page-actions) {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
}
.cerebro-page-actions { display: inline-flex; gap: 6px; }
.cerebro-page-actions .btn {
  height: 30px; padding: 0 10px;
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 12.5px;
}
#shiny-tab-markerGenes .box:fullscreen {
  overflow: auto; padding: 16px; background: var(--c-bg);
}
```

- [ ] **Step 4: Marker buttons.** In `tab_marker_genes`, pass:

```r
    actions = tagList(
      tags$button(
        type = "button", class = "btn btn-default", id = "marker_genes_export",
        title = "Download the volcano plot as PNG",
        icon("download"), "Export view"
      ),
      tags$button(
        type = "button", class = "btn btn-default", id = "marker_genes_fullscreen",
        title = "Full screen", `aria-label` = "Full screen",
        icon("expand")
      )
    ),
```

Add to `marker_genes_script` (inside its IIFE):

```js
  document.addEventListener('click', function (e) {
    var fs = e.target.closest('#marker_genes_fullscreen');
    if (fs) {
      var panel = document.querySelector('#shiny-tab-markerGenes .box');
      if (!panel) return;
      if (document.fullscreenElement) document.exitFullscreen();
      else if (panel.requestFullscreen) panel.requestFullscreen();
      return;
    }
    if (!e.target.closest('#marker_genes_export')) return;
    var svg = document.querySelector('#shiny-tab-markerGenes .cn-mk-volcano-svg');
    if (!svg) return;
    var copy = svg.cloneNode(true);
    var src = svg.querySelectorAll('*'), dst = copy.querySelectorAll('*');
    for (var i = 0; i < src.length; i++) {
      var cs = getComputedStyle(src[i]);
      dst[i].setAttribute('style', ['fill', 'fill-opacity', 'stroke', 'stroke-width',
        'stroke-dasharray', 'font', 'font-size', 'font-weight', 'font-family']
        .map(function (p) { return p + ':' + cs.getPropertyValue(p); }).join(';'));
    }
    var rect = svg.getBoundingClientRect(), scale = 2;
    copy.setAttribute('width', rect.width); copy.setAttribute('height', rect.height);
    var url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],
      { type: 'image/svg+xml' }));
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas');
      c.width = rect.width * scale; c.height = rect.height * scale;
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.scale(scale, scale); ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      var active = document.querySelector('#shiny-tab-markerGenes .cn-mk-rail-btn.is-active');
      var level = active && active.dataset.level;
      var name = 'marker_genes' + (level ? '_' + level.replace(/\W+/g, '_') : '') + '.png';
      c.toBlob(function (b) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(b); a.download = name; a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      });
    };
    img.src = url;
  });
```

- [ ] **Step 5: Run** `test-marker-overview.R` (new test and the 120-153 ordering test) and `test-viewer-accessibility-design.R`: PASS. **Restart the app** (`shiny_UI.R` changed), click both buttons, open the PNG.

- [ ] **Step 6: Commit** `feat(markers): fullscreen and volcano export actions`

### Task 8: Column-group header row on the marker table

A second header row above the column names: Identification / Statistics / Detection frequency / Significance & localization, computed from the visible headers, rebuilt on draw, column visibility change and reorder. Client-only; the table data, sorting and filters are untouched.

**Files:**
- Modify: `inst/viewer/marker_genes/UI.R` (`marker_genes_script`)
- Modify: `inst/viewer/www/custom.css`

- [ ] **Step 1: Implement** in `marker_genes_script`:

```js
  function markerColumnGroup(name) {
    name = name.toLowerCase();
    if (/adj|surface/.test(name)) return 'Significance & localization';
    if (/^pct|pct\.|percent/.test(name)) return 'Detection frequency';
    if (/p_?val|log|fc/.test(name)) return 'Statistics';
    return 'Identification';
  }
  function markerColumnGroups() {
    var head = document.querySelector('#marker_genes_table .dataTables_scrollHead thead') ||
      document.querySelector('#marker_genes_table table.dataTable thead');
    if (!head) return;
    var old = head.querySelector('tr.cn-colgroup');
    if (old) old.remove();
    var names = head.querySelector('tr:not(.cn-colgroup)');
    if (!names) return;
    var spans = [];
    Array.prototype.forEach.call(names.children, function (th) {
      var g = markerColumnGroup(th.textContent.trim());
      var last = spans[spans.length - 1];
      if (last && last.g === g) last.n++; else spans.push({ g: g, n: 1 });
    });
    var tr = document.createElement('tr');
    tr.className = 'cn-colgroup';
    tr.innerHTML = spans.map(function (s) {
      return '<th colspan="' + s.n + '" scope="colgroup">' + s.g + '</th>';
    }).join('');
    head.insertBefore(tr, head.firstChild);
  }
  $(document).on('draw.dt column-visibility.dt column-reorder.dt', '#marker_genes_table', function () {
    setTimeout(markerColumnGroups, 0);
  });
```

(If `marker_genes_script` already has a `draw.dt` handler, call `markerColumnGroups()` from it instead of adding a second binding.)

CSS:

```css
body #marker_genes_table thead tr.cn-colgroup th {
  padding: 6px 12px !important;
  background: var(--c-surface-2);
  border-bottom: 1px solid var(--c-border) !important;
  border-left: 1px solid var(--c-border) !important;
  color: var(--c-text-2);
  font-size: 10.5px !important;
  letter-spacing: 0.06em;
  text-align: left !important;
}
body #marker_genes_table thead tr.cn-colgroup th:first-child { border-left: 0 !important; }
```

- [ ] **Step 2: Verify in browser:** group row aligned with columns at load; hide a column via Column visibility and the spans shrink; drag-reorder a column and the spans regroup; sort and filter still work; the hidden header copy in `.dataTables_scrollBody` has no extra band.

- [ ] **Step 3: Commit** `feat(markers): column group header row`

### Task 9: Verification

- [ ] Browser pass on http://127.0.0.1:5920 for Marker genes (B cells, Monocytes, T cells, "All subgroups" on), Enriched pathways, Most expressed genes, Groups, Gene expression selected-cells table: screenshot each and compare Marker genes with `.stitch/designs/marker-genes-6-structured-well.png`.
- [ ] `scripts/precheck.sh fast` (air + full testthat) and paste the summary.
- [ ] Before any PR: bump `DESCRIPTION` version, `inst/app.R` `cerebro_version`, and add a `NEWS.md` entry under a new unreleased heading (project conventions).
