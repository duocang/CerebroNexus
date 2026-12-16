dw <- function(envir = parent.frame()) {
  dir <- tempfile("cnx-def-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  w <- cnxWriter(path, sprintf("c%d", 1:6))
  w$add_meta("cluster", rep(c("a", "b"), 3), group = TRUE)
  w$add_meta("nUMI", c(10, 20, 30, 40, 50, 60))
  w$add_meta("nGene", c(1, 2, 3, 4, 5, 6))
  w$add_projection("umap", cbind(1:6, 6:1))
  list(w = w, path = path)
}

manifest_of <- function(x) cnx_read_json(file.path(x$path, "manifest.json"))

test_that("a data set without defaults says null", {
  x <- dw()
  x$w$finalize()
  m <- manifest_of(x)
  expect_true("defaults" %in% names(m))
  expect_null(m$defaults)
})

test_that("the defaults are written with every key, null where not given", {
  x <- dw()
  x$w$set_defaults(
    projection = "umap",
    color_by = "cluster",
    point_size = 3,
    metrics = list(nUMI = "nUMI", nGene = "nGene"),
    display = list(
      spatial_layout = "single",
      spatial_cell_percent = 25,
      cell_percent = 60,
      label_size = 12,
      color_clip = 0.02,
      group_labels = TRUE
    ),
    immune_tabs = c("Diversity", "Abundance")
  )
  x$w$finalize()
  d <- manifest_of(x)$defaults
  expect_identical(
    names(d),
    c(
      "projection",
      "color_by",
      "point_size",
      "point_opacity",
      "variable_to_compare",
      "metrics",
      "display",
      "immune_tabs"
    )
  )
  expect_identical(d$projection, "umap")
  expect_equal(d$point_size, 3)
  expect_null(d$point_opacity)
  expect_null(d$variable_to_compare)
  expect_identical(
    names(d$metrics),
    c("nUMI", "nGene", "mito", "ribo", "ery")
  )
  expect_identical(d$metrics$nUMI, "nUMI")
  expect_null(d$metrics$mito)
  # the display settings come out in the order of the catalogue
  expect_identical(
    names(d$display),
    c("group_labels", "label_size", "color_clip", "cell_percent", "spatial_cell_percent", "spatial_layout")
  )
  expect_equal(d$display$cell_percent, 60)
  expect_equal(d$display$spatial_cell_percent, 25)
  expect_identical(unlist(d$immune_tabs), c("Abundance", "Diversity"))
})

test_that("a value outside its range or type refuses the whole call", {
  b <- function(...) {
    x <- dw()
    expect_error(x$w$set_defaults(...), class = "cnx_bad_defaults")
  }
  b(projection = "pca")
  b(color_by = "nope")
  b(point_size = 21)
  b(point_size = "big")
  b(point_opacity = 0.05)
  b(metrics = list(percent = "nUMI"))
  b(metrics = list(nUMI = "cluster"))
  b(metrics = list(nUMI = "missing"))
  b(display = list(cell_percent = 9))
  b(display = list(spatial_cell_percent = 101))
  b(display = list(label_size = 30))
  b(display = list(font_family = "Comic Sans"))
  b(display = list(color_clip = 0.03))
  b(display = list(group_labels = "yes"))
  b(display = list(unknown_setting = TRUE))
  b(display = list(spatial_layout = "grid", label_size = 99))
  b(immune_tabs = c("Diversity", "Diversity"))
  b(immune_tabs = "Heatmap")
  b(immune_tabs = character())
  x <- dw()
  x$w$set_defaults(point_size = 2)
  expect_error(x$w$set_defaults(point_size = 3), class = "cnx_bad_defaults")
})
