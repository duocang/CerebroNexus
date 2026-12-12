skip_if_no_spatialdata <- function() {
  testthat::skip_if_not_installed("rhdf5")
  testthat::skip_if_not_installed("arrow")
  testthat::skip_if_not_installed("SingleCellExperiment")
}

test_that("a SpatialData store is a source with one section per region", {
  skip_if_no_spatialdata()
  visium <- testthat::test_path("fixtures", "anndata", "small_sd_visium.zarr")
  src <- eng_source(visium, format = "spatialdata")
  expect_identical(src$format(), "spatialdata")
  expect_identical(src$probe()$container, "spatialdata")
  expect_true(src$probe()$is_dir)

  lay <- src$layers()
  expect_identical(lay$default_assay, "main")
  e <- src$expression("main", "X")
  expect_s4_class(e, "dgCMatrix")
  expect_identical(colnames(e), src$cell_names())
  expect_identical(nrow(src$meta()), length(src$cell_names()))
  expect_true("UMAP" %in% names(src$embeddings()))

  sections <- src$spatial()
  expect_identical(vapply(sections, function(s) s$name, ""), c("sec1", "sec2"))
  expect_identical(
    sum(vapply(sections, function(s) length(s$cells), 1L)),
    length(src$cell_names())
  )
  for (s in sections) {
    expect_length(s$images, 1L)
    expect_true(file.exists(s$images[[1]]$file))
    expect_length(s$images[[1]]$affine, 6L)
    expect_identical(ncol(s$xy), 2L)
  }

  # a store of cells without pictures: one section named after the coordinates
  cells <- eng_source(testthat::test_path(
    "fixtures",
    "anndata",
    "small_sd_cells.zarr"
  ))
  one <- cells$spatial()
  expect_length(one, 1L)
  expect_identical(one[[1]]$name, "spatial")
  expect_length(one[[1]]$images, 0L)
})

test_that("a zipped store is read like the directory", {
  skip_if_no_spatialdata()
  zip <- testthat::test_path(
    "..",
    "..",
    "inst",
    "extdata",
    "examples",
    "small_spatialdata.zip"
  )
  src <- eng_source(zip)
  expect_identical(src$format(), "spatialdata")
  expect_gt(length(src$cell_names()), 0L)
  expect_s4_class(src$expression("main", "X"), "dgCMatrix")
  expect_error(eng_source(zip, format = "h5ad"), class = "eng_format_mismatch")
})

test_that("the SpatialData adapter agrees with the numeric reference of a Visium store", {
  skip_if_no_spatialdata()
  file <- ref_sample_file(
    "visium-mouse_brain/builder/mouse_brain_spatialdata.zip"
  )
  ref <- ref_read("visium-mouse_brain")
  src <- eng_source(file)
  expect_identical(length(src$cell_names()), as.integer(ref$n_cells))
  expect_gte(ref_expect_meta(src$meta(), ref), 4L)
  emb <- src$embeddings()
  for (p in intersect(names(ref$projections), names(emb))) {
    ref_expect_projection(emb[[p]], ref$projections[[p]])
  }
  ref_expect_expression(src$expression("main", "X"), ref)

  sections <- src$spatial()
  want <- ref$tables$spatial
  names(want) <- sub("^spatial \\[(.*)\\]$", "\\1", names(want))
  expect_identical(vapply(sections, function(s) s$name, ""), names(want))
  for (s in sections) {
    ref_expect_section(s, want[[s$name]])
    expect_length(s$images, want[[s$name]]$n_images)
  }
})
