# ST-05, ST-06, ST-04: what the result pages share, without Shiny (spec 7.3).

ds <- vapp_stats_sample()

test_that("the stored tables of a kind are listed with their method and grouping", {
  index <- vapp_result_index(ds, "marker_genes")
  expect_equal(index$method, c("seurat", "seurat"))
  expect_equal(index$group, c("cluster", "cell_type"))
  expect_equal(index$status, c("ok", "ok"))
  expect_equal(vapp_result_methods(ds, "marker_genes"), "seurat")
  expect_equal(
    vapp_result_groups(ds, "marker_genes", "seurat"),
    c("cluster", "cell_type")
  )
  expect_equal(vapp_result_groups(ds, "marker_genes", "nothing"), character())
  # a kind the data set has none of
  expect_equal(nrow(vapp_result_index(ds, "tree")), 0L)
  expect_equal(vapp_result_methods(ds, "tree"), character())
})

test_that("a table is read, and a status stands in for a table that holds none", {
  x <- vapp_result_stored(ds, "marker_genes", "seurat", "cluster")
  expect_s3_class(x, "data.frame")
  expect_equal(names(x), c("group", "gene", "avg_log2FC"))
  expect_equal(
    vapp_result_stored(ds, "enriched_pathways", "enrichr", "cell_type"),
    "no_pathways_found"
  )
  expect_null(vapp_result_stored(ds, "marker_genes", "seurat", "phase"))
  expect_null(vapp_result_stored(ds, "marker_genes", "other", "cluster"))
})

test_that("the first column is a grouping column when it is called group or by the variable", {
  x <- data.frame(group = c("a", "b"), gene = c("g1", "g2"))
  expect_true(vapp_result_grouped(x, "cluster"))
  y <- data.frame(cluster = c("a", "b"), gene = c("g1", "g2"))
  expect_true(vapp_result_grouped(y, "cluster"))
  expect_false(vapp_result_grouped(y, "sample"))
  expect_false(vapp_result_grouped("no_markers_found", "cluster"))
  expect_false(vapp_result_grouped(NULL, "cluster"))
})

test_that("subgroups follow the stored order, and a factor keeps only the levels that occur", {
  x <- data.frame(group = c("b", "a", "b", "c"), v = 1:4)
  expect_equal(vapp_result_subgroups(x), c("b", "a", "c"))
  f <- data.frame(
    group = factor(c("b", "a"), levels = c("a", "b", "z")),
    v = 1:2
  )
  expect_equal(vapp_result_subgroups(f), c("a", "b"))
})

test_that("a subgroup is cut from the table, all of it when asked or when there is none", {
  x <- data.frame(group = c("b", "a", "b", "c"), v = 1:4)
  expect_equal(vapp_result_filter(x, FALSE, TRUE, "b")$v, c(1L, 3L))
  expect_equal(nrow(vapp_result_filter(x, TRUE, TRUE, "b")), 4L)
  expect_equal(nrow(vapp_result_filter(x, FALSE, FALSE, "b")), 4L)
  expect_equal(nrow(vapp_result_filter(x, FALSE, TRUE, NULL)), 4L)
  expect_equal(vapp_result_rows(x, "cluster", "c")$v, 4L)
  expect_equal(vapp_result_rows(x, "cluster", NULL)$v, 1:4)
  expect_equal(
    vapp_result_rows("no_markers_found", "cluster", "c"),
    "no_markers_found"
  )
  expect_equal(vapp_result_levels(x, "cluster"), c("b", "a", "c"))
  expect_null(vapp_result_levels(data.frame(gene = "g", v = 1), "cluster"))
  expect_null(vapp_result_levels("status", "cluster"))
})

test_that("a table made level by level says its levels and builds one on request", {
  built <- character()
  lazy <- vapp_lazy_table(c("a", "b"), function(subgroup) {
    built <<- c(built, subgroup %||% "all")
    data.frame(group = subgroup %||% c("a", "b"), v = 1)
  })
  expect_equal(vapp_result_levels(lazy, "g"), c("a", "b"))
  expect_equal(vapp_result_rows(lazy, "g", "b")$group, "b")
  expect_equal(nrow(vapp_result_rows(lazy, "g", NULL)), 2L)
  expect_equal(built, c("b", "all"))
})

test_that("a first column called group takes the variable's name, unless it is a column already", {
  x <- data.frame(group = "a", gene = "g")
  expect_equal(
    names(vapp_result_name_first(x, "cluster")),
    c("cluster", "gene")
  )
  both <- data.frame(group = "a", cluster = "x")
  expect_equal(names(vapp_result_name_first(both, "cluster")), names(both))
  y <- data.frame(Level0 = "a", gene = "g")
  expect_equal(names(vapp_result_name_first(y, "Level0")), names(y))
  expect_equal(vapp_result_name_first("status", "x"), "status")
})

