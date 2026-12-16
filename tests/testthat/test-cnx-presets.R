# The author's presets of a section and its ROIs, and a picture's opacity (spec
# 4.8, B-13c): how the writer takes them, what it refuses, and what the schema
# and validateCerebro() say about them.

preset_writer <- function(n = 6, envir = parent.frame()) {
  dir <- tempfile("cnx-p-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  w <- cnxWriter(path, sprintf("c%d", seq_len(n)))
  w$add_meta("roi", rep(c("R2", "R10", "R1"), length.out = n))
  list(w = w, path = path, dir = dir)
}

preset_section <- function(x, presets, ...) {
  x$w$add_section(
    "S",
    rows = 1:6,
    xy = cbind(1:6, c(3, 1, 2, 6, 4, 5)),
    presets = presets,
    ...
  )
}

read_manifest <- function(x) cnx_read_json(file.path(x$path, "manifest.json"))

test_that("every preset is kept, in the fixed order, the ROIs in byte order", {
  x <- preset_writer()
  preset_section(
    x,
    list(
      rois = list(
        R2 = list(point_size = 4),
        R10 = list(point_opacity = 0, rotation_degrees = 30),
        R1 = list(rotation_degrees = -90, point_size = 12, point_opacity = 1)
      ),
      point_opacity = 0.4,
      point_size = 6,
      flip_y = FALSE,
      flip_x = TRUE,
      rotation_degrees = 90
    )
  )
  x$w$set_spatial(roi_column = "roi")
  x$w$finalize()
  p <- read_manifest(x)$spatial$sections[[1]]$presets
  expect_identical(
    names(p),
    c(
      "rotation_degrees",
      "flip_x",
      "flip_y",
      "point_size",
      "point_opacity",
      "rois"
    )
  )
  expect_identical(p$point_size, 6L)
  expect_identical(p$point_opacity, 0.4)
  expect_identical(names(p$rois), c("R1", "R10", "R2"))
  expect_equal(p$rois$R10$point_opacity, 0)
  expect_identical(names(p$rois$R10), c("rotation_degrees", "point_opacity"))
  expect_identical(
    names(p$rois$R1),
    c("rotation_degrees", "point_size", "point_opacity")
  )
  expect_identical(p$rois$R2$point_size, 4L)
  expect_true(validateCerebro(x$path, "full")$ok)
})

test_that("point size and opacity alone make a preset, and without presets there is none", {
  x <- preset_writer()
  preset_section(x, list(point_size = 1))
  x$w$finalize()
  p <- read_manifest(x)$spatial$sections[[1]]$presets
  expect_identical(names(p), "point_size")
  y <- preset_writer()
  preset_section(y, NULL)
  y$w$finalize()
  expect_null(read_manifest(y)$spatial$sections[[1]]$presets)
})

test_that("values out of range, unknown keys and empty ROIs are refused", {
  bad <- function(presets) {
    x <- preset_writer()
    expect_error(preset_section(x, presets), class = "cnx_bad_section")
    expect_false(dir.exists(x$path))
  }
  bad(list(point_size = 0.5))
  bad(list(point_size = 21))
  bad(list(point_size = NA_real_))
  bad(list(point_opacity = -0.05))
  bad(list(point_opacity = 1.2))
  bad(list(point_opacity = c(0.5, 0.6)))
  bad(list(point_size = "big"))
  bad(list(spin = 1))
  bad(list(rois = list()))
  bad(list(rois = list(list(point_size = 3))))
  bad(list(rois = list(R1 = list())))
  bad(list(rois = list(R1 = list(flip_x = TRUE))))
  bad(list(rois = list(R1 = list(point_size = 99))))
  bad(list(rois = list(R1 = list(point_size = 3), R1 = list(point_size = 4))))
  bad(list(rois = list(R1 = 3)))
})

test_that("ROI presets need the ROI column, and values of it", {
  none <- preset_writer()
  preset_section(none, list(rois = list(R1 = list(point_size = 3))))
  expect_error(none$w$finalize(), "no ROI column", class = "cnx_invalid")
  other <- preset_writer()
  preset_section(other, list(rois = list(R7 = list(point_size = 3))))
  other$w$set_spatial(roi_column = "roi")
  expect_error(other$w$finalize(), "not a value of the column", fixed = FALSE)
})

test_that("a Trekker picture's preset keeps to the three that turn the view", {
  cells <- sprintf("c%d", 1:4)
  w <- cnxWriter(file.path(tempdir(), "trekker-presets.cnx"), cells)
  withr::defer(unlink(file.path(tempdir(), "trekker-presets.cnx"), TRUE))
  expect_error(
    w$add_trekker(
      barcodes = cells,
      xy = cbind(1:4, 1:4),
      umap = cbind(4:1, 1:4),
      cluster = rep(c("a", "b"), 2),
      cell_type = rep(c("x", "y"), 2),
      preset = list(point_size = 3)
    ),
    class = "cnx_bad_section"
  )
})

test_that("a picture may carry its opacity, 0 to 1, and leaves it out otherwise", {
  png_file <- file.path(tempdir(), "preset-he.png")
  png::writePNG(array(0.5, c(30, 40, 3)), png_file)
  withr::defer(unlink(png_file))
  x <- preset_writer()
  x$w$add_section(
    "S",
    rows = 1:6,
    xy = cbind(1:6, 1:6),
    images = list(
      list(file = png_file, label = "faint", opacity = 0.35),
      list(file = png_file, label = "solid")
    )
  )
  x$w$finalize()
  imgs <- read_manifest(x)$spatial$sections[[1]]$images
  expect_identical(imgs[[1]]$opacity, 0.35)
  expect_null(imgs[[2]]$opacity)
  expect_false("opacity" %in% names(imgs[[2]]))
  expect_true(validateCerebro(x$path, "full")$ok)
  for (v in list(-0.1, 1.5, NA_real_, "half", c(0.2, 0.3))) {
    y <- preset_writer()
    expect_error(
      y$w$add_section(
        "S",
        rows = 1:6,
        xy = cbind(1:6, 1:6),
        images = list(list(file = png_file, opacity = v))
      ),
      class = "cnx_bad_image"
    )
  }
})

test_that("the schema takes the new keys and refuses what is out of range", {
  schema <- cnx_manifest_schema()
  errors <- function(def, x) {
    cnx_schema_errors(
      jsonlite::fromJSON(x, simplifyVector = FALSE),
      list(`$ref` = sprintf("#/$defs/%s", def)),
      schema
    )
  }
  ok <- '{"rotation_degrees": 90, "flip_x": true, "point_size": 6,
    "point_opacity": 0.4, "rois": {"A": {"point_size": 20, "point_opacity": 0.1}}}'
  expect_identical(errors("presets", ok), character())
  expect_gt(length(errors("presets", '{"point_size": 0.9}')), 0L)
  expect_gt(length(errors("presets", '{"point_size": 20.1}')), 0L)
  expect_gt(length(errors("presets", '{"point_opacity": -0.01}')), 0L)
  expect_gt(length(errors("presets", '{"rois": {"A": {"flip_x": true}}}')), 0L)
  expect_gt(length(errors("presets", '{"rois": {"A": {}}}')), 0L)
  expect_gt(length(errors("presets", '{"rois": {}}')), 0L)
  expect_gt(length(errors("presets", '{"spin": 1}')), 0L)
  # the Trekker picture's preset is the three that turn the view
  expect_identical(errors("orientation", '{"flip_y": true}'), character())
  expect_gt(length(errors("orientation", '{"point_size": 3}')), 0L)
  expect_identical(errors("picture_opacity", "0"), character())
  expect_identical(errors("picture_opacity", "1"), character())
  expect_gt(length(errors("picture_opacity", "1.01")), 0L)
  expect_gt(length(errors("picture_opacity", "-0.01")), 0L)
})

