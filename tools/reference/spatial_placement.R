#!/usr/bin/env Rscript
# B-13b: the test vectors of the picture placement (spec 4.8.2).
#
# Usage:
#   Rscript tools/reference/spatial_placement.R <out.json>
#   (the committed file is tests/protocol-samples/spatial-placement.json)
#
# The expected numbers are computed here by composing 3 x 3 matrices
# (translate to the middle, scale, turn, translate back, shift), which is not
# the expanded six-number formula that `eng_spatial_align()` (R) and
# `alignedAffine()` (TS) use, so a slip in that formula shows up in both tests.
# `tests/testthat/test-eng-spatial-place.R` and
# `srcts/test/placement.test.ts` read the file and check their own code
# against it to 1e-9.

suppressMessages(library(jsonlite))

args <- commandArgs(trailingOnly = TRUE)
if (length(args) != 1L) {
  stop("usage: spatial_placement.R <out.json>")
}

tr <- function(x, y) rbind(c(1, 0, x), c(0, 1, y), c(0, 0, 1))
mat <- function(m) {
  rbind(c(m[[1]], m[[3]], m[[5]]), c(m[[2]], m[[4]], m[[6]]), c(0, 0, 1))
}
six <- function(M) c(M[1, 1], M[2, 1], M[1, 2], M[2, 2], M[1, 3], M[2, 3])

# the placement before `align`, written from the meaning of the range
ref_affine0 <- function(k) {
  w <- k$w
  h <- k$h
  bx <- k$box
  m <- if (!is.null(k$base_affine)) {
    unlist(k$base_affine)
  } else {
    switch(
      (k$range %||% list(mode = "fit"))$mode,
      pixels = c(1, 0, 0, 1, 0, 0),
      units = c(k$range$per_pixel, 0, 0, k$range$per_pixel, 0, 0),
      cell_box = c(
        (bx[2] - bx[1]) / w,
        0,
        0,
        (bx[4] - bx[3]) / h,
        bx[1],
        bx[3]
      ),
      fit = {
        s <- min((bx[2] - bx[1]) / w, (bx[4] - bx[3]) / h)
        # the middle pixel goes to the middle of the box
        c(s, 0, 0, s, mean(bx[1:2]) - s * w / 2, mean(bx[3:4]) - s * h / 2)
      }
    )
  }
  f <- 2^(k$halvings %||% 0)
  c(m[1:4] * f, m[5:6])
}

`%||%` <- function(a, b) if (is.null(a)) b else a

# `align` about the middle: shift . to-middle . turn . scale . from-middle . affine0
ref_affine <- function(k, affine0) {
  f <- 2^(k$halvings %||% 0)
  w0 <- ceiling(k$w / f)
  h0 <- ceiling(k$h / f)
  a <- k$align
  A0 <- mat(affine0)
  mid <- (A0 %*% c(w0 / 2, h0 / 2, 1))[1:2]
  sx <- (a$scale_x %||% 1) * (if (isTRUE(a$flip_x)) -1 else 1)
  sy <- (a$scale_y %||% 1) * (if (isTRUE(a$flip_y)) -1 else 1)
  th <- (a$rotation %||% 0) * pi / 180
  # counter-clockwise on a screen whose y grows downwards
  turn <- rbind(c(cos(th), sin(th), 0), c(-sin(th), cos(th), 0), c(0, 0, 1))
  M <- tr(a$dx %||% 0, -(a$dy %||% 0)) %*%
    tr(mid[[1]], mid[[2]]) %*%
    turn %*%
    diag(c(sx, sy, 1)) %*%
    tr(-mid[[1]], -mid[[2]]) %*%
    A0
  list(affine = six(M), width0 = w0, height0 = h0)
}

case <- function(
  name,
  range,
  w,
  h,
  box,
  align = NULL,
  base_affine = NULL,
  halvings = NULL
) {
  k <- list(name = name)
  if (!is.null(range)) {
    k$range <- range
  }
  k <- c(k, list(w = w, h = h, box = box))
  k$align <- align
  k$base_affine <- base_affine
  k$halvings <- halvings
  affine0 <- ref_affine0(k)
  r <- ref_affine(k, affine0)
  list(
    name = name,
    input = k[names(k) != "name"],
    expected = list(
      affine0 = affine0,
      affine = r$affine,
      width0 = r$width0,
      height0 = r$height0
    )
  )
}

fit <- list(mode = "fit")
pix <- list(mode = "pixels")
cb <- list(mode = "cell_box")
un <- function(p) list(mode = "units", per_pixel = p)
spec_box <- c(0, 1000, 0, 600)
off_box <- c(-212.5, 787.25, 130.75, 731.5)

