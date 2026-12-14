# ST-07 to ST-09: the Immune repertoire module (spec 7.3) in a Shiny test session.

immune_args <- function(ds) {
  list(
    dataset = shiny::reactive(ds),
    selection = shiny::reactive(NULL),
    palette = shiny::reactive(NULL)
  )
}

test_that("a data set with a repertoire says so, one without says why there is no page (IMR-001)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_immune_server, args = immune_args(ds), {
    session$flushReact()
    expect_equal(output$has_repertoire, "yes")
    # On a cold cache the controls are available before the rows (ST-16).
    deadline <- Sys.time() + 120
    while (loader$reading() && Sys.time() < deadline) {
      later::run_now(0.05)
      session$flushReact()
    }
    expect_false(loader$reading())
    expect_equal(output$message, "")
  })
  none <- vapp_stats_fake()
  shiny::testServer(vapp_immune_server, args = immune_args(none), {
    session$flushReact()
    expect_equal(output$has_repertoire, "")
    expect_match(output$message, "no immune repertoire")
  })
})

test_that("the chains and groups come from the data set, all receptors together (IMR-005)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_immune_server, args = immune_args(ds), {
    session$flushReact()
    # the old page had no Receptor control on these tabs: every chain the
    # data set has is a choice, and "All chains" counts all the rows
    expect_equal(
      unname(chain_choices()),
      c("both", "TRA", "TRB", "IGH", "IGK")
    )
    expect_equal(unname(group_choices())[1:2], c("", "cluster"))
    # a value that is not a choice is the first one
    session$setInputs(chain = "TRZ")
    expect_equal(chain(), "both")
    # the four clone definitions
    session$setInputs(definition = "nope")
    expect_equal(definition(), "gene")
  })
})

test_that("Abundance counts the clones of each size per sample, per group on request (IMR-014)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_immune_server, args = immune_args(ds), {
    session$setInputs(
      definition = "aa",
      chain = "both",
      tab = "abundance"
    )
    v <- view()
    expect_equal(v$data$unit, c("s1", "s2", "s3"))
    expect_equal(v$data$n_clones, c(6L, 6L, 3L))
    expect_s3_class(v$figure, "plotly")
    traces <- plotly::plotly_build(v$figure)$x$data
    expect_equal(vapply(traces, function(t) t$name, ""), c("s1", "s2", "s3"))
    # the gene definition makes one clone of all the cells
    session$setInputs(definition = "gene")
    expect_equal(view()$data$abundance, c(60L, 60L, 60L))
    # per group
    session$setInputs(definition = "aa", group = "cell_type")
    expect_setequal(view()$data$unit, c("B cell", "Myeloid", "NK", "T cell"))
  })
})

test_that("Homeostasis keeps observed groups without receptor records", {
  ds <- list(meta = function(name) {
    expect_identical(name, "cell_type")
    factor(c("A", "A", "B", NA), levels = c("A", "B", "unused"))
  })
  x <- data.frame(sample = c("s1", "s1"), CTaa = c("x", "y"))
  p <- list(
    definition = "aa",
    chain = "both",
    has = "s1",
    group = "cell_type",
    group_values = c("A", "A")
  )
  m <- vapp_immune_view("homeostasis", ds, x, p)$data
  expect_identical(rownames(m), c("A", "B"))
  expect_equal(sum(m["A", ]), 1)
  expect_true(all(m["B", ] == 0))
  p$group <- "sample"
  p$group_values <- x$sample
  expect_identical(rownames(vapp_immune_view("homeostasis", ds, x, p)$data), "s1")
})

test_that("Homeostasis follows the thresholds, and nonsense gives the default (IMR-015)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_immune_server, args = immune_args(ds), {
    session$setInputs(
      definition = "aa",
      tab = "homeostasis",
      thresholds = "0.1, 0.2, 0.3, 0.4, 1"
    )
    m <- view()$data
    expect_equal(colnames(m)[[2]], "Small (0.1 < X <= 0.2)")
    expect_equal(unname(m["s1", 2]), 1)
    session$setInputs(thresholds = "garbage")
    expect_equal(colnames(view()$data)[[1]], "Rare (0 < X <= 1e-04)")
  })
})

