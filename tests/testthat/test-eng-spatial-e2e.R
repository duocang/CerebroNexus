# X-03: the spatial content of a built data set against the numeric reference.
# The source adapters are compared with the reference one by one in
# test-eng-source*.R; here the data set that `buildCerebro()` writes is: how
# many sections, how many points in each, where the points are, which cells
# they are, how many pictures, and that the first level of a picture is the
# picture the source had.

# A section as the file keeps it against the reference: the file keeps y down,
# the reference keeps y up, so the reference y is the negated stored y. The
# file keeps 32-bit floats, so the sums agree to about 1e-6 of their scale.
e2e_expect_section <- function(ds, name, ref) {
  s <- ds$section(name)
  expect_identical(
    as.integer(s$n),
    as.integer(ref$coordinates$nrow),
    info = name
  )
  expect_identical(nrow(s$xy), as.integer(ref$coordinates$nrow), info = name)
  for (axis in c("x", "y")) {
    v <- if (axis == "x") s$xy[, 1L] else -s$xy[, 2L]
    got <- ref_num_sig(v)
    want <- ref$coordinates$columns[[axis]]
    scale <- max(want$abs_sum, 1)
    expect_lt(
      abs(got$min - want$min),
      1e-5 * max(abs(want$min), 1),
      label = paste(name, axis, "min")
    )
    expect_lt(
      abs(got$max - want$max),
      1e-5 * max(abs(want$max), 1),
      label = paste(name, axis, "max")
    )
    expect_lt(
      abs(got$sum - want$sum),
      1e-5 * scale,
      label = paste(name, axis, "sum")
    )
    expect_lt(
      abs(got$abs_sum - want$abs_sum),
      1e-5 * scale,
      label = paste(name, axis, "abs_sum")
    )
  }
  cells <- ds$cell_names()[s$rows + 1L]
  got <- ref_text_sig(cells)
  for (key in c("n", "n_unique", "md5")) {
    expect_identical(got[[key]], ref$cell_names[[key]], info = paste(name, key))
  }
  expect_length(s$entry$images, ref$n_images)
}

e2e_build <- function(path, format, ..., env = parent.frame()) {
  file <- ref_sample_file(path)
  out <- withr::local_tempdir(.local_envir = env)
  built <- buildCerebro(
    bld_recipe(file, out, format = format, ...),
    progress = FALSE
  )
  list(
    file = file,
    ds = cnx_open_dataset(built$datasets[[1L]]$path),
    built = built
  )
}

e2e_check <- function(path, name, format, ...) {
  ref <- ref_read(name)
  b <- e2e_build(path, format, ..., env = parent.frame())
  want <- ref$tables$spatial
  names(want) <- sub("^spatial \\[(.*)\\]$", "\\1", names(want))
  expect_setequal(b$ds$section_names(), names(want))
  for (nm in names(want)) {
    e2e_expect_section(b$ds, nm, want[[nm]])
  }
  b
}

# Level 0 of every picture is the file the source gave, byte for byte, unless
# it was larger than a level may be, which the build says in its notes.
e2e_expect_pictures <- function(ds, source_sections) {
  n <- 0L
  for (s in source_sections) {
    pics <- ds$section(s$name)$entry$images
    expect_length(pics, length(s$images))
    for (k in seq_along(pics)) {
      lvl <- pics[[k]]$levels[[1L]]
      got <- ds$resource_path(lvl$res)
      want <- s$images[[k]]$file
      info <- cnx_image_info(want)
      if (lvl$width == info$width && lvl$height == info$height) {
        expect_identical(
          unname(tools::md5sum(got)),
          unname(tools::md5sum(want)),
          info = s$name
        )
        n <- n + 1L
      }
    }
  }
  n
}

test_that("a Visium Seurat data set keeps its sections, points and pictures", {
  skip_if_not_installed("Seurat")
  b <- e2e_check(
    "visium-prostate/builder/prostate_seurat.rds",
    "visium-prostate",
    "seurat_rds"
  )
  src <- eng_source(b$file)
  expect_gt(e2e_expect_pictures(b$ds, src$spatial()), 0L)
})

test_that("an imaging Seurat data set keeps its one section and the picture it is given", {
  skip_if_not_installed("Seurat")
  picture <- ref_sample_file("xenium-prime/builder/morphology.png")
  b <- e2e_check(
    "xenium-prime/builder/xenium_prime_seurat.rds",
    "xenium-prime",
    "seurat_rds",
    spatial.images = list(list(
      section = "fov",
      label = "morphology",
      file = list(path = picture, identity = eng_identity(picture)),
      range = list(mode = "cell_box")
    ))
  )
  # the picture is the file, byte for byte (it is smaller than a level may be)
  img <- b$ds$section("fov")$entry$images
  expect_length(img, 1L)
  expect_identical(img[[1L]]$label, "morphology")
  expect_identical(
    unname(tools::md5sum(b$ds$resource_path(img[[1L]]$levels[[1L]]$res))),
    unname(tools::md5sum(picture))
  )
})

test_that("a SpatialExperiment keeps its sections, points and pictures", {
  skip_if_not_installed("SpatialExperiment")
  b <- e2e_check(
    "visium-breast/builder/breast_spe.rds",
    "visium-breast",
    "sce_rds"
  )
  src <- eng_source(b$file, format = "sce_rds")
  expect_gt(e2e_expect_pictures(b$ds, src$spatial()), 0L)
})

test_that("a Visium AnnData data set split by library keeps twelve sections", {
  skip_if_not_installed("rhdf5")
  b <- e2e_check(
    "visium-dlpfc/builder/dlpfc_anndata.h5ad",
    "visium-dlpfc",
    "h5ad",
    spatial.split_by = "library_id"
  )
  expect_length(b$ds$section_names(), 12L)
  src <- eng_source(b$file)
  expect_gt(
    e2e_expect_pictures(b$ds, src$spatial(split_by = "library_id")),
    0L
  )
})

test_that("a SpatialData store keeps its sections, points and pictures", {
  skip_if_not_installed("rhdf5")
  b <- e2e_check(
    "visium-mouse_brain/builder/mouse_brain_spatialdata.zip",
    "visium-mouse_brain",
    "spatialdata"
  )
  src <- eng_source(b$file)
  expect_gt(e2e_expect_pictures(b$ds, src$spatial()), 0L)
})
