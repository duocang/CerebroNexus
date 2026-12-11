skip_if_no_sce <- function() {
  testthat::skip_if_not_installed("SingleCellExperiment")
  testthat::skip_if_not_installed("SummarizedExperiment")
}

pbmc_sce <- function() {
  readRDS(testthat::test_path(
    "..",
    "..",
    "inst",
    "extdata",
    "examples",
    "pbmc_SCE.rds"
  ))
}

test_that("the SCE adapter gives what the object holds", {
  skip_if_no_sce()
  object <- pbmc_sce()
  src <- eng_source(object)
  expect_identical(src$kind(), "sce")
  expect_identical(src$format(), "sce_rds")
  expect_identical(src$cell_names(), colnames(object))

  meta <- src$meta()
  expect_identical(nrow(meta), as.integer(ncol(object)))
  expect_identical(rownames(meta), as.character(seq_len(ncol(object))))
  expect_identical(
    names(meta),
    colnames(SummarizedExperiment::colData(object))
  )

  emb <- src$embeddings()
  expect_identical(names(emb), c("PCA", "UMAP"))
  expect_identical(rownames(emb$UMAP), colnames(object))
  expect_equal(
    unname(emb$UMAP),
    unname(SingleCellExperiment::reducedDim(object, "UMAP"))
  )

  lay <- src$layers()
  expect_identical(lay$default_assay, "main")
  expect_identical(lay$assays$main$layers, c("counts", "logcounts"))
  expect_identical(lay$assays$main$features, as.integer(nrow(object)))

  e <- src$expression(lay$default_assay, "logcounts")
  expect_s4_class(e, "dgCMatrix")
  expect_identical(dim(e), as.integer(dim(object)))
  expect_identical(colnames(e), colnames(object))
  expect_identical(rownames(e), rownames(object))
  expect_equal(
    unname(as.matrix(e)),
    unname(as.matrix(SummarizedExperiment::assay(object, "logcounts"))),
    ignore_attr = "layer"
  )
  expect_identical(attr(e, "layer"), "logcounts")
  expect_error(src$expression("main", "nope"), class = "eng_bad_source")
  expect_error(src$expression("ADT", "counts"), class = "eng_bad_source")

  expect_identical(src$spatial(), list())
  expect_null(src$trajectories())
  expect_null(src$immune()$unified)
})

test_that("an alternative experiment is another assay whose features carry its name", {
  skip_if_no_sce()
  object <- pbmc_sce()
  n <- ncol(object)
  adt <- SummarizedExperiment::SummarizedExperiment(
    assays = list(
      counts = Matrix::sparseMatrix(
        i = c(1, 2, 3, 1),
        j = c(1, 2, 3, 5),
        x = c(4, 5, 6, 7),
        dims = c(3, n),
        dimnames = list(c("CD3", "CD19", "CD14"), colnames(object))
      )
    )
  )
  SingleCellExperiment::altExp(object, "ADT") <- adt
  src <- eng_source(object)
  lay <- src$layers()
  expect_identical(names(lay$assays), c("main", "ADT"))
  expect_identical(lay$assays$ADT$layers, "counts")
  expect_identical(lay$assays$ADT$features, 3L)
  e <- src$expression("ADT", "counts")
  expect_identical(rownames(e), c("ADT:CD3", "ADT:CD19", "ADT:CD14"))
  expect_identical(colnames(e), colnames(object))
  expect_equal(e["ADT:CD14", 3], 6)
  # the main experiment's features are untouched
  expect_identical(rownames(src$expression("main", "counts")), rownames(object))
})