test_that("validateCerebro() looks at the new keys, at both levels", {
  x <- preset_writer()
  preset_section(
    x,
    list(point_size = 6, rois = list(R1 = list(point_size = 3)))
  )
  x$w$set_spatial(roi_column = "roi")
  x$w$finalize()
  expect_true(validateCerebro(x$path)$ok)
  expect_true(validateCerebro(x$path, "full")$ok)
  damaged <- function(fn, envir = parent.frame()) {
    to <- tempfile("cnx-pd-")
    dir.create(to)
    withr::defer(unlink(to, recursive = TRUE), envir = envir)
    file.copy(x$path, to, recursive = TRUE)
    p <- file.path(to, basename(x$path))
    m <- jsonlite::read_json(file.path(p, "manifest.json"))
    m <- fn(m)
    jsonlite::write_json(
      m,
      file.path(p, "manifest.json"),
      auto_unbox = TRUE,
      null = "null",
      digits = NA
    )
    p
  }
  schema_problem <- function(p, level) {
    v <- validateCerebro(p, level)
    expect_false(v$ok)
    expect_true(any(v$problems$check == "schema"))
    v$problems$message[v$problems$check == "schema"][[1]]
  }
  for (level in c("manifest", "full")) {
    p <- damaged(function(m) {
      m$spatial$sections[[1]]$presets$point_size <- 40
      m
    })
    expect_match(schema_problem(p, level), "above 20")
    p <- damaged(function(m) {
      m$spatial$sections[[1]]$presets$rois$R1$point_opacity <- -0.1
      m
    })
    expect_match(schema_problem(p, level), "below 0")
    p <- damaged(function(m) {
      m$spatial$sections[[1]]$presets$rois$R9 <- list(point_size = 2)
      m
    })
    expect_match(schema_problem(p, level), "not a value of the column")
    p <- damaged(function(m) {
      m$spatial["roi_column"] <- list(NULL)
      m
    })
    expect_match(schema_problem(p, level), "no ROI column")
    p <- damaged(function(m) {
      m$spatial$sections[[1]]$presets$rois <- c(
        m$spatial$sections[[1]]$presets$rois,
        list(A = list(point_size = 2))
      )
      m
    })
    expect_match(schema_problem(p, level), "byte order")
  }
})

