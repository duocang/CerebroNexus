# The frame of the result pages as the old Viewer laid it out (VP-05): a page
# heading, a toolbar with the selectors, a box with a title, an "info" button and
# a fold button, switches in the old words, and the "Download" button in the
# table's own toolbar.

frame_html <- function(ui) {
  html <- as.character(htmltools::renderTags(ui)$html)
  # the markup is written with line breaks between the tags: look at it without
  gsub(">\\s+<", "><", html)
}

frame_has <- function(html, ...) {
  for (x in c(...)) {
    expect_true(grepl(x, html, fixed = TRUE), info = x)
  }
}

test_that("a table page has the page's name, a toolbar and a box with its info button and fold button", {
  html <- frame_html(vapp_markers_ui("marker_genes"))
  frame_has(
    html,
    '<div class="cnx-page-heading"><h1>Marker genes</h1></div>',
    "cnx-rpage-toolbar",
    '<section class="cnx-card cnx-box cnx-rpage-box"',
    # the title of the box and the small "info" button after it
    '<h3 id="marker_genes-box-title">Marker genes</h3>',
    "data-cnx-info",
    'data-cnx-title="Marker genes"',
    'data-cnx-body-id="marker_genes-box-info"',
    ">info</button>",
    "Show additional information for this panel.",
    # the text it opens sits in a template, with its markup
    '<template id="marker_genes-box-info">',
    "<b>Show results for all subgroups (no pre-filtering)</b>",
    # the fold button
    "data-cnx-fold",
    'aria-controls="marker_genes-box-body"',
    "#cnx-icon-minus"
  )
  # the selectors are in the toolbar, before the box
  at <- function(x) regexpr(x, html, fixed = TRUE)[[1L]]
  expect_lt(at('for="marker_genes-first"'), at("<section"))
  expect_lt(at('for="marker_genes-second"'), at("<section"))
  expect_lt(at(">Method<"), at(">Grouping variable<"))
  # the old page had no "Info" button in the heading (that is the pages with a subtitle)
  expect_false(grepl("cnx-page-info", html, fixed = TRUE))
})

test_that("the switches are in the old words, with their colons and the British spelling", {
  html <- frame_html(vapp_markers_ui("marker_genes"))
  frame_has(
    html,
    "Show results for all subgroups (no pre-filtering):",
    "Automatically format numbers:",
    "Highlight values with colours:",
    "Filter results for subgroup:",
    'role="switch"',
    'id="marker_genes-show_all"',
    'id="marker_genes-format"',
    'id="marker_genes-highlight"'
  )
  # a checkbox the browser draws as a switch, on by default except the first
  expect_match(
    html,
    'id="marker_genes-format" type="checkbox" role="switch" checked',
    fixed = TRUE
  )
  expect_false(grepl(
    'id="marker_genes-show_all" type="checkbox" role="switch" checked',
    html,
    fixed = TRUE
  ))
  expect_false(grepl("Highlight values with colors", html, fixed = TRUE))
})

test_that("the downloads are the table's own: the links are there but out of sight", {
  html <- frame_html(vapp_pathways_ui("enriched_pathways"))
  frame_has(
    html,
    '<div class="cnx-result-downloads" hidden>',
    'id="enriched_pathways-csv"',
    'id="enriched_pathways-xlsx"'
  )
})

test_that("Most expressed genes has the grouping in the toolbar, the metric in the box and one switch", {
  html <- frame_html(vapp_mostexpr_ui("most_expressed_genes"))
  frame_has(
    html,
    "<h1>Most expressed genes</h1>",
    "Grouping variable",
    "Expression metric:",
    "Show results for all subgroups (no pre-filtering):"
  )
  expect_false(grepl("Automatically format numbers", html, fixed = TRUE))
  expect_false(grepl("Highlight values with colours:", html, fixed = TRUE))
  at <- function(x) regexpr(x, html, fixed = TRUE)[[1L]]
  expect_lt(at('for="most_expressed_genes-first"'), at("<section"))
  expect_gt(at('for="most_expressed_genes-second"'), at("<section"))
  # the formula of the mean is its own line
  frame_has(html, "most_expressed_genes-formula")
})

