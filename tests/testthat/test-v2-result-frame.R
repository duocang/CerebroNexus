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

test_that("table payload associates both download links with the controls", {
  x <- data.frame(group = c("a", "b"), gene = c("g1", "g2"), v = c(1, 2))
  links <- c(csv = "p-csv", xlsx = "p-xlsx")
  payload <- vapp_result_datatable(x, downloads = links)
  expect_identical(unlist(payload$downloads), links)
  expect_null(vapp_result_datatable(x)$downloads)
  expect_true(payload$filter)
  expect_identical(unlist(payload$pageLengths), c(20L, 50L, 100L))
  expect_identical(payload$pageLength, 20L)
})

test_that("a long text column is kept in view where the page says so", {
  x <- data.frame(g = c("a", "b"), long = strrep("x", 300L))
  expect_identical(unlist(vapp_result_datatable(x)$hide), "long")
  expect_length(vapp_result_datatable(x, hide_long = FALSE)$hide, 0L)
})