cases <- list(
  # the eight numeric examples of spec 4.8.2 (400 x 200, box 1000 x 600)
  case("spec: pixels", pix, 400, 200, spec_box),
  case("spec: units 0.5", un(0.5), 400, 200, spec_box),
  case("spec: cell_box", cb, 400, 200, spec_box),
  case("spec: fit", fit, 400, 200, spec_box),
  case(
    "spec: fit, rotation 90, dx 10, dy 5",
    fit,
    400,
    200,
    spec_box,
    list(rotation = 90, dx = 10, dy = 5)
  ),
  case("spec: fit, flip_x", fit, 400, 200, spec_box, list(flip_x = TRUE)),
  case("spec: fit, scale_x 2", fit, 400, 200, spec_box, list(scale_x = 2)),
  case("spec: fit, rotation 30", fit, 400, 200, spec_box, list(rotation = 30)),
  case(
    "spec: fit, rotation -30",
    fit,
    400,
    200,
    spec_box,
    list(rotation = -30)
  ),
  case("spec: fit, dy 5", fit, 400, 200, spec_box, list(dy = 5)),
  # no range written is fit
  case("range absent is fit", NULL, 400, 200, spec_box),
  case("empty align", fit, 400, 200, spec_box, setNames(list(), character())),
  # the four ranges beside a box that does not start at the origin
  case("offset box: pixels", pix, 640, 480, off_box),
  case("offset box: units 1.75", un(1.75), 640, 480, off_box),
  case("offset box: cell_box", cb, 640, 480, off_box),
  case("offset box: fit, wide box", fit, 640, 480, off_box),
  case("offset box: fit, tall picture", fit, 300, 900, off_box),
  # one key at a time
  case("rotation 45", fit, 400, 200, off_box, list(rotation = 45)),
  case("rotation -135", fit, 400, 200, off_box, list(rotation = -135)),
  case("rotation 360.5", fit, 400, 200, off_box, list(rotation = 360.5)),
  case("rotation 180", fit, 400, 200, off_box, list(rotation = 180)),
  case("flip_y", fit, 400, 200, off_box, list(flip_y = TRUE)),
  case(
    "flip_x and flip_y",
    fit,
    400,
    200,
    off_box,
    list(flip_x = TRUE, flip_y = TRUE)
  ),
  case("scale_y only", cb, 400, 200, off_box, list(scale_y = 1.9)),
  case(
    "scale 0.35 both",
    fit,
    400,
    200,
    off_box,
    list(scale_x = 0.35, scale_y = 0.35)
  ),
  case(
    "scale_x 0.7, scale_y 1.9",
    pix,
    400,
    200,
    off_box,
    list(scale_x = 0.7, scale_y = 1.9)
  ),
  case("dx 12.345678", fit, 400, 200, off_box, list(dx = 12.345678)),
  case("dy -7.25", fit, 400, 200, off_box, list(dy = -7.25)),
  case(
    "dx and dy not whole",
    un(0.5),
    400,
    200,
    off_box,
    list(dx = -3.0625, dy = 0.0009765625)
  ),
  # combinations
  case(
    "all keys, fit",
    fit,
    400,
    200,
    off_box,
    list(
      dx = 15.5,
      dy = -9.75,
      scale_x = 1.4,
      scale_y = 0.8,
      rotation = 33.3,
      flip_x = TRUE,
      flip_y = FALSE
    )
  ),
  case(
    "all keys, cell_box",
    cb,
    400,
    200,
    off_box,
    list(
      dx = -40.125,
      dy = 22.5,
      scale_x = 0.6,
      scale_y = 2.2,
      rotation = -72.5,
      flip_x = FALSE,
      flip_y = TRUE
    )
  ),
  case(
    "all keys, pixels",
    pix,
    1200,
    800,
    off_box,
    list(
      dx = 100.5,
      dy = 50.25,
      scale_x = 0.25,
      scale_y = 0.3,
      rotation = 12,
      flip_x = TRUE,
      flip_y = TRUE
    )
  ),
  case(
    "all keys, units",
    un(0.8),
    1200,
    800,
    off_box,
    list(
      dx = 1,
      dy = 2,
      scale_x = 3,
      scale_y = 3,
      rotation = 270,
      flip_x = TRUE,
      flip_y = TRUE
    )
  ),
  case(
    "rotation with scales and shift, spec box",
    fit,
    400,
    200,
    spec_box,
    list(rotation = 90, scale_x = 2, scale_y = 0.5, dx = 3, dy = -4)
  ),
  case(
    "opacity changes nothing",
    fit,
    400,
    200,
    spec_box,
    list(opacity = 0.4, rotation = 10)
  ),
  # a registration matrix with shear stands in for the range
  case(
    "base_affine with shear",
    NULL,
    500,
    300,
    off_box,
    NULL,
    c(1.2, 0.3, -0.4, 0.9, 15, -8)
  ),
  case(
    "base_affine with shear, rotation and shift",
    fit,
    500,
    300,
    off_box,
    list(rotation = 20, dx = 4.5, dy = -2.5, scale_x = 1.1, scale_y = 0.9),
    c(1.2, 0.3, -0.4, 0.9, 15, -8)
  ),
  case(
    "base_affine with shear, flips",
    cb,
    500,
    300,
    off_box,
    list(flip_x = TRUE, flip_y = TRUE),
    c(0.21, -0.05, 0.12, 0.2, -300, 40)
  ),
  case(
    "base_affine mirrored (negative determinant)",
    NULL,
    500,
    300,
    off_box,
    list(rotation = 60),
    c(0.4, 0, 0, -0.4, 10, 220)
  ),
  # odd sizes
  case(
    "odd size 401 x 199",
    fit,
    401,
    199,
    spec_box,
    list(rotation = 17, dx = 1.5)
  ),
  case("odd size 1 x 1", pix, 1, 1, spec_box, list(rotation = 90)),
  case("odd size 7 x 3, cell_box", cb, 7, 3, off_box, list(scale_x = 1.3)),
  # a first level halved
  case("halved once, 16385 x 9001", fit, 16385, 9001, off_box, NULL, NULL, 1),
  case(
    "halved twice, 20001 x 9001, aligned",
    fit,
    20001,
    9001,
    off_box,
    list(rotation = 15, dx = 20.5, dy = 10.25, scale_x = 1.2, scale_y = 1.2),
    NULL,
    2
  ),
  case(
    "halved twice, pixels",
    pix,
    20001,
    9001,
    off_box,
    list(flip_x = TRUE, rotation = -40),
    NULL,
    2
  ),
  case(
    "halved three times, base_affine",
    NULL,
    70001,
    65537,
    off_box,
    list(rotation = 5),
    c(0.02, 0.001, -0.002, 0.018, 100, 50),
    4
  ),
  case(
    "halved once, units",
    un(0.25),
    9000,
    8500,
    off_box,
    list(dx = 7, dy = 7, rotation = 1),
    NULL,
    1
  )
)

