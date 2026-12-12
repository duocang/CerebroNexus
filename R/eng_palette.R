# The palettes the Builder offers for the levels of a grouping column
# (feature BI-M09, recipe `meta.palette`). Written from the same rules the
# Viewer draws a Group with, so the colours the Builder shows are the ones the
# data set carries: the first colours of a palette are its own, and each
# further level gets the colour that is farthest, in CIELAB, from all the
# others. The result depends on the palette and the number of levels only.

# The Viewer's own palette ("cerebro").
ENG_PALETTE_CEREBRO <- c(
  "#FFC312",
  "#C4E538",
  "#12CBC4",
  "#FDA7DF",
  "#ED4C67",
  "#F79F1F",
  "#A3CB38",
  "#1289A7",
  "#D980FA",
  "#B53471",
  "#EE5A24",
  "#009432",
  "#0652DD",
  "#9980FA",
  "#833471",
  "#EA2027",
  "#006266",
  "#1B1464",
  "#5758BB",
  "#6F1E51",
  "#40407A",
  "#706FD3",
  "#F7F1E3",
  "#34ACE0",
  "#33D9B2",
  "#2C2C54",
  "#474787",
  "#AAA69D",
  "#227093",
  "#218C74",
  "#FF5252",
  "#FF793F",
  "#D1CCC0",
  "#FFB142",
  "#FFDA79",
  "#B33939",
  "#CD6133",
  "#84817A",
  "#CC8E35",
  "#CCAE62"
)

# 25 hand-tuned colours ("distinct" starts from them).
ENG_PALETTE_DISTINCT <- c(
  "#1F78C8",
  "#FF0000",
  "#33A02C",
  "#6A33C2",
  "#FF7F00",
  "#565656",
  "#FFD700",
  "#A6CEE3",
  "#FB6496",
  "#B2DF8A",
  "#CAB2D6",
  "#FDBF6F",
  "#999999",
  "#EEE685",
  "#C8308C",
  "#FF83FA",
  "#C814FA",
  "#0000FF",
  "#36648B",
  "#00E2E5",
  "#00FF00",
  "#778B00",
  "#BEBE00",
  "#8B3B00",
  "#A52A3C"
)

# Designed for red-green colour-vision deficiency; only 8 colours, then the
# generated ones.
ENG_PALETTE_OKABE_ITO <- c(
  "#E69F00",
  "#56B4E9",
  "#009E73",
  "#F0E442",
  "#0072B2",
  "#D55E00",
  "#CC79A7",
  "#000000"
)

# Past this many levels more colours do not help the eye: cycle.
ENG_PALETTE_MAX <- 2000L

#' The colours of a palette for `n` levels.
#'
#' @param id One of `cerebro`, `distinct`, `hue`, `okabe_ito`.
#' @param n The number of levels.
#' @return `n` colours, `#RRGGBB` in capitals.
#' @noRd
eng_palette_colors <- function(id, n) {
  n <- max(0L, as.integer(n))
  if (n == 0L) {
    return(character())
  }
  switch(
    id,
    cerebro = eng_palette_extend(ENG_PALETTE_CEREBRO, n),
    distinct = eng_palette_extend(ENG_PALETTE_DISTINCT, n),
    okabe_ito = eng_palette_extend(ENG_PALETTE_OKABE_ITO, n),
    hue = toupper(grDevices::hcl(
      h = seq(15, 375, length.out = n + 1L)[seq_len(n)],
      c = 100,
      l = 65
    )),
    eng_abort(sprintf("no palette called '%s'", id), class = "eng_bad_recipe")
  )
}

# sRGB (rows of red, green, blue in 0-255) to CIELAB, D65.
eng_srgb_to_lab <- function(rgb) {
  linear <- rgb / 255
  linear <- ifelse(
    linear <= 0.04045,
    linear / 12.92,
    ((linear + 0.055) / 1.055)^2.4
  )
  xyz <- linear %*%
    t(matrix(
      c(
        0.4124564,
        0.3575761,
        0.1804375,
        0.2126729,
        0.7151522,
        0.0721750,
        0.0193339,
        0.1191920,
        0.9503041
      ),
      nrow = 3L,
      byrow = TRUE
    ))
  scaled <- sweep(xyz, 2L, c(0.95047, 1, 1.08883), "/")
  f <- ifelse(
    scaled > 216 / 24389,
    scaled^(1 / 3),
    (24389 / 27 * scaled + 16) / 116
  )
  cbind(
    L = 116 * f[, 2L] - 16,
    a = 500 * (f[, 1L] - f[, 2L]),
    b = 200 * (f[, 2L] - f[, 3L])
  )
}

# The first `n` of `base`, then each further colour the candidate farthest from
# all those chosen so far. The candidates are a grid over sRGB without the very
# dark, very light and grey colours, so an added colour is never lost against a
# white background.
eng_palette_extend <- function(base, n) {
  if (n <= length(base)) {
    return(toupper(base[seq_len(n)]))
  }
  if (n > ENG_PALETTE_MAX) {
    return(rep_len(eng_palette_extend(base, ENG_PALETTE_MAX), n))
  }
  steps <- seq(0, 255, length.out = 24L)
  grid <- as.matrix(expand.grid(r = steps, g = steps, b = steps))
  lab <- eng_srgb_to_lab(grid)
  keep <- lab[, 1L] >= 25 &
    lab[, 1L] <= 92 &
    sqrt(lab[, 2L]^2 + lab[, 3L]^2) >= 20
  grid <- grid[keep, , drop = FALSE]
  lab <- lab[keep, , drop = FALSE]
  distance_to <- function(point) {
    (lab[, 1L] - point[[1L]])^2 +
      (lab[, 2L] - point[[2L]])^2 +
      (lab[, 3L] - point[[3L]])^2
  }
  nearest <- rep(Inf, nrow(lab))
  chosen <- eng_srgb_to_lab(t(grDevices::col2rgb(base)))
  for (i in seq_len(nrow(chosen))) {
    nearest <- pmin(nearest, distance_to(chosen[i, ]))
  }
  added <- character(n - length(base))
  for (i in seq_along(added)) {
    best <- which.max(nearest)
    added[[i]] <- grDevices::rgb(
      grid[best, 1L],
      grid[best, 2L],
      grid[best, 3L],
      maxColorValue = 255
    )
    nearest <- pmin(nearest, distance_to(lab[best, ]))
  }
  toupper(c(base, added))
}