test_that("coordinates in a reduced dimension are split into sections by a column", {
  skip_if_no_sce()
  object <- pbmc_sce()
  n <- ncol(object)
  set.seed(3)
  xy <- cbind(x = runif(n), y = runif(n))
  SingleCellExperiment::reducedDim(object, "spatial") <- xy
  slide <- rep(c("10", "9", "2", "1"), length.out = n)
  SummarizedExperiment::colData(object)$slide <- slide

  whole <- eng_source(object)$spatial()
  expect_length(whole, 1L)
  expect_identical(whole[[1]]$name, "spatial")
  expect_identical(whole[[1]]$cells, colnames(object))
  expect_identical(whole[[1]]$y_axis, "up")
  expect_equal(whole[[1]]$xy, unname(xy))

  split <- eng_source(object)$spatial(split_by = "slide")
  expect_identical(
    vapply(split, function(s) s$name, ""),
    c("1", "2", "9", "10")
  )
  s9 <- split[[3]]
  rows <- which(slide == "9")
  expect_identical(s9$cells, colnames(object)[rows])
  expect_equal(s9$xy, unname(xy[rows, ]))
  expect_error(
    eng_source(object)$spatial(split_by = "nope"),
    class = "eng_bad_source"
  )
})

test_that("pictures left by the h5ad reader become files with their affine", {
  skip_if_no_sce()
  testthat::skip_if_not_installed("png")
  object <- pbmc_sce()
  n <- ncol(object)
  xy <- cbind(x = seq_len(n) * 10, y = -seq_len(n) * 5)
  SingleCellExperiment::reducedDim(object, "spatial") <- xy
  pixels <- array(runif(20 * 10 * 3), dim = c(10, 20, 3))
  file <- withr::local_tempfile(fileext = ".png")
  png::writePNG(pixels, file)
  uri <- paste0(
    "data:image/png;base64,",
    jsonlite::base64_enc(readBin(file, "raw", file.size(file)))
  )
  object@metadata$spatial_images <- list(
    lib = list(
      hires = list(
        histology_image = uri,
        histology_image_bounds = c(xmin = 0, xmax = 400, ymin = -200, ymax = 0),
        image_label = "hires"
      )
    )
  )
  s <- eng_source(object)$spatial()
  expect_length(s, 1L)
  img <- s[[1]]$images
  expect_length(img, 1L)
  expect_identical(img[[1]]$label, "hires")
  expect_true(file.exists(img[[1]]$file))
  expect_identical(
    unname(tools::md5sum(img[[1]]$file)),
    unname(tools::md5sum(file))
  )
  # 20 x 10 pixels cover x in [0, 400] and, once y is flipped, y in [0, 200]
  expect_equal(img[[1]]$affine, c(20, 0, 0, 20, 0, 0))
})

test_that("the SCE adapter agrees with the numeric reference of a SpatialExperiment", {
  skip_if_no_sce()
  testthat::skip_if_not_installed("SpatialExperiment")
  file <- ref_sample_file("visium-breast/builder/breast_spe.rds")
  ref <- ref_read("visium-breast")
  src <- eng_source(file, format = "sce_rds")
  expect_identical(src$format(), "sce_rds")
  expect_identical(length(src$cell_names()), as.integer(ref$n_cells))

  meta <- src$meta()
  compared <- ref_expect_meta(meta, ref)
  expect_gte(compared, 4L)

  emb <- src$embeddings()
  # the reference also lists the spatial coordinates, which the old export
  # added as a projection; here they are a section
  shared <- intersect(names(ref$projections), names(emb))
  expect_identical(shared, "UMAP")
  for (p in shared) {
    ref_expect_projection(emb[[p]], ref$projections[[p]])
  }

  lay <- src$layers()
  e <- src$expression(lay$default_assay, "logcounts")
  ref_expect_expression(e, ref)

  sections <- src$spatial()
  want <- ref$tables$spatial
  names(want) <- sub("^spatial \\[(.*)\\]$", "\\1", names(want))
  expect_identical(vapply(sections, function(s) s$name, ""), names(want))
  for (s in sections) {
    ref_expect_section(s, want[[s$name]])
    expect_length(s$images, want[[s$name]]$n_images)
    expect_true(all(file.exists(vapply(s$images, function(i) i$file, ""))))
  }
})
