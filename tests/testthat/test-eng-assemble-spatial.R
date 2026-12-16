# B-13d: the `assemble` step applies the recipe's `spatial` part: pictures
# placed by `range` and `align` (spec 4.8.2), the pictures the source brought
# moved by `align`, the author's looks, and the sample and ROI columns. The
# data is `small_visium.h5ad`: two sections, each with a picture of its own.

esp_skip <- function() {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
  skip_if_not_installed("png")
}

esp_source <- function(env = parent.frame()) {
  f <- withr::local_tempfile(fileext = ".h5ad", .local_envir = env)
  file.copy(test_path("fixtures", "anndata", "small_visium.h5ad"), f)
  f
}

esp_png <- function(w = 40, h = 30, env = parent.frame()) {
  f <- withr::local_tempfile(fileext = ".png", .local_envir = env)
  png::writePNG(array(0.5, c(h, w, 3)), f)
  list(path = normalizePath(f, winslash = "/"), identity = eng_identity(f))
}

esp_recipe <- function(file, ...) {
  recipe <- eng_recipe_single(list(
    kind = "file",
    path = normalizePath(file, winslash = "/"),
    format = "h5ad",
    identity = eng_identity(file)
  ))
  esp_edit(recipe, ...)
}

esp_edit <- function(recipe, ...) {
  edits <- list(...)
  for (path in names(edits)) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", "d01", strsplit(path, ".", fixed = TRUE)[[1L]]),
      edits[[path]]
    )
  }
  recipe
}

esp_build <- function(
  recipe,
  cache = withr::local_tempdir(.local_envir = env),
  env = parent.frame()
) {
  plan <- eng_plan(recipe)
  done <- eng_run(plan, cache, targets = c("d01/probe", "d01/ingest"))
  defaults <- eng_defaults_from_cache(
    recipe$datasets[[1L]],
    done[["d01/ingest"]]$dir,
    done[["d01/probe"]]$dir
  )
  resolved <- eng_recipe_resolve(recipe, list(d01 = defaults))
  plan <- eng_plan_with_cache(resolved, cache)
  res <- eng_run(plan, cache, targets = "d01/assemble")
  path <- file.path(res[["d01/assemble"]]$dir, "dataset.cnx")
  list(
    plan = plan,
    res = res,
    cache = cache,
    recipe = resolved,
    path = path,
    manifest = cnx_read_json(file.path(path, "manifest.json"))
  )
}

esp_files <- function(path) {
  rel <- sort(list.files(path, recursive = TRUE), method = "radix")
  rel <- setdiff(rel, "build.json")
  stats::setNames(unname(tools::md5sum(file.path(path, rel))), rel)
}

num <- function(x) as.numeric(unlist(x, use.names = FALSE))

esp_bounds <- function(section) {
  c(num(section$bounds[[1L]]), num(section$bounds[[2L]]))
}

test_that("the pictures the recipe adds are placed by range and align, as the formula says", {
  esp_skip()
  file <- esp_source()
  base <- esp_build(esp_recipe(file))
  expect_length(base$manifest$spatial$sections, 2L)
  box <- esp_bounds(base$manifest$spatial$sections[[1L]])
  pic <- esp_png(40, 30)
  want <- list(
    list(range = list(mode = "pixels"), align = NULL),
    list(range = list(mode = "units", per_pixel = 0.5), align = NULL),
    list(range = list(mode = "cell_box"), align = NULL),
    list(range = list(mode = "fit"), align = NULL),
    list(range = NULL, align = NULL),
    list(
      range = list(mode = "fit"),
      align = list(rotation = 90, dx = 2.5, dy = 1.25)
    ),
    list(
      range = list(mode = "pixels"),
      align = list(rotation = -30, flip_x = TRUE, scale_x = 2, opacity = 0.4)
    ),
    list(
      range = list(mode = "cell_box"),
      align = list(scale_x = 0.5, scale_y = 3, flip_y = TRUE, dx = -7)
    ),
    list(
      range = list(mode = "units", per_pixel = 2),
      align = list(rotation = 17.5, dy = 3, opacity = 1)
    )
  )
  images <- lapply(seq_along(want), function(k) {
    w <- want[[k]]
    img <- list(
      section = "section1",
      label = sprintf("added%d", k),
      file = pic
    )
    if (!is.null(w$range)) {
      img$range <- w$range
    }
    if (!is.null(w$align)) {
      img$align <- w$align
    }
    img
  })
  built <- esp_build(esp_recipe(file, spatial.images = images))
  expect_true(validateCerebro(built$path, "full")$ok)
  got <- built$manifest$spatial$sections[[1L]]$images
  expect_length(got, 1L + length(want))
  for (k in seq_along(want)) {
    w <- want[[k]]
    align <- w$align[setdiff(names(w$align), "opacity")]
    # The h5ad adapter exposes these spots in a y-up frame. The writer
    # stores their negated y, so the file pixels follow that convention too.
    expected <- eng_spatial_affine(
      w$range, 40, 30, box, align, source_y_axis = "up"
    )$affine
    img <- got[[1L + k]]
    expect_identical(img$label, sprintf("added%d", k))
    expect_equal(num(img$affine), expected, tolerance = 1e-9, info = as.character(k))
    expect_equal(img$opacity %||% NA_real_, w$align$opacity %||% NA_real_)
  }
  # the other section and the picture the source brought are what they were
  expect_identical(
    built$manifest$spatial$sections[[2L]]$images,
    base$manifest$spatial$sections[[2L]]$images
  )
  expect_identical(got[[1L]], base$manifest$spatial$sections[[1L]]$images[[1L]])
  # nothing is said about the assembly that it did not do
  info <- cnx_read_json(file.path(
    built$res[["d01/assemble"]]$dir,
    "assemble.json"
  ))
  expect_length(info$left_out, 0L)
})

