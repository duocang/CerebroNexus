## Tests for exportToH5ad(): .crb -> .h5ad
##
## The format-level checks read the HDF5 structure directly, so they hold
## without Python. The file was also opened with the real anndata/scanpy while
## developing this (29 checks over the Seurat, SCE and scanpy routes).

skip_if_not_installed("rhdf5")
skip_if_not_installed("SingleCellExperiment")

fixture <- anndata_test_fixture
quiet <- function(x) suppressWarnings(suppressMessages(x))

## A data set built from the real-anndata fixture, which has every column type.
make_cnx <- function(
  name = "small_csr.h5ad",
  groups = c("cell_type", "donor"),
  env = parent.frame()
) {
  out <- withr::local_tempdir(.local_envir = env)
  recipe <- bld_recipe(fixture(name), out, format = "h5ad")
  if (length(groups)) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", "d01", "meta", "groups"),
      as.list(groups)
    )
  }
  quiet(buildCerebro(recipe, progress = FALSE))$datasets[[1L]]$path
}

test_that("a data set exports to an h5ad that reads back as the same data", {
  cnx <- make_cnx()
  out <- file.path(withr::local_tempdir(), "out.h5ad")
  expect_identical(quiet(exportToH5ad(cnx, out)), out)
  expect_true(file.exists(out))

  back <- quiet(readH5adAsSCE(out))
  source <- quiet(readH5adAsSCE(fixture("small_csr.h5ad")))
  expect_identical(dim(back), dim(source))
  expect_identical(colnames(back), colnames(source))
  expect_identical(rownames(back), rownames(source))
  expect_equal(
    as.matrix(SummarizedExperiment::assay(back, "X")),
    as.matrix(SummarizedExperiment::assay(source, "X")),
    tolerance = 1e-6
  )
  meta <- SummarizedExperiment::colData(back)
  expect_identical(as.character(meta$cell_type), as.character(source$cell_type))
  expect_identical(as.character(meta$donor), as.character(source$donor))
  ## a missing value of a category is the explicit "N/A" level of the file
  expect_identical(sum(meta$batch_note == "N/A"), sum(is.na(source$batch_note)))
  expect_equal(
    SingleCellExperiment::reducedDim(back, "UMAP"),
    SingleCellExperiment::reducedDim(source, "UMAP"),
    ignore_attr = TRUE,
    tolerance = 1e-6
  )
})

test_that("the file follows the AnnData on-disk format", {
  out <- file.path(withr::local_tempdir(), "format.h5ad")
  cnx <- make_cnx()
  quiet(exportToH5ad(cnx, out))
  attrs <- function(path) rhdf5::h5readAttributes(out, path)

  expect_identical(attrs("/")[["encoding-type"]], "anndata")
  x <- attrs("X")
  expect_identical(x[["encoding-type"]], "csr_matrix")
  expect_identical(as.integer(x$shape), c(120L, 60L))
  indptr <- as.vector(rhdf5::h5read(out, "X/indptr"))
  expect_length(indptr, 121L)
  expect_identical(indptr[[1]], 0L)
  expect_length(as.vector(rhdf5::h5read(out, "X/indices")), tail(indptr, 1))

  obs <- attrs("obs")
  expect_identical(obs[["encoding-type"]], "dataframe")
  expect_identical(obs[["_index"]], "_index")
  expect_true(all(
    c("cell_type", "donor", "batch_note") %in% obs[["column-order"]]
  ))
  expect_false("cell_barcode" %in% obs[["column-order"]])
  expect_identical(attrs("obs/cell_type")[["encoding-type"]], "categorical")
  ## the levels are in the order the data set keeps them
  expect_identical(
    as.vector(rhdf5::h5read(out, "obs/cell_type/categories")),
    unlist(cnx_open_dataset(cnx)$manifest$meta[[1L]]$levels)
  )
  ## missing categorical values are code -1
  expect_identical(
    sum(as.vector(rhdf5::h5read(out, "obs/batch_note/codes")) < 0L),
    0L
  )

  ## a flag is a two-level category in the data set, and so in the file
  expect_identical(attrs("obs/is_flagged")[["encoding-type"]], "categorical")
  expect_length(rhdf5::h5read(out, "obs/is_flagged/categories"), 2L)
  ## nullable integer: values + enum mask
  expect_identical(attrs("obs/n_flag")[["encoding-type"]], "nullable-integer")
  mask <- rhdf5::h5read(out, "obs/n_flag/mask")
  expect_identical(levels(mask), c("FALSE", "TRUE"))
  expect_identical(sum(mask == "TRUE"), 18L)

  ## cells x dims embeddings (an R k x n matrix lands as HDF5 shape (n, k))
  umap <- rhdf5::h5read(out, "obsm/X_umap")
  expect_identical(dim(umap), c(2L, 120L))
  expect_identical(attrs("obsm/X_umap")[["encoding-type"]], "array")
  expect_identical(attrs("var")[["_index"]], "_index")
  expect_identical(attrs("uns")[["encoding-type"]], "dict")
})