# how many halvings a picture needs and the size of the first level it is left with
halving_sizes <- list(
  c(100, 100),
  c(8192, 8192),
  c(8193, 100),
  c(16384, 5000),
  c(16385, 9001),
  c(20001, 9001),
  c(65537, 1),
  c(70001, 65537)
)
halvings_vectors <- lapply(halving_sizes, function(s) {
  w <- s[[1]]
  h <- s[[2]]
  k <- 0L
  repeat {
    f <- 2^k
    if (max(ceiling(w / f), ceiling(h / f)) <= 8192) {
      break
    }
    k <- k + 1L
  }
  list(
    w = w,
    h = h,
    halvings = k,
    width0 = ceiling(w / 2^k),
    height0 = ceiling(h / 2^k)
  )
})

# the "Center image" button: the shift that puts the middle on the middle of the box
center_vectors <- lapply(
  list(
    list(range = cb, w = 400, h = 200, box = spec_box),
    list(range = fit, w = 400, h = 200, box = off_box),
    list(range = pix, w = 400, h = 200, box = off_box),
    list(range = un(0.5), w = 640, h = 480, box = spec_box)
  ),
  function(k) {
    affine0 <- ref_affine0(k)
    mid <- (mat(affine0) %*% c(k$w / 2, k$h / 2, 1))[1:2]
    c(
      k,
      list(
        expected = list(
          affine0 = affine0,
          dx = mean(k$box[1:2]) - mid[[1]],
          dy = mid[[2]] - mean(k$box[3:4])
        )
      )
    )
  }
)

# whether a point is inside the picture after `align`: through the inverse matrix
inside_vectors <- list()
for (cs in cases[c(5, 8, 30, 33, 37, 39, 44)]) {
  k <- cs$input
  M <- mat(cs$expected$affine)
  w0 <- cs$expected$width0
  h0 <- cs$expected$height0
  pts <- list(
    c(w0 / 2, h0 / 2),
    c(w0 + 0.5, h0 / 2),
    c(-0.5, 3),
    c(w0 / 2, h0 + 2),
    c(w0 * 0.99, h0 * 0.01)
  )
  for (p in pts) {
    xy <- (M %*% c(p[[1]], p[[2]], 1))[1:2]
    # a point mapped from a pixel is inside exactly when the pixel is; no
    # pixel is on an edge, which the rounding of the product could decide
    inside_vectors[[length(inside_vectors) + 1L]] <- list(
      affine = cs$expected$affine,
      width0 = w0,
      height0 = h0,
      x = xy[[1]],
      y = xy[[2]],
      inside = p[[1]] > 0 && p[[1]] < w0 && p[[2]] > 0 && p[[2]] < h0
    )
  }
}

out <- list(
  description = "Test vectors of the picture placement, spec 4.8.2. Generated by tools/reference/spatial_placement.R; read by tests/testthat/test-eng-spatial-place.R and srcts/test/placement.test.ts, which agree with it to 1e-9.",
  tolerance = 1e-9,
  cases = cases,
  halvings = halvings_vectors,
  center = center_vectors,
  inside = inside_vectors
)
write_json(
  out,
  args[[1]],
  auto_unbox = TRUE,
  digits = NA,
  pretty = TRUE,
  null = "null"
)
