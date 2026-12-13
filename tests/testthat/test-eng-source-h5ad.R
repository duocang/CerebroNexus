skip_if_no_h5 <- function() {
  testthat::skip_if_not_installed("rhdf5")
  testthat::skip_if_not_installed("SingleCellExperiment")
}

anndata_fixture <- function(name) {
  testthat::test_path("fixtures", "anndata", name)
}

test_that("an h5ad file gives what readH5adAsSCE reads, each matrix as a sparse matrix", {
  skip_if_no_h5()
  for (name in c("small_csr.h5ad", "small_csc.h5ad", "small_dense.h5ad")) {
    file <- anndata_fixture(name)
    src <- eng_source(file, format = "h5ad")
    expect_identical(src$format(), "h5ad", info = name)
    sce <- readH5adAsSCE(file)
    expect_identical(src$cell_names(), colnames(sce), info = name)
    expect_identical(
      names(src$meta()),
      colnames(SummarizedExperiment::colData(sce)),
      info = name
    )
    lay <- src$layers()
    expect_identical(lay$default_assay, "main")
    expect_identical(
      lay$assays$main$layers,
      SummarizedExperiment::assayNames(sce),
      info = name
    )
    for (layer in lay$assays$main$layers) {
      e <- src$expression("main", layer)
      expect_s4_class(e, "dgCMatrix")
      expect_identical(attr(e, "layer"), layer)
      expect_equal(
        unname(as.matrix(e)),
        unname(as.matrix(SummarizedExperiment::assay(sce, layer))),
        info = paste(name, layer)
      )
      expect_identical(rownames(e), rownames(sce), info = name)
      expect_identical(colnames(e), colnames(sce), info = name)
    }
    expect_error(src$expression("main", "nope"), class = "eng_bad_source")
  }
})

test_that("cells, metadata and embeddings are read without reading a matrix", {
  skip_if_no_h5()
  testthat::local_mocked_bindings(
    .h5adReadMatrix = function(...) stop("a matrix was read"),
    .h5adCellTotals = function(...) stop("the cell totals were computed"),
    .h5adStreamReadBlock = function(...) stop("a block was read")
  )
  for (name in c("small_csr.h5ad", "small_spatial.h5ad", "small_visium.h5ad")) {
    src <- eng_source(anndata_fixture(name))
    expect_gt(length(src$cell_names()), 0L)
    expect_gt(ncol(src$meta()), 0L)
    expect_type(src$embeddings(), "list")
    expect_type(src$layers(), "list")
    expect_type(src$spatial(), "list")
    expect_type(src$misc(), "list")
  }
})

test_that("a CSR matrix can be streamed in blocks of cells", {
  skip_if_no_h5()
  file <- anndata_fixture("small_csr.h5ad")
  src <- eng_source(file)
  whole <- src$expression("main", "X", as = "memory")
  s <- src$expression("main", "X", as = "stream")
  expect_s3_class(s, "cnx_cell_source")
  expect_identical(s$n_cells, ncol(whole))
  expect_identical(s$n_genes, nrow(whole))
  expect_identical(s$genes, rownames(whole))
  expect_equal(s$nnz, length(whole@x))
  for (range in list(
    c(1, ncol(whole)),
    c(5, 17),
    c(ncol(whole), ncol(whole))
  )) {
    block <- s$read(range[[1]], range[[2]])
    expect_identical(dim(block), c(nrow(whole), as.integer(diff(range) + 1)))
    expect_equal(
      unname(as.matrix(block)),
      unname(as.matrix(whole[, range[[1]]:range[[2]], drop = FALSE]))
    )
  }
  # the same threshold decides on its own
  withr::local_options(cerebro.eng_stream_nnz = 10)
  expect_s3_class(src$expression("main", "X"), "cnx_cell_source")
  withr::local_options(cerebro.eng_stream_nnz = 1e9)
  expect_s4_class(src$expression("main", "X"), "dgCMatrix")

  csc <- eng_source(anndata_fixture("small_csc.h5ad"))
  expect_error(
    csc$expression("main", "X", as = "stream"),
    class = "eng_unsupported_source"
  )
})