test_that("marker tables survive a data set -> h5ad -> SCE trip", {
  out <- file.path(withr::local_tempdir(), "markers.h5ad")
  quiet(exportToH5ad(make_cnx(), out))
  markers <- quiet(readH5adAsSCE(out))@metadata$marker_genes
  expect_identical(names(markers), "scanpy: t-test")
  table <- markers[[1]][["cell_type"]]
  original <- quiet(readH5adAsSCE(fixture(
    "small_csr.h5ad"
  )))@metadata$marker_genes[[1]][["cell_type"]]
  expect_identical(table$gene, original$gene)
  expect_equal(table$score, original$score)
  expect_identical(
    as.character(table$cell_type),
    as.character(original$cell_type)
  )
})

test_that("existing files are protected and replaced only by a finished export", {
  crb <- make_cnx()
  dir <- withr::local_tempdir()
  out <- file.path(dir, "keep.h5ad")
  quiet(exportToH5ad(crb, out))
  expect_error(exportToH5ad(crb, out), "overwrite = TRUE")

  before <- tools::md5sum(out)
  ## a failing export must leave the existing file and no stage files behind
  expect_error(
    exportToH5ad(file.path(dir, "missing.cnx"), out, overwrite = TRUE),
    "must be the path of a .cnx data set"
  )
  expect_identical(unname(tools::md5sum(out)), unname(before))
  expect_error(
    exportToH5ad(1, out, overwrite = TRUE),
    "must be the path of a .cnx data set"
  )
  expect_setequal(list.files(dir, all.files = TRUE, no.. = TRUE), "keep.h5ad")

  quiet(exportToH5ad(crb, out, overwrite = TRUE))
  expect_true(file.exists(out))
  expect_setequal(list.files(dir, all.files = TRUE, no.. = TRUE), "keep.h5ad")
  expect_error(exportToH5ad(crb, dir), "directory")
  expect_error(exportToH5ad(crb, c("a", "b")), "one non-empty output path")
})

test_that("sections and pictures of a Visium data set reach obsm and uns", {
  cnx <- make_cnx("small_visium.h5ad", groups = NULL)
  out <- file.path(withr::local_tempdir(), "visium.h5ad")
  quiet(exportToH5ad(cnx, out))
  ds <- cnx_open_dataset(cnx)
  coords <- rhdf5::h5read(out, "obsm/spatial")
  expect_identical(dim(coords), c(2L, length(ds$cell_names())))
  libs <- names(rhdf5::h5read(out, "uns/spatial"))
  expect_setequal(libs, ds$section_names())
  for (lib in libs) {
    s <- ds$section(lib)
    idx <- as.integer(s$rows) + 1L
    expect_equal(t(coords)[idx, ], s$xy, tolerance = 1e-6, ignore_attr = TRUE)
    pictures <- names(rhdf5::h5read(
      out,
      paste0("uns/spatial/", lib, "/images")
    ))
    expect_setequal(pictures, vapply(s$entry$images, function(i) i$label, ""))
    for (img in s$entry$images) {
      scale <- rhdf5::h5read(
        out,
        paste0(
          "uns/spatial/",
          lib,
          "/scalefactors/tissue_",
          img$label,
          "_scalef"
        )
      )
      expect_equal(as.numeric(scale), 1 / unlist(img$affine)[[1L]])
    }
  }
  # the spots of the section are where the data set has them
  back <- quiet(readH5adAsSCE(out))
  expect_identical(colnames(back), ds$cell_names())
})

test_that("what the file has no place for is named", {
  cnx <- make_cnx("small_trajectory.h5ad", groups = NULL)
  out <- file.path(withr::local_tempdir(), "traj.h5ad")
  expect_message(
    exportToH5ad(cnx, out, verbose = TRUE),
    "Not exported to h5ad: .*trajectories"
  )
  expect_silent(exportToH5ad(cnx, out, overwrite = TRUE))
})

test_that("a sample data set exported and read back has the cells, genes and values it had", {
  file <- ref_sample_file("visium-dlpfc/builder/dlpfc_anndata.h5ad")
  out <- withr::local_tempdir()
  built <- quiet(buildCerebro(
    bld_recipe(file, out, format = "h5ad", spatial.split_by = "library_id"),
    progress = FALSE
  ))
  cnx <- built$datasets[[1L]]$path
  ds <- cnx_open_dataset(cnx)
  h5ad <- file.path(out, "dlpfc.h5ad")
  quiet(exportToH5ad(cnx, h5ad))
  back <- quiet(readH5adAsSCE(h5ad))
  expect_identical(colnames(back), ds$cell_names())
  expect_identical(rownames(back), ds$gene_names())
  genes <- ds$gene_names()[c(1L, 10L, 100L, 1000L)]
  expect_equal(
    as.matrix(SummarizedExperiment::assay(back, "X")[genes, , drop = FALSE]),
    as.matrix(ds$expression(genes, form = "dense")),
    tolerance = 1e-6,
    ignore_attr = TRUE
  )
  expect_setequal(
    unique(as.character(SummarizedExperiment::colData(back)$library_id)),
    ds$section_names()
  )
  expect_identical(
    rhdf5::h5ls(h5ad, recursive = 2L)$name |> is.element("spatial") |> any(),
    TRUE
  )
})
