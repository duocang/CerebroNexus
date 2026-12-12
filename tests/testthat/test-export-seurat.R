# exportFromSeurat() as an entry of the engine (spec 6.2).

xs_object <- function() {
  skip_if_not_installed("Seurat")
  skip_if_not_installed("SeuratObject")
  readRDS(ref_sample_file("visium-prostate/builder/prostate_seurat.rds"))
}

xs_small <- function() {
  skip_if_not_installed("Seurat")
  skip_if_not_installed("SeuratObject")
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
  obj$sample <- c("s1", "s2", "s1", "s2")
  obj
}

test_that("the data set of an object is written, and nothing else", {
  obj <- xs_small()
  out <- withr::local_tempdir()
  path <- exportFromSeurat(
    obj,
    file = file.path(out, "small.cnx"),
    experiment_name = "Small",
    organism = "hg",
    groups = c("cluster", "sample"),
    nUMI = "nCount_RNA",
    nGene = "nFeature_RNA"
  )
  expect_identical(
    normalizePath(path, winslash = "/"),
    normalizePath(file.path(out, "small.cnx"), winslash = "/")
  )
  expect_identical(list.files(out), "small.cnx")
  expect_true(validateCerebro(path, "full")$ok)
  m <- cnx_read_json(file.path(path, "manifest.json"))
  expect_identical(m$dataset$name, "Small")
  expect_identical(m$n_cells, 4L)
  expect_identical(unlist(m$groups$columns), c("cluster", "sample"))
  expect_identical(m$groups$main_group, "cluster")
  # the object is not kept by the engine
  expect_length(ls(eng_objects), 1L) # only the counter
})

test_that("the arguments are checked before anything is built", {
  obj <- xs_small()
  out <- withr::local_tempdir()
  go <- function(...) {
    args <- list(
      obj,
      file = file.path(out, "x.cnx"),
      experiment_name = "X",
      organism = "hg",
      groups = "cluster"
    )
    args[names(list(...))] <- list(...)
    do.call(exportFromSeurat, args)
  }
  expect_error(go(file = file.path(out, "x.crb")), class = "eng_bad_args")
  expect_error(go(organism = "cat"), class = "eng_bad_args")
  expect_error(go(groups = "nope"), class = "eng_bad_args")
  expect_error(go(groups = character()), class = "eng_bad_args")
  expect_error(go(main_group = "sample"), class = "eng_bad_args")
  expect_error(go(nUMI = "nope"), class = "eng_bad_args")
  expect_error(go(projections = "umap"), class = "eng_bad_args")
  expect_error(exportFromSeurat(1, file = "a.cnx"), "Seurat object")
  expect_length(list.files(out), 0L)
})

test_that("without all of the metadata only the named columns are kept", {
  obj <- xs_small()
  obj$extra <- 1:4
  out <- withr::local_tempdir()
  path <- exportFromSeurat(
    obj,
    file = file.path(out, "x.cnx"),
    experiment_name = "X",
    organism = "other",
    groups = "cluster",
    nUMI = "nCount_RNA",
    nGene = "nFeature_RNA",
    add_all_meta_data = FALSE
  )
  names <- cnx_open_dataset(path)$meta_names()
  expect_true("cluster" %in% names)
  expect_false(any(c("extra", "sample") %in% names))
})

test_that("the old storage choices are gone, and so is the old code", {
  formals_ <- names(formals(exportFromSeurat))
  gone <- c(
    "expression_matrix_mode",
    "h5_compression_level",
    "codec",
    "viewer_binary",
    "viewer_binary_threshold",
    "immune_sidecar",
    "immune_sidecar_threshold",
    "use_delayed_array"
  )
  expect_false(any(gone %in% formals_))
  text <- paste(deparse(body(exportFromSeurat)), collapse = "\n")
  expect_false(grepl("Cerebro\\$new|saveCerebro|\\.publishCerebroExport", text))
})

# The sample data sets exported from the object in memory, with the arguments
# the old exports were called with, against their numeric references.
expect_export_matches <- function(
  path,
  name,
  assay,
  groups,
  organism,
  rename = character(),
  ...
) {
  skip_if_not_installed("Seurat")
  skip_if_not_installed("SeuratObject")
  obj <- readRDS(ref_sample_file(path))
  out <- withr::local_tempdir(.local_envir = parent.frame())
  exported <- exportFromSeurat(
    obj,
    assay = assay,
    file = file.path(out, paste0(name, ".cnx")),
    experiment_name = name,
    organism = organism,
    groups = groups,
    ...
  )
  ref_expect_cnx(exported, ref_read(name), rename = rename)
  expect_identical(list.files(out), paste0(name, ".cnx"))
}

test_that("a small sample data set exported from its object agrees with its numeric reference", {
  expect_export_matches(
    "visium-prostate/builder/prostate_seurat.rds",
    "visium-prostate",
    assay = "Spatial",
    groups = "seurat_clusters",
    organism = "hg",
    rename = c(nCount_Spatial = "nUMI", nFeature_Spatial = "nGene"),
    nUMI = "nCount_Spatial",
    nGene = "nFeature_Spatial"
  )
})

test_that("a medium sample data set exported from its object agrees with its numeric reference", {
  expect_export_matches(
    "xenium-prime/builder/xenium_prime_seurat.rds",
    "xenium-prime",
    assay = "Xenium",
    groups = "cluster",
    organism = "mm"
  )
})
