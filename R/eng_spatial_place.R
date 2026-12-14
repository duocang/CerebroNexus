# Where a picture sits in a section: from the recipe's `range`, the pixel size
# of the picture, the box of the points and an optional `base_affine`, to the
# six numbers of the manifest's `affine`; then the recipe's `align` on top
# (spec 4.8.2, B-13b). `srcts/src/derive/placement.ts` is the same formula for
# the browser; the vectors in `tests/protocol-samples/spatial-placement.json`
# are read by one test on each side and the two agree to 1e-9.
#
# Coordinates are the stored section coordinates (x right, y down), so a y-up
# source has been negated already and nothing here flips y. An affine is
# `c(a, b, c, d, e, f)`: x' = a x + c y + e, y' = b x + d y + f, the way the
# manifest writes it. A `box` is `c(x0, x1, y0, y1)` of all the points of the
# section. `align` is the recipe's list (`dx`, `dy`, `scale_x`, `scale_y`,
# `rotation`, `flip_x`, `flip_y`; `opacity` does not move anything).

#' The longest side of the first level of a picture (spec 4.8): a longer
#' picture is halved until it is not longer.
#' @noRd
ENG_PLACE_MAX_SIDE <- 8192

eng_place_abort <- function(msg) {
  eng_abort(msg, class = "eng_bad_recipe")
}

eng_place_number <- function(x, what, positive = FALSE) {
  ok <- is.numeric(x) && length(x) == 1L && is.finite(x) && (!positive || x > 0)
  if (!ok) {
    eng_place_abort(sprintf(
      "%s must be a single %sfinite number",
      what,
      if (positive) "positive " else ""
    ))
  }
  as.numeric(x)
}

eng_place_affine6 <- function(x, what) {
  ok <- is.numeric(x) && length(x) == 6L && all(is.finite(x))
  if (!ok) {
    eng_place_abort(sprintf("%s must be six finite numbers", what))
  }
  as.numeric(unlist(x, use.names = FALSE))
}

#' How many times a picture of `w` by `h` pixels is halved so that the first
#' level of the dataset is not longer than 8,192 pixels (spec 4.8). Every
#' halving rounds a side up, as the writer does.
#' @noRd
eng_spatial_halvings <- function(w, h, limit = ENG_PLACE_MAX_SIDE) {
  w <- eng_place_number(w, "width", positive = TRUE)
  h <- eng_place_number(h, "height", positive = TRUE)
  k <- 0L
  while (max(w, h) > limit) {
    w <- ceiling(w / 2)
    h <- ceiling(h / 2)
    k <- k + 1L
  }
  k
}

#' The pixel size of the first level after `halvings` halvings: each rounds up,
#' which is the same as dividing the original once by 2^halvings and rounding
#' up.
#' @noRd
eng_spatial_level0_size <- function(w, h, halvings = 0L) {
  f <- 2^halvings
  c(ceiling(w / f), ceiling(h / f))
}

#' The first step: the placement of the picture before `align`, from `range`
#' (`NULL` is `fit`), the original pixel size `w`, `h`, the box of the points
#' and an optional `base_affine`, which replaces what `range` would give. A
#' first level that was halved `halvings` times has pixels 2^halvings times as
#' large; the shift stays.
#' @noRd
eng_spatial_affine0 <- function(
  range,
  w,
  h,
  box,
  base_affine = NULL,
  halvings = 0L,
  source_y_axis = "down"
) {
  w <- eng_place_number(w, "width", positive = TRUE)
  h <- eng_place_number(h, "height", positive = TRUE)
  mode <- if (is.null(range)) "fit" else range[["mode"]]
  m <- if (!is.null(base_affine)) {
    eng_place_affine6(base_affine, "base_affine")
  } else {
    if (!(is.character(mode) && length(mode) == 1L)) {
      eng_place_abort("range needs a mode")
    }
    if (mode == "pixels") {
      c(1, 0, 0, 1, 0, 0)
    } else if (mode == "units") {
      p <- eng_place_number(range[["per_pixel"]], "per_pixel", positive = TRUE)
      c(p, 0, 0, p, 0, 0)
    } else if (mode %in% c("cell_box", "fit")) {
      if (!(is.numeric(box) && length(box) == 4L && all(is.finite(box)))) {
        eng_place_abort("the box of the points must be four finite numbers")
      }
      bw <- box[[2]] - box[[1]]
      bh <- box[[4]] - box[[3]]
      if (!(bw > 0 && bh > 0)) {
        eng_place_abort(sprintf(
          "range '%s' needs points that spread in both directions",
          mode
        ))
      }
      if (mode == "cell_box") {
        c(bw / w, 0, 0, bh / h, box[[1]], box[[3]])
      } else {
        s <- min(bw / w, bh / h)
        c(
          s,
          0,
          0,
          s,
          (box[[1]] + box[[2]]) / 2 - s * w / 2,
          (box[[3]] + box[[4]]) / 2 - s * h / 2
        )
      }
    } else {
      eng_place_abort(sprintf("unknown range mode '%s'", mode))
    }
  }
  # Map file pixels into the same y-down space as the stored cells.
  if (is.null(base_affine) && identical(source_y_axis, "up")) {
    m[4] <- -m[4]
    if (mode %in% c("cell_box", "fit")) {
      m[6] <- box[[3]] + box[[4]] - m[6]
    }
  }
  f <- 2^halvings
  c(m[1:4] * f, m[5:6])
}

