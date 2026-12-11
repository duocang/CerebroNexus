skip_if_not_installed("png")
skip_if_not_installed("jpeg")

img_writer <- function(n = 4, envir = parent.frame()) {
  dir <- tempfile("cnx-i-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(
    w = cnxWriter(path, sprintf("c%d", seq_len(n))),
    path = path,
    dir = dir
  )
}

# A picture whose pixel (x, y) has a colour that tells its place.
make_picture <- function(width, height, file, format = "png", alpha = FALSE) {
  x <- matrix(rep(seq_len(width), each = height), height, width)
  y <- matrix(rep(seq_len(height), width), height, width)
  a <- array(0, c(height, width, if (alpha) 4L else 3L))
  a[,, 1] <- (x %% 256) / 255
  a[,, 2] <- (y %% 256) / 255
  a[,, 3] <- ((x + y) %% 256) / 255
  if (alpha) {
    a[,, 4] <- 1
  }
  if (format == "png") {
    png::writePNG(a, file)
  } else {
    jpeg::writeJPEG(a[,, 1:3], file, quality = 0.95)
  }
  invisible(file)
}

section_with <- function(x, file, ..., rows = 1:4, xy = cbind(1:4, 1:4)) {
  x$w$add_section(
    "S",
    rows = rows,
    xy = xy,
    images = list(list(file = file, ...))
  )
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  m$spatial$sections[[1]]$images[[1]]
}

test_that("a small PNG is copied byte for byte and has one level", {
  x <- img_writer()
  src <- make_picture(200, 100, file.path(x$dir, "a.png"))
  im <- section_with(x, src, label = "HE")
  expect_identical(im$id, "000")
  expect_identical(im$label, "HE")
  expect_identical(im$kind, "rgb")
  expect_length(im$levels, 1L)
  lv <- im$levels[[1]]
  expect_identical(c(lv$width, lv$height), c(200L, 100L))
  expect_identical(lv$res$path, "spatial/000/img/000/l0.png")
  expect_identical(lv$res$dtype, "png")
  written <- file.path(x$path, lv$res$path)
  expect_identical(
    unname(tools::md5sum(written)),
    unname(tools::md5sum(src))
  )
  expect_identical(lv$res$hash, paste0("md5:", unname(tools::md5sum(src))))
  expect_identical(unlist(im$affine), c(1L, 0L, 0L, 1L, 0L, 0L))
  expect_null(im$roi)
})

test_that("a small JPEG is copied byte for byte", {
  x <- img_writer()
  src <- make_picture(300, 200, file.path(x$dir, "a.jpg"), "jpeg")
  im <- section_with(x, src)
  lv <- im$levels[[1]]
  expect_identical(lv$res$path, "spatial/000/img/000/l0.jpg")
  expect_identical(lv$res$dtype, "jpeg")
  expect_identical(
    unname(tools::md5sum(file.path(x$path, lv$res$path))),
    unname(tools::md5sum(src))
  )
  expect_identical(im$label, "a")
})

test_that("a picture over 512 pixels gets halved levels down to 512", {
  x <- img_writer()
  src <- make_picture(1500, 1000, file.path(x$dir, "b.png"))
  im <- section_with(x, src)
  sizes <- vapply(im$levels, function(l) c(l$width, l$height), c(0L, 0L))
  expect_identical(sizes, cbind(c(1500L, 1000L), c(750L, 500L), c(375L, 250L)))
  # the sizes in the manifest are the sizes of the files
  for (l in im$levels) {
    info <- cnx_image_info(file.path(x$path, l$res$path))
    expect_equal(c(info$width, info$height), c(l$width, l$height))
  }
  # level 0 is the source file
  expect_identical(
    unname(tools::md5sum(file.path(x$path, im$levels[[1]]$res$path))),
    unname(tools::md5sum(src))
  )
})

test_that("an odd side repeats its last row and column when halved", {
  x <- img_writer()
  src <- make_picture(2001, 1025, file.path(x$dir, "c.png"))
  im <- section_with(x, src)
  sizes <- vapply(im$levels, function(l) c(l$width, l$height), c(0L, 0L))
  expect_identical(sizes[, 2], c(1001L, 513L))
  expect_identical(sizes[, 3], c(501L, 257L))
  expect_identical(ncol(sizes), 3L)
})

