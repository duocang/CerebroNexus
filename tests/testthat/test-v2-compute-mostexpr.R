# ST-04: the Most expressed genes page's source (features/most-expressed-genes.md).

test_that("the page offers the groupings that have a stored table or group statistics (MEG-002)", {
  ds <- vapp_stats_sample()
  src <- vapp_mostexpr_source()
  expect_equal(src$first(ds), c("cluster", "sample", "cell_type", "phase"))
  expect_equal(
    unname(src$second(ds, "cluster")),
    c("stored", "mean")
  )
  expect_equal(
    names(src$second(ds, "cluster")),
    c("Stored expression score (pct)", "Mean expression")
  )
  # a grouping with group statistics only offers the mean
  expect_equal(unname(src$second(ds, "sample")), "mean")
  expect_equal(src$labels[["first"]], "Grouping variable")
  expect_equal(src$labels[["second"]], "Expression metric:")
  # the metric is chosen in the box, the grouping in the toolbar
  expect_equal(src$toolbar, "first")
  expect_equal(src$switches, "show_all")
  expect_false(src$hide_long)
})

test_that("a data set with neither has nothing to choose, and says so (MEG-002, MEG-003)", {
  ds <- vapp_stats_fake()
  src <- vapp_mostexpr_source()
  expect_equal(src$first(ds), character())
  expect_match(
    src$messages$not_included,
    "Expression summaries are not included"
  )
  expect_match(src$messages$no_groups, "no stored expression summary")
})

test_that("a stored table with no rows, or a status, is not a metric", {
  ds <- vapp_stats_fake(
    tables = list(
      list(
        kind = "most_expressed_genes",
        key = list(group = "a"),
        data = data.frame(
          group = character(),
          gene = character(),
          pct = numeric()
        )
      ),
      list(
        kind = "most_expressed_genes",
        key = list(group = "b"),
        status = "no_markers_found"
      ),
      list(
        kind = "most_expressed_genes",
        key = list(group = "c"),
        data = data.frame(group = "x", gene = "g", pct = 1)
      )
    )
  )
  expect_equal(vapp_mostexpr_groups(ds), "c")
  expect_equal(unname(vapp_mostexpr_metrics(ds, "a")), character())
  expect_equal(unname(vapp_mostexpr_metrics(ds, "c")), "stored")
})

test_that("within a level the genes run from the highest value, equal values in gene order (MEG-005)", {
  m <- matrix(
    c(1, 3, 3, 2, NA, 5, 5, 5),
    nrow = 4,
    dimnames = list(c("g1", "g2", "g3", "g4"), c("a", "b"))
  )
  x <- vapp_mostexpr_long(m)
  expect_equal(names(x), c("group", "gene", "value"))
  expect_equal(x$gene[x$group == "a"], c("g2", "g3", "g4", "g1"))
  # a missing value has no row
  expect_equal(x$gene[x$group == "b"], c("g2", "g3", "g4"))
  expect_equal(x$value[x$group == "b"], c(5, 5, 5))
  # a level, or some of them
  expect_equal(unique(vapp_mostexpr_long(m, "b")$group), "b")
  expect_equal(nrow(vapp_mostexpr_long(m, character())), 0L)
})

test_that("the mean expression table is made level by level from the group statistics (MEG-004)", {
  ds <- vapp_stats_sample()
  lazy <- vapp_mostexpr_source()$read(ds, "cluster", "mean")
  expect_s3_class(lazy, "vapp_lazy_table")
  expect_equal(vapp_result_levels(lazy, "cluster"), as.character(1:6))
  one <- vapp_result_rows(lazy, "cluster", "3")
  expect_equal(names(one), c("group", "gene", "Mean expression"))
  expect_equal(unique(one$group), "3")
  expect_equal(nrow(one), 120L)
  expect_false(is.unsorted(rev(one[["Mean expression"]])))
  all <- vapp_result_rows(lazy, "cluster", NULL)
  expect_equal(nrow(all), 6L * 120L)
  # the rows of a level are the same whether it is asked for alone or with the rest
  expect_equal(all[all$group == "3", ], one, ignore_attr = TRUE)
  # the numbers are the stored means
  m <- ds$group_stats("cluster", "mean", expr = "RNA")
  expect_equal(
    one[["Mean expression"]],
    sort(m[, "3"], decreasing = TRUE),
    ignore_attr = TRUE
  )
})

test_that("the stored score is shown as stored, under its own name, and is not number-formatted (MEG-005)", {
  ds <- vapp_stats_sample()
  src <- vapp_mostexpr_source()
  x <- src$read(ds, "cluster", "stored")
  shown <- src$rename(x, "cluster", "stored")
  expect_equal(names(shown), c("group", "gene", "Stored score"))
  expect_false(src$format_allowed(ds, "cluster", "stored"))
  expect_true(src$format_allowed(ds, "cluster", "mean"))
  # the mean table keeps its name
  m <- vapp_result_rows(src$read(ds, "cluster", "mean"), "cluster", "1")
  expect_equal(names(src$rename(m, "cluster", "mean")), names(m))
})

test_that("the note says what the stored score is, by the table's own metric (MEG-004, MEG-008)", {
  ds <- vapp_stats_sample()
  src <- vapp_mostexpr_source()
  expect_match(
    src$note(ds, "cluster", "stored"),
    "mean expression of each gene"
  )
  expect_match(
    src$note(ds, "cluster", "mean"),
    "Calculated from normalized read counts"
  )
  expect_match(
    src$formula(ds, "cluster", "mean"),
    "Mean Expression = \u03a3(counts)",
    fixed = TRUE
  )
  expect_equal(src$formula(ds, "cluster", "stored"), "")
  expect_match(vapp_mostexpr_describe("share_of_expression"), "share")
  expect_match(vapp_mostexpr_describe("pct"), "percentage of cells")
  expect_match(
    vapp_mostexpr_describe(NA_character_),
    "check the data set's analysis documentation"
  )
})

test_that("the files are called after the metric and the grouping (MEG-007)", {
  src <- vapp_mostexpr_source()
  expect_equal(src$stem("cluster", "stored"), "stored_expression_score_cluster")
  expect_equal(src$stem("cluster", "mean"), "mean_expression_cluster")
})

# the table the old page made for the ms data set, rebuilt from the group
# statistics: the percentage of cells of each sample that express each gene
test_that("a long table from the percent of cells has the rows and the order of the old table", {
  ds <- vapp_stats_large("ms")
  ref <- vapp_stats_ref("ms", "most-expressed-genes")$tables$sample_id
  space <- vapp_mostexpr_space(ds)
  m <- ds$group_stats("sample_id", "pct", expr = space[["name"]]) * 100
  x <- vapp_mostexpr_long(m)
  expect_equal(nrow(x), ref$nrow)
  expect_equal(sum(x$value), ref$checksums$pct$sum, tolerance = 1e-6)
  expect_equal(min(x$value), ref$checksums$pct$min, tolerance = 1e-6)
  expect_equal(max(x$value), ref$checksums$pct$max, tolerance = 1e-6)
  expect_equal(length(unique(x$gene)), ref$checksums$gene$n_unique)
  expect_equal(length(unique(x$group)), ref$checksums$cluster$n_unique)
  # the first level the old table lists, row by row
  first <- ref$head$cluster[[1L]]
  head <- x[x$group == first, ][seq_along(ref$head$gene), ]
  expect_equal(head$gene, unlist(ref$head$gene))
  expect_equal(head$value, unlist(ref$head$pct), tolerance = 1e-6)
})
