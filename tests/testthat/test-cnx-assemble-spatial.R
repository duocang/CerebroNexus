# B-13d, the assembly side: pictures placed by the formula of spec 4.8.2, a
# picture the source brought moved by `align`, the author's presets, and the
# sample and ROI columns. `tests/protocol-samples/spatial-placement.json` has
# the numbers; the engine's own test of the recipe is in test-eng-assemble.R.

sp_dir <- function(envir = parent.frame()) {
  dir <- tempfile("cnx-sp-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  dir
}

# 120 cells, two sections of 60. Section A's points reach the corners of the
# box [0, 1000] x [0, 600] (the numbers of the examples in spec 4.8.2). The ROI
# of a cell is the half of the section its x is in.
sp_data <- function() {
  set.seed(11)
  n <- 120L
  xa <- c(0, 1000, 0, 1000, stats::runif(56, 0, 1000))
  ya <- c(0, 0, 600, 600, stats::runif(56, 0, 600))
  xb <- stats::runif(60, 100, 300)
  yb <- stats::runif(60, 50, 250)
  xy_a <- cbind(xa, ya)
  xy_b <- cbind(xb, yb)
  roi <- function(x) ifelse(x < 500, "left", "right")
  list(
    n = n,
    cells = cnx_test_cells(n),
    cluster = as.character(1 + (seq_len(n) - 1L) %% 3),
    sample = rep(c("s1", "s2"), each = 60),
    roi = c(roi(xa), roi(xb * 2.5)),
    n_umi = as.numeric(seq_len(n)),
    umap = cbind(U1 = stats::rnorm(n), U2 = stats::rnorm(n)),
    xy_a = xy_a,
    xy_b = xy_b
  )
}

sp_png <- function(dir, name, w = 400, h = 200) {
  file <- file.path(dir, name)
  png::writePNG(array(0.4, c(h, w, 3)), file)
  file
}

# A fragment (or, with `fragment = FALSE`, the data set itself) of the data;
# `source_picture` gives section A a picture of its own, `presets` section A
# the presets the fragment brings.
sp_write <- function(
  path,
  d,
  fragment = TRUE,
  source_picture = NULL,
  declare = TRUE,
  a_extra = list(),
  b_extra = list()
) {
  w <- cnxWriter(path, d$cells, fragment = fragment)
  if (!fragment) {
    w$dataset("sp")
  }
  w$add_meta("cluster", d$cluster, group = TRUE)
  w$add_meta("sample", d$sample)
  w$add_meta("roi", d$roi)
  w$add_meta("nUMI", d$n_umi)
  w$set_groups(main_group = "cluster")
  w$add_projection("umap", d$umap)
  pictures <- if (!is.null(source_picture)) list(source_picture) else list()
  do.call(
    w$add_section,
    c(
      list(
        "s_a",
        seq_len(60),
        d$xy_a,
        images = pictures
      ),
      a_extra
    )
  )
  do.call(w$add_section, c(list("s_b", 60 + seq_len(60), d$xy_b), b_extra))
  if (declare) {
    w$set_spatial(sample_column = "sample")
  }
  if (!fragment) {
    w$set_defaults(projection = "umap", color_by = "cluster")
  }
  w$finalize()
  path
}

sp_assemble <- function(path, frag, ...) {
  cnxAssemble(
    path,
    frag,
    dataset = list(name = "sp"),
    defaults = list(projection = "umap", color_by = "cluster"),
    ...
  )
}

sp_files <- function(path) {
  rel <- list.files(path, recursive = TRUE, all.files = TRUE)
  x <- structure(unname(tools::md5sum(file.path(path, rel))), names = rel)
  x[names(x) != "build.json"]
}

sp_manifest <- function(path) cnx_read_json(file.path(path, "manifest.json"))

sp_image <- function(m, section = 1L, image = 1L) {
  m$spatial$sections[[section]]$images[[image]]
}

num <- function(x) as.numeric(unlist(x, use.names = FALSE))

test_that("a picture lands where the vectors of spec 4.8.2 put it", {
  skip_if_not_installed("png")
  v <- jsonlite::read_json(normalizePath(
    testthat::test_path("..", "protocol-samples", "spatial-placement.json"),
    mustWork = TRUE
  ))
  # the cases with the picture and the box of the examples in the spec
  same <- Filter(
    function(case) {
      i <- case$input
      identical(num(i$box), c(0, 1000, 0, 600)) &&
        i$w == 400 &&
        i$h == 200 &&
        is.null(i$base_affine) &&
        is.null(i[["halvings"]])
    },
    v$cases
  )
  expect_gte(length(same), 10L)
  expect_true(all(
    vapply(same, function(case) case$input$range$mode %||% "fit", "") %in%
      c("pixels", "units", "cell_box", "fit")
  ))
  expect_setequal(
    unique(vapply(same, function(case) case$input$range$mode %||% "fit", "")),
    c("pixels", "units", "cell_box", "fit")
  )
  dir <- sp_dir()
  d <- sp_data()
  frag <- sp_write(file.path(dir, "f.frag"), d)
  he <- sp_png(dir, "he.png")
  made <- file.path(dir, "made.cnx")
  pictures <- lapply(seq_along(same), function(k) {
    i <- same[[k]]$input
    align <- i$align[setdiff(names(i$align), "opacity")]
    list(
      section = "s_a",
      label = sprintf("p%02d", k),
      file = he,
      range = i$range,
      align = align,
      opacity = i$align$opacity
    )
  })
  sp_assemble(made, frag, pictures = pictures)
  expect_true(validateCerebro(made, "full")$ok)
  m <- sp_manifest(made)
  for (k in seq_along(same)) {
    got <- num(sp_image(m, 1L, k)$affine)
    want <- num(same[[k]]$expected$affine)
    expect(
      max(abs(got - want)) <= 1e-6,
      sprintf(
        "%s: %s, wanted %s",
        same[[k]]$name,
        paste(format(got), collapse = " "),
        paste(format(want), collapse = " ")
      )
    )
  }
})

test_that("a picture without a range is fitted into the box, and the picture is the file", {
  skip_if_not_installed("png")
  dir <- sp_dir()
  d <- sp_data()
  frag <- sp_write(file.path(dir, "f.frag"), d)
  he <- sp_png(dir, "he.png")
  made <- file.path(dir, "made.cnx")
  sp_assemble(
    made,
    frag,
    pictures = list(list(section = "s_a", label = "he", file = he))
  )
  img <- sp_image(sp_manifest(made))
  expect_equal(num(img$affine), c(2.5, 0, 0, 2.5, 0, 50))
  expect_null(img$opacity)
  ds <- cnx_open_dataset(made)
  expect_identical(
    unname(tools::md5sum(ds$resource_path(img$levels[[1L]]$res))),
    unname(tools::md5sum(he))
  )
})

test_that("a picture halved to fit is placed by the pixels of its first level", {
  skip_if_not_installed("png")
  dir <- sp_dir()
  d <- sp_data()
  frag <- sp_write(file.path(dir, "f.frag"), d)
  wide <- sp_png(dir, "wide.png", w = 8201, h = 21)
  made <- file.path(dir, "made.cnx")
  align <- list(rotation = 30, dx = 12.5, scale_y = 1.5, flip_x = TRUE)
  sp_assemble(
    made,
    frag,
    pictures = list(list(
      section = "s_a",
      label = "wide",
      file = wide,
      range = list(mode = "fit"),
      align = align
    ))
  )
  img <- sp_image(sp_manifest(made))
  # 8201 wide is halved once: 4101 by 11 pixels
  expect_identical(
    c(img$levels[[1L]]$width, img$levels[[1L]]$height),
    c(4101L, 11L)
  )
  want <- eng_spatial_affine(
    list(mode = "fit"),
    8201,
    21,
    c(0, 1000, 0, 600),
    align,
    halvings = 1L
  )
  expect_equal(num(img$affine), want$affine, tolerance = 1e-9)
  expect_true(validateCerebro(made, "full")$ok)
})

test_that("a picture of a ROI has the box of the ROI's cells in its section", {
  skip_if_not_installed("png")
  dir <- sp_dir()
  d <- sp_data()
  frag <- sp_write(file.path(dir, "f.frag"), d)
  he <- sp_png(dir, "he.png")
  made <- file.path(dir, "made.cnx")
  sp_assemble(
    made,
    frag,
    pictures = list(
      list(section = "s_a", label = "left", file = he, region = "left"),
      list(section = "s_a", label = "all", file = he)
    ),
    spatial = list(sample_column = "sample", roi_column = "roi")
  )
  m <- sp_manifest(made)
  inside <- d$roi[1:60] == "left"
  want <- c(
    range(d$xy_a[inside, 1L]),
    range(d$xy_a[inside, 2L])
  )
  expect_equal(num(sp_image(m, 1L, 1L)$roi), want, tolerance = 1e-4)
  expect_null(sp_image(m, 1L, 2L)$roi)
  expect_identical(m$spatial$roi_column, "roi")
  expect_true(validateCerebro(made, "full")$ok)
})

test_that("align and opacity of a picture the source has change that picture only", {
  skip_if_not_installed("png")
  dir <- sp_dir()
  d <- sp_data()
  he <- sp_png(dir, "he.png")
  other <- sp_png(dir, "other.png", w = 100, h = 50)
  frag <- sp_write(
    file.path(dir, "f.frag"),
    d,
    source_picture = list(
      file = he,
      label = "hires",
      affine = c(3, 0, 0, 3, 10, 20)
    )
  )
  plain <- file.path(dir, "plain.cnx")
  edited <- file.path(dir, "edited.cnx")
  sp_assemble(
    plain,
    frag,
    pictures = list(list(section = "s_a", label = "extra", file = other))
  )
  align <- list(rotation = 90, dx = 10, dy = 5, scale_x = 2)
  sp_assemble(
    edited,
    frag,
    pictures = list(list(section = "s_a", label = "extra", file = other)),
    pictures_source = list(list(
      section = "s_a",
      label = "hires",
      align = align,
      opacity = 0.6
    ))
  )
  want <- eng_spatial_align(c(3, 0, 0, 3, 10, 20), 400, 200, align)
  a <- sp_manifest(plain)
  b <- sp_manifest(edited)
  expect_equal(num(sp_image(b)$affine), want)
  expect_identical(sp_image(b)$opacity, 0.6)
  # the other picture, the other section and every file are what they were
  expect_identical(sp_image(b, 1L, 2L), sp_image(a, 1L, 2L))
  expect_identical(b$spatial$sections[[2L]], a$spatial$sections[[2L]])
  no_manifest <- function(x) x[names(x) != "manifest.json"]
  expect_identical(no_manifest(sp_files(plain)), no_manifest(sp_files(edited)))
  fix <- function(m) {
    m$spatial$sections[[1L]]$images[[1L]]$affine <- NULL
    m$spatial$sections[[1L]]$images[[1L]]$opacity <- NULL
    m
  }
  expect_identical(fix(a), fix(b))
  expect_true(validateCerebro(edited, "full")$ok)
  # no `align` and no opacity: not touched at all
  same <- file.path(dir, "same.cnx")
  sp_assemble(
    same,
    frag,
    pictures = list(list(section = "s_a", label = "extra", file = other)),
    pictures_source = list(list(section = "s_a", label = "hires"))
  )
  expect_identical(sp_files(same), sp_files(plain))
})

test_that("presets are laid over the fragment's and equal what the writer writes", {
  skip_if_not_installed("png")
  dir <- sp_dir()
  d <- sp_data()
  he <- sp_png(dir, "he.png")
  mine <- list(
    rotation_degrees = 90,
    flip_y = TRUE,
    point_size = 6,
    rois = list(
      right = list(point_opacity = 0.5),
      left = list(rotation_degrees = -30, point_size = 12)
    )
  )
  frag <- sp_write(file.path(dir, "f.frag"), d, declare = FALSE)
  made <- file.path(dir, "made.cnx")
  sp_assemble(
    made,
    frag,
    presets = list(s_a = mine, s_b = list(point_opacity = 0.7)),
    spatial = list(roi_column = "roi")
  )
  m <- sp_manifest(made)
  p <- m$spatial$sections[[1L]]$presets
  expect_identical(
    names(p),
    c("rotation_degrees", "flip_y", "point_size", "rois")
  )
  expect_identical(names(p$rois), c("left", "right"))
  expect_identical(m$spatial$sections[[2L]]$presets$point_opacity, 0.7)
  expect_true(validateCerebro(made, "full")$ok)
  # the same as a writer that was told the ROI column and nothing else
  direct2 <- file.path(dir, "direct2.cnx")
  w <- cnxWriter(direct2, d$cells)
  w$dataset("sp")
  w$add_meta("cluster", d$cluster, group = TRUE)
  w$add_meta("sample", d$sample)
  w$add_meta("roi", d$roi)
  w$add_meta("nUMI", d$n_umi)
  w$set_groups(main_group = "cluster")
  w$add_projection("umap", d$umap)
  w$add_section("s_a", seq_len(60), d$xy_a, presets = mine)
  w$add_section(
    "s_b",
    60 + seq_len(60),
    d$xy_b,
    presets = list(point_opacity = 0.7)
  )
  w$set_spatial(roi_column = "roi")
  w$set_defaults(projection = "umap", color_by = "cluster")
  w$finalize()
  expect_identical(sp_files(made), sp_files(direct2))
  # a preset the fragment brought stays unless the author gives the same key
  brought <- sp_write(
    file.path(dir, "b.frag"),
    d,
    declare = FALSE,
    a_extra = list(presets = list(point_size = 3, flip_x = TRUE))
  )
  over <- file.path(dir, "over.cnx")
  sp_assemble(over, brought, presets = list(s_a = list(point_size = 9)))
  p <- sp_manifest(over)$spatial$sections[[1L]]$presets
  expect_identical(names(p), c("flip_x", "point_size"))
  expect_identical(p$point_size, 9L)
  expect_true(p$flip_x)
  # and without the author's presets the bytes are the fragment's
  none <- file.path(dir, "none.cnx")
  sp_assemble(none, brought)
  expect_identical(
    sp_manifest(none)$spatial$sections[[1L]]$presets$point_size,
    3L
  )
})

test_that("the sample and ROI columns are the ones asked for, by their final names", {
  dir <- sp_dir()
  d <- sp_data()
  frag <- sp_write(file.path(dir, "f.frag"), d, declare = FALSE)
  plain <- file.path(dir, "plain.cnx")
  sp_assemble(plain, frag)
  m <- sp_manifest(plain)
  expect_null(m$spatial$sample_column)
  expect_null(m$spatial$roi_column)
  made <- file.path(dir, "made.cnx")
  sp_assemble(
    made,
    frag,
    rename = list(meta = c(sample = "Sample", roi = "Region")),
    spatial = list(sample_column = "sample", roi_column = "roi")
  )
  m <- sp_manifest(made)
  expect_identical(m$spatial$sample_column, "Sample")
  expect_identical(m$spatial$roi_column, "Region")
  expect_true(validateCerebro(made, "full")$ok)
  # what the fragment declares stays when `spatial` says nothing
  kept <- sp_write(file.path(dir, "k.frag"), d)
  out <- file.path(dir, "out.cnx")
  sp_assemble(out, kept)
  expect_identical(sp_manifest(out)$spatial$sample_column, "sample")
})

test_that("what cannot be placed is refused with the reason, before anything is written", {
  skip_if_not_installed("png")
  dir <- sp_dir()
  d <- sp_data()
  he <- sp_png(dir, "he.png")
  frag <- sp_write(
    file.path(dir, "f.frag"),
    d,
    source_picture = list(file = he, label = "hires")
  )
  made <- file.path(dir, "made.cnx")
  pic <- function(...) {
    utils::modifyList(list(section = "s_a", label = "he", file = he), list(...))
  }
  for (bad in list(
    list(pic(align = list(turn = 1))),
    list(pic(align = list(scale_x = 0))),
    list(pic(align = list(rotation = "a"))),
    list(pic(align = list(flip_x = 1))),
    list(pic(opacity = 2)),
    list(pic(region = "left")),
    list(pic(range = list(mode = "stretch"))),
    list(pic(), pic())
  )) {
    expect_error(
      sp_assemble(made, frag, pictures = bad),
      class = "cnx_error",
      info = deparse(bad)
    )
    expect_false(file.exists(made))
  }
  expect_error(
    sp_assemble(
      made,
      frag,
      pictures = list(pic(region = "nowhere")),
      spatial = list(roi_column = "roi")
    ),
    "not a value of the ROI column",
    class = "cnx_bad_assemble"
  )
  expect_error(
    sp_assemble(made, frag, pictures = list(pic(region = "left"))),
    "needs a ROI column",
    class = "cnx_bad_assemble"
  )
  expect_error(
    sp_assemble(
      made,
      frag,
      pictures_source = list(list(
        section = "s_a",
        label = "nope",
        align = list(dx = 1)
      ))
    ),
    "has no picture",
    class = "cnx_bad_assemble"
  )
  expect_error(
    sp_assemble(
      made,
      frag,
      pictures_source = list(list(section = "nope", label = "hires"))
    ),
    "no section",
    class = "cnx_bad_assemble"
  )
  expect_error(
    sp_assemble(made, frag, presets = list(nope = list(point_size = 3))),
    "no section",
    class = "cnx_bad_assemble"
  )
  expect_error(
    sp_assemble(made, frag, presets = list(s_a = list(point_size = 30))),
    "point_size"
  )
  expect_error(
    sp_assemble(
      made,
      frag,
      presets = list(s_a = list(rois = list(left = list(point_size = 3))))
    ),
    "needs a ROI column",
    class = "cnx_bad_assemble"
  )
  expect_error(
    sp_assemble(
      made,
      frag,
      presets = list(s_a = list(rois = list(nowhere = list(point_size = 3)))),
      spatial = list(roi_column = "roi")
    ),
    "not a value of the ROI column",
    class = "cnx_bad_assemble"
  )
  for (bad in list(
    list(roi_column = "gone"),
    list(roi_column = "nUMI"),
    list(sample_column = c("a", "b"))
  )) {
    expect_error(
      sp_assemble(made, frag, spatial = bad),
      class = "cnx_error",
      info = deparse(bad)
    )
  }
  expect_error(
    sp_assemble(
      made,
      frag,
      select = list(meta = c("cluster", "sample")),
      spatial = list(roi_column = "roi")
    ),
    "left out",
    class = "cnx_bad_assemble"
  )
  expect_false(file.exists(made))
})

test_that("the same call twice gives the same bytes", {
  skip_if_not_installed("png")
  dir <- sp_dir()
  d <- sp_data()
  he <- sp_png(dir, "he.png")
  frag <- sp_write(
    file.path(dir, "f.frag"),
    d,
    source_picture = list(file = he, label = "hires")
  )
  go <- function(name) {
    path <- file.path(dir, name)
    sp_assemble(
      path,
      frag,
      pictures = list(list(
        section = "s_a",
        label = "he",
        file = he,
        range = list(mode = "units", per_pixel = 0.3),
        align = list(rotation = 17.5, dx = 3.25, flip_y = TRUE),
        region = "right",
        opacity = 0.8
      )),
      pictures_source = list(list(
        section = "s_a",
        label = "hires",
        align = list(scale_x = 1.5)
      )),
      presets = list(s_a = list(point_size = 5)),
      spatial = list(sample_column = "sample", roi_column = "roi")
    )
    path
  }
  expect_identical(sp_files(go("a.cnx")), sp_files(go("b.cnx")))
  expect_true(validateCerebro(file.path(dir, "a.cnx"), "full")$ok)
})

test_that("a y-up fragment orients added pictures once, before manual alignment", {
  skip_if_not_installed("png")
  dir <- sp_dir()
  frag <- sp_write(file.path(dir, "up.frag"), sp_data(), a_extra = list(y_axis = "up"))
  file <- sp_png(dir, "up.png")
  pic <- function(label, range, align = NULL) {
    list(section = "s_a", label = label, file = file, range = range, align = align)
  }
  out <- file.path(dir, "up.cnx")
  sp_assemble(out, frag, pictures = list(
    pic("fit", NULL),
    pic("box", list(mode = "cell_box")),
    pic("px", list(mode = "pixels")),
    pic("units", list(mode = "units", per_pixel = 2)),
    pic("manual", list(mode = "pixels"), list(flip_y = TRUE, dy = 3))
  ))
  expect_true(validateCerebro(out, "full")$ok)
  m <- sp_manifest(out)
  expect_null(m$spatial$sections[[1]]$source_y_axis)
  affine <- function(i) num(sp_image(m, 1, i)$affine)
  expect_equal(affine(1), c(2.5, 0, 0, -2.5, 0, -50))
  expect_equal(affine(2), c(2.5, 0, 0, -3, 0, 0))
  expect_equal(affine(3), c(1, 0, 0, -1, 0, 0))
  expect_equal(affine(4), c(2, 0, 0, -2, 0, 0))
  expect_equal(affine(5), c(1, 0, 0, 1, 0, -203))
})