test_that("a recipe that edits the spatial part reruns assemble and package, nothing else", {
  esp_skip()
  file <- esp_source()
  pic <- esp_png()
  built <- esp_build(esp_recipe(
    file,
    spatial.images = list(list(
      section = "section1",
      label = "mine",
      file = pic
    ))
  ))
  base <- built$recipe
  cache <- built$cache
  diff <- function(recipe) {
    eng_plan_diff(built$plan, eng_plan_with_cache(recipe, cache))
  }
  label <- built$manifest$spatial$sections[[2L]]$images[[1L]]$label
  ours <- function(...) {
    esp_edit(
      base,
      spatial.images = list(
        list(section = "section1", label = "mine", file = pic, ...)
      )
    )
  }
  edits <- list(
    align = ours(align = list(rotation = 12, dx = 3)),
    range = ours(range = list(mode = "pixels")),
    opacity = ours(align = list(opacity = 0.2)),
    source_picture = esp_edit(
      base,
      spatial.images = c(
        base$datasets[[1L]]$spatial$images,
        list(list(
          section = "section2",
          label = label,
          align = list(flip_x = TRUE)
        ))
      )
    ),
    transform = esp_edit(
      base,
      spatial.transform = list(section1 = list(rotation_degrees = 90))
    ),
    point = esp_edit(
      base,
      spatial.point = list(section2 = list(point_size = 4, point_opacity = 0.5))
    ),
    roi = esp_edit(
      base,
      spatial.roi = list(section1 = list(a = list(point_size = 3)))
    ),
    sample_column = esp_edit(base, spatial.sample_column = "library_id"),
    roi_column = esp_edit(base, spatial.roi_column = "layer")
  )
  for (name in names(edits)) {
    expect_identical(
      diff(edits[[name]]),
      c("d01/assemble", "package"),
      info = name
    )
  }
  # the work done ahead needs `ingest` and `expression` only: their keys are
  # the same, whatever the spatial part says
  for (name in names(edits)) {
    for (step in c("d01/probe", "d01/ingest", "d01/expression")) {
      expect_identical(
        eng_plan_with_cache(edits[[name]], cache)$nodes[[step]]$key,
        built$plan$nodes[[step]]$key,
        info = paste(name, step)
      )
    }
  }
})

test_that("the same recipe gives the same bytes twice and a data set that validates", {
  esp_skip()
  file <- esp_source()
  pic <- esp_png(60, 20)
  recipe <- function() {
    esp_recipe(
      file,
      spatial.images = list(
        list(
          section = "section1",
          label = "mine",
          file = pic,
          range = list(mode = "units", per_pixel = 1.5),
          align = list(rotation = 33, dx = 1.5, dy = -2, opacity = 0.7)
        )
      ),
      spatial.transform = list(
        section1 = list(rotation_degrees = 90, flip_x = TRUE)
      ),
      spatial.point = list(section2 = list(point_size = 5))
    )
  }
  one <- esp_build(recipe())
  two <- esp_build(recipe())
  expect_identical(esp_files(one$path), esp_files(two$path))
  v <- validateCerebro(one$path, "full")
  expect_true(v$ok, info = paste(v$problems$message, collapse = "; "))
  p <- one$manifest$spatial$sections[[1L]]$presets
  expect_identical(p$rotation_degrees, 90L)
  expect_true(p$flip_x)
  expect_identical(
    one$manifest$spatial$sections[[2L]]$presets$point_size,
    5L
  )
  expect_null(one$manifest$spatial$sections[[2L]]$presets$rotation_degrees)
})