test_that("a smaller level is the mean of the pixels it covers", {
  a <- array(0, c(2, 2, 3))
  a[1, 1, ] <- c(0, 0, 0)
  a[1, 2, ] <- c(1, 1, 1)
  a[2, 1, ] <- c(1, 0, 0)
  a[2, 2, ] <- c(0, 1, 0)
  f <- tempfile(fileext = ".png")
  on.exit(unlink(f))
  png::writePNG(a, f)
  img <- png::readPNG(f, native = TRUE)
  half <- cnx_image_halve(img)
  expect_identical(dim(half), c(1L, 1L))
  px <- as.integer(unclass(half))
  r <- bitwAnd(px, 255L)
  g <- bitwAnd(bitwShiftR(px, 8L), 255L)
  b <- bitwAnd(bitwShiftR(px, 16L), 255L)
  # (0 + 255 + 255 + 0 + 2) %/% 4 = 128
  expect_identical(c(r, g, b), c(128L, 128L, 64L))
})

test_that("an alpha channel survives the smaller levels", {
  x <- img_writer()
  src <- make_picture(900, 700, file.path(x$dir, "d.png"), alpha = TRUE)
  im <- section_with(x, src)
  expect_length(im$levels, 2L)
  small <- png::readPNG(
    file.path(x$path, im$levels[[2]]$res$path),
    native = TRUE
  )
  expect_identical(attr(small, "channels"), 4L)
  expect_identical(dim(small), c(350L, 450L))
})

test_that("a picture wider than 8,192 pixels is halved to fit and its affine follows", {
  x <- img_writer()
  src <- make_picture(9000, 40, file.path(x$dir, "wide.png"))
  im <- section_with(x, src, affine = c(0.5, 0, 0, 0.5, 10, 20))
  lv0 <- im$levels[[1]]
  expect_identical(c(lv0$width, lv0$height), c(4500L, 20L))
  # a level-0 pixel is now 2 source pixels, so the scale doubles; the offset stays
  expect_equal(unlist(im$affine), c(1, 0, 0, 1, 10, 20))
  expect_identical(
    vapply(im$levels, function(l) l$width, 0L),
    c(4500L, 2250L, 1125L, 563L, 282L)
  )
  notes <- cnx_read_json(file.path(x$path, "build.json"))
  expect_identical(notes$image_downscaled[[1]]$source_width, 9000L)
  expect_identical(notes$image_downscaled[[1]]$halvings, 1L)
})

test_that("pictures and points line up: a point lands on the pixel that marks it", {
  x <- img_writer(5)
  w <- 600
  h <- 400
  a <- array(0.2, c(h, w, 3))
  pts <- cbind(c(100, 250, 480, 30, 590), c(50, 200, 350, 390, 10))
  cols <- rbind(c(1, 0, 0), c(0, 1, 0), c(0, 0, 1), c(1, 1, 0), c(0, 1, 1))
  for (i in seq_len(nrow(pts))) {
    xs <- pts[i, 1] + 1 # pixel columns count from 1; the pixel centre is x
    ys <- pts[i, 2] + 1
    a[ys, xs, ] <- cols[i, ]
  }
  src <- file.path(x$dir, "marks.png")
  png::writePNG(a, src)
  # the section's coordinates are the picture's pixels: affine is the identity
  x$w$add_section("S", rows = 1:5, xy = pts, images = list(list(file = src)))
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  s <- m$spatial$sections[[1]]
  back <- png::readPNG(file.path(x$path, s$images[[1]]$levels[[1]]$res$path))
  xy <- cnx_read_array(file.path(x$path, s$xy$path), "f32", unlist(s$xy$shape))
  rows <- cnx_read_array(
    file.path(x$path, s$rows$path),
    "u32",
    unlist(s$rows$shape)
  )
  inv <- function(p, aff) {
    # section coordinates to picture pixels
    A <- matrix(c(aff[1], aff[3], aff[2], aff[4]), 2)
    solve(A, c(p[1] - aff[5], p[2] - aff[6]))
  }
  aff <- unlist(s$images[[1]]$affine)
  for (i in seq_len(nrow(xy))) {
    px <- inv(xy[i, ], aff)
    got <- back[round(px[2]) + 1, round(px[1]) + 1, ]
    expect_equal(got, cols[rows[i] + 1, ], tolerance = 1 / 255)
  }
})

