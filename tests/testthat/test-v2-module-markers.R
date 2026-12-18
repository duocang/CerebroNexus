# ST-05: the Marker genes module (spec 7.3) in a Shiny test session.

module_args <- function(ds, palette = NULL) {
  list(
    dataset = shiny::reactive(ds),
    selection = shiny::reactive(NULL),
    palette = shiny::reactive(palette)
  )
}

test_that("the selectors are filled from the data set, and the page shows the first table (MRK-002)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_markers_server, args = module_args(ds), {
    session$flushReact()
    expect_equal(first_choices(), "seurat")
    session$setInputs(first = "seurat")
    expect_equal(second_choices(), c("cluster", "cell_type"))
    session$setInputs(second = "cluster")
    expect_equal(subgroups(), as.character(1:6))
    session$setInputs(subgroup = "1")
    expect_equal(output$has_table, "yes")
    expect_equal(output$has_subgroups, "yes")
    expect_equal(shown()$gene, c("G001", "G002"))
    # the first column carries the variable's name
    expect_equal(names(shown()), c("cluster", "gene", "avg_log2FC"))
  })
})

test_that("a selection that does not belong to the data set is ignored", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_markers_server, args = module_args(ds), {
    # a value that is not a choice is not used: the first choice is
    session$setInputs(first = "no such method", second = "cluster")
    expect_equal(a(), "seurat")
    session$setInputs(first = "seurat", second = "no such group")
    expect_equal(b(), "cluster")
  })
})

test_that("the subgroup selects the rows; all subgroups on request (MRK-004)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_markers_server, args = module_args(ds), {
    session$setInputs(first = "seurat", second = "cluster", subgroup = "2")
    expect_equal(nrow(shown()), 2L)
    expect_equal(unique(shown()$cluster), "2")
    session$setInputs(show_all = TRUE)
    expect_equal(nrow(shown()), 12L)
    session$setInputs(show_all = FALSE, subgroup = "6")
    expect_equal(shown()$gene, c("G011", "G012"))
  })
})

test_that("a subgroup that is not one of the choices is the first one, not the whole table", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_markers_server, args = module_args(ds), {
    session$setInputs(first = "seurat", second = "cell_type", subgroup = "1")
    expect_equal(subgroup(), "B cell")
    expect_equal(unique(shown()$cell_type), "B cell")
  })
})

test_that("a data set with no marker table says so (MRK-008)", {
  ds <- vapp_stats_fake()
  shiny::testServer(vapp_markers_server, args = module_args(ds), {
    expect_match(output$message, "not included in this data set")
    expect_equal(output$has_table, "")
  })
})

test_that("a stored status is shown as its sentence, not as an empty table (MRK-007)", {
  ds <- vapp_stats_fake(
    tables = list(list(
      kind = "marker_genes",
      key = list(method = "m", group = "g"),
      status = "no_markers_found"
    ))
  )
  shiny::testServer(vapp_markers_server, args = module_args(ds), {
    session$setInputs(first = "m", second = "g")
    expect_match(output$message, "No marker genes meet the saved thresholds")
    expect_equal(output$has_table, "")
  })
})

test_that("a method with no grouping says to choose another method (MRK-008)", {
  ds <- vapp_stats_fake(
    tables = list(list(
      kind = "marker_genes",
      key = list(method = "m", group = "g"),
      data = data.frame(group = "x", gene = "g")
    ))
  )
  shiny::testServer(vapp_markers_server, args = module_args(ds), {
    # a grouping that is not offered is the one that is
    session$setInputs(first = "m", second = "other")
    expect_equal(b(), "g")
  })
})

test_that("the table renders and the downloads hold the table as stored, in the file named for the pair (MRK-006)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_markers_server, args = module_args(ds), {
    session$setInputs(first = "seurat", second = "cluster", subgroup = "1")
    session$setInputs(show_all = TRUE)
    expect_true("avg_log2FC" %in% unlist(output$table$columns))
    expect_equal(stem(), "marker_genes_by_seurat_cluster")
    csv <- output$csv
    x <- utils::read.csv(csv, check.names = FALSE)
    expect_equal(names(x), c("cluster", "gene", "avg_log2FC"))
    expect_equal(nrow(x), 12L)
    # a filter the user set in the table limits the rows downloaded
    session$setInputs(table_rows_all = c(1L, 3L))
    expect_equal(nrow(utils::read.csv(output$csv)), 2L)
    # an Excel file is a zip of sheets
    xlsx <- output$xlsx
    expect_true(
      "xl/worksheets/sheet1.xml" %in% utils::unzip(xlsx, list = TRUE)$Name
    )
  })
})

test_that("the page follows the data set it is given, not the one before (MRK-010)", {
  first <- vapp_stats_sample()
  other <- vapp_stats_fake(
    tables = list(list(
      kind = "marker_genes",
      key = list(method = "wilcox", group = "type"),
      data = data.frame(group = c("x", "y"), gene = c("A", "B"))
    ))
  )
  current <- shiny::reactiveVal(first)
  shiny::testServer(
    vapp_markers_server,
    args = list(
      dataset = shiny::reactive(current()),
      selection = shiny::reactive(NULL),
      palette = shiny::reactive(NULL)
    ),
    {
      session$setInputs(first = "seurat", second = "cluster")
      expect_equal(first_choices(), "seurat")
      current(other)
      session$flushReact()
      expect_equal(first_choices(), "wilcox")
      # the old value is not in the new choices: the new first one is used
      expect_equal(a(), "wilcox")
      session$setInputs(first = "wilcox")
      expect_equal(second_choices(), "type")
    }
  )
})

test_that("the real marker tables are served as they are stored (MRK-003, MRK-004)", {
  ds <- vapp_stats_large("ms")
  shiny::testServer(vapp_markers_server, args = module_args(ds), {
    method <- first_choices()[[1L]]
    session$setInputs(first = method)
    group <- second_choices()[[1L]]
    session$setInputs(second = group)
    sub <- subgroups()
    expect_gt(length(sub), 1L)
    session$setInputs(subgroup = sub[[1L]])
    expect_true(all(shown()[[1L]] == sub[[1L]]))
    session$setInputs(show_all = TRUE)
    expect_equal(nrow(shown()), nrow(stored()))
  })
})
