rd_cache <- new.env(parent = emptyenv())
rd_dataset <- function() {
  if (is.null(rd_cache$made)) {
    dir <- tempfile("cnx-rd-")
    dir.create(dir)
    made <- cnx_test_dataset(file.path(dir, "t.cnx"), n_cells = 300)
    made$dir <- dir
    made$source <- cnx_test_matrix(120, 300, 1)
    rd_cache$made <- made
  }
  rd_cache$made
}

test_that("opening reads the manifest and gives the fingerprint of finalize()", {
  x <- rd_dataset()
  ds <- cnx_open_dataset(x$path)
  expect_s3_class(ds, "cnx_dataset")
  expect_identical(ds$fingerprint, x$fingerprint)
  expect_identical(ds$n_cells, 300L)
  expect_true(all(
    c(
      "projection",
      "expression",
      "spatial",
      "trajectory",
      "immune",
      "hla",
      "trekker"
    ) %in%
      ds$pages
  ))
  expect_identical(ds$manifest[["dataset"]][["name"]], "test")
  expect_output(print(ds), "300 cells")
})

test_that("cell names and rows go both ways", {
  x <- rd_dataset()
  ds <- cnx_open_dataset(x$path)
  expect_identical(ds$cell_names(), x$cells)
  expect_identical(ds$rows_of(x$cells[c(5, 1)]), c(4L, 0L))
  expect_error(ds$rows_of("nobody"), class = "cnx_unknown_cells")
  expect_identical(
    ds$rows_of(c("nobody", x$cells[2]), missing = "na"),
    c(NA, 1L)
  )
})

test_that("metadata columns come back as factors and numbers", {
  x <- rd_dataset()
  ds <- cnx_open_dataset(x$path)
  expect_identical(
    ds$meta_names(),
    c("cluster", "sample", "cell_type", "nUMI", "nGene", "percent_mt", "keep")
  )
  expect_identical(ds$meta_names("numeric"), c("nUMI", "nGene", "percent_mt"))
  cl <- ds$meta("cluster")
  expect_s3_class(cl, "factor")
  expect_identical(levels(cl), as.character(1:6))
  expect_identical(as.character(cl[1:7]), as.character(c(1:6, 1)))
  expect_identical(
    levels(ds$meta("keep")),
    c("FALSE", "TRUE")
  )
  mt <- ds$meta("percent_mt")
  expect_true(is.na(mt[7]))
  expect_false(is.na(mt[8]))
  expect_equal(ds$meta("nGene", rows = c(9L, 2L)), ds$meta("nGene")[c(10, 3)])
  tab <- ds$meta_table(c("cell_type", "nUMI"), rows = 0:3)
  expect_identical(dim(tab), c(4L, 2L))
  expect_identical(names(tab), c("cell_type", "nUMI"))
  expect_error(ds$meta("nope"), class = "cnx_missing_entry")
})

test_that("a projection is a matrix with its axis titles", {
  x <- rd_dataset()
  ds <- cnx_open_dataset(x$path)
  expect_identical(ds$projection_names(), c("umap", "pca"))
  u <- ds$projection("umap")
  expect_identical(dim(u), c(300L, 2L))
  expect_identical(colnames(u), c("UMAP_1", "UMAP_2"))
  expect_identical(dim(ds$projection("pca", rows = c(3L, 0L))), c(2L, 3L))
  expect_identical(
    ds$projection("umap", rows = c(3L, 0L)),
    u[c(4, 1), ]
  )
  expect_error(ds$projection("tsne"), class = "cnx_missing_entry")
})

test_that("expression is read gene by gene and agrees with the source", {
  x <- rd_dataset()
  ds <- cnx_open_dataset(x$path)
  src <- x$source
  expect_identical(ds$gene_names()[1:3], c("G001", "G002", "G003"))
  st <- ds$gene_stats()
  expect_identical(st$gene, rownames(src))
  expect_equal(st$nnz, as.integer(Matrix::rowSums(src != 0)))
  got <- ds$expression(c("G010", "G002"))
  expect_identical(dim(got), c(2L, 300L))
  expect_equal(
    as.numeric(as.matrix(got)),
    as.numeric(as.matrix(src[c("G010", "G002"), ])),
    tolerance = 1e-6
  )
  rows <- c(40L, 3L, 250L)
  sub <- ds$expression(c("G001", "G120"), rows = rows, form = "dense")
  expect_equal(
    unname(sub),
    unname(as.matrix(src[c("G001", "G120"), rows + 1L])),
    tolerance = 1e-6
  )
  m <- ds$expression_mean(c("G001", "G002", "G003"))
  expect_equal(m, unname(Matrix::colMeans(src[1:3, ])), tolerance = 1e-5)
  expect_error(ds$expression("NOGENE"), class = "cnx_bad_genes")
  gm <- ds$group_stats("cluster", "mean")
  expect_identical(dim(gm), c(120L, 6L))
  expect_identical(colnames(gm), as.character(1:6))
  one <- which(ds$meta("cluster") == "2")
  expect_equal(gm["G001", "2"], mean(src["G001", one]), tolerance = 1e-5)
})

