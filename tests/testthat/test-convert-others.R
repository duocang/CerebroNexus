# convertSeuratToCerebro(), convertSCEToCerebro() and
# convertSpatialDataToCerebro() as entries of the engine (spec 6.2, X-06).

cv_seurat <- function() {
  skip_if_not_installed("Seurat")
  mat <- Matrix::sparseMatrix(
    i = c(1, 3, 2, 4, 1, 5, 2, 3),
    j = c(1, 1, 2, 2, 3, 3, 4, 4),
    x = c(1, 2, 3, 4, 5, 6, 7, 8),
    dims = c(5, 4),
    dimnames = list(paste0("G", 1:5), paste0("c", 1:4))
  )
  obj <- Seurat::CreateSeuratObject(mat)
  obj <- Seurat::NormalizeData(obj, verbose = FALSE)
  obj$cluster <- c("a", "a", "b", "b")
  obj
}

cv_sce <- function() {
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
  sce
}

cv_same <- function(a, b) {
  a <- cnx_open_dataset(a)
  b <- cnx_open_dataset(b)
  expect_identical(a$cell_names(), b$cell_names())
  expect_identical(a$gene_names(), b$gene_names())
  expect_identical(a$meta_names(), b$meta_names())
}

test_that("a Seurat object or a file of one becomes a data set, with the engine's choices", {
  obj <- cv_seurat()
  out <- withr::local_tempdir()
  from_object <- convertSeuratToCerebro(
    obj,
    file.path(out, "object.cnx"),
    verbose = FALSE
  )
  expect_true(validateCerebro(from_object, "full")$ok)
  file <- file.path(out, "kept.rds")
  saveRDS(obj, file)
  from_file <- convertSeuratToCerebro(
    file,
    file.path(out, "file.cnx"),
    verbose = FALSE
  )
  expect_true(validateCerebro(from_file, "full")$ok)
  cv_same(from_object, from_file)
  expect_identical(
    cnx_open_dataset(from_file)$manifest$dataset$name,
    "kept"
  )
  # what was asked for is what is there
  named <- convertSeuratToCerebro(
    obj,
    file.path(out, "named.cnx"),
    experiment_name = "Named",
    organism = "Mouse",
    groups = "cluster",
    verbose = FALSE
  )
  m <- cnx_read_json(file.path(named, "manifest.json"))
  expect_identical(m$dataset$name, "Named")
  expect_identical(m$dataset$organism, "mm")
  expect_identical(unlist(m$groups$columns), "cluster")
})

test_that("an SCE object or a file of one becomes a data set", {
  obj <- cv_sce()
  out <- withr::local_tempdir()
  from_object <- convertSCEToCerebro(
    obj,
    file.path(out, "object.cnx"),
    verbose = FALSE
  )
  expect_true(validateCerebro(from_object, "full")$ok)
  file <- file.path(out, "kept.rds")
  saveRDS(obj, file)
  from_file <- convertSCEToCerebro(
    file,
    file.path(out, "file.cnx"),
    verbose = FALSE
  )
  expect_true(validateCerebro(from_file, "full")$ok)
  cv_same(from_object, from_file)
})

test_that("a SpatialData store becomes a data set with sections", {
  skip_if_not_installed("rhdf5")
  store <- test_path("fixtures", "anndata", "small_sd_visium.zarr")
  out <- withr::local_tempdir()
  path <- convertSpatialDataToCerebro(
    store,
    file.path(out, "sd.cnx"),
    verbose = FALSE
  )
  expect_true(validateCerebro(path, "full")$ok)
  expect_gt(length(cnx_open_dataset(path)$section_names()), 0L)
})

test_that("bad calls are refused before anything is written", {
  out <- withr::local_tempdir()
  expect_error(
    convertSeuratToCerebro(1, file.path(out, "x.cnx")),
    class = "eng_bad_args"
  )
  expect_error(
    convertSCEToCerebro(file.path(out, "none.rds"), file.path(out, "x.cnx")),
    class = "eng_bad_args"
  )
  expect_error(
    convertSpatialDataToCerebro(
      file.path(out, "none.zarr"),
      file.path(out, "x.cnx")
    ),
    class = "eng_bad_args"
  )
  obj <- cv_sce()
  expect_error(
    convertSCEToCerebro(obj, file.path(out, "x.crb")),
    class = "eng_bad_args"
  )
  expect_error(
    convertSCEToCerebro(obj, file.path(out, "x.cnx"), groups = "nope"),
    class = "eng_bad_args"
  )
  expect_false(dir.exists(file.path(out, "x.cnx")))
})

test_that("sample data sets from files agree with their numeric references", {
  skip_if_not_installed("Seurat")
  skip_if_not_installed("SpatialExperiment")
  out <- withr::local_tempdir()
  prostate <- convertSeuratToCerebro(
    ref_sample_file("visium-prostate/builder/prostate_seurat.rds"),
    file.path(out, "prostate.cnx"),
    verbose = FALSE
  )
  ref_expect_cnx(
    prostate,
    ref_read("visium-prostate"),
    rename = c(nCount_Spatial = "nUMI", nFeature_Spatial = "nGene")
  )
  breast <- convertSCEToCerebro(
    ref_sample_file("visium-breast/builder/breast_spe.rds"),
    file.path(out, "breast.cnx"),
    groups = "cluster",
    verbose = FALSE
  )
  ref_expect_cnx(breast, ref_read("visium-breast"))
})

test_that("a SpatialData sample converts to what the numeric reference says", {
  skip_if_not_installed("rhdf5")
  path <- convertSpatialDataToCerebro(
    ref_sample_file("visium-mouse_brain/builder/mouse_brain_spatialdata.zip"),
    file.path(withr::local_tempdir(), "brain.cnx"),
    verbose = FALSE
  )
  ref_expect_cnx(path, ref_read("visium-mouse_brain"))
  expect_length(cnx_open_dataset(path)$section_names(), 4L)
})
