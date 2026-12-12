# exportFromSCE() as an entry of the engine (spec 6.2).

xc_small <- function() {
  skip_if_not_installed("SingleCellExperiment")
  mat <- Matrix::sparseMatrix(
    i = c(1, 3, 2, 4, 1, 5, 2, 3),
    j = c(1, 1, 2, 2, 3, 3, 4, 4),
    x = c(1, 2, 3, 4, 5, 6, 7, 8),
    dims = c(5, 4),
    dimnames = list(paste0("G", 1:5), paste0("c", 1:4))
  )
  sce <- SingleCellExperiment::SingleCellExperiment(
    assays = list(logcounts = mat)
  )
  sce$cluster <- c("a", "a", "b", "b")
  sce$sample <- c("s1", "s2", "s1", "s2")
  SingleCellExperiment::reducedDim(sce, "UMAP") <- cbind(
    c(0, 1, 2, 3),
    c(3, 2, 1, 0)
  )
  SingleCellExperiment::reducedDim(sce, "xy") <- cbind(
    c(10, 11, 12, 13),
    c(0, 1, 0, 1)
  )
  sce
}

test_that("the data set of an SCE object is written", {
  obj <- xc_small()
  out <- withr::local_tempdir()
  path <- exportFromSCE(
    obj,
    file = file.path(out, "small.cnx"),
    experiment_name = "Small",
    organism = "other",
    groups = c("cluster", "sample")
  )
  expect_true(validateCerebro(path, "full")$ok)
  m <- cnx_read_json(file.path(path, "manifest.json"))
  expect_identical(m$dataset$name, "Small")
  expect_identical(m$n_cells, 4L)
  expect_identical(list.files(out), "small.cnx")
})

test_that("reductions named as spatial coordinates, and the column that splits sections, reach the data set", {
  obj <- xc_small()
  out <- withr::local_tempdir()
  path <- exportFromSCE(
    obj,
    file = file.path(out, "sp.cnx"),
    experiment_name = "Spatial",
    organism = "other",
    groups = "cluster",
    spatial_reductions = "xy",
    spatial_split_by = "sample"
  )
  m <- cnx_read_json(file.path(path, "manifest.json"))
  expect_identical(
    vapply(m$spatial$sections, function(s) s$name, ""),
    c("s1", "s2")
  )
})

test_that("the arguments are checked, and the storage choices are gone", {
  obj <- xc_small()
  out <- withr::local_tempdir()
  expect_error(exportFromSCE(1, file = "a.cnx"), "SingleCellExperiment")
  expect_error(
    exportFromSCE(
      obj,
      file = file.path(out, "x.crb"),
      experiment_name = "X",
      organism = "hg",
      groups = "cluster"
    ),
    class = "eng_bad_args"
  )
  gone <- c(
    "use_delayed_array",
    "expression_matrix_mode",
    "codec",
    "viewer_binary",
    "viewer_binary_threshold"
  )
  expect_false(any(gone %in% names(formals(exportFromSCE))))
})

test_that("a spatial sample data set exported from its object agrees with its numeric reference", {
  skip_if_not_installed("SpatialExperiment")
  obj <- readRDS(ref_sample_file("visium-breast/builder/breast_spe.rds"))
  out <- withr::local_tempdir()
  path <- exportFromSCE(
    obj,
    assay = "logcounts",
    file = file.path(out, "breast.cnx"),
    experiment_name = "visium-breast",
    organism = "hg",
    groups = "cluster"
  )
  ref_expect_cnx(path, ref_read("visium-breast"))
})