test_that("infinite values become 999 so that the column sorts as numbers (TBL-010)", {
  x <- data.frame(a = c(1, Inf, -Inf), b = c("x", "y", "z"), c = 1:3)
  y <- vapp_result_finite(x)
  expect_equal(y$a, c(1, 999, -999))
  expect_equal(y$b, x$b)
  expect_equal(y$c, x$c)
})

test_that("columns are told apart by name and by what they hold (TBL-007)", {
  x <- data.frame(
    group = c("a", "b", "c"),
    n = c(1, 20, 3000),
    p_val = c(0.5, 0.01, 0.2),
    p_val_adj = c(0.9, 0.5, 0.4),
    avg_log2FC = c(-1.5, 2, 0.3),
    log_FC = c(0.1, 0.2, 0.3),
    pct.1 = c(0.1, 0.5, 0.9),
    pct.2 = c(10, 50, 90),
    score = c(1.5, 2.5, 3.5),
    flag = c(TRUE, FALSE, TRUE),
    f = factor(c("u", "v", "u")),
    stringsAsFactors = FALSE
  )
  k <- vapp_result_kinds(x)
  nm <- function(i) names(x)[i]
  # whole numbers on a 0-100 scale are integers too, as they were in the old table
  expect_equal(nm(k$integer), c("n", "pct.2"))
  expect_equal(nm(k$p_value), c("p_val", "p_val_adj"))
  expect_equal(nm(k$log_fc), c("avg_log2FC", "log_FC"))
  expect_equal(nm(k$percent), c("pct.1", "pct.2"))
  expect_equal(nm(k$plain), "score")
  expect_equal(nm(k$logical), "flag")
  expect_equal(nm(k$factor), "f")
  expect_equal(nm(k$character), "group")
  # a p-value column is not among the numbers that get a ramp
  expect_false(any(k$p_value %in% k$numeric))
})

test_that("a column with missing values or values out of range is not given a kind that needs them (TBL-007)", {
  x <- data.frame(
    pct = c(0.1, NA, 0.5),
    p_val = c(0.1, 0.5, 2),
    n = c(1, NA, 3)
  )
  k <- vapp_result_kinds(x)
  expect_equal(k$percent, integer())
  expect_equal(k$p_value, integer())
  expect_equal(k$integer, integer())
})

test_that("percentages on a 0-100 scale are put on 0-1, others are left alone", {
  x <- data.frame(a = c(10, 50), b = c(0.1, 0.5))
  y <- vapp_result_scale_percent(x, 1:2)
  expect_equal(y$a, c(0.1, 0.5))
  expect_equal(y$b, x$b)
})

test_that("a column with text longer than 200 characters is a long column", {
  x <- data.frame(a = c("x", strrep("y", 201)), b = c("x", strrep("y", 200)))
  expect_equal(vapp_result_long_columns(x), 1L)
  expect_equal(vapp_result_long_columns(x[0, ]), integer())
})

test_that("the colors of a grouping variable come from the browser, else from the data set", {
  meta <- list(
    list(
      name = "g",
      kind = "categorical",
      levels = list("a", "b"),
      colors = list("#111111", NULL)
    ),
    list(name = "n", kind = "numeric")
  )
  fake <- vapp_stats_fake(meta = meta)
  expect_equal(
    vapp_result_level_colors(fake, "g", list(g = c("#aa0000", "#00aa00"))),
    c(a = "#aa0000", b = "#00aa00")
  )
  # the data set's colors where it has them
  expect_equal(vapp_result_level_colors(fake, "g"), c(a = "#111111"))
  # a palette that does not fit the levels is not used
  expect_equal(
    vapp_result_level_colors(fake, "g", list(g = "#aa0000")),
    c(a = "#111111")
  )
  expect_equal(vapp_result_level_colors(fake, "n"), character())
  expect_equal(vapp_result_level_colors(fake, "missing"), character())
})

test_that("a file name has no character a file system may refuse", {
  expect_equal(
    vapp_result_file_stem(
      "marker_genes",
      "by",
      "scanpy: wilcoxon",
      "Level 1/2"
    ),
    "marker_genes_by_scanpy_wilcoxon_Level_1_2"
  )
  expect_equal(vapp_result_file_stem("a", "b.c-d"), "a_b.c-d")
})

