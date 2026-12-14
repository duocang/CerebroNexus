# B-13b: the placement of a picture in a section (spec 4.8.2), R side. The
# same vectors are read by srcts/test/placement.test.ts; both must agree with
# the file to 1e-9. The file is made by tools/reference/spatial_placement.R,
# which composes matrices instead of using the six-number formula.

place_vectors <- function() {
  path <- testthat::test_path(
    "..",
    "protocol-samples",
    "spatial-placement.json"
  )
  jsonlite::read_json(normalizePath(path, mustWork = TRUE))
}

num <- function(x) as.numeric(unlist(x, use.names = FALSE))

place_case <- function(input) {
  eng_spatial_affine(
    range = input[["range"]],
    w = input[["w"]],
    h = input[["h"]],
    box = num(input[["box"]]),
    align = input[["align"]],
    base_affine = if (is.null(input[["base_affine"]])) {
      NULL
    } else {
      num(input[["base_affine"]])
    },
    halvings = input[["halvings"]] %||% 0L
  )
}

test_that("every vector of the placement is reproduced to 1e-9", {
  v <- place_vectors()
  expect_gte(length(v$cases), 40L)
  for (case in v$cases) {
    got <- place_case(case$input)
    want <- case$expected
    expect(
      max(abs(got$affine0 - num(want$affine0))) <= v$tolerance,
      paste("affine0 of", case$name)
    )
    expect(
      max(abs(got$affine - num(want$affine))) <= v$tolerance,
      paste("affine of", case$name)
    )
    expect_equal(c(got$width0, got$height0), c(want$width0, want$height0))
  }
})

test_that("the numeric examples of spec 4.8.2 come out as written there", {
  at <- function(range, ...) {
    eng_spatial_affine(range, 400, 200, c(0, 1000, 0, 600), ...)$affine
  }
  fit <- list(mode = "fit")
  expect_equal(at(list(mode = "pixels")), c(1, 0, 0, 1, 0, 0))
  expect_equal(
    at(list(mode = "units", per_pixel = 0.5)),
    c(0.5, 0, 0, 0.5, 0, 0)
  )
  expect_equal(at(list(mode = "cell_box")), c(2.5, 0, 0, 3, 0, 0))
  expect_equal(at(fit), c(2.5, 0, 0, 2.5, 0, 50))
  expect_equal(
    at(fit, align = list(rotation = 90, dx = 10, dy = 5)),
    c(0, -2.5, 2.5, 0, 260, 795)
  )
  expect_equal(
    at(fit, align = list(flip_x = TRUE)),
    c(-2.5, 0, 0, 2.5, 1000, 50)
  )
  expect_equal(at(fit, align = list(scale_x = 2)), c(5, 0, 0, 2.5, -500, 50))
  expect_equal(
    round(at(fit, align = list(rotation = 30)), 6),
    c(2.165064, -1.25, 1.25, 2.165064, -58.012702, 333.493649)
  )
  expect_equal(
    round(at(fit, align = list(rotation = -30)), 6),
    c(2.165064, 1.25, -1.25, 2.165064, 191.987298, -166.506351)
  )
  expect_equal(at(fit, align = list(dy = 5)), c(2.5, 0, 0, 2.5, 0, 45))
})

test_that("no range written is fit, and nothing is rounded", {
  box <- c(-212.5, 787.25, 130.75, 731.5)
  expect_identical(
    eng_spatial_affine(NULL, 640, 480, box)$affine0,
    eng_spatial_affine(list(mode = "fit"), 640, 480, box)$affine0
  )
  m <- eng_spatial_affine(
    list(mode = "fit"),
    400,
    200,
    box,
    align = list(dx = 12.345678, dy = -7.25)
  )
  base <- eng_spatial_affine(list(mode = "fit"), 400, 200, box)$affine
  expect_equal(m$affine[[5]] - base[[5]], 12.345678, tolerance = 1e-12)
  expect_equal(m$affine[[6]] - base[[6]], 7.25, tolerance = 1e-12)
})

test_that("the middle pixel lands on the middle plus the shift, whatever turns", {
  box <- c(0, 1000, 0, 600)
  a <- eng_spatial_affine(
    list(mode = "fit"),
    400,
    200,
    box,
    align = list(
      rotation = 37,
      scale_x = 1.7,
      scale_y = 0.6,
      flip_x = TRUE,
      dx = 11,
      dy = 4
    )
  )$affine
  at <- function(u, v) {
    c(a[[1]] * u + a[[3]] * v + a[[5]], a[[2]] * u + a[[4]] * v + a[[6]])
  }
  expect_equal(at(200, 100), c(500 + 11, 300 - 4))
  # a positive rotation turns the right edge of the picture up on the screen
  up <- eng_spatial_affine(
    list(mode = "fit"),
    400,
    200,
    box,
    align = list(rotation = 90)
  )$affine
  expect_lt((up[[2]] * 400 + up[[4]] * 100 + up[[6]]), 300)
})