test_that("the modalities of an h5mu file are assays with named features", {
  skip_if_no_h5()
  file <- anndata_fixture("small_mudata.h5mu")
  src <- eng_source(file, format = "h5mu")
  expect_identical(src$format(), "h5mu")
  lay <- src$layers()
  expect_identical(names(lay$assays), c("gex", "prot"))
  expect_identical(lay$default_assay, "gex")
  e <- src$expression("gex", "X")
  expect_identical(colnames(e), src$cell_names())
  p <- src$expression("prot", "X")
  expect_true(all(startsWith(rownames(p), "prot:")))
  expect_identical(colnames(p), src$cell_names())
  expect_identical(nrow(p), lay$assays$prot$features)
  expect_error(src$expression("rna", "X"), class = "eng_bad_source")
  expect_error(src$expression("prot", "nope"), class = "eng_bad_source")
})

test_that("pictures and sections of a spatial h5ad file come out as files", {
  skip_if_no_h5()
  src <- eng_source(anndata_fixture("small_visium.h5ad"))
  sections <- src$spatial()
  expect_gt(length(sections), 0L)
  with_pictures <- Filter(function(s) length(s$images) > 0L, sections)
  expect_gt(length(with_pictures), 0L)
  for (s in with_pictures) {
    expect_true(all(file.exists(vapply(s$images, function(i) i$file, ""))))
  }
  expect_error(src$spatial(split_by = "nope"), class = "eng_bad_source")
})

test_that("the h5ad adapter agrees with the numeric reference of a Visium data set", {
  skip_if_no_h5()
  file <- ref_sample_file("visium-dlpfc/builder/dlpfc_anndata.h5ad")
  ref <- ref_read("visium-dlpfc")
  src <- eng_source(file)
  expect_identical(length(src$cell_names()), as.integer(ref$n_cells))
  compared <- ref_expect_meta(src$meta(), ref)
  expect_gte(compared, 4L)
  emb <- src$embeddings()
  for (p in intersect(names(ref$projections), names(emb))) {
    ref_expect_projection(emb[[p]], ref$projections[[p]])
  }
  ref_expect_expression(src$expression("main", "X", as = "memory"), ref)

  sections <- src$spatial(split_by = "library_id")
  want <- ref$tables$spatial
  names(want) <- sub("^spatial \\[(.*)\\]$", "\\1", names(want))
  expect_identical(vapply(sections, function(s) s$name, ""), names(want))
  for (s in sections) {
    ref_expect_section(s, want[[s$name]])
    expect_length(s$images, want[[s$name]]$n_images)
  }
})

test_that("the layers say how many values each matrix keeps", {
  skip_if_no_h5()
  src <- eng_source(anndata_fixture("small_csr.h5ad"))
  lay <- src$layers()$assays$main
  expect_identical(names(lay$stored), lay$layers)
  e <- src$expression("main", "X")
  expect_identical(lay$stored[["X"]], length(e@x) + 0)
})

test_that("while a build keeps what it read, the cell and gene data of an h5ad file are read once", {
  skip_if_no_h5()
  file <- anndata_fixture("small_csr.h5ad")
  reads <- 0L
  real_read <- readH5adAsSCE
  testthat::local_mocked_bindings(
    readH5adAsSCE = function(...) {
      reads <<- reads + 1L
      real_read(...)
    }
  )
  eng_source(file)$cell_names()
  eng_source(file)$cell_names()
  expect_identical(reads, 2L)
  reads <- 0L
  eng_read_cache_begin()
  withr::defer(eng_read_cache_end())
  a <- eng_source(file)$cell_names()
  src <- eng_source(file)
  b <- src$meta()
  src$release()
  c3 <- eng_source(file)$embeddings()
  expect_identical(reads, 1L)
  expect_identical(nrow(b), length(a))
  expect_type(c3, "list")
})