test_that("only the picture the source brought changes when its align changes", {
  esp_skip()
  file <- esp_source()
  cache <- withr::local_tempdir()
  base <- esp_build(esp_recipe(file), cache)
  first <- base$manifest$spatial$sections[[1L]]$images[[1L]]
  label <- first$label
  moved <- esp_build(
    esp_edit(
      esp_recipe(file),
      spatial.images = list(list(
        section = "section1",
        label = label,
        align = list(rotation = 30, dx = 4, scale_y = 1.2, opacity = 0.5)
      ))
    ),
    cache
  )
  # the new affine is the formula over the picture's own
  top <- first$levels[[1L]]
  expect_equal(
    num(moved$manifest$spatial$sections[[1L]]$images[[1L]]$affine),
    eng_spatial_align(
      num(first$affine),
      top$width,
      top$height,
      list(rotation = 30, dx = 4, scale_y = 1.2)
    ),
    tolerance = 1e-9
  )
  expect_identical(
    moved$manifest$spatial$sections[[1L]]$images[[1L]]$opacity,
    0.5
  )
  # nothing else in the data set differs: the files, and the manifest without
  # that picture's affine and opacity
  expect_identical(
    esp_files(moved$path)[setdiff(
      names(esp_files(moved$path)),
      "manifest.json"
    )],
    esp_files(base$path)[setdiff(names(esp_files(base$path)), "manifest.json")]
  )
  strip <- function(m) {
    img <- m$spatial$sections[[1L]]$images[[1L]]
    img$affine <- NULL
    img$opacity <- NULL
    m$spatial$sections[[1L]]$images[[1L]] <- img
    m
  }
  expect_identical(strip(moved$manifest), strip(base$manifest))
  expect_false(identical(
    moved$res[["d01/assemble"]]$key,
    base$res[["d01/assemble"]]$key
  ))
  # the ingest result is the one the first build made
  expect_true(moved$res[["d01/ingest"]]$reused)
  expect_true(validateCerebro(moved$path, "full")$ok)
})

test_that("the recipe's refusals name the picture, the section and the column", {
  esp_skip()
  file <- esp_source()
  pic <- esp_png()
  # the schema stops what is not a value; the step stops what only the data
  # shows
  fails <- function(recipe, message) {
    expect_error(esp_build(recipe), message, class = "cnx_error")
  }
  fails(
    esp_recipe(
      file,
      spatial.images = list(list(
        section = "section1",
        label = "no such picture",
        align = list(dx = 1)
      ))
    ),
    "has no picture"
  )
  fails(
    esp_recipe(
      file,
      spatial.images = list(list(
        section = "nowhere",
        label = "x",
        file = pic
      ))
    ),
    "no section"
  )
  fails(
    esp_recipe(
      file,
      spatial.images = list(list(
        section = "section1",
        label = "x",
        file = pic,
        region = "a"
      ))
    ),
    "needs a ROI column"
  )
  expect_error(
    esp_build(esp_recipe(file, spatial.sample_column = "no_such_column")),
    "not a kept column",
    class = "eng_bad_recipe"
  )
})