# -- the committed sample the front end's Spatial tests open ------------------

presets_src <- function() {
  normalizePath(
    testthat::test_path("..", "protocol-samples"),
    winslash = "/",
    mustWork = TRUE
  )
}

test_that("the committed presets sample is valid and is what the writer makes", {
  source(file.path(presets_src(), "make-presets.R"), local = TRUE)
  committed <- file.path(presets_src(), "presets.cnx")
  expect_true(validateCerebro(committed, "full")$ok)
  dir <- tempfile("cnx-presets-sample-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE))
  fresh <- file.path(dir, "presets.cnx")
  cnx_make_presets(fresh, file.path(presets_src(), "src"))
  files <- function(path) {
    rel <- list.files(path, recursive = TRUE, all.files = TRUE)
    rel <- rel[rel != "build.json"]
    structure(unname(tools::md5sum(file.path(path, rel))), names = rel)
  }
  expect_identical(files(fresh), files(committed))
  # what the front end's tests count on
  m <- cnx_read_json(file.path(committed, "manifest.json"))
  s <- m$spatial$sections
  expect_identical(
    vapply(s, function(x) x$name, ""),
    c("tuned", "plain", "partial")
  )
  expect_identical(names(s[[1]]$presets$rois), c("R1", "R10", "R2"))
  expect_null(s[[2]]$presets)
  expect_identical(s[[2]]$images[[1]]$opacity, 0.6)
  expect_null(s[[2]]$images[[2]]$opacity)
})
