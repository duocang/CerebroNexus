bw <- function(n = 4, envir = parent.frame()) {
  dir <- tempfile("cnx-b-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(w = cnxWriter(path, sprintf("c%d", seq_len(n))), path = path)
}

manifest_of <- function(x) cnx_read_json(file.path(x$path, "manifest.json"))

read_table <- function(x, entry) {
  qs2::qs_read(file.path(x$path, entry$res$path))
}

markers <- data.frame(
  group = c("1", "1", "2"),
  gene = c("A", "B", "C"),
  logFC = c(1.5, 0.5, 2),
  stringsAsFactors = FALSE
)

test_that("a table is stored as qs2 and described in the manifest", {
  x <- bw()
  x$w$add_table(
    "marker_genes",
    key = list(method = "seurat", group = "cluster"),
    data = markers,
    metric = "avg_log2FC",
    group_by = "cluster"
  )
  x$w$finalize()
  m <- manifest_of(x)
  e <- m$tables[[1]]
  expect_identical(e$id, "000")
  expect_identical(e$kind, "marker_genes")
  expect_identical(e$key$method, "seurat")
  expect_identical(e$key$group, "cluster")
  expect_identical(e$status, "ok")
  expect_identical(e$metric, "avg_log2FC")
  expect_identical(e$group_by, "cluster")
  expect_identical(e$n_rows, 3L)
  expect_identical(unlist(e$columns), c("group", "gene", "logFC"))
  expect_identical(e$res$path, "tables/000.qs2")
  expect_identical(e$res$dtype, "qs2")
  expect_identical(read_table(x, e), markers)
  expect_true("markers" %in% unlist(m$pages))
})

test_that("every kind of table goes in and comes back", {
  x <- bw()
  df <- data.frame(a = 1:2, b = c("x", "y"))
  x$w$add_table("marker_genes", list(method = "m", group = "g"), df)
  x$w$add_table("enriched_pathways", list(method = "enrichr", group = "g"), df)
  x$w$add_table("most_expressed_genes", list(group = "g"), df)
  x$w$add_table("immune_repertoire", list(sample = "s1"), df)
  x$w$add_table("hla_typing", NULL, df)
  x$w$add_table(
    "tree",
    list(group = "g"),
    structure(list(edge = 1), class = "phylo")
  )
  x$w$add_table("extra_table", list(name = "t"), df)
  x$w$add_table("experiment", NULL, list(a = 1, b = "two"))
  x$w$add_table("parameters", NULL, list(p = 1:3))
  x$w$add_table("technical_info", NULL, df)
  x$w$add_table("samples", NULL, df)
  x$w$finalize()
  m <- manifest_of(x)
  expect_identical(
    vapply(m$tables, function(e) e$kind, ""),
    c(
      "marker_genes",
      "enriched_pathways",
      "most_expressed_genes",
      "immune_repertoire",
      "hla_typing",
      "tree",
      "extra_table",
      "experiment",
      "parameters",
      "technical_info",
      "samples"
    )
  )
  expect_identical(
    vapply(m$tables, function(e) e$id, ""),
    sprintf("%03d", 0:10)
  )
  expect_identical(read_table(x, m$tables[[8]]), list(a = 1, b = "two"))
  expect_null(m$tables[[8]]$n_rows)
  expect_null(m$tables[[8]]$columns)
  expect_null(m$tables[[5]]$key)
  expect_true(all(
    c("markers", "pathways", "most_expressed", "extra") %in% unlist(m$pages)
  ))
})

test_that("a ggplot goes in as an extra plot and nowhere else", {
  skip_if_not_installed("ggplot2")
  p <- ggplot2::ggplot(data.frame(x = 1:3, y = 1:3), ggplot2::aes(x, y)) +
    ggplot2::geom_point()
  x <- bw()
  x$w$add_table("extra_plot", list(name = "p"), p)
  expect_error(
    x$w$add_table("extra_table", list(name = "q"), p),
    class = "cnx_bad_table"
  )
  y <- bw()
  y$w$add_table("extra_plot", list(name = "p"), p)
  y$w$finalize()
  back <- read_table(y, manifest_of(y)$tables[[1]])
  expect_true(inherits(back, "ggplot"))
})

test_that("environments, functions and R6 objects are refused", {
  chk <- function(data, kind = "extra_table", key = list(name = "t")) {
    x <- bw()
    expect_error(x$w$add_table(kind, key, data), class = "cnx_bad_table")
    expect_false(dir.exists(x$path))
  }
  chk(list(f = function(x) x))
  chk(list(e = new.env()))
  df <- data.frame(a = 1:2)
  attr(df, "closure") <- function() 1
  chk(df)
  r6 <- R6::R6Class("Thing")$new()
  chk(list(obj = r6))
  nested <- list(a = list(b = list(c = environment())))
  chk(nested)
})

test_that("a table must be a data frame or a list", {
  x <- bw()
  expect_error(x$w$add_table("hla_typing", NULL, 1:3), class = "cnx_bad_table")
  y <- bw()
  expect_error(
    y$w$add_table("tree", list(group = "g"), data.frame(a = 1)),
    class = "cnx_bad_table"
  )
})

test_that("the key must fit the kind", {
  chk <- function(...) {
    x <- bw()
    expect_error(
      x$w$add_table(..., data = data.frame(a = 1)),
      class = "cnx_bad_table"
    )
  }
  chk("marker_genes", list(method = "m"))
  chk("marker_genes", list(method = "m", group = "g", extra = "x"))
  chk("marker_genes", list(method = "m", group = ""))
  chk("marker_genes", NULL)
  chk("hla_typing", list(a = "b"))
  chk("nonsense", NULL)
  chk("immune_repertoire", list(sample = NA_character_))
  # order of the key's fields does not matter
  x <- bw()
  x$w$add_table(
    "marker_genes",
    list(group = "g", method = "m"),
    data.frame(a = 1)
  )
  x$w$finalize()
  expect_identical(names(manifest_of(x)$tables[[1]]$key), c("method", "group"))
})

test_that("the same kind and key cannot be added twice", {
  x <- bw()
  x$w$add_table(
    "marker_genes",
    list(method = "m", group = "g"),
    data.frame(a = 1)
  )
  x$w$add_table(
    "marker_genes",
    list(method = "m", group = "h"),
    data.frame(a = 1)
  )
  expect_error(
    x$w$add_table(
      "marker_genes",
      list(method = "m", group = "g"),
      data.frame(a = 2)
    ),
    class = "cnx_duplicate_name"
  )
})

test_that("an empty result keeps its status and has zero rows", {
  x <- bw()
  empty <- markers[0, ]
  x$w$add_table(
    "marker_genes",
    list(method = "m", group = "g"),
    empty,
    status = "no_markers_found"
  )
  x$w$finalize()
  e <- manifest_of(x)$tables[[1]]
  expect_identical(e$status, "no_markers_found")
  expect_identical(e$n_rows, 0L)
  expect_identical(unlist(e$columns), c("group", "gene", "logFC"))
  y <- bw()
  expect_error(
    y$w$add_table("hla_typing", NULL, markers, status = "bogus"),
    class = "cnx_bad_table"
  )
})

test_that("the same table writes the same bytes", {
  one <- function() {
    x <- bw()
    x$w$add_table("marker_genes", list(method = "m", group = "g"), markers)
    x$w$finalize()
    x$path
  }
  a <- one()
  b <- one()
  on.exit(unlink(dirname(c(a, b)), recursive = TRUE))
  expect_identical(
    unname(tools::md5sum(file.path(a, "tables", "000.qs2"))),
    unname(tools::md5sum(file.path(b, "tables", "000.qs2")))
  )
})

test_that("gene lists are one JSON file of name to genes", {
  x <- bw()
  x$w$add_gene_lists(list(Markers = c("A", "B"), One = "C"))
  x$w$finalize()
  m <- manifest_of(x)
  expect_identical(m$gene_lists$path, "gene_lists.json")
  expect_identical(m$gene_lists$dtype, "json")
  back <- cnx_read_json(file.path(x$path, "gene_lists.json"))
  expect_identical(back$One, list("C"))
  expect_identical(unlist(back$Markers), c("A", "B"))
  y <- bw()
  y$w$finalize()
  expect_null(manifest_of(y)$gene_lists)
  z <- bw()
  z$w$add_gene_lists(list())
  z$w$finalize()
  expect_null(manifest_of(z)$gene_lists)
})

test_that("bad gene lists are refused", {
  chk <- function(x) {
    w <- bw()
    expect_error(w$w$add_gene_lists(x), class = "cnx_bad_table")
  }
  chk(list(c("A", "B")))
  chk(list(a = 1:3))
  chk(list(a = c("A", NA)))
  chk(structure(list("A", "B"), names = c("a", "a")))
  x <- bw()
  x$w$add_gene_lists(list(a = "A"))
  expect_error(x$w$add_gene_lists(list(b = "B")), class = "cnx_bad_table")
})