test_that("Extra material has the old labels with their colons and its three switches", {
  html <- frame_html(vapp_extra_ui("extra_material"))
  frame_has(
    html,
    "<h1>Extra material</h1>",
    "Material type:",
    "File:",
    "Table:",
    "Plot:",
    "Automatically format numbers:",
    "Highlight values with colours:",
    "Make plot interactive:",
    "Browse tables and ggplot2 plots included with this dataset."
  )
})

test_that("the table has a Download button with CSV and Excel that press the links of the page", {
  x <- data.frame(group = c("a", "b"), gene = c("g1", "g2"), v = c(1, 2))
  w <- vapp_result_datatable(
    x,
    downloads = c(csv = "p-csv", xlsx = "p-xlsx")
  )
  buttons <- w$x$options$buttons
  expect_equal(buttons[[1L]], "colvis")
  menu <- buttons[[2L]]
  expect_equal(menu$extend, "collection")
  expect_equal(menu$text, "Download")
  expect_equal(vapply(menu$buttons, function(b) b$text, ""), c("CSV", "Excel"))
  expect_match(as.character(menu$buttons[[1L]]$action), "p-csv", fixed = TRUE)
  expect_match(as.character(menu$buttons[[2L]]$action), "p-xlsx", fixed = TRUE)
  # a table made without the links has the column menu only
  expect_equal(vapp_result_datatable(x)$x$options$buttons, list("colvis"))
})

test_that("a table is striped, bordered and condensed, and its filter fields say what they filter", {
  x <- data.frame(group = c("a", "b"), v = c(1, 2))
  w <- vapp_result_datatable(x)
  expect_match(w$x$container, "stripe", fixed = TRUE)
  expect_equal(w$x$options$dom, "Bfrtlip")
  expect_equal(w$x$options$lengthMenu, c(20, 50, 100))
  expect_equal(w$x$options$pageLength, 20)
  expect_match(w$x$options$initComplete, "'Filter '", fixed = TRUE)
  expect_match(
    w$x$container,
    "stripe table-bordered table-condensed",
    fixed = TRUE
  )
})

test_that("the highlight colours are the old Viewer's", {
  expect_equal(VAPP_RESULT_ACCENT, "#f97316")
  expect_equal(VAPP_RESULT_SIGNAL, "#2f6fd6")
  expect_equal(VAPP_RESULT_UP, "#4c9a6b")
  expect_equal(VAPP_RESULT_DOWN, "#c05b5b")
  ramp <- vapp_result_ramp()
  expect_equal(length(ramp), 102L)
  expect_equal(toupper(ramp[[1L]]), "#FFFFFF")
  expect_equal(tolower(ramp[[102L]]), "#f97316")
})

test_that("a long text column is kept in view where the page says so", {
  x <- data.frame(g = c("a", "b"), long = strrep("x", 300L))
  hidden <- function(w) {
    unlist(lapply(w$x$options$columnDefs, function(d) {
      if (isFALSE(d$visible)) d$targets
    }))
  }
  expect_equal(hidden(vapp_result_datatable(x)), 1)
  expect_null(hidden(vapp_result_datatable(x, hide_long = FALSE)))
})

test_that("the cell barcodes are in a monospace face", {
  x <- data.frame(cell_barcode = c("AAAC", "AAAG"), n = 1:2)
  w <- vapp_result_datatable(x)
  expect_match(
    paste(w$x$options$rowCallback, collapse = ""),
    "courier",
    fixed = TRUE
  )
})

test_that("group colours keep readable ink on both light and dark backgrounds", {
  expect_equal(
    vapp_result_ink(c(a = "#FFC312", b = "#101020", c = "#FFFFFF")),
    c("#000000", "#FFFFFF", "#000000")
  )
})
