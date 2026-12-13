# The resolution levels of a TIFF picture (spec 4.8.1): where the smaller copies
# of a channel's plane are, whether they agree across channels and whether the
# smallest one is small enough for the Viewer to show at once.

# The most tiles the smallest level of an image may have: the Viewer asks for
# all of them to have something to show at once.
IMG_MAX_COARSEST_TILES <- 400

# A channel is "placed": the file state that holds it, the index of its
# directory in that file's main chain, and its name and colour (NULL: unset).
img_tiff_place <- function(state, ifd, name = NULL, color = NULL) {
  list(state = state, ifd = ifd, name = name, color = color)
}

# The levels of one channel, largest first, as directories. Found in this
# order: a QPTIFF's pages; the SubIFDs of the channel's directory; the
# directories one stride further on when the writer put every plane at full
# resolution first (older Bio-Formats pyramids); the directories that follow in
# the main chain while each is smaller than the last and either flagged
# reduced-resolution or (no OME-XML: vips and similar) just smaller. The
# attribute `layout` says which, `stride` the distance of the second kind.
img_tiff_place_levels <- function(place) {
  state <- place$state
  main <- state$main
  index <- place$ifd
  if (!is.null(state$qpi) && index < state$qpi$n) {
    levels <- img_qpi_levels(main, state$qpi, index)
    attr(levels, "layout") <- "chain"
    return(levels)
  }
  ifd <- main[[index + 1L]]
  sub <- ifd$tags[["330"]]
  if (length(sub)) {
    levels <- c(
      list(ifd),
      lapply(sub, function(o) img_tiff_read_ifd(state$handle, o, state$header))
    )
    attr(levels, "layout") <- "sub"
    return(levels)
  }
  levels <- list(ifd)
  width <- ifd$tags[["256"]][[1L]]
  # They show as a second full-resolution directory right after the first.
  full_width <- main[[1L]]$tags[["256"]][[1L]]
  stride <- sum(vapply(
    main,
    function(candidate) identical(candidate$tags[["256"]][[1L]], full_width),
    logical(1)
  ))
  by_level <- !is.null(state$ome) &&
    stride > 1L &&
    length(main) > 1L &&
    identical(main[[2L]]$tags[["256"]][[1L]], full_width)
  if (by_level) {
    k <- index + 1L + stride
    while (k <= length(main)) {
      next_width <- main[[k]]$tags[["256"]][[1L]]
      if (is.null(next_width) || next_width >= width) {
        break
      }
      levels[[length(levels) + 1L]] <- main[[k]]
      width <- next_width
      k <- k + stride
    }
    attr(levels, "layout") <- "by_level"
    attr(levels, "stride") <- stride
    return(levels)
  }
  k <- index + 2L
  while (k <= length(main)) {
    candidate <- main[[k]]
    next_width <- candidate$tags[["256"]][[1L]]
    if (
      is.null(next_width) ||
        next_width >= width ||
        !(img_tiff_is_reduced(candidate) || is.null(state$ome))
    ) {
      break
    }
    levels[[length(levels) + 1L]] <- candidate
    width <- next_width
    k <- k + 1L
  }
  attr(levels, "layout") <- "chain"
  levels
}

# What differs between a channel's level and the first channel's: `list(this,
# first)`, each as words, or NULL when they agree.
img_tiff_difference <- function(first, other) {
  if (!identical(other$samples, first$samples)) {
    return(list(
      this = sprintf("%d samples per pixel", other$samples),
      first = sprintf("%d", first$samples)
    ))
  }
  if (!identical(other$dtype, first$dtype)) {
    return(list(
      this = sprintf("%s samples", other$dtype),
      first = sprintf("%s", first$dtype)
    ))
  }
  if (
    !identical(other$width, first$width) ||
      !identical(other$height, first$height)
  ) {
    return(list(
      this = sprintf("%s x %s pixels", other$width, other$height),
      first = sprintf("%s x %s", first$width, first$height)
    ))
  }
  NULL
}

# The levels shared by all channels. `places` is a list of placed channels; the
# result holds, per channel, the directories of the levels kept, and `levels`,
# the geometry of each with strips grouped into virtual tiles. A channel of
# another size or type than the first stops with the file or channel named.
img_tiff_pyramid <- function(places, context) {
  per_channel <- lapply(places, img_tiff_place_levels)
  n_levels <- min(lengths(per_channel))
  geometry <- lapply(seq_len(n_levels), function(level) {
    img_tiff_geometry(per_channel[[1L]][[level]], places[[1L]]$state$context)
  })
  paths <- vapply(places, function(p) p$state$path, "")
  for (channel in seq_along(per_channel)) {
    for (level in seq_len(n_levels)) {
      other <- img_tiff_geometry(
        per_channel[[channel]][[level]],
        places[[channel]]$state$context
      )
      difference <- img_tiff_difference(geometry[[level]], other)
      if (!is.null(difference)) {
        several <- length(unique(paths)) > 1L
        what <- function(i) {
          if (several) {
            sprintf("`%s`", basename(paths[[i]]))
          } else {
            sprintf("channel %d", i)
          }
        }
        img_abort(
          sprintf(
            "%s: %s has %s at level %d, but %s has %s; every %s must have the same size and sample type.",
            context,
            what(channel),
            difference$this,
            level - 1L,
            what(1L),
            difference$first,
            if (several) "file" else "channel"
          ),
          "image_mismatch",
          file = basename(paths[[channel]])
        )
      }
    }
  }
  # Largest first, each level smaller than the one before.
  widths <- vapply(geometry, `[[`, numeric(1), "width")
  keep <- cumprod(c(TRUE, diff(widths) < 0)) == 1
  geometry <- lapply(geometry[keep], img_tiff_group_strips)
  smallest <- geometry[[length(geometry)]]
  tiles <- ceiling(smallest$width / smallest$tile_w) *
    ceiling(smallest$height / smallest$tile_h)
  if (tiles > IMG_MAX_COARSEST_TILES) {
    img_abort(
      sprintf(
        "%s has no small copy of itself: its smallest level is still %s x %s pixels in %s tiles, and the Viewer would have to read them all to show anything. %s",
        context,
        smallest$width,
        smallest$height,
        tiles,
        IMG_CONVERT_HINT
      ),
      "image_too_coarse",
      width = smallest$width,
      height = smallest$height,
      tiles = tiles
    )
  }
  list(
    levels = geometry,
    per_channel = lapply(per_channel, function(levels) {
      levels[seq_len(n_levels)][keep]
    }),
    layout = attr(per_channel[[1L]], "layout") %||% "chain",
    stride = attr(per_channel[[1L]], "stride") %||% 1L
  )
}

# The directory of level `level` (1-based) of the plane whose first directory is
# index `plane` of the main chain of `state`, or NULL when there is none. The
# planes of a z or t stack are found again in the layout of the first channel's
# pyramid: SubIFDs of each plane, or the levels one stride apart.
img_tiff_plane_level <- function(state, plane, level, layout, stride) {
  main <- state$main
  if (identical(layout, "by_level")) {
    at <- plane + stride * (level - 1L) + 1L
    return(if (at <= length(main)) main[[at]] else NULL)
  }
  first <- main[[plane + 1L]]
  if (level == 1L) {
    return(first)
  }
  sub <- first$tags[["330"]]
  if (level - 1L > length(sub)) {
    return(NULL)
  }
  img_tiff_read_ifd(state$handle, sub[[level - 1L]], state$header)
}
