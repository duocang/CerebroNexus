# ST-04 to ST-06: how the statistics pages are put in the app (spec 7.3).

test_that("each page has a hidden block with its own controls, made once", {
  html <- as.character(htmltools::renderTags(vapp_stat_pages_ui())$html)
  for (page in c("marker_genes", "most_expressed_genes", "enriched_pathways")) {
    expect_match(html, sprintf('id="cnx-stat-%s"', page), fixed = TRUE)
    expect_match(html, sprintf('id="%s-first"', page), fixed = TRUE)
    expect_match(html, sprintf('id="%s-second"', page), fixed = TRUE)
    expect_match(html, sprintf('id="%s-table"', page), fixed = TRUE)
  }
  expect_match(html, 'id="cnx-stat-immune_repertoire"', fixed = TRUE)
  expect_match(html, 'id="immune_repertoire-definition"', fixed = TRUE)
  # every block is hidden until its page is opened
  expect_match(html, 'id="cnx-stat-hla_tcr_motifs"', fixed = TRUE)
  expect_match(html, 'id="hla_tcr_motifs-allele"', fixed = TRUE)
  expect_match(html, 'id="hla_tcr_motifs-summary-table"', fixed = TRUE)
  for (page in c("extra_material", "gene_id_conversion", "about")) {
    expect_match(html, sprintf('id="cnx-stat-%s"', page), fixed = TRUE)
  }
  expect_equal(lengths(regmatches(html, gregexpr("cnx-stat-block", html))), 8L)
  expect_equal(lengths(regmatches(html, gregexpr('hidden', html))) >= 8L, TRUE)
  # no control is made by the server (spec 7.3): the places the server writes
  # are the hosts of the immune and Extra material figures, so that plotly's
  # script comes with the first figure and not with every page
  expect_equal(
    lengths(regmatches(html, gregexpr("shiny-html-output", html))),
    2L
  )
  expect_match(html, 'id="immune_repertoire-figure_host"', fixed = TRUE)
  expect_false(grepl("plotly", html, fixed = TRUE))
})

test_that("the pages of the app are the ones the Viewer lists, each with a server", {
  pages <- vapp_stat_pages()
  expect_equal(
    vapply(pages, function(p) p$page, ""),
    c(
      "marker_genes",
      "most_expressed_genes",
      "enriched_pathways",
      "immune_repertoire",
      "hla_tcr_motifs",
      "extra_material",
      "gene_id_conversion",
      "about"
    )
  )
  for (p in pages) {
    # a page that depends on the app's setup asks for it by name
    expect_equal(
      head(names(formals(p$server)), 4L),
      c("id", "dataset", "selection", "palette")
    )
    expect_true(is.function(p$ui))
  }
  expect_true(all(
    vapply(
      pages[c(5L, 8L)],
      function(p) "config" %in% names(formals(p$server)),
      TRUE
    )
  ))
  expect_equal(length(formals(pages[[1L]]$server)), 4L)
})

test_that("the pages are told of a change of data set or colors, not of every selection", {
  opened <- new.env()
  opened$n <- 0L
  fake <- vapp_stats_sample()
  registry <- list(
    open_fingerprint = function(fingerprint) {
      opened$n <- opened$n + 1L
      fake
    }
  )
  server <- function(input, output, session) {
    inputs <- vapp_stat_inputs(input, registry)
    output$fingerprint <- shiny::renderText(inputs$dataset()$fingerprint)
    session$userData$inputs <- inputs
  }
  shiny::testServer(server, {
    view <- function(palette, selection = NULL) {
      list(
        page = "p",
        fingerprint = "cnx1-x",
        selection = selection,
        palette = palette
      )
    }
    expect_null(session$userData$inputs$dataset())
    session$setInputs(cnx_view = view(list(g = list("#111111", "#222222"))))
    expect_equal(
      session$userData$inputs$dataset()$fingerprint,
      fake$fingerprint
    )
    expect_equal(
      session$userData$inputs$palette(),
      list(g = c("#111111", "#222222"))
    )
    expect_equal(opened$n, 1L)
    # the browser sends the same data set again, with other colors
    session$setInputs(cnx_view = view(list(g = list("#333333", "#444444"))))
    expect_equal(
      session$userData$inputs$palette(),
      list(g = c("#333333", "#444444"))
    )
    expect_equal(opened$n, 1L)
    expect_equal(
      session$userData$inputs$dataset()$fingerprint,
      fake$fingerprint
    )
  })
})

test_that("a page is given a data set only while it is the page open, and keeps it after", {
  fake <- vapp_stats_sample()
  registry <- list(open_fingerprint = function(fingerprint) fake)
  server <- function(input, output, session) {
    inputs <- vapp_stat_inputs(input, registry)
    session$userData$mine <- vapp_stat_page_dataset(inputs, "marker_genes")
  }
  shiny::testServer(server, {
    view <- function(page) {
      list(
        page = page,
        fingerprint = "cnx1-x",
        selection = NULL,
        palette = NULL
      )
    }
    session$setInputs(cnx_view = view("projection"))
    expect_null(session$userData$mine())
    session$setInputs(cnx_view = view("marker_genes"))
    expect_equal(session$userData$mine()$fingerprint, fake$fingerprint)
    session$setInputs(cnx_view = view("projection"))
    expect_equal(session$userData$mine()$fingerprint, fake$fingerprint)
  })
})

test_that("a deferred module is bound once and retains its session config", {
  server <- function(input, output, session) {
    registry <- list(open_fingerprint = function(fp) list(fingerprint = fp))
    vapp_stat_pages_session(input, registry, list(package_version = "9.0.0"))
  }
  shiny::testServer(server, {
    view <- function(page) list(page = page, fingerprint = "cnx1-x")
    session$setInputs(cnx_view = view("about"))
    expect_identical(output[["about-version"]], "9.0.0")
    session$setInputs(cnx_view = view("projection"))
    session$setInputs(cnx_view = view("about"))
    expect_identical(output[["about-citation_version"]], "9.0.0")
  })
})

test_that("static statistics blocks match the union of all available pages", {
  config <- list(upload_ui = FALSE)
  attr(config, "available_pages") <- c("markers", "immune", "expression")
  ids <- function(config) vapply(vapp_stat_pages(config), function(p) p$page, "")
  expect_setequal(ids(config), c("marker_genes", "immune_repertoire", "about", "gene_id_conversion"))
  html <- as.character(htmltools::renderTags(vapp_stat_pages_ui(config))$html)
  expect_match(html, "cnx-stat-immune_repertoire")
  expect_false(grepl("cnx-stat-hla_tcr_motifs", html))
  config$upload_ui <- TRUE
  expect_setequal(ids(config), ids(list()))
})