# B-13d (5): a source whose y points up. The writer stores y negated (spec 4.8),
# so the points are the mirror image of the source's; a picture is y-down. The
# test places the Xenium mouse brain's DAPI picture where `fit` and `cell_box`
# put it, with and without `flip_y`, and asks which of the four orientations
# agrees with the cells: the cells are nuclei, the picture is a nuclear stain,
# so where there are more cells the picture is brighter. The formula is the
# one of the placement (spec 4.8.2); the page's pixels are B-13l's.
test_that("a picture put on points whose y was up is oriented automatically", {
  esp_skip()
  skip_if_not_installed("Seurat")
  dir <- test_path(
    "..",
    "..",
    "inst",
    "builder",
    "fixtures",
    "xenium_mouse_brain"
  )
  rds <- file.path(dir, "xenium_mouse_brain.rds")
  dapi <- file.path(dir, "xenium_mouse_brain_dapi.png")
  skip_if_not(file.exists(rds) && file.exists(dapi))
  recipe <- eng_recipe_single(list(
    kind = "file",
    path = normalizePath(rds, winslash = "/"),
    format = "seurat_rds",
    identity = eng_identity(rds)
  ))
  pictures <- list()
  orientations <- expand.grid(
    range = c("fit", "cell_box"),
    flip_x = c(FALSE, TRUE),
    flip_y = c(FALSE, TRUE),
    stringsAsFactors = FALSE
  )
  for (k in seq_len(nrow(orientations))) {
    o <- orientations[k, ]
    pictures[[k]] <- list(
      section = "fov",
      label = sprintf("%s-%s-%s", o$range, o$flip_x, o$flip_y),
      file = list(
        path = normalizePath(dapi, winslash = "/"),
        identity = eng_identity(dapi)
      ),
      range = list(mode = o$range),
      align = list(flip_x = o$flip_x, flip_y = o$flip_y)
    )
  }
  built <- esp_build(esp_edit(recipe, spatial.images = pictures))
  expect_true(validateCerebro(built$path, "full")$ok)
  ds <- cnx_open_dataset(built$path)
  section <- ds$section("fov")
  xy <- section$xy
  img <- png::readPNG(dapi)
  gray <- apply(img[,, 1:3, drop = FALSE], c(1, 2), mean)
  h <- nrow(gray)
  w <- ncol(gray)
  # cells per bin of the picture against the picture's mean intensity there
  bins <- c(40L, 26L)
  intensity <- matrix(0, bins[[2L]], bins[[1L]])
  rows <- floor((seq_len(h) - 1) / h * bins[[2L]]) + 1L
  cols <- floor((seq_len(w) - 1) / w * bins[[1L]]) + 1L
  for (i in seq_len(bins[[2L]])) {
    for (j in seq_len(bins[[1L]])) {
      intensity[i, j] <- mean(gray[rows == i, cols == j])
    }
  }
  agreement <- vapply(
    section$entry$images,
    function(pic) {
      a <- num(pic$affine)
      det <- a[[1L]] * a[[4L]] - a[[2L]] * a[[3L]]
      dx <- xy[, 1L] - a[[5L]]
      dy <- xy[, 2L] - a[[6L]]
      u <- (a[[4L]] * dx - a[[3L]] * dy) / det
      v <- (a[[1L]] * dy - a[[2L]] * dx) / det
      inside <- u >= 0 & u < w & v >= 0 & v < h
      count <- matrix(0, bins[[2L]], bins[[1L]])
      bx <- floor(u[inside] / w * bins[[1L]]) + 1L
      by <- floor(v[inside] / h * bins[[2L]]) + 1L
      for (i in seq_along(bx)) {
        count[by[[i]], bx[[i]]] <- count[by[[i]], bx[[i]]] + 1
      }
      stats::cor(as.vector(count), as.vector(intensity))
    },
    0
  )
  names(agreement) <- vapply(section$entry$images, function(p) p$label, "")
  for (range in c("fit", "cell_box")) {
    at <- function(fx, fy) agreement[[sprintf("%s-%s-%s", range, fx, fy)]]
    # The unedited picture agrees best. A manual flip undoes the correction.
    expect_gt(at(FALSE, FALSE), 0.3)
    expect_lt(at(FALSE, TRUE), 0)
    expect_lt(at(TRUE, TRUE), 0)
    expect_lt(at(TRUE, FALSE), at(FALSE, FALSE))
  }
})

test_that("a picture halved to fit is a note of the build report, not a refusal (BI-P17)", {
  esp_skip()
  file <- esp_source()
  wide <- esp_png(8201, 21)
  built <- esp_build(esp_recipe(
    file,
    spatial.images = list(list(
      section = "section1",
      label = "wide",
      file = wide,
      align = list(rotation = 10)
    ))
  ))
  img <- built$manifest$spatial$sections[[1L]]$images[[2L]]
  expect_identical(img$levels[[1L]]$width, 4101L)
  info <- cnx_read_json(file.path(
    built$res[["d01/assemble"]]$dir,
    "assemble.json"
  ))
  expect_length(info$left_out, 1L)
  expect_match(info$left_out[[1L]], "picture 'wide' of section 'section1'")
  expect_match(info$left_out[[1L]], "8201 x 21 pixels")
  expect_match(info$left_out[[1L]], "halved 1 time, to 4101 x 11")
  report <- eng_build_report(
    built$recipe$datasets[[1L]], built$plan, built$res,
    list(manifest = built$manifest)
  )
  expect_true(info$left_out[[1L]] %in% report$left_out)
  expect_true(validateCerebro(built$path, "full")$ok)
})

