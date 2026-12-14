# ST-13: what the Extra material page offers and shows (spec 7.3), with no Shiny.

extra_manifest <- function() {
  list(
    tables = list(
      list(
        kind = "extra_table",
        key = list(name = "qc"),
        status = "ok",
        n_rows = 2L
      ),
      list(
        kind = "extra_table",
        key = list(name = "Book \u00b7 Sheet A"),
        status = "ok",
        n_rows = 5L
      ),
      list(
        kind = "extra_table",
        key = list(name = "Book \u00b7 Sheet B"),
        status = "ok",
        n_rows = 3L
      ),
      list(
        kind = "extra_table",
        key = list(name = "Other \u00b7 Only"),
        status = "ok",
        n_rows = 1L
      ),
      list(
        kind = "extra_table",
        key = list(name = "Empty"),
        status = "ok",
        n_rows = 0L
      ),
      list(
        kind = "extra_table",
        key = list(name = "Broken"),
        status = "failed",
        n_rows = 4L
      ),
      list(
        kind = "extra_plot",
        key = list(name = "umap"),
        status = "ok",
        n_rows = 0L
      ),
      list(
        kind = "marker_genes",
        key = list(method = "m", group = "g"),
        status = "ok",
        n_rows = 9L
      )
    )
  )
}

test_that("the tables and figures are the stored ones that were written without an error (EXM-001)", {
  e <- vapp_extra_entries(extra_manifest())
  expect_equal(
    e$name,
    c(
      "qc",
      "Book \u00b7 Sheet A",
      "Book \u00b7 Sheet B",
      "Other \u00b7 Only",
      "Empty",
      "umap"
    )
  )
  expect_equal(e$kind[[6L]], "extra_plot")
  expect_equal(nrow(vapp_extra_entries(list(tables = list()))), 0L)
  expect_equal(nrow(vapp_extra_entries(list())), 0L)
})

test_that("the kinds are the ones the data set has, tables first (EXM-002)", {
  e <- vapp_extra_entries(extra_manifest())
  expect_equal(vapp_extra_categories(e), c("tables", "plots"))
  expect_equal(vapp_extra_categories(e[e$kind == "extra_plot", ]), "plots")
  expect_equal(vapp_extra_categories(e[e$kind == "extra_table", ]), "tables")
  expect_equal(vapp_extra_categories(e[0L, ]), character())
})

test_that("a workbook's sheets are listed under the workbook, a lone table under Tables (EXM-003)", {
  g <- vapp_extra_groups(vapp_extra_entries(extra_manifest()))
  # a table with no row is not offered
  expect_equal(
    g$name,
    c("qc", "Book \u00b7 Sheet A", "Book \u00b7 Sheet B", "Other \u00b7 Only")
  )
  expect_equal(g$group, c("Tables", "Book", "Book", "Other"))
  expect_equal(g$label, c("qc", "Sheet A", "Sheet B", "Only"))
  expect_equal(vapp_extra_pick_group(g, "Book"), "Book")
  expect_equal(vapp_extra_pick_group(g, "Nope"), "Tables")
  expect_equal(vapp_extra_pick_group(g, NULL), "Tables")
  expect_null(vapp_extra_pick_group(g[0L, ], "Book"))
})

test_that("a table of two million cells has no filter row (EXM-005)", {
  expect_true(vapp_extra_filter(1999999L, 1L))
  expect_false(vapp_extra_filter(2e6, 1L))
  expect_false(vapp_extra_filter(1e5, 20L))
  expect_true(vapp_extra_filter(1e5, 19L))
})

test_that("a cell or a column name a spreadsheet would run is quoted (EXM-007)", {
  x <- data.frame(
    a = c("=cmd()", "+1+1", "-2", "@SUM(A1)", "  =lead", "fine", NA, "a=b"),
    n = c(1, 2, -3, 4, 5, 6, 7, 8),
    f = factor(c("=x", "y", "y", "y", "y", "y", "y", "y")),
    stringsAsFactors = FALSE
  )
  names(x)[[1L]] <- "=HYPERLINK()"
  safe <- vapp_extra_neutralize(x)
  expect_equal(names(safe)[[1L]], "'=HYPERLINK()")
  expect_equal(
    safe[[1L]],
    c("'=cmd()", "'+1+1", "'-2", "'@SUM(A1)", "'  =lead", "fine", NA, "a=b")
  )
  # numbers stay numbers, a factor becomes the quoted text
  expect_equal(safe$n, x$n)
  expect_equal(safe$f[[1L]], "'=x")
  # what is written as CSV starts with the quote
  file <- withr::local_tempfile(fileext = ".csv")
  vapp_table_write(safe, file, "csv")
  expect_match(readLines(file)[[2L]], "^\"'=cmd\\(\\)\"")
  expect_equal(vapp_extra_safe_text(c("-", "ok")), c("'-", "ok"))
})

test_that("the downloaded file is named for the file and the table (EXM-004)", {
  expect_equal(
    vapp_extra_stem("Book", "Sheet A (2)"),
    "extra_material_tables_Book_Sheet_A_2_"
  )
  expect_equal(
    vapp_extra_stem("Tables", "qc"),
    "extra_material_tables_Tables_qc"
  )
})

test_that("a table is read when it is asked for, once, and a table that cannot be read says which (EXM-006)", {
  reads <- new.env()
  reads$n <- 0L
  ds <- list(
    fingerprint = "cnx1-extra-test",
    table = function(kind, key = NULL) {
      reads$n <- reads$n + 1L
      if (identical(key$name, "bad")) {
        stop("cannot open the file")
      }
      data.frame(a = 1:2)
    }
  )
  vapp_extra_store$items <- list()
  expect_equal(reads$n, 0L)
  a <- vapp_extra_read(ds, "extra_table", "one")
  b <- vapp_extra_read(ds, "extra_table", "one")
  expect_identical(a, b)
  expect_equal(reads$n, 1L)
  vapp_extra_read(ds, "extra_table", "two")
  expect_equal(reads$n, 2L)
  err <- expect_error(
    vapp_extra_read(ds, "extra_table", "bad"),
    class = "vapp_bad_extra"
  )
  expect_match(conditionMessage(err), "Cannot read table bad", fixed = TRUE)
  # what is kept is bounded
  for (i in seq_len(VAPP_EXTRA_KEEP + 3L)) {
    vapp_extra_read(ds, "extra_table", paste0("t", i))
  }
  expect_lte(length(vapp_extra_store$items), VAPP_EXTRA_KEEP)
  vapp_extra_store$items <- list()
})

test_that("a workbook called Tables cannot hide an embedded sheet of the same name", {
  entries <- data.frame(
    kind = "extra_table",
    n_rows = 1L,
    name = c("qc", "Tables · qc", "Tables (embedded) · qc", "info")
  )
  groups <- vapp_extra_groups(entries)
  expect_equal(
    groups$group,
    c(
      "Tables (embedded) 2",
      "Tables",
      "Tables (embedded)",
      "Tables (embedded) 2"
    )
  )
  expect_equal(groups$label, c("qc", "qc", "qc", "info"))
  expect_identical(groups$name, entries$name)
})