test_that("the DT widget formats, highlights and hides as asked (TBL-004, TBL-007, TBL-008)", {
  x <- data.frame(
    group = c("a", "b", "c"),
    gene = c("g1", "g2", "g3"),
    n = c(1, 20, 3000),
    p_val = c(0.5, 0.01, 0.2),
    avg_log2FC = c(-1.5, 2, 0.3),
    pct.1 = c(10, 50, 90),
    long = c("x", strrep("y", 250), "z")
  )
  plain <- vapp_result_datatable(x, format = FALSE, highlight = FALSE)
  rich <- vapp_result_datatable(
    x,
    format = TRUE,
    highlight = TRUE,
    hide = "gene",
    colors = c(a = "#aa0000", b = "#00aa00", c = "#0000aa")
  )
  expect_equal(as.vector(plain$data[[6L]]), x$pct.1)
  expect_equal(as.vector(rich$data[[6L]]), x$pct.1 / 100)
  expect_setequal(unlist(rich$hide), c("gene", "long"))
  expect_identical(unlist(plain$hide), "long")
  expect_equal(rich$colors$a, "#aa0000")
  expect_null(plain$colors)
  expect_equal(unlist(rich$scales$p_val), c(1, 0))
  expect_equal(unlist(rich$scales$pct.1), c(0, 1))
  expect_null(plain$scales)
})

test_that("a table with no rows retains its headers (TBL-011)", {
  x <- data.frame(group = character(), gene = character(), v = numeric())
  payload <- vapp_result_datatable(x)
  expect_identical(unlist(payload$columns), names(x))
  expect_true(all(lengths(payload$data) == 0L))
  expect_false(payload$filter)
})

test_that("large result sets serialize only the requested page with global scales", {
  x <- data.frame(
    label = sprintf("row-%05d", seq_len(50000L)),
    value = seq_len(50000L)
  )
  table <- vapp_result_datatable(
    x,
    query = list(
      search = "row-",
      sort = list(column = 2L, desc = TRUE),
      page = 1L,
      size = 20L
    )
  )
  expect_equal(
    table$remote,
    list(total = 50000L, unfiltered = 50000L, offset = 20L)
  )
  expect_identical(as.vector(table$data[[2L]]), 49980:49961)
  expect_equal(unlist(table$scales$value), c(1, 50000))
})

test_that("a cached result keeps typed filters while switching pages", {
  x <- data.frame(
    label = factor(rep(c("A", "B"), 25000L)),
    value = seq_len(50000L)
  )
  cache <- new.env(parent = emptyenv())
  query <- list(
    filters = list(
      list(column = 1L, values = list("A")),
      list(column = 2L, min = 100L)
    ),
    sort = list(column = 2L, desc = FALSE)
  )
  first <- vapp_result_datatable(x, query = query, cache = cache)
  expect_identical(as.vector(first$data[[2L]]), seq.int(101L, 139L, by = 2L))
  expect_identical(unlist(first$choices[[1L]]), c("A", "B"))
  query$page <- 1L
  second <- vapp_result_datatable(x, query = query, cache = cache)
  expect_identical(as.vector(second$data[[2L]]), seq.int(141L, 179L, by = 2L))
  query$filters[[2L]]$max <- 109L
  expect_identical(
    as.vector(vapp_result_datatable(x, query = query, cache = cache)$data[[
      2L
    ]]),
    seq.int(101L, 109L, by = 2L)
  )
})

test_that("small sort keys and server sorting match the former DT ordering", {
  x <- data.frame(
    label = c("group2", "group10", "group10", NA, "group2", "group10"),
    group = factor(c("B", "A", "B", NA, "A", "A"), levels = c("B", "A")),
    value = c(3, 5, 1, 0, NA, 5)
  )
  keys <- vapp_result_datatable(x)$sortKeys
  expect_identical(order(keys[[1L]]), order(xtfrm(x$label)))
  expect_identical(order(keys[[2L]]), order(xtfrm(x$group)))
  expect_identical(order(keys[[3L]]), order(x$value))
  expect_identical(
    vapp_result_find_rows(
      x,
      list(
        sort = list(
          list(column = 2L, desc = FALSE),
          list(column = 3L, desc = TRUE)
        )
      )
    ),
    order(xtfrm(x$group), -x$value)
  )
  expect_identical(
    vapp_result_find_rows(x, list(sort = list(column = 1L, desc = TRUE))),
    order(-xtfrm(x$label))
  )
})

test_that("a local table sorts distinct doubles that Shiny displays identically", {
  x <- data.frame(value = c(1 + .Machine$double.eps, 1, 1, NA_real_))
  payload <- vapp_result_datatable(x)
  wire <- jsonlite::fromJSON(shiny:::toJSON(payload), simplifyVector = FALSE)
  expect_identical(wire$data[[1L]][1:3], list(1L, 1L, 1L))
  expect_identical(
    as.integer(unlist(wire$sortKeys[[1L]][1:3])),
    c(3L, 1L, 1L)
  )
})
