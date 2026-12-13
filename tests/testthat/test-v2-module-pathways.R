# ST-06: the Enriched pathways module (spec 7.3) in a Shiny test session.

pathways_args <- function(ds) {
  list(
    dataset = shiny::reactive(ds),
    selection = shiny::reactive(NULL),
    palette = shiny::reactive(NULL)
  )
}

enrichr_table <- function() {
  data.frame(
    group = c("a", "a", "b"),
    db = c("GO", "KEGG", "GO"),
    Term = c("t1", "t2", "t3"),
    Overlap = c("1/10", "2/10", "3/10"),
    P.value = c(0.01, 0.2, 0.3),
    Adjusted.P.value = c(0.02, 0.3, 0.4),
    Old.P.value = c(0.5, 0.6, 0.7),
    Old.Adjusted.P.value = c(0.8, 0.9, 1),
    Odds.Ratio = c(2, 3, 4),
    Combined.Score = c(10.5, 20.5, 30.5),
    Genes = c("G1;G2", "G3", "G4"),
    stringsAsFactors = FALSE
  )
}

test_that("a stored result with rows is a table with the subgroup selector (ENR-002, ENR-004)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_pathways_server, args = pathways_args(ds), {
    session$setInputs(first = "enrichr", second = "cluster")
    expect_equal(subgroups(), c("1", "2"))
    session$setInputs(subgroup = "1")
    expect_equal(shown()$pathway, c("Cell cycle", "Apoptosis"))
    expect_equal(output$has_table, "yes")
    session$setInputs(show_all = TRUE)
    expect_equal(nrow(shown()), 3L)
  })
})

test_that("a grouping with no enriched pathway shows the sentence of its status (ENR-007)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_pathways_server, args = pathways_args(ds), {
    session$setInputs(first = "enrichr", second = "cell_type")
    expect_match(
      output$message,
      "found no enriched pathways for this grouping variable"
    )
    expect_equal(output$has_table, "")
    expect_equal(output$has_subgroups, "")
  })
})

test_that("each stored status has its own sentence (ENR-007)", {
  for (status in c(
    "no_markers_found",
    "no_pathways_found",
    "no_gene_sets_enriched"
  )) {
    ds <- vapp_stats_fake(
      tables = list(list(
        kind = "enriched_pathways",
        key = list(method = "m", group = "g"),
        status = status
      ))
    )
    shiny::testServer(vapp_pathways_server, args = pathways_args(ds), {
      session$setInputs(first = "m", second = "g")
      expect_equal(output$message, vapp_pathways_source()$statuses[[status]])
    })
  }
})

test_that("an Enrichr table starts without its older p-value columns, which stay in the table (ENR-003)", {
  ds <- vapp_stats_fake(
    tables = list(list(
      kind = "enriched_pathways",
      key = list(method = "enrichr", group = "g"),
      data = enrichr_table()
    ))
  )
  shiny::testServer(vapp_pathways_server, args = pathways_args(ds), {
    session$setInputs(first = "enrichr", second = "g", subgroup = "a")
    x <- shown()
    expect_true(all(c("Old.P.value", "Old.Adjusted.P.value") %in% names(x)))
    expect_equal(
      source_hidden <- vapp_pathways_hidden(x),
      c("Old.P.value", "Old.Adjusted.P.value")
    )
    # the widget hides exactly them (0-based positions)
    w <- vapp_result_datatable(x, hide = source_hidden)
    hidden <- unlist(lapply(
      w$x$options$columnDefs,
      function(d) if (isFALSE(d$visible)) d$targets
    ))
    expect_equal(hidden, match(source_hidden, names(x)) - 1L)
    expect_match(output$table, "Old.P.value", fixed = TRUE)
  })
})

test_that("the files are named for the method and the grouping (ENR-006)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_pathways_server, args = pathways_args(ds), {
    session$setInputs(first = "enrichr", second = "cluster", show_all = TRUE)
    expect_equal(stem(), "enriched_pathways_by_enrichr_cluster")
    x <- utils::read.csv(output$csv, check.names = FALSE)
    expect_equal(names(x), c("cluster", "pathway", "p_adj"))
    expect_equal(nrow(x), 3L)
  })
})

test_that("a data set without enrichment says so (ENR-001, ENR-008)", {
  shiny::testServer(
    vapp_pathways_server,
    args = pathways_args(vapp_stats_fake()),
    {
      expect_match(output$message, "not included in this data set")
    }
  )
})
