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
  expect_equal(vapply(sections, function(s) length(s$cells), 1L), c(30L, 24L))
  for (s in sections) {
    expect_length(s$images, 1L)
    expect_true(file.exists(s$images[[1]]$file))
    expect_equal(s$images[[1]]$affine, c(10, 0, 0, 10, 0, 0))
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

test_that("a subset retains the correct image transform without decoding the picture", {
  skip_if_no_spatialdata()
  path <- testthat::test_path("fixtures", "anndata", "small_sd_visium.zarr")
  sce <- readSpatialDataAsSCE(path, regions = "sec2", spatial_images = "reference")
  expect_equal(ncol(sce), 24L)
  expect_identical(unique(as.character(sce$library_id)), "sec2")
  refs <- sce@metadata$cerebro_spatial_images
  expect_identical(names(refs), "sec2")
  expect_equal(unlist(refs$sec2[[1]]$registration), c(10, 0, 0, 10, 0, 0))
  expect_true(dir.exists(refs$sec2[[1]]$path))
  expect_error(readSpatialDataAsSCE(path, regions = "absent"), "No cells")
})

test_that("auto references a large image without reading its pixels", {
  path <- withr::local_tempdir()
  dir <- file.path(path, "images", "stain")
  dir.create(file.path(dir, "0"), recursive = TRUE)
  writeLines('{"zarr_format":2}', file.path(dir, ".zgroup"))
  writeLines(paste0(
    '{"multiscales":[{"axes":[{"name":"c"},{"name":"y"},{"name":"x"}],',
    '"datasets":[{"path":"0"}],"coordinateTransformations":[',
    '{"type":"identity","output":{"name":"slide"}}]}]}'
  ), file.path(dir, ".zattrs"))
  writeLines(
    '{"zarr_format":2,"shape":[3,5000,5000],"chunks":[1,256,256],"dtype":"|u1","compressor":null,"fill_value":0,"order":"C","filters":null}',
    file.path(dir, "0", ".zarray")
  )
  images <- function(...) .sdImages(path, "s", list(slide = diag(3)), c(slide = "s"), ...)
  expect_equal(unlist(images()$s$stain$registration), c(1, 0, 0, 1, 0, 0))
  expect_length(images(references = FALSE), 0)
  expect_length(images(which = FALSE), 0)
})

test_that("a selected SpatialData region exports alone", {
  skip_if_no_spatialdata()
  path <- testthat::test_path("fixtures", "anndata", "small_sd_visium.zarr")
  out <- file.path(withr::local_tempdir(), "one.cnx")
  convertSpatialDataToCerebro(path, out, regions = "sec2", spatial_images = FALSE, verbose = FALSE)
  sections <- cnx_read_json(file.path(out, "manifest.json"))$spatial$sections
  expect_length(sections, 1)
  expect_identical(sections[[1]]$name, "sec2")
  expect_length(sections[[1]]$images, 0)
})