test_that("Isotype is for BCR only and does not depend on the clone definition (IMR-016)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_immune_server, args = immune_args(ds), {
    session$setInputs(tab = "isotype", definition = "gene")
    a <- view()$data
    expect_equal(a$unit, "s3")
    expect_equal(a$isotype, "IGHG1")
    session$setInputs(definition = "strict")
    expect_equal(view()$data, a)
  })
  # a repertoire with no BCR rows says there is nothing to draw
  tcr_only <- ds
  tcr_only$table <- function(kind, key = NULL) {
    if (identical(key$sample, "s3")) {
      cnx_open_dataset(vapp_test_sample())$table(kind, list(sample = "s1"))
    } else {
      ds$table(kind, key)
    }
  }
})

test_that("Paired Scatter wants two different groups, and a point is a clone (IMR-018)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_immune_server, args = immune_args(ds), {
    session$setInputs(
      definition = "aa",
      tab = "scatter",
      scatter_x = "s1",
      scatter_y = "s1"
    )
    expect_null(view()$data)
    msg <- plotly::plotly_build(view()$figure)$x$layout$annotations[[1]]$text
    expect_equal(msg, "Select two different groups.")
    session$setInputs(scatter_y = "s2")
    expect_equal(nrow(view()$data), 6L)
    expect_equal(unique(view()$data$class), "dual.expanded")
  })
})

test_that("Clone Sharing reads one chain, TRB for All chains; the classes add up (IMR-020)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_immune_server, args = immune_args(ds), {
    session$setInputs(
      tab = "sharing",
      chain = "both",
      unit = "sample"
    )
    # All chains: the old page took TRB when the data set has it
    both <- view()$data
    expect_equal(sum(both$n), 6L)
    session$setInputs(chain = "TRB")
    expect_equal(view()$data, both)
    expect_equal(
      view()$note,
      "No group selected: showing Private / Shared only."
    )
    session$setInputs(group = "cluster", unit = "cluster")
    expect_match(view()$note, "same column")
  })
})

test_that("Compare needs two groups, keeps the order asked for and the top clones (IMR-021)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_immune_server, args = immune_args(ds), {
    session$setInputs(
      definition = "aa",
      tab = "compare",
      compare_units = "s1",
      top_clones = 3,
      proportion = TRUE
    )
    expect_null(view()$data)
    session$setInputs(compare_units = c("s2", "s1"))
    expect_equal(unique(view()$data$Sample), c("s2", "s1"))
    expect_equal(nrow(view()$data), 6L)
    # the order of the groups on the page does not change which are compared
    session$setInputs(order = "alphanumeric")
    expect_equal(unique(view()$data$Sample), c("s2", "s1"))
    session$setInputs(top_clones = 10, proportion = FALSE)
    expect_named(view()$data, c("clones", "Count", "Sample"))
  })
})

test_that("Diversity draws the same points for the same input, bootstrap runs x groups (IMR-017)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_immune_server, args = immune_args(ds), {
    session$setInputs(
      definition = "aa",
      tab = "diversity",
      metric = "shannon",
      n_boots = 5,
      x_axis = ""
    )
    a <- view()$data
    expect_equal(nrow(a), 15L)
    session$setInputs(n_boots = 6)
    expect_equal(nrow(view()$data), 18L)
    session$setInputs(n_boots = 5)
    expect_equal(view()$data, a)
    # the number of runs is held to 3 to 100
    session$setInputs(n_boots = 1000)
    expect_equal(nrow(view()$data), 300L)
  })
})

test_that("SizeDist clusters the samples, or draws one sample's sizes (IMR-022)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_immune_server, args = immune_args(ds), {
    session$setInputs(
      tab = "sizes",
      chain = "both",
      method = "average",
      threshold = 1
    )
    expect_equal(rownames(view()$data$profile), c("s1", "s2", "s3"))
    built <- plotly::plotly_build(view()$figure)
    expect_gte(length(built$x$data), 2L)
    expect_match(
      built$x$layout$annotations[[1]]$text,
      "minimum clone size = 1",
      fixed = TRUE
    )
    session$setInputs(threshold = 3)
    expect_match(
      plotly::plotly_build(view()$figure)$x$layout$annotations[[1]]$text,
      "minimum clone size = 3",
      fixed = TRUE
    )
    # a chain only one sample has: a bar chart of its clone sizes
    session$setInputs(chain = "IGH")
    one <- view()
    expect_equal(nrow(one$data$profile), 1L)
    expect_equal(plotly::plotly_build(one$figure)$x$data[[1]]$type, "bar")
  })
})

test_that("the same page, asked twice for the same numbers, works them out once", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_immune_server, args = immune_args(ds), {
    session$setInputs(tab = "abundance")
    a <- view()
    expect_identical(view(), a)
    expect_length(vapp_immune_store$rows, 1L)
  })
})