test_that("the first level that was halved keeps its place", {
  box <- c(-212.5, 787.25, 130.75, 731.5)
  # 20001 x 9001 is halved twice to 5001 x 2251; the same placement
  # written for the quarter size picture has a pixel four times as large
  h <- eng_spatial_affine(list(mode = "fit"), 20001, 9001, box, halvings = 2L)
  expect_equal(c(h$width0, h$height0), c(5001, 2251))
  s <- eng_spatial_affine(list(mode = "fit"), 20001, 9001, box)$affine0
  expect_equal(h$affine0[1:4], s[1:4] * 4)
  expect_equal(h$affine0[5:6], s[5:6])
})

test_that("how many halvings a picture needs follows the vectors", {
  for (x in place_vectors()$halvings) {
    expect_identical(eng_spatial_halvings(x$w, x$h), as.integer(x$halvings))
    expect_equal(
      eng_spatial_level0_size(x$w, x$h, x$halvings),
      c(x$width0, x$height0)
    )
  }
})

test_that("the buttons give the values the vectors say", {
  for (x in place_vectors()$center) {
    affine0 <- eng_spatial_affine0(
      x$range,
      x$w,
      x$h,
      num(x$box)
    )
    expect_lte(max(abs(affine0 - num(x$expected$affine0))), 1e-9)
    got <- eng_spatial_center_target(affine0, x$w, x$h, num(x$box))
    expect_lte(abs(got$dx - x$expected$dx), 1e-9)
    expect_lte(abs(got$dy - x$expected$dy), 1e-9)
    # centred: no shift moves the middle off the middle of the box
    moved <- eng_spatial_align(
      affine0,
      x$w,
      x$h,
      list(dx = got$dx, dy = got$dy, rotation = 20, scale_x = 3, flip_y = TRUE)
    )
    mid <- c(
      moved[[1]] * x$w / 2 + moved[[3]] * x$h / 2 + moved[[5]],
      moved[[2]] * x$w / 2 + moved[[4]] * x$h / 2 + moved[[6]]
    )
    expect_equal(mid, c(mean(num(x$box)[1:2]), mean(num(x$box)[3:4])))
  }
  # Fit keeps the turn and the flips, drops the shift and the scales
  t <- eng_spatial_fit_target(list(
    dx = 1,
    dy = 2,
    scale_x = 3,
    scale_y = 4,
    rotation = 5,
    flip_x = TRUE,
    opacity = 0.5
  ))
  expect_identical(t$range, list(mode = "fit"))
  expect_identical(t$align, list(rotation = 5, flip_x = TRUE, opacity = 0.5))
  expect_null(eng_spatial_fit_target(list(dx = 1, scale_x = 2))$align)
  expect_null(eng_spatial_fit_target(NULL)$align)
})

test_that("a point is inside the picture exactly when its pixel is", {
  v <- place_vectors()$inside
  expect_gte(length(v), 30L)
  for (x in v) {
    expect_identical(
      eng_spatial_inside(num(x$affine), x$width0, x$height0, x$x, x$y),
      x$inside
    )
  }
  expect_identical(
    eng_spatial_inside(c(1, 0, 0, 1, 0, 0), 10, 10, c(5, 11), c(5, 5)),
    c(TRUE, FALSE)
  )
  expect_false(eng_spatial_inside(c(1, 2, 2, 4, 0, 0), 10, 10, 1, 1))
})

test_that("input the formula cannot place is refused", {
  box <- c(0, 1000, 0, 600)
  fail <- function(...) {
    expect_error(eng_spatial_affine(...), class = "eng_bad_recipe")
  }
  fail(list(mode = "fit"), 400, 200, c(0, 0, 0, 600))
  fail(list(mode = "cell_box"), 400, 200, c(0, 1000, 5, 5))
  fail(list(mode = "units"), 400, 200, box)
  fail(list(mode = "units", per_pixel = 0), 400, 200, box)
  fail(list(mode = "sideways"), 400, 200, box)
  fail(list(mode = "fit"), 0, 200, box)
  fail(list(mode = "fit"), 400, 200, box, align = list(scale_x = 0))
  fail(list(mode = "fit"), 400, 200, box, align = list(rotation = NA_real_))
  fail(list(mode = "fit"), 400, 200, box, align = list(flip_x = "yes"))
  fail(NULL, 400, 200, box, base_affine = c(1, 0, 0, 1, 0))
  # pixels and units do not look at the box, and a base_affine replaces the range
  expect_no_error(eng_spatial_affine(
    list(mode = "pixels"),
    4,
    2,
    c(0, 0, 0, 0)
  ))
  expect_no_error(
    eng_spatial_affine(
      list(mode = "fit"),
      4,
      2,
      c(0, 0, 0, 0),
      base_affine = c(1, 0, 0, 1, 0, 0)
    )
  )
})