test_that("the affine and the region of interest are checked and kept", {
  x <- img_writer()
  src <- make_picture(100, 80, file.path(x$dir, "e.png"))
  im <- section_with(
    x,
    src,
    affine = c(2, 0, 0, 2, 5, 6),
    roi = c(1, 50, 2, 40)
  )
  expect_identical(unlist(im$affine), c(2L, 0L, 0L, 2L, 5L, 6L))
  expect_identical(unlist(im$roi), c(1L, 50L, 2L, 40L))
  chk <- function(...) {
    y <- img_writer()
    s <- make_picture(100, 80, file.path(y$dir, "f.png"))
    expect_error(
      y$w$add_section(
        "S",
        rows = 1:4,
        xy = cbind(1:4, 1:4),
        images = list(list(file = s, ...))
      ),
      class = "cnx_bad_image"
    )
    expect_false(dir.exists(y$path))
  }
  chk(affine = 1:5)
  chk(affine = c(1, 0, 0, 1, 0, NA))
  chk(roi = c(5, 1, 2, 3))
  chk(roi = 1:3)
})

test_that("a missing file, a text file and a repeated label are refused", {
  x <- img_writer()
  expect_error(
    x$w$add_section(
      "S",
      rows = 1:4,
      xy = cbind(1:4, 1:4),
      images = list(list(file = file.path(x$dir, "nope.png")))
    ),
    class = "cnx_bad_image"
  )
  y <- img_writer()
  txt <- file.path(y$dir, "t.png")
  writeLines("not a picture, but long enough to have a header to look at", txt)
  expect_error(
    y$w$add_section(
      "S",
      rows = 1:4,
      xy = cbind(1:4, 1:4),
      images = list(list(file = txt))
    ),
    class = "cnx_bad_image"
  )
  z <- img_writer()
  src <- make_picture(50, 50, file.path(z$dir, "g.png"))
  expect_error(
    z$w$add_section(
      "S",
      rows = 1:4,
      xy = cbind(1:4, 1:4),
      images = list(
        list(file = src, label = "a"),
        list(file = src, label = "a")
      )
    ),
    class = "cnx_duplicate_name"
  )
})

test_that("two pictures on one section and one on another are numbered separately", {
  x <- img_writer()
  s1 <- make_picture(60, 60, file.path(x$dir, "p1.png"))
  s2 <- make_picture(70, 70, file.path(x$dir, "p2.png"))
  x$w$add_section(
    "A",
    rows = 1:4,
    xy = cbind(1:4, 1:4),
    images = list(list(file = s1), list(file = s2))
  )
  x$w$add_section(
    "B",
    rows = 1:4,
    xy = cbind(1:4, 1:4),
    images = list(file = s1)
  )
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  ids <- lapply(m$spatial$sections, function(s) {
    vapply(s$images, function(i) i$id, "")
  })
  expect_identical(ids, list(c("000", "001"), "000"))
  expect_true(file.exists(file.path(
    x$path,
    "spatial",
    "001",
    "img",
    "000",
    "l0.png"
  )))
})

test_that("a section with no picture has an empty list of pictures", {
  x <- img_writer()
  x$w$add_section("A", rows = 1:4, xy = cbind(1:4, 1:4))
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  expect_length(m$spatial$sections[[1]]$images, 0L)
})

test_that("the header of a JPEG is read through its markers", {
  f <- tempfile(fileext = ".jpg")
  on.exit(unlink(f))
  make_picture(321, 123, f, "jpeg")
  info <- cnx_image_info(f)
  expect_identical(info$format, "jpeg")
  expect_identical(c(info$width, info$height), c(321, 123))
})