test_that("tables are found by kind and key", {
  x <- rd_dataset()
  ds <- cnx_open_dataset(x$path)
  tl <- ds$tables()
  expect_true(all(
    c("marker_genes", "samples", "immune_repertoire", "hla_typing") %in% tl$kind
  ))
  expect_identical(
    tl$key[tl$kind == "marker_genes"],
    "method=seurat,group=cluster"
  )
  mk <- ds$table("marker_genes", list(method = "seurat", group = "cluster"))
  expect_identical(nrow(mk), 12L)
  expect_identical(nrow(ds$table("samples")), 3L)
  expect_identical(
    nrow(ds$table("immune_repertoire", list(sample = "s1"))),
    60L
  )
  expect_error(ds$table("marker_genes"), class = "cnx_missing_entry")
  expect_error(
    ds$table("tree", list(group = "cluster")),
    class = "cnx_missing_entry"
  )
})

test_that("a section gives its rows and positions", {
  x <- rd_dataset()
  ds <- cnx_open_dataset(x$path)
  expect_identical(ds$section_names(), c("s_a", "s_b"))
  s <- ds$section("s_b")
  expect_identical(s$n, 150L)
  expect_identical(s$rows, 150:299)
  expect_identical(dim(s$xy), c(150L, 2L))
  expect_error(ds$section("s_c"), class = "cnx_missing_entry")
})

test_that("any listed resource can be read with read()", {
  x <- rd_dataset()
  ds <- cnx_open_dataset(x$path)
  gl <- ds$read(ds$manifest[["gene_lists"]])
  expect_identical(unlist(gl$markers), c("G001", "G002"))
  tr <- ds$manifest[["trajectories"]][[1]]
  expect_equal(length(ds$read(tr[["pseudotime"]][["res"]])), 100L)
  hla <- ds$manifest[["hla"]][["chains"]][[2]]
  parts <- ds$read(hla[["members"]])
  expect_named(parts, c("start", "rows"))
  expect_error(
    ds$resource_path(list(path = "../escape.bin")),
    class = "cnx_bad_path"
  )
  expect_error(
    ds$resource_path(list(path = "meta/999.u8")),
    class = "cnx_missing_file"
  )
})

test_that("what the data set does not hold is an error, not a fallback", {
  dir <- tempfile("cnx-rd-bare-")
  dir.create(dir)
  on.exit(unlink(dir, recursive = TRUE))
  y <- cnx_test_dataset(file.path(dir, "b.cnx"), n_cells = 20, with = "meta")
  ds <- cnx_open_dataset(y$path)
  expect_error(ds$gene_names(), class = "cnx_no_expression")
  expect_identical(ds$projection_names(), character())
  expect_identical(ds$section_names(), character())
  expect_identical(nrow(ds$tables()), 0L)
  expect_error(ds$table("samples"), class = "cnx_missing_entry")
})

test_that("a path that is not a data set is refused", {
  expect_error(cnx_open_dataset(tempfile()), class = "cnx_not_a_dataset")
  d <- tempfile()
  dir.create(d)
  on.exit(unlink(d, recursive = TRUE))
  expect_error(cnx_open_dataset(d), class = "cnx_not_a_dataset")
  writeLines('{"format": "other", "version": 1}', file.path(d, "manifest.json"))
  expect_error(cnx_open_dataset(d), class = "cnx_not_a_dataset")
  writeLines(
    sprintf('{"format": "%s", "version": 99}', CNX_FORMAT),
    file.path(d, "manifest.json")
  )
  expect_error(cnx_open_dataset(d), class = "cnx_bad_version")
})