#' The middle of the picture in section coordinates: the first level's
#' `w0`, `h0` pixels through `affine0`.
#' @noRd
eng_spatial_middle <- function(affine0, w0, h0) {
  c(
    affine0[[1]] * w0 / 2 + affine0[[3]] * h0 / 2 + affine0[[5]],
    affine0[[2]] * w0 / 2 + affine0[[4]] * h0 / 2 + affine0[[6]]
  )
}

#' The second step: `align` laid over `affine0` about the middle of the
#' picture. Scale and flip first, then the turn, then the shift; the turn is
#' counter-clockwise for a positive `rotation` and the shift is up for a
#' positive `dy` (spec 4.8.2). Nothing is rounded.
#' @noRd
eng_spatial_align <- function(affine0, w0, h0, align = NULL) {
  affine0 <- eng_place_affine6(affine0, "affine0")
  num <- function(key, default, positive = FALSE) {
    v <- align[[key]]
    if (is.null(v)) default else eng_place_number(v, key, positive)
  }
  flag <- function(key) {
    v <- align[[key]]
    if (is.null(v)) {
      FALSE
    } else if (is.logical(v) && length(v) == 1L && !is.na(v)) {
      v
    } else {
      eng_place_abort(sprintf("%s must be true or false", key))
    }
  }
  dx <- num("dx", 0)
  dy <- num("dy", 0)
  rotation <- num("rotation", 0)
  sx <- num("scale_x", 1, positive = TRUE) * if (flag("flip_x")) -1 else 1
  sy <- num("scale_y", 1, positive = TRUE) * if (flag("flip_y")) -1 else 1
  mid <- eng_spatial_middle(affine0, w0, h0)
  # The recipe turns counter-clockwise and moves up; the matrix is for y down.
  t <- -rotation * pi / 180
  ra <- cos(t) * sx
  rb <- sin(t) * sx
  rc <- -sin(t) * sy
  rd <- cos(t) * sy
  ex <- affine0[[5]] - mid[[1]]
  fy <- affine0[[6]] - mid[[2]]
  c(
    ra * affine0[[1]] + rc * affine0[[2]],
    rb * affine0[[1]] + rd * affine0[[2]],
    ra * affine0[[3]] + rc * affine0[[4]],
    rb * affine0[[3]] + rd * affine0[[4]],
    ra * ex + rc * fy + mid[[1]] + dx,
    rb * ex + rd * fy + mid[[2]] - dy
  )
}

#' The `affine` of one picture: `eng_spatial_affine0()`, then
#' `eng_spatial_align()` with the size of the first level that is written
#' (`w`, `h` halved `halvings` times). Returns both, `affine0` being what the
#' preview dataset carries and `affine` what the manifest gets.
#' @noRd
eng_spatial_affine <- function(
  range,
  w,
  h,
  box,
  align = NULL,
  base_affine = NULL,
  halvings = 0L,
  source_y_axis = "down"
) {
  affine0 <- eng_spatial_affine0(
    range, w, h, box, base_affine, halvings, source_y_axis
  )
  size <- eng_spatial_level0_size(w, h, halvings)
  list(
    affine0 = affine0,
    affine = eng_spatial_align(affine0, size[[1]], size[[2]], align),
    width0 = size[[1]],
    height0 = size[[2]]
  )
}

#' The "Fit" button: `range` goes back to `fit` and the shift and the scales
#' of `align` are dropped; the turn, the flips and the opacity stay. Returns
#' `list(range, align)`, `align` being `NULL` when nothing is left.
#' @noRd
eng_spatial_fit_target <- function(align = NULL) {
  keep <- align[setdiff(names(align), c("dx", "dy", "scale_x", "scale_y"))]
  list(
    range = list(mode = "fit"),
    align = if (length(keep) > 0L) keep else NULL
  )
}

#' The "Center image" button: the `dx` and `dy` that put the middle of the
#' picture (as `affine0` places it, which the turn, the scales and the flips
#' do not move) on the middle of the box of the points. `dy` is up.
#' @noRd
eng_spatial_center_target <- function(affine0, w0, h0, box) {
  mid <- eng_spatial_middle(eng_place_affine6(affine0, "affine0"), w0, h0)
  list(
    dx = (box[[1]] + box[[2]]) / 2 - mid[[1]],
    dy = mid[[2]] - (box[[3]] + box[[4]]) / 2
  )
}

#' Whether the section point `(x, y)` is inside the picture: it goes back
#' through `affine` to a pixel `(u, v)` with `0 <= u <= w0` and `0 <= v <= h0`
#' (BI-P11). Vectorised over `x` and `y`. A picture that is flat (`affine` has
#' no inverse) has nothing inside. `tol` is how far, in pixels, a point may be
#' off the edge and still count (the placement is arithmetic on floats, and a
#' point on the edge of the box that `fit` fits to must not fall out).
#' @noRd
eng_spatial_inside <- function(affine, w0, h0, x, y, tol = 0) {
  affine <- eng_place_affine6(affine, "affine")
  det <- affine[[1]] * affine[[4]] - affine[[2]] * affine[[3]]
  if (det == 0) {
    return(rep(FALSE, length(x)))
  }
  dx <- x - affine[[5]]
  dy <- y - affine[[6]]
  u <- (affine[[4]] * dx - affine[[3]] * dy) / det
  v <- (affine[[1]] * dy - affine[[2]] * dx) / det
  u >= -tol & u <= w0 + tol & v >= -tol & v <= h0 + tol
}