test_that("a tiled image is cached independently of its display choices", {
  esp_skip()
  path <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(path, names = c("DAPI", "CD3", "CD8"))
  img <- list(
    section = "section1", label = "scan",
    file = list(path = path, identity = eng_identity(path)),
    channels = list(DAPI = list(color = "#abcdef")),
    registration = as.list(c(1, 0, 0.3, 1, 2, 4))
  )
  recipe <- esp_recipe(esp_source(), spatial.images = list(img))
  cnx_copy_counter_reset()
  a <- esp_build(recipe)
  expect_true(validateCerebro(a$path, "full")$ok)
  expect_equal(cnx_copy_counter$opened, 1)
  img$label <- "changed"
  img$channels$DAPI$color <- "#123456"
  b <- esp_build(esp_edit(recipe, spatial.images = list(img)), a$cache)
  expect_equal(cnx_copy_counter$opened, 1)
  expect_identical(a$res[["d01/images"]]$dir, b$res[["d01/images"]]$dir)
  expect_true(validateCerebro(b$path, "full")$ok)
  added <- b$manifest$spatial$sections[[1]]$images[[2]]
  expect_equal(added$label, "changed")
  expect_equal(added$channels[[1]]$color, "#123456")
  expect_equal(as.numeric(unlist(added$affine)), unlist(img$registration))
})

test_that("coordinate scale changes one section once even with a warm cache", {
  esp_skip()
  file <- esp_source()
  base <- esp_build(esp_recipe(file))
  sections <- base$manifest$spatial$sections
  label <- sections[[1L]]$name
  factors <- function(k) stats::setNames(list(k), label)
  build <- function(k) {
    esp_build(esp_recipe(file, spatial.coordinate_scale = factors(k)), base$cache)
  }
  for (k in c(2, 0.5, 2)) {
    scaled <- build(k)
    expect_true(validateCerebro(scaled$path, "full")$ok)
    after <- scaled$manifest$spatial$sections
    expect_identical(after[[2L]], sections[[2L]])
    expect_identical(after[[1L]]$images, sections[[1L]]$images)
    xy <- cnx_open_dataset(base$path)$section(label)$xy
    pivot <- apply(xy, 2, function(x) mean(range(x)))
    actual <- cnx_open_dataset(scaled$path)$section(label)$xy
    expect_equal(actual, sweep(sweep(xy, 2, pivot) * k, 2, pivot, "+"), tolerance = 1e-6)
  }
  target <- withr::local_tempfile(fileext = ".cnx")
  result <- eng_export_build(
    file, target, "Coordinate scale", "mm", NULL,
    spatial_coordinate_transforms = stats::setNames(
      list(list(scale = 2, rotation_degrees = 15)), label
    )
  )
  expect_true(validateCerebro(result, "full")$ok)
  expect_equal(cnx_open_dataset(result)$section(label)$xy, actual)
  m <- cnx_read_json(file.path(result, "manifest.json"))
  expect_equal(m$spatial$sections[[1L]]$presets$rotation_degrees, 15)
  expect_error(esp_recipe(file, spatial.coordinate_scale = factors(-2)))
})

test_that("outlines and molecules use the same pivot as their cells", {
  pts <- data.frame(x = c(1, 5), y = c(6, 8))
  x <- list(xy = unname(as.matrix(pts)), boundaries = pts,
            molecules = list(data = pts, total_count = 23L))
  y <- eng_scale_section(x, 2)
  expected <- data.frame(x = c(-1, 7), y = c(5, 9))
  expect_identical(y$boundaries, expected)
  expect_identical(y$molecules$data, expected)
  expect_identical(y$molecules$total_count, 23L)
  x$molecules <- pts
  expect_identical(eng_scale_section(x, 2)$molecules, expected)
  expect_identical(eng_scale_section(x, 1), x)
  expect_error(eng_scale_section(x, Inf), "finite and positive")
})
